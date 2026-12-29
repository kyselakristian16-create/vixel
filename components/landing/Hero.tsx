"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Image as ImageIcon, Sparkles } from "lucide-react";
import GameIllustrations from "@/components/landing/GameIllustrations";

const CATEGORIES: { label: string; prompt: string; emoji: string }[] = [
  { label: "Obby", prompt: "Postav barevný parkour obby s překážkami a cílem", emoji: "🏃" },
  { label: "Tycoon", prompt: "Postav tycoon základnu s droppery a vylepšeními", emoji: "🏭" },
  { label: "Simulator", prompt: "Postav simulator svět s mincemi a obchodem", emoji: "💎" },
  { label: "RPG", prompt: "Postav středověkou RPG vesnici s hradem a obchody", emoji: "⚔️" },
  { label: "Horror", prompt: "Postav hororový dům s labyrintem a strašidelným lesem", emoji: "👻" },
];

export default function Hero() {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [active, setActive] = useState<string | null>(null);

  function start(text: string) {
    const value = text.trim();
    if (!value) return;
    try {
      window.localStorage.setItem("vixel_pending_prompt", value);
    } catch {
      // localStorage nemusí být dostupné
    }
    router.push("/dashboard");
  }

  return (
    <section className="relative overflow-hidden pb-20 pt-28 sm:pt-36">
      {/* jemné světlé záře */}
      <div className="pointer-events-none absolute left-1/2 top-[-180px] h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-blue-200/50 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-[-160px] left-[8%] h-[360px] w-[360px] rounded-full bg-violet-200/40 blur-[110px]" />
      <div className="pointer-events-none absolute right-[6%] top-[30%] h-[320px] w-[320px] rounded-full bg-teal-200/40 blur-[110px]" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.5]"
        style={{
          backgroundImage:
            "radial-gradient(rgba(15,23,42,0.10) 1px, transparent 1px)",
          backgroundSize: "26px 26px",
          maskImage: "radial-gradient(ellipse 65% 55% at 50% 35%, black 20%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse 65% 55% at 50% 35%, black 20%, transparent 75%)",
        }}
      />

      <GameIllustrations />

      <div className="relative mx-auto max-w-4xl px-5 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-blue-600/15 bg-white/70 px-3.5 py-1.5 text-xs font-semibold text-blue-700 shadow-sm backdrop-blur">
          <Sparkles className="h-3.5 w-3.5 text-blue-600" />
          AI stavitel pro Roblox Studio
        </div>

        <h1 className="mt-6 text-4xl font-extrabold leading-[1.05] tracking-tight text-zinc-950 sm:text-6xl">
          Nápad na jednu větu.
          <br />
          <span className="text-blue-600">Vixel</span> ho postaví ve Studiu.
        </h1>

        <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-zinc-600 sm:text-lg">
          Napiš, co chceš vytvořit. AI vygeneruje hotové stavby, modely z Creator Storu,
          světla i Luau skripty a plugin je postaví přímo v Roblox Studiu.
        </p>

        {/* Prompt box */}
        <div className="relative mx-auto mt-10 max-w-2xl">
          <div className="absolute -inset-2 rounded-[34px] bg-gradient-to-r from-blue-500/20 via-violet-500/15 to-teal-400/20 blur-2xl" />
          <div className="relative rounded-[28px] border border-black/[0.06] bg-white p-3 text-left shadow-[0_30px_80px_-30px_rgba(15,23,42,0.45)] sm:p-4">
            <div className="flex items-start gap-3">
              <span className="mt-2 hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 sm:flex">
                <ImageIcon className="h-4.5 w-4.5 h-[18px] w-[18px]" />
              </span>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    start(prompt);
                  }
                }}
                rows={2}
                maxLength={2000}
                placeholder="Postav mi hororový dům se strašidelným lesem…"
                className="min-h-[64px] flex-1 resize-none bg-transparent px-1 py-2 text-base text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
              />
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              {CATEGORIES.map((c) => {
                const isActive = active === c.label;
                return (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() => {
                      setActive(c.label);
                      setPrompt(c.prompt);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                      isActive
                        ? "border-blue-600 bg-blue-50 text-blue-700"
                        : "border-black/[0.07] bg-zinc-50 text-zinc-600 hover:border-blue-300 hover:text-blue-700"
                    }`}
                  >
                    <span aria-hidden="true">{c.emoji}</span>
                    {c.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-col items-stretch justify-between gap-3 border-t border-black/[0.05] pt-3 sm:flex-row sm:items-center">
              <p className="text-xs text-zinc-500">
                10 kreditů zdarma · stačí Google účet · Ctrl+Z v každém kroku
              </p>
              <button
                type="button"
                onClick={() => start(prompt)}
                disabled={!prompt.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-zinc-900 px-6 py-3 text-sm font-bold text-white shadow-[0_14px_34px_-14px_rgba(15,23,42,0.8)] transition-all hover:bg-zinc-800 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Postavit
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <dl className="mx-auto mt-12 grid max-w-2xl grid-cols-3 gap-3 sm:gap-5">
          {[
            ["10 kreditů", "zdarma po přihlášení"],
            ["Creator Store", "modely na jedno kliknutí"],
            ["1 prompt", "= 1 krok v historii"],
          ].map(([value, label]) => (
            <div
              key={value}
              className="rounded-2xl border border-black/[0.05] bg-white/70 px-3 py-3.5 shadow-sm backdrop-blur sm:px-4"
            >
              <dt className="text-sm font-extrabold text-zinc-900 sm:text-base">{value}</dt>
              <dd className="mt-0.5 text-[11px] text-zinc-500 sm:text-xs">{label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
