"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Coins,
  Crown,
  ExternalLink,
  Gamepad2,
  Link2,
  Loader2,
  LogOut,
  Rocket,
  ShieldCheck,
  Sparkles,
  Unlink,
} from "lucide-react";
import type { Profile } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import AmbientBackground from "@/components/AmbientBackground";

type RobloxProfile = {
  id: number;
  username: string;
  displayName: string;
  imageUrl: string | null;
  profileUrl: string;
};

const PLANS = [
  {
    name: "Free",
    planKey: null,
    price: "0 Kč",
    period: "navždy",
    icon: Sparkles,
    features: ["10 kreditů zdarma", "AI chat a obrázky", "Plugin pro Studio"],
  },
  {
    name: "Pro",
    planKey: "pro",
    price: "199 Kč",
    period: "/ měsíc",
    icon: Rocket,
    features: ["200 kreditů měsíčně", "Prioritní generování", "Větší stavby"],
  },
  {
    name: "Studio",
    planKey: "studio",
    price: "499 Kč",
    period: "/ měsíc",
    icon: Crown,
    features: ["1 000 kreditů měsíčně", "Týmový prostor", "Prioritní podpora"],
  },
];

export default function ProfileView({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const [robloxInput, setRobloxInput] = useState("");
  const [robloxData, setRobloxData] = useState<RobloxProfile | null>(null);
  const [robloxLoading, setRobloxLoading] = useState(false);
  const [robloxError, setRobloxError] = useState<string | null>(null);
  const [checkoutPlan, setCheckoutPlan] = useState<string | null>(null);
  const [payMessage, setPayMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [robloxImage, setRobloxImage] = useState<string | null>(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const payment = params.get("payment");
      if (payment === "success") {
        setPayMessage({ ok: true, text: "Platba proběhla úspěšně. Kredity byly připsány." });
      } else if (payment === "cancel") {
        setPayMessage({ ok: false, text: "Platba byla zrušena." });
      }
    } catch {
      // ignore
    }
  }, []);

  async function startCheckout(planKey: string) {
    if (checkoutPlan) return;
    setCheckoutPlan(planKey);
    setPayMessage(null);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: planKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setPayMessage({ ok: false, text: data.error ?? "Platbu se nepodařilo spustit." });
        return;
      }
      window.location.href = data.url as string;
    } catch {
      setPayMessage({ ok: false, text: "Nepodařilo se spojit se serverem." });
    } finally {
      setCheckoutPlan(null);
    }
  }

  const avatarUrl = profile.avatar_url;
  const initial = (profile.full_name || profile.email || "U").charAt(0).toUpperCase();
  const planName = (profile.plan || "free").toLowerCase();

  // Okamžité zobrazení uloženého Roblox portrétu z cache + načtení uložené přezdívky
  useEffect(() => {
    let stored = "";
    try {
      stored = window.localStorage.getItem("vixel_roblox_username") ?? "";
      const cached = window.localStorage.getItem("vixel_roblox_avatar");
      if (cached) setRobloxImage(cached);
    } catch {
      // ignore
    }
    if (!stored) stored = profile.roblox_username ?? "";
    if (!stored) return;
    setRobloxInput(stored);
    setRobloxLoading(true);
    fetch(`/api/roblox/avatar?username=${encodeURIComponent(stored)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Roblox avatar se nepodařilo načíst.");
        const rp = data as RobloxProfile;
        setRobloxData(rp);
        if (rp.imageUrl) {
          setRobloxImage(rp.imageUrl);
          try {
            window.localStorage.setItem("vixel_roblox_avatar", rp.imageUrl);
          } catch {
            // ignore
          }
        }
      })
      .catch((err) => {
        setRobloxError(err instanceof Error ? err.message : "Roblox avatar se nepodařilo načíst.");
      })
      .finally(() => setRobloxLoading(false));
  }, [profile.roblox_username]);

  async function handleRobloxSubmit(e: React.FormEvent) {
    e.preventDefault();
    const username = robloxInput.trim();
    if (!username || robloxLoading) return;
    setRobloxError(null);
    setRobloxLoading(true);
    try {
      const res = await fetch(`/api/roblox/avatar?username=${encodeURIComponent(username)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRobloxError(data.error ?? "Roblox avatar se nepodařilo načíst.");
        return;
      }
      const rp = data as RobloxProfile;
      setRobloxData(rp);
      if (rp.imageUrl) {
        setRobloxImage(rp.imageUrl);
      }
      try {
        window.localStorage.setItem("vixel_roblox_username", username);
        if (rp.imageUrl) window.localStorage.setItem("vixel_roblox_avatar", rp.imageUrl);
      } catch {
        // ignore
      }
      // Uložit přezdívku i k profilu (best effort)
      void fetch("/api/roblox/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      }).catch(() => {});
    } catch {
      setRobloxError("Nepodařilo se spojit se serverem.");
    } finally {
      setRobloxLoading(false);
    }
  }

  function disconnectRoblox() {
    setRobloxData(null);
    setRobloxImage(null);
    setRobloxInput("");
    setRobloxError(null);
    try {
      window.localStorage.removeItem("vixel_roblox_username");
      window.localStorage.removeItem("vixel_roblox_avatar");
    } catch {
      // ignore
    }
    void fetch("/api/roblox/avatar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "" }),
    }).catch(() => {});
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // i při chybě přesměrujeme domů
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="relative min-h-screen text-zinc-100">
      <AmbientBackground />

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/10 bg-[#080D1A]/70 px-4 backdrop-blur-xl sm:px-8">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-blue-400/40 hover:bg-blue-500/10 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Zpět do Studia
        </Link>
        <span className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/vixel-logo.svg" alt="Vixel" className="h-7 w-7" />
          <span className="text-sm font-extrabold tracking-tight text-white">Vixel</span>
        </span>
        <span className="hidden text-xs font-medium uppercase tracking-wider text-zinc-400 sm:inline">
          Profil
        </span>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
          {/* Levá karta uživatele */}
          <aside className="rounded-3xl border border-white/10 bg-[#070C18]/75 p-6 shadow-[0_30px_90px_-40px_rgba(0,0,0,0.9)] backdrop-blur-md">
            <div className="flex flex-col items-center text-center">
              <div className="relative">
                <span className="absolute -inset-2 rounded-[30px] bg-gradient-to-br from-blue-500/35 via-violet-500/25 to-teal-400/30 blur-xl" />
                {robloxImage || avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={(robloxImage || avatarUrl) as string}
                    alt={robloxData?.displayName ?? profile.full_name ?? "Avatar"}
                    className="relative h-24 w-24 rounded-3xl border-2 border-white/20 bg-gradient-to-br from-violet-600/40 to-blue-600/40 object-cover shadow-xl"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="relative flex h-24 w-24 items-center justify-center rounded-3xl border-2 border-white/20 bg-gradient-to-br from-blue-600 to-violet-600 text-3xl font-extrabold text-white shadow-xl">
                    {initial}
                  </span>
                )}
              </div>

              <h1 className="mt-4 max-w-full truncate text-xl font-extrabold text-white">
                {profile.full_name || "Hráč Vixel"}
              </h1>
              {robloxData && (
                <p className="mt-1 text-xs font-semibold text-blue-300">@{robloxData.username} · Roblox</p>
              )}
              {profile.email && <p className="mt-1 max-w-full truncate text-sm text-zinc-400">{profile.email}</p>}

              <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-200">
                <Sparkles className="h-3 w-3" />
                Tarif {planName}
              </span>
            </div>

            <div className="mt-6 rounded-2xl border border-white/[0.08] bg-black/25 p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <Coins className="h-3.5 w-3.5 text-amber-300" />
                  Kredity
                </span>
                <span className="text-[11px] text-zinc-500">1 prompt = 1 kredit</span>
              </div>
              <p className="mt-2 text-4xl font-extrabold tracking-tight text-white">
                {profile.credits}
              </p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-500 to-violet-500"
                  style={{ width: `${Math.min(100, Math.max(profile.credits * 5, 4))}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-200 transition-all hover:border-red-500/50 hover:bg-red-500/20 hover:text-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {signingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
              Odhlásit se
            </button>
          </aside>

          {/* Pravá část */}
          <div className="space-y-5">
            <div className="grid gap-5 md:grid-cols-2">
              {/* Stav kreditů */}
              <section className="rounded-3xl border border-white/10 bg-[#070C18]/75 p-6 backdrop-blur-md">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300">
                    <Coins className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-white">Stav kreditů</h2>
                    <p className="text-xs text-zinc-400">Aktuální zůstatek účtu</p>
                  </div>
                </div>

                <p className="mt-5 text-5xl font-extrabold tracking-tight text-white">
                  {profile.credits}
                  <span className="ml-2 text-sm font-medium text-zinc-400">kreditů</span>
                </p>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  Za každou úspěšně vygenerovanou stavbu se odečte 1 kredit. Nové účty dostávají
                  10 kreditů zdarma.
                </p>
                <Link
                  href="/dashboard"
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-4 py-2.5 text-sm font-bold text-white shadow-[0_0_24px_-8px_rgba(37,99,235,0.9)] transition-all hover:from-blue-500 hover:to-blue-400"
                >
                  <Sparkles className="h-4 w-4" />
                  Postavit něco nového
                </Link>
              </section>

              {/* Propojení účtu */}
              <section className="rounded-3xl border border-white/10 bg-[#070C18]/75 p-6 backdrop-blur-md">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-300">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-white">Propojení účtu</h2>
                    <p className="text-xs text-zinc-400">Google a volitelný Roblox profil</p>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-black/25 px-4 py-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px] font-bold text-zinc-900">
                        G
                      </span>
                      Google účet
                    </p>
                    <p className="mt-1 truncate text-xs text-zinc-400">{profile.email ?? "Přihlášeno"}</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
                    <Check className="h-3 w-3" />
                    Připojeno
                  </span>
                </div>

                <div className="mt-4 rounded-2xl border border-white/[0.08] bg-black/25 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                      <Gamepad2 className="h-4 w-4 text-zinc-300" />
                      Roblox přezdívka
                      <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-zinc-400">
                        volitelné
                      </span>
                    </p>
                    {robloxData && (
                      <button
                        type="button"
                        onClick={disconnectRoblox}
                        className="flex items-center gap-1 text-[11px] font-medium text-zinc-400 transition-colors hover:text-red-300"
                      >
                        <Unlink className="h-3 w-3" />
                        Odpojit
                      </button>
                    )}
                  </div>

                  {robloxData ? (
                    <div className="mt-4 flex flex-col items-center gap-3 sm:flex-row sm:items-end">
                      <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
                        {robloxData.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={robloxData.imageUrl}
                            alt={robloxData.displayName}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <Gamepad2 className="h-10 w-10 text-zinc-500" />
                        )}
                      </div>
                      <div className="min-w-0 text-center sm:text-left">
                        <p className="truncate text-sm font-bold text-white">{robloxData.displayName}</p>
                        <p className="truncate text-xs text-zinc-400">@{robloxData.username}</p>
                        <a
                          href={robloxData.profileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-300 hover:text-blue-200"
                        >
                          Otevřít profil na Robloxu
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleRobloxSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                        <input
                          value={robloxInput}
                          onChange={(e) => setRobloxInput(e.target.value)}
                          placeholder="Roblox přezdívka (např. Builderman)"
                          maxLength={20}
                          className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-zinc-500 focus:border-blue-400/60 focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={robloxLoading || !robloxInput.trim()}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-blue-500/30 bg-blue-500/15 px-4 py-2.5 text-sm font-semibold text-blue-100 transition-all hover:border-blue-400/60 hover:bg-blue-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {robloxLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gamepad2 className="h-4 w-4" />}
                        Zobrazit avatar
                      </button>
                    </form>
                  )}

                  {robloxLoading && !robloxData && (
                    <p className="mt-3 flex items-center gap-2 text-xs text-zinc-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Načítám 3D Roblox avatar…
                    </p>
                  )}
                  {robloxError && (
                    <p className="mt-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                      {robloxError}
                    </p>
                  )}
                  {!robloxData && !robloxLoading && !robloxError && (
                    <p className="mt-3 text-xs leading-relaxed text-zinc-500">
                      Zadej svou Roblox přezdívku. Vixel přes veřejné Roblox Thumbnails API načte tvůj
                      3D avatar. Údaj se ukládá jen do tohoto prohlížeče.
                    </p>
                  )}
                </div>
              </section>
            </div>

            {/* Přehled tarifů */}
            <section className="rounded-3xl border border-white/10 bg-[#070C18]/75 p-6 backdrop-blur-md">
              {payMessage && (
                <p
                  className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs ${
                    payMessage.ok
                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
                      : "border-amber-500/25 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  {payMessage.text}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-white">Přehled tarifů</h2>
                  <p className="mt-1 text-xs text-zinc-400">Aktuálně máš tarif {planName}.</p>
                </div>
                <Link
                  href="/#cenik"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300 transition-colors hover:text-blue-200"
                >
                  Zobrazit plný ceník
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>

              <div className="mt-5 grid gap-3 md:grid-cols-3">
                {PLANS.map((plan) => {
                  const isCurrent = plan.name.toLowerCase() === planName;
                  const Icon = plan.icon;
                  return (
                    <div
                      key={plan.name}
                      className={`rounded-2xl border p-4 ${
                        isCurrent
                          ? "border-blue-500/40 bg-blue-500/[0.10] shadow-[0_0_30px_-14px_rgba(37,99,235,0.8)]"
                          : "border-white/[0.08] bg-black/25"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                            isCurrent ? "bg-blue-500/25 text-blue-200" : "bg-white/[0.06] text-zinc-300"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        {isCurrent && (
                          <span className="rounded-full border border-blue-500/30 bg-blue-500/20 px-2 py-0.5 text-[10px] font-bold text-blue-100">
                            Tvůj tarif
                          </span>
                        )}
                      </div>
                      <p className="mt-3 text-sm font-bold text-white">{plan.name}</p>
                      <p className="mt-1 text-xs text-zinc-400">
                        <span className="text-base font-extrabold text-white">{plan.price}</span>{" "}
                        {plan.period}
                      </p>
                      <ul className="mt-3 space-y-1.5">
                        {plan.features.map((f) => (
                          <li key={f} className="flex items-center gap-1.5 text-[11px] text-zinc-300">
                            <Check className="h-3 w-3 shrink-0 text-blue-300" />
                            {f}
                          </li>
                        ))}
                      </ul>
                      {plan.planKey && !isCurrent && (
                        <button
                          type="button"
                          onClick={() => startCheckout(plan.planKey as string)}
                          disabled={checkoutPlan !== null}
                          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-3 py-2 text-xs font-bold text-white transition-all hover:from-blue-500 hover:to-violet-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {checkoutPlan === plan.planKey && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Přejít na {plan.name}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
