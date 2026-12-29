import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { searchCreatorStoreModels } from "@/lib/roblox/creatorStore";

export const dynamic = "force-dynamic";

/**
 * Plugin sem posílá dotaz na Creator Store. Backend vyhledá ve veřejném
 * Roblox Toolbox API a vrátí nejlépe hodnocený bezplatný model.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase není nakonfigurované." }, { status: 500 });
  }

  let body: { token?: unknown; query?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Neplatný JSON." }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  const query = typeof body.query === "string" ? body.query.trim().slice(0, 80) : "";
  if (!token) {
    return NextResponse.json({ error: "Chybí párovací klíč." }, { status: 401 });
  }
  if (query.length < 2) {
    return NextResponse.json({ error: "Zadej hledaný výraz (alespoň 2 znaky)." }, { status: 400 });
  }

  // Ověření klíče stejně jako v /api/plugin/poll (plugin_ack s id 0 nic nemění).
  const supabase = await createClient();
  const { data: exists } = await supabase.rpc("plugin_ack", {
    p_token: token,
    p_command_id: 0,
    p_status: "done",
  });
  if (exists === false) {
    return NextResponse.json({ error: "Neplatný párovací klíč." }, { status: 401 });
  }

  try {
    const results = await searchCreatorStoreModels(query, 12);
    return NextResponse.json({
      ok: true,
      query,
      result: results[0] ?? null,
      results: results.slice(0, 5),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Vyhledávání selhalo.";
    console.error("[api/plugin/search-asset] chyba:", message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
