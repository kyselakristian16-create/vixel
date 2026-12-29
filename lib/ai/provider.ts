import { VIXEL_SYSTEM_PROMPT } from "./systemPrompt";

export type AiMessage = { role: "user" | "assistant"; content: string };

type ProviderConfig = {
  endpoint: string;
  apiKey: string;
  model: string;
  provider: string;
};

/** Záložní modely OpenRouter Free Tier (použijí se při 429, 404 nebo 5xx). */
const FALLBACK_MODELS = ["openrouter/free"];

function chatEndpoint(base: string): string {
  const clean = base.replace(/\/+$/, "");
  if (clean.endsWith("/chat/completions")) return clean;
  // OpenRouter: AI_BASE_URL=https://openrouter.ai -> https://openrouter.ai/api/v1/chat/completions
  if (clean.includes("openrouter.ai") && !clean.includes("/api/")) return `${clean}/api/v1/chat/completions`;
  return `${clean}/chat/completions`;
}

/**
 * Podporuje OpenRouter / Groq / jiné OpenAI-kompatibilní API přes
 * AI_BASE_URL + AI_API_KEY (+ AI_MODEL). Fallback: GitHub Models.
 */
export function getProviderConfig(): ProviderConfig {
  const genericKey = process.env.AI_API_KEY;
  const genericBase = process.env.AI_BASE_URL;
  if (genericKey && genericBase) {
    return {
      endpoint: chatEndpoint(genericBase),
      apiKey: genericKey,
      model: process.env.AI_MODEL ?? "openrouter/free",
      provider: "OpenAI-compatible",
    };
  }

  const endpoint =
    process.env.GITHUB_MODELS_ENDPOINT ?? "https://models.github.ai/inference/chat/completions";
  const isGithubCatalog = endpoint.includes("models.github.ai");
  return {
    endpoint,
    apiKey: process.env.GITHUB_TOKEN ?? "",
    model: process.env.GITHUB_MODEL ?? (isGithubCatalog ? "openai/gpt-4o" : "gpt-4o"),
    provider: "GitHub Models",
  };
}

export class AiConfigError extends Error {}

type SceneItem = {
  name?: unknown;
  className?: unknown;
  position?: unknown;
  size?: unknown;
  parts?: unknown;
};

function vec(value: unknown): string {
  if (!Array.isArray(value)) return "?";
  return `[${value.slice(0, 3).map((n) => (typeof n === "number" ? Number(n.toFixed(1)) : "?")).join(", ")}]`;
}

/** Převede scene_context (sken Workspace z pluginu) na text pro AI. */
export function formatSceneContext(sceneContext: unknown): string {
  if (!Array.isArray(sceneContext) || sceneContext.length === 0) return "";
  const items = sceneContext.filter(
    (item): item is SceneItem => item !== null && typeof item === "object"
  );
  if (items.length === 0) return "";

  const lines = items.slice(0, 15).map((item) => {
    const name = typeof item.name === "string" ? item.name : "?";
    const className = typeof item.className === "string" ? item.className : "?";
    const parts = typeof item.parts === "number" ? `, ${item.parts} instancí` : "";
    return `- ${name} (${className}): center ${vec(item.position)}, size ${vec(item.size)}${parts}`;
  });

  return [
    "SCENE CONTEXT – aktuální obsah Workspace (world coordinates in studs, Y up, ground at Y=0):",
    ...lines,
    "Rules: place every new build on FREE ground outside all boxes above. A box spans center ± size/2 on X and Z.",
    "Never build inside or overlapping an existing object (for example a tree) unless the user explicitly asks to modify that object.",
    "If the requested area is occupied, pick a clearly different free spot and mention its position in the plan.",
  ].join("\n");
}

function isFallbackStatus(status: number): boolean {
  return status === 429 || status === 404 || status >= 500;
}

