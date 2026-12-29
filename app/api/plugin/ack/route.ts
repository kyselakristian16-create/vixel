import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

/** Plugin potvrdí, že příkaz vykonal (nebo že selhal). */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase není nakonfigurované." }, { status: 500 });
  }

  let body: { token?: unknown; commandId?: unknown; status?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Neplatný JSON." }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  const commandId =
    typeof body.commandId === "number" && Number.isInteger(body.commandId) ? body.commandId : null;
  const status = body.status === "error" ? "error" : "done";

  if (!token || commandId === null) {
    return NextResponse.json({ error: "Chybí klíč nebo ID příkazu." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("plugin_ack", {
    p_token: token,
    p_command_id: commandId,
    p_status: status,
  });

  if (error) {
    return NextResponse.json({ error: "Chyba databáze." }, { status: 500 });
  }
  if (data === false) {
    return NextResponse.json({ error: "Neplatný párovací klíč." }, { status: 401 });
  }

  return NextResponse.json({ ok: true });
}
