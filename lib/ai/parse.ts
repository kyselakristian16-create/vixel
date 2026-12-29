import type { RobloxAction } from "@/lib/types";

/** Klíče, pod kterými může model vrátit pole akcí v JSON objektu. */
const ACTION_KEYS = ["actions", "commands", "steps", "plan"];

function isAction(item: unknown): item is RobloxAction {
  if (item === null || typeof item !== "object" || Array.isArray(item)) return false;
  const action = (item as Record<string, unknown>).action;
  return typeof action === "string" && action.trim() !== "";
}

/** Převede rozparsovaný JSON na pole akcí. Podporuje pole i objekt { "actions": [...] }. */
function toActions(parsed: unknown): RobloxAction[] {
  if (Array.isArray(parsed)) {
    return parsed.filter(isAction);
  }
  if (parsed !== null && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    for (const key of ACTION_KEYS) {
      const value = obj[key];
      if (Array.isArray(value)) {
        const actions = value.filter(isAction);
        if (actions.length > 0) return actions;
      }
    }
    if (isAction(obj)) return [obj];
    // Běžný chat / pozdrav: AI vrátí "reply" a prázdné "actions".
    const reply = obj.reply;
    if (typeof reply === "string" && reply.trim() !== "") {
      return [{ action: "message", text: reply.trim() }];
    }
  }
  return [];
}

/**
 * Model občas v JSONu zdvojnásobí escapování (výsledný kód pak obsahuje
 * literální \" místo uvozovek a \\n místo nových řádků). Když kód neobsahuje
 * jedinou normální uvozovku, ale samá \", jednou ho dekódujeme.
 */
