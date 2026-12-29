"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  Coins,
  Copy,
  Download,
  Eye,
  EyeOff,
  Hammer,
  ImagePlus,
  KeyRound,
  Loader2,
  Plug,
  Send,
  Sparkles,
  Terminal,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import type { ChatMessage, DashboardState, PluginCommand, RobloxAction } from "@/lib/types";
import AmbientBackground from "@/components/AmbientBackground";

const SUGGESTIONS = [
  "Postav detailní dub s lucernou na kmeni",
  "Postav středověkou vesnici se 3 domy a studnou",
  "Postav hororový dům se strašidelným lesem",
  "Vytvoř kašnu s Neon vodou a kamenným okolím",
  "Postav tržní stánek a přidej skript s rotujícími mincemi",
];

const STATUS_META: Record<PluginCommand["status"], { label: string; className: string }> = {
  pending: { label: "Čeká na plugin", className: "bg-amber-500/10 text-amber-300 border-amber-500/20" },
  delivered: { label: "Odesláno do Studia", className: "bg-blue-500/10 text-blue-300 border-blue-500/20" },
  done: { label: "Vykonáno", className: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20" },
  error: { label: "Chyba", className: "bg-red-500/10 text-red-300 border-red-500/20" },
};

const timeFmt = new Intl.DateTimeFormat("cs-CZ", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function formatTime(iso: string) {
  return timeFmt.format(new Date(iso));
}

/** Rozdělí uložený text zprávy na text a přiložené obrázky (data URL markery). */
function parseMessageContent(content: string): { text: string; images: string[] } {
  const images: string[] = [];
  const text = content
    .replace(/\[\[vixel-image:([^\]]+)\]\]/g, (_match, url: string) => {
      images.push(url);
      return "";
    })
    .trim();
  return { text, images };
}

async function fileToDataUrl(file: File): Promise<string> {
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Soubor se nepodařilo přečíst."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Obrázek se nepodařilo načíst."));
    image.src = raw;
  });

  const maxSide = 768;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return raw;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", 0.78);
}

/** Najde příkaz plugin_commands, který vznikl pro danou odpověď AI. */
function commandForReply(
  messages: ChatMessage[],
  index: number,
  commands: PluginCommand[]
): PluginCommand | null {
  let prompt: string | null = null;
  for (let i = index - 1; i >= 0; i--) {
    if (messages[i].role === "user") {
      prompt = parseMessageContent(messages[i].content).text;
      break;
    }
  }
  if (!prompt) return null;
  const candidates = commands.filter((c) => c.prompt === prompt);
  if (candidates.length === 0) return null;
  const at = new Date(messages[index].created_at).getTime();
  return candidates.reduce((best, c) =>
    Math.abs(new Date(c.created_at).getTime() - at) <
    Math.abs(new Date(best.created_at).getTime() - at)
      ? c
      : best
  );
}

const ACTION_LABELS: Record<string, string> = {
  execute_luau: "Luau stavba",
  search_and_insert_asset: "Creator Store model",
  insert_asset: "Katalogový model",
  create_script: "Skript",
  create_part: "Část",
  create_model: "Model",
  create_folder: "Složka",
  create_light: "Světlo",
  set_properties: "Úprava",
  delete_instance: "Smazání",
  message: "Zpráva",
};

