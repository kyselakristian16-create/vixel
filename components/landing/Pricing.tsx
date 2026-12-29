"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Crown, Rocket, Sparkles, X, Mail, Loader2 } from "lucide-react";
import GoogleButton from "@/components/GoogleButton";

type Plan = {
  name: string;
  price: string;
  period: string;
  description: string;
  features: string[];
  popular?: boolean;
  cta: "google" | "checkout";
  ctaLabel: string;
  icon: typeof Sparkles;
};

const plans: Plan[] = [
  {
    name: "Free",
    price: "0 Kč",
    period: "navždy",
    description: "Vyzkoušej Vixel bez jakéhokoliv závazku.",
    icon: Sparkles,
    cta: "google",
    ctaLabel: "Začít zdarma přes Google",
    features: [
      "10 kreditů zdarma",
      "1 kredit = 1 vygenerovaná stavba",
      "AI chat s historií a obrázky",
      "Párovací klíč pro Roblox Studio plugin",
      "Model, materiály, světla i Luau skripty",
      "Ctrl+Z pro každý příkaz",
    ],
  },
  {
    name: "Pro",
    price: "199 Kč",
    period: "/ měsíc",
    description: "Pro tvůrce, kteří staví každý den.",
    icon: Rocket,
    popular: true,
    cta: "checkout",
    ctaLabel: "Přejít na Pro",
    features: [
      "200 kreditů měsíčně",
      "Prioritní generování",
      "Větší stavby (až 220 akcí na příkaz)",
      "Historie příkazů a chyb bez limitu",
      "Přednostní podpora",
    ],
  },
  {
    name: "Studio",
    price: "499 Kč",
    period: "/ měsíc",
    description: "Pro studia a vývojářské týmy.",
    icon: Crown,
    cta: "checkout",
    ctaLabel: "Přejít na Studio",
    features: [
      "1 000 kreditů měsíčně",
      "Sdílený týmový prostor",
      "Prioritní fronta generování",
      "Individuální nastavení system promptu",
      "Podpora přednostně do 24 hodin",
    ],
  },
];