function repairDoubleEscaped(value: string): string {
  if (!value.includes('\\"')) return value;
  const plainQuotes = (value.match(/(^|[^\\])"/g) ?? []).length;
  if (plainQuotes > 0) return value;
  return decodeJsonString(value);
}

function repairAction(action: RobloxAction): RobloxAction {
  const record = action as unknown as Record<string, unknown>;
  let changed = false;
  const fixed: Record<string, unknown> = { ...record };
  for (const key of ["code", "source"]) {
    const value = record[key];
    if (typeof value === "string") {
      const next = repairDoubleEscaped(value);
      if (next !== value) {
        fixed[key] = next;
        changed = true;
      }
    }
  }
  return changed ? (fixed as unknown as RobloxAction) : action;
}

function tryParse(text: string): RobloxAction[] {
  try {
    return toActions(JSON.parse(text)).map(repairAction);
  } catch {
    return [];
  }
}

/**
 * Najde v textu vyvážené JSON úseky (objekty a pole) – i když jsou obalené
 * markdown bloky nebo textem. Řetězce a escapování uvnitř respektuje.
 */
function jsonSpans(text: string): string[] {
  const spans: string[] = [];
  let i = 0;

  while (i < text.length) {
    const open = text[i];
    if (open !== "{" && open !== "[") {
      i++;
      continue;
    }
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;

    for (let j = i; j < text.length; j++) {
      const c = text[j];
      if (inString) {
        if (escaped) escaped = false;
        else if (c === "\\") escaped = true;
        else if (c === '"') inString = false;
        continue;
      }
      if (c === '"') {
        inString = true;
        continue;
      }
      if (c === open) {
        depth++;
      } else if (c === close) {
        depth--;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }

    if (end !== -1) {
      spans.push(text.slice(i, end + 1));
      i = end + 1;
    } else {
      // Neuzavřený úsek (např. uříznutá odpověď) – posuneme se dovnitř a
      // zkusíme najít menší uzavřené objekty akcí.
      i++;
    }
  }

  return spans;
}

/** Dekóduje obsah JSON stringu (bez okrajových uvozovek), i když je uříznutý. */
function decodeJsonString(body: string): string {
  let raw = body;
  // Liché koncové zpětné lomítko = uříznutá escape sekvence → zahodit.
  const trailing = raw.match(/\\+$/);
  if (trailing && trailing[0].length % 2 === 1) raw = raw.slice(0, -1);

  return raw.replace(/\\(u[0-9a-fA-F]{4}|["\\/bfnrt])/g, (match, group: string) => {
    if (group.length === 5 && group[0] === "u") {
      return String.fromCharCode(parseInt(group.slice(1), 16));
    }
    switch (group) {
      case "b": return "\b";
      case "f": return "\f";
      case "n": return "\n";
      case "r": return "\r";
      case "t": return "\t";
      case '"': return '"';
      case "\\": return "\\";
      case "/": return "/";
      default: return match;
    }
  });
}

/**
 * Záchrana uříznutého stringu uvnitř akce execute_luau: najde "action": "execute_luau",
 * vyčte "code" až do konce textu (i bez uzavírací uvozovky nebo ]}) a vrátí akci
 * s dosavadním kódem, aby se alespoň část stavby postavila.
 */
function salvageTruncatedLuau(text: string): RobloxAction[] {
  const results: RobloxAction[] = [];
  const actionRe = /"action"\s*:\s*"execute_luau"/g;
  const matches = [...text.matchAll(actionRe)];

  for (let idx = 0; idx < matches.length; idx++) {
    const start = matches[idx].index ?? 0;
    const nextStart = idx + 1 < matches.length ? matches[idx + 1].index ?? text.length : text.length;
    const segment = text.slice(start, nextStart);

    const codeKey = segment.match(/"code"\s*:\s*"/);
    if (!codeKey) continue;
    const codeStart = (codeKey.index ?? 0) + codeKey[0].length;
    const rest = segment.slice(codeStart);

    // Najdi uzavírací uvozovku kódu (respektuj escapování).
    let closedAt = -1;
    let escaped = false;
    for (let i = 0; i < rest.length; i++) {
      const c = rest[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (c === "\\") {
        escaped = true;
        continue;
      }
      if (c === '"') {
        closedAt = i;
        break;
      }
    }

    const body = closedAt >= 0 ? rest.slice(0, closedAt) : rest;
    const code = decodeJsonString(body).trim();
    if (!code) continue;

    const nameMatch = segment.match(/"name"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    const action: Record<string, unknown> = { action: "execute_luau", code };
    if (nameMatch) action.name = decodeJsonString(nameMatch[1]);
    results.push(action as RobloxAction);
  }

  return results;
}

/**
 * Vytáhne JSON pole akcí z odpovědi modelu.
 * Zvládne čistý JSON, objekt { "actions": [...] }, markdown code fence,
 * text kolem JSONu i částečně uříznutou odpověď (zachrání uzavřené akce).
 */
export function parseActions(content: string): RobloxAction[] {
  const text = content.replace(/^\uFEFF/, "").trim();

  // 1) Přímý JSON (případně po odstranění markdown fence).
  const unfenced = text
    .replace(/^```(?:json|jsonc|luau)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  for (const candidate of [text, unfenced]) {
    const actions = tryParse(candidate);
    if (actions.length > 0) return actions;
  }

  // 2) Vyvážené JSON úseky uvnitř textu – vezmeme ten s nejvíc akcemi.
  const spans = jsonSpans(text);
  let best: RobloxAction[] = [];
  for (const span of spans) {
    const actions = tryParse(span);
    if (actions.length > best.length) best = actions;
  }
  // 3) Záchrana uříznutého stringu uvnitř execute_luau (chybí uvozovka a ]}).
  //    Běží vždy – i když se našla nějaká ukončená akce (např. create_folder)
  //    a další execute_luau už je uříznutá. Duplicity se odfiltrují.
  const notIn = (list: RobloxAction[]) =>
    salvageTruncatedLuau(text).filter(
      (candidate) =>
        !list.some((a) => a.action === "execute_luau" && a.code === candidate.code)
    );
  if (best.length > 0) return [...best, ...notIn(best)].map(repairAction);

  // 4) Posbíráme jednotlivé uzavřené akce z vyvážených úseků.
  const salvaged: RobloxAction[] = [];
  for (const span of spans) {
    if (!span.startsWith("{")) continue;
    try {
      const parsed: unknown = JSON.parse(span);
      if (isAction(parsed)) salvaged.push(parsed);
    } catch {
      // přeskočit
    }
  }
  const luau = notIn(salvaged);
  if (salvaged.length > 0 || luau.length > 0) return [...salvaged, ...luau].map(repairAction);

  throw new Error("AI nevrátila platné JSON pole akcí. Zkus to prosím znovu.");
}

/** Lidsky čitelný souhrn vykonaných akcí pro chat. */
export function summarizeActions(actions: RobloxAction[]): string {
  const count = (name: string) => actions.filter((a) => a.action === name).length;

  const messages = actions.filter((a) => a.action === "message");
  if (messages.length === actions.length) {
    return messages.map((m) => String(m.text ?? "")).join("\n\n");
  }

  const parts = count("create_part");
  const models = count("create_model") + count("create_folder");
  const lights = count("create_light");
  const assets = count("insert_asset");
  const scripts = count("create_script");
  const luauBuilds = count("execute_luau");
  const storeAssets = count("search_and_insert_asset");
  const edits = count("set_properties") + count("delete_instance");

  const bits: string[] = ["Příkaz je připravený pro Roblox Studio."];
  const detail: string[] = [];
  if (parts > 0) detail.push(`${parts} částí`);
  if (models > 0) detail.push(`${models} modelů/složek`);
  if (lights > 0) detail.push(`${lights} světel`);
  if (assets > 0) detail.push(`${assets} modelů z katalogu`);
  if (scripts > 0) detail.push(`${scripts} skriptů`);
  if (luauBuilds > 0) detail.push(`${luauBuilds} Luau staveb`);
  if (storeAssets > 0) detail.push(`${storeAssets} modelů z Creator Storu`);
  if (edits > 0) detail.push(`${edits} úprav`);
  if (detail.length > 0) bits.push(`Obsahuje ${detail.join(", ")}.`);
  bits.push("Plugin to vykoná během několika sekund. Kroky můžeš vrátit pomocí Ctrl+Z.");
  return bits.join(" ");
}
