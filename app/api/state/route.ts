import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { loadProfile } from "@/lib/supabase/profile";
import type { DashboardState } from "@/lib/types";

export const dynamic = "force-dynamic";

const ONLINE_WINDOW_MS = 20_000;

export async function GET() {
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

  const [profileResult, commandsRes, errorsRes, messagesRes] = await Promise.all([
    loadProfile(supabase, user.id),
    supabase
      .from("plugin_commands")
      .select("id, prompt, actions, status, created_at, delivered_at")
      .eq("user_id", user.id)
      .order("id", { ascending: false })
      .limit(20),
    supabase
      .from("plugin_errors")
      .select("id, command_id, message, context, created_at")
      .eq("user_id", user.id)
      .order("id", { ascending: false })
      .limit(15),
    supabase
      .from("chat_messages")
      .select("id, role, content, created_at")
      .eq("user_id", user.id)
      .order("id", { ascending: false })
      .limit(60),
  ]);

  if (!profileResult.profile) {
    console.error("[api/state] profil se nepodařilo načíst ani vytvořit:", profileResult.error);
    return NextResponse.json(
      {
        error:
          "Profil se nepodařilo načíst. Spusť znovu supabase-schema.sql v Supabase " +
          `(chyba: ${profileResult.error}).`,
      },
      { status: 500 }
    );
  }

  const profile = profileResult.profile;
  const lastSeen = profile.plugin_last_seen ? new Date(profile.plugin_last_seen).getTime() : 0;
  const connected = Date.now() - lastSeen < ONLINE_WINDOW_MS;

  const state: DashboardState = {
    profile,
    connected,
    commands: commandsRes.data ?? [],
    errors: errorsRes.data ?? [],
    messages: (messagesRes.data ?? []).reverse(),
  };

  return NextResponse.json(state);
}
