import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "@/lib/types";

const PROFILE_COLUMNS =
  "id, email, full_name, avatar_url, credits, api_token, plan, plugin_last_seen, roblox_username";
const PROFILE_COLUMNS_BASIC = "id, email, full_name, avatar_url, credits, api_token, plan, plugin_last_seen";

/**
 * Načte profil přihlášeného uživatele. Když v tabulce profiles chybí,
 * zavolá RPC ensure_profile(), které ho bezpečně vytvoří (10 kreditů, nový klíč).
 */
export async function loadProfile(
  supabase: SupabaseClient,
  userId: string
): Promise<{ profile: Profile | null; error: string | null }> {
  let first = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", userId)
    .maybeSingle();

  // Sloupec roblox_username může chybět, dokud se znovu nespustí supabase-schema.sql.
  if (first.error) {
    first = await supabase
      .from("profiles")
      .select(PROFILE_COLUMNS_BASIC)
      .eq("id", userId)
      .maybeSingle();
  }

  if (first.data) {
    return { profile: first.data as Profile, error: null };
  }

  const ensured = await supabase.rpc("ensure_profile");
  const row = Array.isArray(ensured.data) ? ensured.data[0] : ensured.data;
  if (row) {
    return { profile: row as Profile, error: null };
  }

  return {
    profile: null,
    error: ensured.error?.message ?? first.error?.message ?? "Neznámá chyba.",
  };
}
