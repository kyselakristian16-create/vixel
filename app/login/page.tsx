import Link from "next/link";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import GoogleButton from "@/components/GoogleButton";
import VixelLogo from "@/components/VixelLogo";
import { ControllerIcon, CrownIcon, CubeIcon, RocketIcon } from "@/components/landing/GameIllustrations";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const next = params.next && params.next.startsWith("/") ? params.next : "/dashboard";

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) redirect(next);
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#F4F5F8] text-zinc-900">
      <div className="pointer-events-none absolute left-[-10%] top-[-20%] h-[480px] w-[480px] rounded-full bg-blue-200/60 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-[-20%] right-[-8%] h-[460px] w-[460px] rounded-full bg-teal-200/50 blur-[120px]" />

      <div className="relative mx-auto grid min-h-screen max-w-6xl items-center gap-10 px-5 py-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
        {/* Levá ilustrační část */}
        <div className="relative hidden h-[560px] overflow-hidden rounded-[36px] bg-gradient-to-br from-blue-600 via-violet-600 to-teal-500 p-10 text-white shadow-[0_40px_90px_-40px_rgba(37,99,235,0.7)] lg:flex lg:flex-col lg:justify-between">
          <div className="pointer-events-none absolute inset-0 opacity-30 [background-image:radial-gradient(rgba(255,255,255,0.5)_1px,transparent_1px)] [background-size:24px_24px]" />
          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-xs font-semibold backdrop-blur">
              AI stavitel pro Roblox Studio
            </span>
            <h1 className="mt-6 max-w-md text-4xl font-extrabold leading-[1.08] tracking-tight">
              Postav cokoliv.
              <br />
              Stačí to popsat.
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/80">
              Vixel promění tvůj nápad na hotovou stavbu v Roblox Studiu. Modely, materiály,
              světla i skripty – během několika sekund.
            </p>
          </div>

          <div className="relative flex items-center justify-center">
            <div className="absolute h-64 w-64 rounded-full bg-white/10 blur-2xl" />
            <div className="relative grid grid-cols-2 gap-5">
              {[CubeIcon, CrownIcon, RocketIcon, ControllerIcon].map((Icon, i) => (
                <div
                  key={i}
                  className="flex h-28 w-28 animate-float items-center justify-center rounded-3xl border border-white/25 bg-white/15 shadow-xl backdrop-blur"
                  style={{ animationDelay: `${-i * 1.3}s` }}
                >
                  <Icon className="h-16 w-16 drop-shadow-lg" />
                </div>
              ))}
            </div>
          </div>

          <div className="relative flex items-center gap-6 text-xs font-medium text-white/75">
            <span>10 kreditů zdarma</span>
            <span className="h-1 w-1 rounded-full bg-white/50" />
            <span>Creator Store modely</span>
            <span className="h-1 w-1 rounded-full bg-white/50" />
            <span>Bez platební karty</span>
          </div>
        </div>

        {/* Pravá přihlašovací karta */}
        <div className="mx-auto w-full max-w-md">
          <Link href="/" className="inline-flex lg:hidden">
            <VixelLogo className="h-11 w-11" textClassName="text-2xl text-zinc-950" />
          </Link>

          <div className="rounded-[32px] border border-black/[0.06] bg-white p-8 shadow-[0_30px_80px_-35px_rgba(15,23,42,0.45)] sm:p-10">
            <div className="hidden lg:block">
              <VixelLogo className="h-12 w-12" textClassName="text-2xl text-zinc-950" />
            </div>
            <h2 className="mt-6 text-2xl font-extrabold tracking-tight text-zinc-950">
              Vítej ve Vixelu
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600">
              Přihlas se svým Google účtem a začni stavět v Roblox Studiu. Nový účet dostane
              10 kreditů zdarma.
            </p>

            <div className="mt-8">
              <GoogleButton
                label="Pokračovat přes Google"
                next={next}
                className="flex w-full items-center justify-center gap-3 rounded-2xl bg-zinc-900 px-6 py-4 text-base font-bold text-white shadow-[0_16px_40px_-16px_rgba(15,23,42,0.8)] transition-all hover:bg-zinc-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>

            <ul className="mt-7 space-y-2.5 text-sm text-zinc-600">
              {[
                "10 kreditů zdarma hned po přihlášení",
                "Vlastní párovací klíč pro plugin",
                "Historie chatu a nahrávání fotek",
              ].map((item) => (
                <li key={item} className="flex items-center gap-2.5">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-50 text-[11px] font-bold text-blue-600">
                    ✓
                  </span>
                  {item}
                </li>
              ))}
            </ul>

            <p className="mt-8 text-center text-xs text-zinc-500">
              <Link href="/" className="font-medium text-zinc-600 underline-offset-2 hover:underline">
                ← Zpět na úvodní stránku
              </Link>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
