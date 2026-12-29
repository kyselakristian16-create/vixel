import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { loadProfile } from "@/lib/supabase/profile";
import { generateActions, describeImages, AiConfigError, type AiMessage } from "@/lib/ai/provider";
import { parseActions, summarizeActions } from "@/lib/ai/parse";

export const runtime = "nodejs";
export const maxDuration = 60;

const IMAGE_DATA_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
const IMAGE_MARKER_RE = /\[\[vixel-image:[^\]]+\]\]/g;

export async function POST(request: Request) {
  try {
    return await handlePost(request);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[api/generate] neočekávaná chyba:", err);
    return NextResponse.json(
      { error: `Generování selhalo: ${message || "neznámá chyba"}. Zkus to prosím znovu.` },
      { status: 500 }
    );
  }
}

async function handlePost(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase není nakonfigurované." }, { status: 500 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Nejsi přihlášený." }, { status: 401 });
  }

  let body: { prompt?: unknown; images?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Neplatný požadavek." }, { status: 400 });
  }

  const images: string[] = [];
  if (Array.isArray(body.images)) {
    if (body.images.length > 3) {
      return NextResponse.json({ error: "Můžeš přiložit nejvýše 3 obrázky." }, { status: 400 });
    }
    for (const item of body.images) {
      if (typeof item !== "string" || item.length > 4_000_000 || !IMAGE_DATA_RE.test(item)) {
        return NextResponse.json({ error: "Neplatný obrázek. Použij PNG, JPG nebo WebP." }, { status: 400 });
      }
      images.push(item);
    }
  }

  let prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (images.length > 0 && prompt.length === 0) {
    prompt = "Postav to podle přiloženého obrázku.";
  }
  if (prompt.length < 2 || prompt.length > 2000) {
    return NextResponse.json({ error: "Zadej popis stavby (2 až 2000 znaků)." }, { status: 400 });
  }

  // 1. Rychlá kontrola kreditů (profil se případně sám vytvoří)
  const { profile, error: profileError } = await loadProfile(supabase, user.id);

  if (!profile) {
    console.error("[api/generate] profil se nepodařilo načíst ani vytvořit:", profileError);
    return NextResponse.json(
      {
        error:
          "Profil se nepodařilo načíst. Spusť znovu supabase-schema.sql v Supabase " +
          `(chyba: ${profileError}).`,
      },
      { status: 500 }
    );
  }
  if (profile.credits < 1) {
    return NextResponse.json({ error: "Došly ti kredity. Pro pokračování si aktivuj tarif Pro." }, { status: 402 });
  }

  // 2. Historie pro kontext (bez base64 obrázků)
  const { data: historyRows } = await supabase
    .from("chat_messages")
    .select("role, content")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(4);
  const history: AiMessage[] = (historyRows ?? [])
    .reverse()
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: String(m.content ?? "").replace(IMAGE_MARKER_RE, "[obrázek]"),
    }));

  const sceneRow = await supabase
    .from("profiles")
    .select("scene_context")
    .eq("id", user.id)
    .maybeSingle();
  const sceneContext = sceneRow.data?.scene_context ?? null;

  // 3. Vision: přiložené obrázky nejdřív popíšeme vision modelem
  let imageDescription = "";
  if (images.length > 0) {
    try {
      imageDescription = await describeImages(images);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Obrázek se nepodařilo analyzovat.";
      return NextResponse.json({ error: message }, { status: 502 });
    }
  }

  const aiPrompt = imageDescription
    ? `[Popis přiloženého obrázku od uživatele: ${imageDescription}]\n\n${prompt}`
    : prompt;

  // 4. Zavolání AI
  let actions;
  try {
    const raw = await generateActions(history, aiPrompt, sceneContext);
    actions = parseActions(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI volání selhalo.";
    const status = err instanceof AiConfigError ? 500 : 502;
    return NextResponse.json({ error: message }, { status });
  }

  // 5. Odečtení kreditu (atomicky, jen pokud je co odečíst)
  const { data: credits, error: creditError } = await supabase.rpc("consume_credit");
  if (creditError) {
    return NextResponse.json({ error: "Nepodařilo se odečíst kredit." }, { status: 500 });
  }
  if (credits === null || credits === undefined) {
    return NextResponse.json({ error: "Došly ti kredity. Pro pokračování si aktivuj tarif Pro." }, { status: 402 });
  }

  const summary = summarizeActions(actions);

  // 6. Uložení chatu (obrázek jako marker v textu) a příkazu pro plugin
  const storedUserContent =
    images.length > 0
      ? `${prompt}\n\n${images.map((url) => `[[vixel-image:${url}]]`).join("\n")}`
      : prompt;

  const { error: chatError } = await supabase.from("chat_messages").insert([
    { user_id: user.id, role: "user", content: storedUserContent },
    { user_id: user.id, role: "assistant", content: summary },
  ]);
  if (chatError) {
    await supabase.rpc("refund_credit");
    return NextResponse.json({ error: "Nepodařilo se uložit zprávu do databáze." }, { status: 500 });
  }

  const { error: commandError } = await supabase.from("plugin_commands").insert({
    user_id: user.id,
    prompt,
    actions,
    status: "pending",
  });
  if (commandError) {
    await supabase.rpc("refund_credit");
    return NextResponse.json({ error: "Nepodařilo se odeslat příkaz pluginovi." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, message: summary, actions, credits });
}
