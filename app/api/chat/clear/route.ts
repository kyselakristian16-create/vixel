import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

/** Smaže historii AI chatu přihlášeného uživatele (tlačítko "Nový chat"). */
export async function POST() {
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

  const { error } = await supabase
    .from("chat_messages")
    .delete()
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json(
      {
        error:
          "Chat se nepodařilo vyčistit. Spusť znovu supabase-schema.sql v Supabase " +
          `(chyba: ${error.message}).`,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
