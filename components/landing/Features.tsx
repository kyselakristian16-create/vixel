import {
  Boxes,
  Cable,
  FileCode2,
  MessageSquareText,
  Palette,
  Undo2,
  LogIn,
  KeyRound,
  Wand2,
} from "lucide-react";

const features = [
  {
    icon: MessageSquareText,
    title: "Popis na jednu větu",
    text: "Napíšeš, co chceš. AI to přeloží do modelů, částí, materiálů a světel – bez jediného řádku kódu.",
    accent: "bg-blue-50 text-blue-600",
  },
  {
    icon: Boxes,
    title: "Hotové modely z Creator Storu",
    text: "Domy, auta, stromy i hrady Vixel najde v Creator Storu a vloží je rovnou do tvého place.",
    accent: "bg-emerald-50 text-emerald-600",
  },
  {
    icon: Palette,
    title: "Materiály, barvy, světlo",
    text: "Wood, Grass, Neon, Slate a další. Každá část má vlastní barvu, materiál a světlo přes PointLight.",
    accent: "bg-amber-50 text-amber-600",
  },
  {
    icon: Cable,
    title: "Živé napojení na Studio",
    text: "Vlož párovací klíč do pluginu a připoj se. Plugin se ptá na příkazy každé 2 sekundy.",
    accent: "bg-sky-50 text-sky-600",
  },
  {
    icon: FileCode2,
    title: "Luau skripty na míru",
    text: "AI umí napsat čistý Luau kód – rotující mince, nákupní systém, teleporty i celé herní menu.",
    accent: "bg-violet-50 text-violet-600",
  },
  {
    icon: Undo2,
    title: "Ctrl+Z a auto-opravy",
    text: "Každý příkaz je jeden krok v ChangeHistoryService. Plugin sleduje Output a chyby pošle na dashboard.",
    accent: "bg-rose-50 text-rose-600",
  },
];

const steps = [
  {
    icon: LogIn,
    title: "Přihlas se přes Google",
    text: "Nový účet dostane automaticky 10 kreditů zdarma a vlastní párovací klíč.",
  },
  {
    icon: KeyRound,
    title: "Vlož klíč do pluginu",
    text: "Nainstaluj VixelPlugin do Roblox Studia, vlož klíč a klikni na Připojit.",
  },
  {
    icon: Wand2,
    title: "Piš prompty a stavěj",
    text: "Každý prompt = 1 kredit. Plugin stavbu vykoná přímo v otevřeném place.",
  },
];

export default function Features() {
  return (
    <>
      <section id="funkce" className="relative mx-auto max-w-6xl px-5 py-20 lg:py-28">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Funkce</p>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-zinc-950 sm:text-4xl">
            Všechno, co potřebuješ k <span className="text-blue-600">dokonalé stavbě</span>
          </h2>
          <p className="mt-4 text-zinc-600">
            Vixel není generátor náhodných kvádrů. Je to plnohodnotný AI stavitel, který rozumí
            organickým i architektonickým modelům.
          </p>
        </div>

        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div
              key={f.title}
              className="group relative overflow-hidden rounded-3xl border border-black/[0.06] bg-white p-6 shadow-[0_14px_40px_-30px_rgba(15,23,42,0.45)] transition-all duration-300 hover:-translate-y-1.5 hover:shadow-[0_24px_60px_-28px_rgba(37,99,235,0.45)]"
            >
              <div className={`mb-5 flex h-11 w-11 items-center justify-center rounded-2xl ${f.accent}`}>
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-zinc-950">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">{f.text}</p>
              <div className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-blue-500/[0.07] blur-3xl transition-all duration-500 group-hover:bg-blue-500/20" />
            </div>
          ))}
        </div>
      </section>

      <section id="jak-to-funguje" className="relative mx-auto max-w-6xl px-5 pb-20 lg:pb-28">
        <div className="relative overflow-hidden rounded-3xl border border-black/[0.06] bg-white px-6 py-10 shadow-[0_24px_70px_-45px_rgba(15,23,42,0.5)] sm:px-10 sm:py-12">
          <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-blue-200/50 blur-[100px]" />
          <div className="pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-teal-200/50 blur-[100px]" />

          <div className="relative">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Jak to funguje</p>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
              Od nápadu k hotové stavbě ve třech krocích
            </h2>

            <div className="mt-10 grid gap-8 md:grid-cols-3">
              {steps.map((s, i) => (
                <div key={s.title} className="relative">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 ring-1 ring-blue-100">
                      <s.icon className="h-5 w-5 text-blue-600" />
                    </span>
                    <span className="font-mono text-xs font-semibold text-zinc-400">0{i + 1}</span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-zinc-950">{s.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
