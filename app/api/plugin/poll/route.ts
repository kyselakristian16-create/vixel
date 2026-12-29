import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

/**
 * Roblox plugin se sem pravidelně dotazuje s párovacím klíčem.
 * Vrací čekající příkazy a aktualizuje stav "online".
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase není nakonfigurované." }, { status: 500 });
  }

  let body: { token?: unknown; scene?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Neplatný JSON." }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Chybí párovací klíč." }, { status: 401 });
  }

  const supabase = await createClient();

  // Volitelný sken scény z pluginu (seznam modelů ve Workspace) → profiles.scene_context
  if (Array.isArray(body.scene)) {
    const { error: sceneError } = await supabase.rpc("plugin_scene", {
      p_token: token,
      p_scene: body.scene.slice(0, 80),
    });
    if (sceneError) {
      console.error("[api/plugin/poll] scene se nepodařilo uložit:", sceneError.message);
    }
  }

  const { data, error } = await supabase.rpc("plugin_poll", { p_token: token });

  if (error) {
    return NextResponse.json({ error: "Chyba databáze." }, { status: 500 });
  }

  const rows = Array.isArray(data) ? data : [];
  if (rows.length === 0) {
    // Prázdné pole může znamenat i neplatný klíč. Ověříme ho.
    const { data: exists } = await supabase.rpc("plugin_ack", {
      p_token: token,
      p_command_id: 0,
      p_status: "done",
    });
    if (exists === false) {
      return NextResponse.json({ error: "Neplatný párovací klíč." }, { status: 401 });
    }
  }

  return NextResponse.json({
    ok: true,
    commands: rows.map((row: { id: number; prompt: string | null; actions: unknown }) => ({
      id: row.id,
      prompt: row.prompt,
      actions: row.actions,
    })),
  });
}