export default function Pricing() {
  const router = useRouter();
  const [openPlan, setOpenPlan] = useState<Plan | null>(null);
  const [checkoutPlan, setCheckoutPlan] = useState<string | null>(null);
  const [payMessage, setPayMessage] = useState<string | null>(null);

  async function startCheckout(plan: Plan) {
    if (checkoutPlan) return;
    setCheckoutPlan(plan.name);
    setPayMessage(null);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: plan.name.toLowerCase() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        router.push("/login?next=/#cenik");
        return;
      }
      if (!res.ok || !data.url) {
        setOpenPlan(plan);
        setPayMessage(data.error ?? "Platbu se nepodařilo spustit.");
        return;
      }
      window.location.href = data.url as string;
    } catch {
      setOpenPlan(plan);
      setPayMessage("Nepodařilo se spojit se serverem.");
    } finally {
      setCheckoutPlan(null);
    }
  }

  useEffect(() => {
    if (!openPlan) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenPlan(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPlan]);

  return (
    <section id="cenik" className="relative mx-auto max-w-6xl px-5 pb-24 lg:pb-32">
      <div className="pointer-events-none absolute left-1/2 top-10 h-[360px] w-[640px] -translate-x-1/2 rounded-full bg-blue-200/40 blur-[120px]" />

      <div className="relative mx-auto max-w-2xl text-center">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Ceník</p>
        <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-zinc-950 sm:text-4xl">
          Začni <span className="text-blue-600">zdarma</span>, povyš, až budeš chtít víc
        </h2>
        <p className="mt-4 text-zinc-600">
          Žádné skryté poplatky. Jeden kredit odpovídá jedné úspěšně vygenerované stavbě.
        </p>
      </div>

      <div className="relative mt-14 grid items-stretch gap-5 lg:grid-cols-3">
        {plans.map((plan) => (
          <div
            key={plan.name}
            className={`relative flex flex-col rounded-3xl p-7 transition-all duration-300 ${
              plan.popular
                ? "border border-blue-600/30 bg-zinc-900 text-white shadow-[0_30px_70px_-30px_rgba(37,99,235,0.65)] lg:-translate-y-3"
                : "border border-black/[0.06] bg-white text-zinc-900 shadow-[0_14px_40px_-30px_rgba(15,23,42,0.45)] hover:-translate-y-1"
            }`}
          >
            {plan.popular && (
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-blue-600 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-lg">
                Nejoblíbenější
              </span>
            )}

            <div className="flex items-center gap-3">
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                  plan.popular ? "bg-white/10" : "bg-blue-50"
                }`}
              >
                <plan.icon className={`h-5 w-5 ${plan.popular ? "text-blue-300" : "text-blue-600"}`} />
              </span>
              <h3 className="text-lg font-bold">{plan.name}</h3>
            </div>

            <div className="mt-6 flex items-baseline gap-1.5">
              <span className="text-4xl font-extrabold tracking-tight">{plan.price}</span>
              <span className={`text-sm ${plan.popular ? "text-zinc-400" : "text-zinc-500"}`}>
                {plan.period}
              </span>
            </div>
            <p className={`mt-2 text-sm ${plan.popular ? "text-zinc-400" : "text-zinc-600"}`}>
              {plan.description}
            </p>

            <ul className="mt-7 flex-1 space-y-3">
              {plan.features.map((f) => (
                <li
                  key={f}
                  className={`flex items-start gap-2.5 text-sm ${
                    plan.popular ? "text-zinc-200" : "text-zinc-700"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full ${
                      plan.popular ? "bg-blue-500/30 text-blue-200" : "bg-blue-50 text-blue-600"
                    }`}
                  >
                    <Check className="h-3 w-3" />
                  </span>
                  {f}
                </li>
              ))}
            </ul>

            <div className="mt-8">
              {plan.cta === "google" ? (
                <GoogleButton
                  label={plan.ctaLabel}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-black/10 bg-zinc-50 px-5 py-3 text-sm font-semibold text-zinc-900 transition-all hover:bg-zinc-100 active:scale-[0.98]"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => startCheckout(plan)}
                  disabled={checkoutPlan !== null}
                  className={
                    plan.popular
                      ? "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white transition-all hover:bg-blue-500 active:scale-[0.98] disabled:opacity-60"
                      : "inline-flex w-full items-center justify-center gap-2 rounded-xl border border-black/10 bg-zinc-50 px-5 py-3 text-sm font-semibold text-zinc-900 transition-all hover:bg-zinc-100 active:scale-[0.98] disabled:opacity-60"
                  }
                >
                  {checkoutPlan === plan.name && <Loader2 className="h-4 w-4 animate-spin" />}
                  {plan.ctaLabel}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {openPlan && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-4 backdrop-blur-sm"
          onClick={() => setOpenPlan(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pricing-modal-title"
        >
          <div
            className="relative w-full max-w-md animate-fade-up rounded-3xl border border-black/[0.06] bg-white p-7 text-zinc-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setOpenPlan(null)}
              aria-label="Zavřít"
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
            >
              <X className="h-4 w-4" />
            </button>

            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 ring-1 ring-blue-100">
              <openPlan.icon className="h-6 w-6 text-blue-600" />
            </span>

            <h3 id="pricing-modal-title" className="mt-5 text-xl font-extrabold">
              Tarif {openPlan.name} – platba není dostupná
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600">
              {payMessage ??
                "Platbu se nepodařilo spustit. Zkus to prosím znovu."}
            </p>

            <div className="mt-5 rounded-2xl border border-black/[0.06] bg-zinc-50 px-4 py-3.5 font-mono text-sm text-blue-700">
              hello@vixel.ai
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <a
                href={`mailto:hello@vixel.ai?subject=${encodeURIComponent(
                  `Vixel – zájem o tarif ${openPlan.name}`
                )}`}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 py-3 text-sm font-bold text-white transition-all hover:bg-zinc-800"
              >
                <Mail className="h-4 w-4" />
                Kontaktovat nás
              </a>
              <button
                type="button"
                onClick={() => setOpenPlan(null)}
                className="inline-flex flex-1 items-center justify-center rounded-xl border border-black/10 bg-white px-5 py-3 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
              >
                Zavřít
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