/** Stavový štítek a sbalitelný detail u odpovědi AI. */
function ReplyMeta({ command }: { command: PluginCommand }) {
  const actions: RobloxAction[] = Array.isArray(command.actions) ? command.actions : [];
  const real = actions.filter((a) => a.action !== "message");
  if (real.length === 0) return null;

  const models = Array.from(
    new Set(
      real
        .filter((a) => a.action === "search_and_insert_asset" || a.action === "insert_asset")
        .map((a) => String(a.name ?? a.query ?? "Model"))
    )
  );

  const counts = new Map<string, number>();
  for (const a of real) {
    const label = ACTION_LABELS[a.action] ?? a.action;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  return (
    <div className="mt-2.5 space-y-2 border-t border-white/[0.08] pt-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
          <Hammer className="h-3 w-3" />
          Postaveno v Roblox Studiu
        </span>
        {models.map((name) => (
          <span
            key={name}
            className="inline-flex max-w-[220px] items-center gap-1 truncate rounded-full border border-violet-500/25 bg-violet-500/10 px-2.5 py-1 text-[10px] font-medium text-violet-200"
            title={name}
          >
            {name}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {Array.from(counts.entries()).map(([label, n]) => (
          <span
            key={label}
            className="rounded-md border border-white/[0.08] bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-zinc-300"
          >
            {n}× {label}
          </span>
        ))}
      </div>
      <details className="group/details">
        <summary className="flex cursor-pointer list-none items-center gap-1 text-[11px] font-medium text-violet-300/90 transition-colors hover:text-violet-200">
          <ChevronDown className="h-3 w-3 transition-transform group-open/details:rotate-180" />
          Zobrazit plán AI
        </summary>
        <ol className="mt-1.5 space-y-1 rounded-lg border border-white/[0.08] bg-black/25 px-2.5 py-2 font-mono text-[10.5px] text-zinc-400">
          {real.map((a, i) => (
            <li key={i} className="break-all">
              {i + 1}. {String(a.action)}
              {a.name ? ` · ${String(a.name)}` : ""}
              {a.query ? ` · „${String(a.query)}“` : ""}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

export default function Workspace() {
  const router = useRouter();
  const [state, setState] = useState<DashboardState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [attachedImages, setAttachedImages] = useState<string[]>([]);
  const [showPluginModal, setShowPluginModal] = useState(false);
  const [robloxAvatar, setRobloxAvatar] = useState<string | null>(null);

  const [clearing, setClearing] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState<"token" | "url" | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login?next=/dashboard");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setLoadError(data.error ?? "Nepodařilo se načíst data.");
        return;
      }
      setLoadError(null);
      setState(data as DashboardState);
    } catch {
      // Dočasný výpadek sítě – zkusí se znovu při dalším pollu.
    }
  }, [router]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 2500);
    return () => clearInterval(id);
  }, [refresh]);

  const messages = state?.messages ?? [];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, pendingPrompt]);

  // Roblox avatar v horním rohu: nejdřív okamžitě z cache, pak čerstvý z API
  useEffect(() => {
    let username = "";
    try {
      username = window.localStorage.getItem("vixel_roblox_username") ?? "";
      const cached = window.localStorage.getItem("vixel_roblox_avatar");
      if (cached) setRobloxAvatar(cached);
    } catch {
      // ignore
    }
    if (!username) return;
    let cancelled = false;
    fetch(`/api/roblox/avatar?username=${encodeURIComponent(username)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { imageUrl?: string | null } | null) => {
        if (cancelled || !data?.imageUrl) return;
        setRobloxAvatar(data.imageUrl);
        try {
          window.localStorage.setItem("vixel_roblox_avatar", data.imageUrl);
        } catch {
          // ignore
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Předvyplnění promptu z landing page
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("vixel_pending_prompt");
      if (saved) {
        window.localStorage.removeItem("vixel_pending_prompt");
        setInput(saved);
        setTimeout(() => inputRef.current?.focus(), 150);
      }
    } catch {
      // localStorage nemusí být dostupné
    }
  }, []);

  const addFiles = useCallback(async (fileList: File[]) => {
    const valid = fileList.filter(
      (f) =>
        ["image/png", "image/jpeg", "image/jpg", "image/webp"].includes(f.type) ||
        /\.(png|jpe?g|webp)$/i.test(f.name)
    );
    if (valid.length === 0) {
      setChatError("Podporované jsou jen obrázky PNG, JPG a WebP.");
      return;
    }
    setChatError(null);
    try {
      const urls = await Promise.all(
        valid.map(async (file) => {
          if (file.size > 8_000_000) {
            throw new Error("Obrázek je moc velký (maximum je 8 MB).");
          }
          return fileToDataUrl(file);
        })
      );
      setAttachedImages((prev) => [...prev, ...urls].slice(0, 3));
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Obrázek se nepodařilo načíst.");
    }
  }, []);

  // Globální Ctrl+V pro vložení obrázku
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length === 0) return;
      e.preventDefault();
      void addFiles(files);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  function removeImage(index: number) {
    setAttachedImages((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSend(textOverride?: string) {
    const prompt = (textOverride ?? input).trim();
    const images = textOverride ? [] : attachedImages;
    if ((!prompt && images.length === 0) || sending) return;

    setChatError(null);

    if (state && state.profile.credits < 1) {
      setChatError("Došly ti kredity. Pro pokračování si aktivuj tarif Pro.");
      return;
    }

    setSending(true);
    setPendingPrompt(prompt || "Postav to podle přiloženého obrázku.");
    setPendingImages(images);
    if (!textOverride) {
      setInput("");
      setAttachedImages([]);
    }

    try {
      const payload = images.length > 0 ? { prompt, images } : { prompt };
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const text = await res.text();
      let data: { error?: string; message?: string; credits?: number } = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        setChatError(
          data.error ?? `Generování selhalo (HTTP ${res.status}). Zkus to prosím znovu.`
        );
      }
      await refresh();
    } catch {
      setChatError("Nepodařilo se spojit se serverem. Zkontroluj připojení.");
    } finally {
      setSending(false);
      setPendingPrompt(null);
      setPendingImages([]);
      inputRef.current?.focus();
    }
  }

  async function handleClearChat() {
    if (clearing || sending) return;
    setClearing(true);
    setChatError(null);
    try {
      const res = await fetch("/api/chat/clear", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setChatError(data.error ?? "Chat se nepodařilo vyčistit.");
      await refresh();
    } catch {
      setChatError("Nepodařilo se spojit se serverem.");
    } finally {
      setClearing(false);
    }
  }

  async function handleCopy(value: string, kind: "token" | "url") {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      setTimeout(() => setCopied((prev) => (prev === kind ? null : prev)), 1800);
    } catch {
      setChatError("Kopírování se nepovedlo. Klíč označ ručně.");
    }
  }

  const apiBase = typeof window !== "undefined" ? window.location.origin : "";
  const connected = state?.connected ?? false;
  const token = state?.profile.api_token ?? "";
  const maskedToken = token ? `${token.slice(0, 7)}${"•".repeat(Math.max(token.length - 11, 8))}${token.slice(-4)}` : "";
  const avatarUrl = robloxAvatar ?? state?.profile.avatar_url ?? null;
  const initial = (state?.profile.full_name || state?.profile.email || "U").charAt(0).toUpperCase();

  const logEntries = useMemo(() => {
    if (!state) return [];
    const commands = state.commands.map((c) => ({
      kind: "command" as const,
      id: `c-${c.id}`,
      at: c.created_at,
      command: c,
    }));
    const errors = state.errors.map((e) => ({
      kind: "error" as const,
      id: `e-${e.id}`,
      at: e.created_at,
      error: e,
    }));
    return [...commands, ...errors].sort(
      (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()
    );
  }, [state]);

  const showEmpty = Boolean(state) && messages.length === 0 && !pendingPrompt;

  const composer = (
    <div className="relative w-full text-left">
      <div className="relative rounded-2xl border border-white/10 bg-[#0A1120]/90 p-2.5 shadow-[0_28px_80px_-30px_rgba(0,0,0,0.95)] backdrop-blur-xl transition-colors focus-within:border-blue-500/50 sm:p-3">
        {attachedImages.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachedImages.map((url, i) => (
              <div key={i} className="relative h-16 w-16 overflow-hidden rounded-xl border border-white/15">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`Příloha ${i + 1}`} className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => removeImage(i)}
                  aria-label="Odebrat obrázek"
                  className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-red-500"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
            if (files.length > 0) {
              e.preventDefault();
              void addFiles(files);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          rows={2}
          maxLength={2000}
          placeholder="ask Vixel… (Postav hororový dům, hrad, obby…)"
          className="max-h-40 min-h-[52px] w-full resize-none bg-transparent px-2 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          disabled={sending}
        />

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length > 0) void addFiles(files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Přidat obrázek (Ctrl+V)"
              aria-label="Přidat obrázek"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-300 transition-all hover:border-blue-400/50 hover:bg-blue-500/10 hover:text-white"
            >
              <ImagePlus className="h-4 w-4" />
            </button>
            <span
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-zinc-300"
              title="Kredity"
            >
              <Coins className="h-3.5 w-3.5 text-amber-300" />
              {state ? state.profile.credits : "–"} kreditů
            </span>
            <span className="hidden text-[11px] text-zinc-500 lg:inline">Ctrl+V vloží obrázek</span>
          </div>
          <button
            type="button"
            onClick={() => handleSend()}
            disabled={sending || (!input.trim() && attachedImages.length === 0)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_28px_-6px_rgba(37,99,235,0.9)] transition-all hover:from-blue-500 hover:to-blue-400 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Postavit
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {chatError && (
        <div className="mt-2 flex items-start gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{chatError}</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="relative flex min-h-screen flex-col text-zinc-100 lg:h-screen lg:overflow-hidden">
      {/* Herní 3D pozadí (voxelové krychle, zlaté mince, logo) + tmavé sklo */}
      <AmbientBackground />

      {/* Horní lišta */}
      <header className="relative z-20 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#080D1A]/70 px-3 py-2 backdrop-blur-xl sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/vixel-logo.svg" alt="Vixel" className="h-8 w-8" />
          <span className="text-[15px] font-extrabold tracking-tight text-white">Vixel</span>
          <span className="ml-1 hidden rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-400 sm:inline">
            Studio
          </span>
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <span
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
              connected
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                : "border-red-500/25 bg-red-500/10 text-red-300"
            }`}
            title={connected ? "Roblox Studio je připojené" : "Roblox Studio není připojené"}
          >
            <span className="relative flex h-2 w-2">
              {connected && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              )}
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  connected ? "bg-emerald-400" : "bg-red-500"
                }`}
              />
            </span>
            {connected ? "Connected" : "Offline"}
          </span>

          <button
            type="button"
            onClick={() => setShowPluginModal(true)}
            className="flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1.5 text-xs font-semibold text-blue-200 transition-all hover:border-blue-400/60 hover:bg-blue-500/20 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Získat plugin</span>
          </button>

          <button
            type="button"
            onClick={handleClearChat}
            disabled={clearing || sending || messages.length === 0}
            title="Nový chat – vyčistit historii"
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-all hover:border-violet-500/35 hover:bg-violet-500/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {clearing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">Nový chat</span>
          </button>

          <Link
            href="/profile"
            title="Můj profil"
            className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-white/10 text-xs font-bold text-white ring-blue-500/0 transition-all hover:border-blue-400/60 hover:ring-2 hover:ring-blue-500/40"
          >
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="Profil" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              initial
            )}
          </Link>
        </div>
      </header>

      {loadError && (
        <div className="mx-4 mt-3 flex items-center gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-2.5 text-sm text-red-200 sm:mx-6">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {loadError}
        </div>
      )}

      {/* Pracovní plocha */}
      <main className="relative z-10 min-h-0 flex-1 p-3 sm:p-5">
        <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[1.15fr_0.85fr]">
          {/* AI Chat */}
          <section className="flex min-h-[560px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#070C18]/55 shadow-[0_30px_90px_-40px_rgba(0,0,0,0.9)] backdrop-blur-md lg:min-h-0">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/vixel-logo.svg" alt="Vixel" className="h-6 w-6" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-white">Vixel AI</h2>
                  <p className="text-[11px] text-zinc-400">Staví přímo v Roblox Studiu · 1 prompt = 1 kredit</p>
                </div>
              </div>
              <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-medium text-zinc-300 sm:flex">
                <Sparkles className="h-3 w-3 text-blue-300" />
                Vision podpora fotek
              </span>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-5">
              {!state && !loadError && (
                <div className="flex h-full items-center justify-center text-sm text-zinc-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Načítám pracovní plochu…
                </div>
              )}

              {showEmpty && (
                <div className="flex h-full flex-col items-center justify-center py-4 text-center">
                  <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.07] shadow-[0_0_50px_-10px_rgba(59,130,246,0.7)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/vixel-logo.svg" alt="Vixel" className="h-11 w-11" />
                  </span>
                  <h3 className="mt-5 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                    Co dnes postavíme?
                  </h3>
                  <p className="mt-2 max-w-md text-sm leading-relaxed text-zinc-400">
                    Popiš stavbu, model nebo skript. Můžeš přiložit i fotku nebo nákres a Vixel
                    postaví podle ní. Plugin pak stavbu vykoná v tvém Roblox Studiu.
                  </p>

                  <div className="mt-8 flex w-full max-w-2xl justify-center">{composer}</div>

                  <div className="mt-5 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
                    {SUGGESTIONS.slice(0, 4).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => handleSend(s)}
                        className="group flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.04] px-4 py-2.5 text-left text-xs text-zinc-300 backdrop-blur transition-all hover:border-blue-400/40 hover:bg-blue-500/[0.10] hover:text-white sm:text-sm"
                      >
                        <span>{s}</span>
                        <Send className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition-colors group-hover:text-blue-300" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!showEmpty &&
                messages.map((m, index) => {
                  const parsed = parseMessageContent(m.content);
                  if (m.role === "user") {
                    return (
                      <div key={m.id} className="mb-4 flex items-start justify-end gap-2.5">
                        <div className="max-w-[82%] rounded-2xl rounded-br-md bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2.5 text-sm text-white shadow-lg">
                          {parsed.images.length > 0 && (
                            <div
                              className={`grid gap-2 ${
                                parsed.images.length > 1 ? "grid-cols-2" : ""
                              } ${parsed.text ? "mb-2" : ""}`}
                            >
                              {parsed.images.map((url, i) => (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  key={i}
                                  src={url}
                                  alt="Příloha"
                                  className="max-h-44 w-full rounded-xl border border-white/15 object-cover"
                                />
                              ))}
                            </div>
                          )}
                          {parsed.text && <p className="whitespace-pre-wrap">{parsed.text}</p>}
                          <p className="mt-1 text-right text-[10px] text-white/60">
                            {formatTime(m.created_at)}
                          </p>
                        </div>
                        {avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={avatarUrl}
                            alt="Ty"
                            className="mt-0.5 h-8 w-8 shrink-0 rounded-lg border border-white/15 object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-xs font-bold text-white">
                            {initial}
                          </span>
                        )}
                      </div>
                    );
                  }
                  return (
                    <div key={m.id} className="mb-4 flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src="/vixel-logo.svg" alt="Vixel" className="h-6 w-6" />
                      </span>
                      <div className="max-w-[82%] rounded-2xl rounded-tl-md border border-white/[0.08] bg-white/[0.07] px-4 py-2.5 text-sm text-zinc-100 backdrop-blur-md">
                        <p className="whitespace-pre-wrap">{parsed.text}</p>
                        {state &&
                          (() => {
                            const cmd = commandForReply(messages, index, state.commands);
                            return cmd ? <ReplyMeta command={cmd} /> : null;
                          })()}
                        <p className="mt-1 text-[10px] text-zinc-500">{formatTime(m.created_at)}</p>
                      </div>
                    </div>
                  );
                })}

              {pendingPrompt && (
                <>
                  <div className="mb-4 flex items-start justify-end gap-2.5">
                    <div className="max-w-[82%] rounded-2xl rounded-br-md bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2.5 text-sm text-white opacity-90 shadow-lg">
                      {pendingImages.length > 0 && (
                        <div
                          className={`grid gap-2 ${
                            pendingImages.length > 1 ? "grid-cols-2" : ""
                          } mb-2`}
                        >
                          {pendingImages.map((url, i) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              key={i}
                              src={url}
                              alt="Příloha"
                              className="max-h-44 w-full rounded-xl border border-white/15 object-cover"
                            />
                          ))}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap">{pendingPrompt}</p>
                    </div>
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarUrl}
                        alt="Ty"
                        className="mt-0.5 h-8 w-8 shrink-0 rounded-lg border border-white/15 object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-xs font-bold text-white">
                        {initial}
                      </span>
                    )}
                  </div>
                  <div className="mb-4 flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/vixel-logo.svg" alt="Vixel" className="h-6 w-6" />
                    </span>
                    <div className="flex items-center gap-2.5 rounded-2xl rounded-tl-md border border-white/[0.08] bg-white/[0.07] px-4 py-3 text-sm text-zinc-200 backdrop-blur-md">
                      <Sparkles className="h-4 w-4 animate-pulse text-blue-300" />
                      <span>
                        Vixel přemýšlí a staví
                        <span className="ml-0.5 inline-flex items-center gap-1 align-middle">
                          <span className="typing-dot" style={{ animationDelay: "0ms" }} />
                          <span className="typing-dot" style={{ animationDelay: "160ms" }} />
                          <span className="typing-dot" style={{ animationDelay: "320ms" }} />
                        </span>
                      </span>
                    </div>
                  </div>
                </>
              )}

              {!showEmpty && <div ref={chatEndRef} />}
            </div>

            {!showEmpty && (
              <div className="border-t border-white/[0.08] bg-[#070C18]/40 p-3 backdrop-blur-md sm:p-4">
                {composer}
              </div>
            )}
          </section>

          {/* Pravý sloupec: stav + klíč + log */}
          <div className="flex min-h-0 flex-col gap-4 overflow-y-auto lg:pr-0.5">
            <section className="shrink-0 rounded-2xl border border-white/10 bg-[#070C18]/70 p-5 backdrop-blur-md">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="relative flex h-2.5 w-2.5">
                    {connected && (
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                    )}
                    <span
                      className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                        connected ? "bg-emerald-400" : "bg-red-500"
                      }`}
                    />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-white">
                      {connected ? "Roblox Studio připojeno" : "Roblox Studio odpojeno"}
                    </h2>
                    <p className="text-xs text-zinc-400">
                      {connected && state?.profile.plugin_last_seen
                        ? `Poslední kontakt ${formatTime(state.profile.plugin_last_seen)}`
                        : "Vlož klíč do pluginu a klikni na Připojit"}
                    </p>
                  </div>
                </div>
                <span
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    connected
                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                      : "border-red-500/25 bg-red-500/10 text-red-300"
                  }`}
                >
                  {connected ? <Plug className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                  {connected ? "Connected" : "Offline"}
                </span>
              </div>

              <div className="mt-4 rounded-xl border border-white/[0.08] bg-black/30 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <KeyRound className="h-3.5 w-3.5" />
                    Párovací klíč
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      aria-label={showKey ? "Skrýt klíč" : "Zobrazit klíč"}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white"
                    >
                      {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => token && handleCopy(token, "token")}
                      aria-label="Zkopírovat klíč"
                      className="flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white"
                    >
                      {copied === "token" ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Zkopírováno
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Kopírovat
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <p className="mt-2 break-all font-mono text-[13px] tracking-wide text-blue-200">
                  {token ? (showKey ? token : maskedToken) : "Načítám…"}
                </p>
              </div>

              <ol className="mt-4 space-y-1.5 text-xs leading-relaxed text-zinc-400">
                <li>
                  <span className="mr-1.5 font-semibold text-zinc-200">1.</span>
                  Klikni nahoře na <span className="text-zinc-200">Získat plugin</span> a stáhni{" "}
                  <code className="rounded bg-white/[0.07] px-1 py-0.5 font-mono text-[10px] text-zinc-200">
                    VixelPlugin.lua
                  </code>
                  .
                </li>
                <li>
                  <span className="mr-1.5 font-semibold text-zinc-200">2.</span>
                  V Roblox Studiu otevři <span className="text-zinc-200">Plugins → Plugins Folder</span> a
                  vlož soubor tam. Potom Studio restartuj.
                </li>
                <li>
                  <span className="mr-1.5 font-semibold text-zinc-200">3.</span>
                  Otevři plugin Vixel, vlož klíč a adresu API:{" "}
                  <button
                    type="button"
                    onClick={() => apiBase && handleCopy(apiBase, "url")}
                    className="inline-flex items-center gap-1 rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 transition-colors hover:bg-white/[0.12]"
                    title="Kopírovat adresu API"
                  >
                    {apiBase || "http://localhost:3000"}
                    {copied === "url" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                </li>
              </ol>
            </section>

            {/* Živý log */}
            <section className="flex min-h-[280px] flex-1 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#070C18]/70 backdrop-blur-md">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-zinc-400" />
                  <h2 className="text-sm font-bold text-white">Živý log příkazů</h2>
                </div>
                <span className="font-mono text-[11px] text-zinc-400">
                  {state ? `${state.commands.length} příkazů · ${state.errors.length} chyb` : "…"}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto px-3 py-3 sm:px-4">
                {logEntries.length === 0 && (
                  <div className="flex h-full min-h-[160px] flex-col items-center justify-center text-center">
                    <Terminal className="h-6 w-6 text-zinc-600" />
                    <p className="mt-2 text-sm text-zinc-400">Zatím tu nic není.</p>
                    <p className="mt-1 max-w-xs text-xs text-zinc-500">
                      Pošli první prompt vlevo. Tady uvidíš, kdy plugin příkaz převezme, vykoná ho nebo
                      nahlásí chybu.
                    </p>
                  </div>
                )}

                <ul className="space-y-2">
                  {logEntries.map((entry) =>
                    entry.kind === "command" ? (
                      <li
                        key={entry.id}
                        className="rounded-xl border border-white/[0.08] bg-black/25 px-3.5 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-zinc-500">
                            #{entry.command.id} · {formatTime(entry.command.created_at)}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                              STATUS_META[entry.command.status].className
                            }`}
                          >
                            {STATUS_META[entry.command.status].label}
                          </span>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-sm text-zinc-100">
                          {entry.command.prompt ?? "Bez popisu"}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {Array.isArray(entry.command.actions) && (
                            <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                              {entry.command.actions.length} akcí
                            </span>
                          )}
                          {entry.command.delivered_at && (
                            <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                              doručeno {formatTime(entry.command.delivered_at)}
                            </span>
                          )}
                        </div>
                      </li>
                    ) : (
                      <li
                        key={entry.id}
                        className="rounded-xl border border-red-500/20 bg-red-500/[0.07] px-3.5 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-mono text-[11px] text-red-300">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {entry.error.command_id ? `Chyba příkazu #${entry.error.command_id}` : "Chyba z Outputu"}
                          </span>
                          <span className="font-mono text-[11px] text-zinc-500">
                            {formatTime(entry.error.created_at)}
                          </span>
                        </div>
                        <p className="mt-1.5 break-words text-sm text-red-200">{entry.error.message}</p>
                        {entry.error.context && (
                          <p className="mt-1 break-words font-mono text-[11px] text-zinc-400">
                            {entry.error.context}
                          </p>
                        )}
                      </li>
                    )
                  )}
                </ul>
              </div>
            </section>
          </div>
        </div>
      </main>

      {/* Modal: Získat plugin */}
      {showPluginModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setShowPluginModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="plugin-modal-title"
        >
          <div
            className="relative w-full max-w-lg animate-fade-up rounded-3xl border border-white/10 bg-[#0B1223]/95 p-6 text-zinc-100 shadow-2xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowPluginModal(false)}
              aria-label="Zavřít"
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/vixel-logo.svg" alt="Vixel" className="h-11 w-11" />
              <div>
                <h3 id="plugin-modal-title" className="text-lg font-extrabold text-white">
                  Získat plugin
                </h3>
                <p className="text-xs text-zinc-400">VixelPlugin.lua pro Roblox Studio</p>
              </div>
            </div>

            <ol className="mt-5 space-y-2.5 text-sm text-zinc-300">
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-500/20 text-[11px] font-bold text-blue-200">
                  1
                </span>
                Klikni na tlačítko níže a stáhni soubor <span className="text-white">VixelPlugin.lua</span>.
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-500/20 text-[11px] font-bold text-blue-200">
                  2
                </span>
                V Roblox Studiu otevři <span className="text-white">Plugins → Plugins Folder</span> a vlož
                stažený soubor do této složky.
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-500/20 text-[11px] font-bold text-blue-200">
                  3
                </span>
                Restartuj Roblox Studio, otevři plugin Vixel a vlož svůj párovací klíč.
              </li>
            </ol>

            <div className="mt-5 rounded-2xl border border-white/10 bg-black/30 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Adresa API pro plugin
              </p>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <code className="truncate font-mono text-xs text-blue-300">
                  {apiBase || "http://localhost:3000"}
                </code>
                <button
                  type="button"
                  onClick={() => apiBase && handleCopy(apiBase, "url")}
                  className="flex shrink-0 items-center gap-1 rounded-lg bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-white/[0.12]"
                >
                  {copied === "url" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Zkopírováno
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Kopírovat
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <a
                href="/api/plugin/download"
                download="VixelPlugin.lua"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-3 text-sm font-bold text-white shadow-[0_0_28px_-6px_rgba(37,99,235,0.9)] transition-all hover:from-blue-500 hover:to-blue-400 active:scale-[0.98]"
              >
                <Download className="h-4 w-4" />
                Stáhnout VixelPlugin.lua
              </a>
              <button
                type="button"
                onClick={() => setShowPluginModal(false)}
                className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] px-5 py-3 text-sm font-semibold text-zinc-200 transition-colors hover:bg-white/[0.08]"
              >
                Zavřít
              </button>
            </div>

            <p className="mt-4 text-center text-[11px] text-zinc-500">
              Po restartu Studia najdeš tlačítko Vixel v horní liště Studia.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
