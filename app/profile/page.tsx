import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { loadProfile } from "@/lib/supabase/profile";
import ProfileView from "@/components/profile/ProfileView";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  if (!isSupabaseConfigured()) {
    redirect("/login");
  }

  const supabase = await createClient();

  // Rychlé ověření session z JWT (bez síťového volání na Auth server).
  // Když se nepodaří, spadne se zpět na getUser().
  let userId: string | null = null;
  try {
    const { data: claimsData } = await supabase.auth.getClaims();
    const sub = claimsData?.claims?.sub;
    if (typeof sub === "string" && sub) userId = sub;
  } catch {
    // ignore
  }
  if (!userId) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  }

  if (!userId) {
    redirect("/login?next=/profile");
  }

  const { profile, error } = await loadProfile(supabase, userId);
  if (!profile) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5">
        <div className="max-w-md rounded-3xl border border-white/10 bg-[#0B1223]/90 p-8 text-zinc-100 shadow-2xl">
          <h1 className="text-xl font-bold text-white">Profil se nepodařilo načíst</h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            Zkus znovu spustit <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs">supabase-schema.sql</code>{" "}
            v Supabase a obnov stránku. {error ? `(${error})` : ""}
          </p>
        </div>
      </main>
    );
  }

  return <ProfileView profile={profile} />;
}