export async function generateActions(
  history: AiMessage[],
  prompt: string,
  sceneContext?: unknown
): Promise<string> {
  const cfg = getProviderConfig();
  if (!cfg.apiKey) {
    throw new AiConfigError(
      "Chybí AI klíč. Nastav AI_API_KEY + AI_BASE_URL (OpenRouter / OpenAI-kompatibilní API) nebo GITHUB_TOKEN."
    );
  }

  const sceneText = formatSceneContext(sceneContext);
  const messages = [
    { role: "system", content: VIXEL_SYSTEM_PROMPT },
    ...(sceneText ? [{ role: "system", content: sceneText }] : []),
    ...history.slice(-4).map((m) => ({
      ...m,
      content: m.content.length > 600 ? `${m.content.slice(0, 600)}…` : m.content,
    })),
    { role: "user", content: prompt },
  ];

  const MAX_OUTPUT_TOKENS = 16384;

  // Pozn.: response_format: json_object záměrně neposíláme.
  // JSON si AI hlídá podle instrukcí v systemPrompt.ts a parse.ts ho vytáhne
  // i z markdownu či okolního textu.
  async function callApi(model: string, maxTokens: number): Promise<{ res: Response | null; raw: string; error?: string }> {
    const payload: Record<string, unknown> = {
      model,
      messages,
      temperature: 0.4,
      max_tokens: maxTokens,
    };

    let res: Response;
    try {
      res = await fetch(cfg.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(25_000),
      });
    } catch (err) {
      return {
        res: null,
        raw: "",
        error: err instanceof Error ? err.message : "timeout",
      };
    }
    return { res, raw: await res.text() };
  }

  // Řetěz modelů: hlavní model, pak záložní (429 / 404 / 5xx -> další model).
  const models: string[] = [cfg.model];
  if (cfg.provider !== "GitHub Models") {
    for (const m of FALLBACK_MODELS) if (!models.includes(m)) models.push(m);
  }

  let res: Response | null = null;
  let raw = "";
  let usedModel = cfg.model;
  let lastNetworkError = "";

  for (const model of models) {
    usedModel = model;
    let maxTokens = MAX_OUTPUT_TOKENS;
    let attempt = await callApi(model, maxTokens);
    if (!attempt.res) {
      // Timeout nebo výpadek sítě -> zkusit hned další model v řetězu.
      lastNetworkError = attempt.error ?? "timeout";
      continue;
    }
    res = attempt.res;
    raw = attempt.raw;

    // 413 (limit tokenů na minutu) -> zmenšíme max_tokens a zkusíme znovu.
    for (let trim = 0; trim < 4 && res.status === 413; trim++) {
      const errorText = raw.slice(0, 600);
      const limit = Number(errorText.match(/Limit (\d+)/)?.[1] ?? 0);
      const requested = Number(errorText.match(/Requested (\d+)/)?.[1] ?? 0);
      if (limit > 0 && requested > limit) {
        const nextMax = maxTokens - (requested - limit) - 64;
        if (nextMax >= 512 && nextMax < maxTokens) {
          maxTokens = nextMax;
          attempt = await callApi(model, maxTokens);
          if (!attempt.res) {
            res = null;
            lastNetworkError = attempt.error ?? "timeout";
            break;
          }
          res = attempt.res;
          raw = attempt.raw;
          continue;
        }
      }
      break;
    }

    if (!res) continue;
    if (isFallbackStatus(res.status)) {
      continue;
    }
    break;
  }

  if (!res) {
    throw new Error(
      `AI server (${cfg.provider}) není dostupný: ${lastNetworkError || "timeout po 25 s"}.`
    );
  }

  const contentType = res.headers.get("content-type") ?? "";

  if (!res.ok) {
    throw new Error(`${cfg.provider} (${usedModel}) vrátil chybu ${res.status}: ${raw.slice(0, 300)}`);
  }
  if (!contentType.includes("json")) {
    throw new Error(
      `${cfg.provider} nevrátil JSON (HTTP ${res.status}). Nastav funkční endpoint ` +
        `(AI_BASE_URL + AI_API_KEY + AI_MODEL) nebo GITHUB_MODELS_ENDPOINT.`
    );
  }

  let data: { choices?: { message?: { content?: string } }[] };
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`${cfg.provider} vrátil nečitelnou odpověď.`);
  }

  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`${cfg.provider} nevrátil žádný obsah.`);
  }
  return content;
}

/**
 * Popíše přiložené obrázky přes vision model (OpenAI-kompatibilní API).
 * Textový model tak dostane textový popis fotky (UI menu, stavba, skica…).
 */
export async function describeImages(images: string[]): Promise<string> {
  const cfg = getProviderConfig();
  if (!cfg.apiKey) {
    throw new AiConfigError("Chybí AI klíč pro vision model.");
  }
  const model = process.env.AI_VISION_MODEL ?? "meta-llama/llama-4-scout-17b-16e-instruct";

  const payload = {
    model,
    messages: [
      {
        role: "system",
        content:
          "You describe images for a Roblox Studio AI builder. Reply in English in 4-8 short sentences. Cover: main subject, layout and composition, shapes, colors, materials, buildings or structures, visible UI panels/menus/buttons and any readable text. No markdown, no JSON.",
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Describe this image in detail so another model can rebuild or improve the Roblox build or UI shown in it.",
          },
          ...images.slice(0, 3).map((url) => ({ type: "image_url", image_url: { url } })),
        ],
      },
    ],
    temperature: 0.2,
    max_tokens: 700,
  };

  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(cfg.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (err) {
      throw new Error(
        `Vision model není dostupný: ${err instanceof Error ? err.message : "timeout"}`
      );
    }
    const raw = await res.text();
    if (res.ok) {
      try {
        const data = JSON.parse(raw) as { choices?: { message?: { content?: string } }[] };
        const content = data.choices?.[0]?.message?.content;
        if (content && content.trim()) return content.trim();
        lastError = "prázdná odpověď";
      } catch {
        lastError = "nečitelná odpověď";
      }
      break;
    }
    lastError = `HTTP ${res.status}: ${raw.slice(0, 180)}`;
    if (res.status === 429) {
      const waitMatch = raw.match(/try again in ([\d.]+)s/i);
      const waitMs = waitMatch ? Math.min(Math.ceil(Number(waitMatch[1]) * 1000) + 500, 15_000) : 4_000;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }
    break;
  }

  throw new Error(`Obrázek se nepodařilo analyzovat (${lastError}).`);
}
