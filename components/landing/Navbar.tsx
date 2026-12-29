import Link from "next/link";
import VixelLogo from "@/components/VixelLogo";

export default function Navbar() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-black/[0.05] bg-[#F4F5F8]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <VixelLogo className="h-9 w-9" textClassName="text-zinc-900 text-lg" />
        </Link>

        <nav className="hidden items-center gap-8 text-sm font-medium text-zinc-600 md:flex">
          <a href="#funkce" className="transition-colors hover:text-zinc-950">
            Funkce
          </a>
          <a href="#jak-to-funguje" className="transition-colors hover:text-zinc-950">
            Jak to funguje
          </a>
          <a href="#cenik" className="transition-colors hover:text-zinc-950">
            Ceník
          </a>
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="hidden rounded-xl px-4 py-2 text-sm font-semibold text-zinc-600 transition-colors hover:text-zinc-950 sm:inline-flex"
          >
            Přihlásit se
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_30px_-12px_rgba(15,23,42,0.7)] transition-all hover:bg-zinc-800 active:scale-95"
          >
            Otevřít Studio
          </Link>
        </div>
      </div>
    </header>
  );
}
