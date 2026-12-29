import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

/**
 * Plugin sem posílá chyby z Outputu (LogService.MessageOut)
 * a chyby při vykonávání příkazů.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase není nakonfigurované." }, { status: 500 });
  }

  let body: { token?: unknown; message?: unknown; context?: unknown; commandId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Neplatný JSON." }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const context = typeof body.context === "string" ? body.context : null;
  const commandId =
    typeof body.commandId === "number" && Number.isInteger(body.commandId) ? body.commandId : null;

  if (!token || !message) {
    return NextResponse.json({ error: "Chybí klíč nebo zpráva." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("plugin_report_error", {
    p_token: token,
    p_message: message,
    p_context: context,
    p_command_id: commandId,
  });

  if (error) {
    return NextResponse.json({ error: "Chyba databáze." }, { status: 500 });
  }
  if (data === false) {
    return NextResponse.json({ error: "Neplatný párovací klíč." }, { status: 401 });
  }

  return NextResponse.json({ ok: true });
}
