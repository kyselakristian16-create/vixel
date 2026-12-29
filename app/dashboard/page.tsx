import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import Workspace from "@/components/dashboard/Workspace";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5">
        <div className="glass-strong max-w-lg rounded-3xl p-8">
          <h1 className="text-xl font-bold text-white">Chybí konfigurace Supabase</h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            Do souboru <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs">.env.local</code>{" "}
            doplň <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
            a{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,{" "}
            potom spusť <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs">supabase-schema.sql</code>{" "}
            v SQL Editoru Supabase a restartuj server.
          </p>
        </div>
      </main>
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/dashboard");
  }

  return <Workspace />;
}
