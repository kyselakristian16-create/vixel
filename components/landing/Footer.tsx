import Link from "next/link";
import VixelLogo from "@/components/VixelLogo";

export default function Footer() {
  return (
    <footer className="border-t border-black/[0.06] bg-white/50">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-5 py-10 sm:flex-row">
        <VixelLogo className="h-8 w-8" textClassName="text-zinc-900 text-base" />

        <nav className="flex items-center gap-6 text-sm font-medium text-zinc-600">
          <a href="#funkce" className="transition-colors hover:text-zinc-950">
            Funkce
          </a>
          <a href="#cenik" className="transition-colors hover:text-zinc-950">
            Ceník
          </a>
          <Link href="/dashboard" className="transition-colors hover:text-zinc-950">
            Dashboard
          </Link>
        </nav>

        <p className="text-xs text-zinc-500">
          © {new Date().getFullYear()} Vixel. Není přidružené k Roblox Corporation.
        </p>
      </div>
    </footer>
  );
}
