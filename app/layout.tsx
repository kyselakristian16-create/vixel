import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vixel – Postav cokoliv v Roblox Studiu pomocí AI",
  description:
    "Vixel je AI stavitel pro Roblox Studio. Napiš, co chceš postavit, a plugin ti to postaví přímo ve Studiu – během sekund.",
  keywords: ["Roblox", "Roblox Studio", "AI", "Luau", "plugin", "Vixel"],
  openGraph: {
    title: "Vixel",
    description: "AI stavitel pro Roblox Studio. Napiš prompt, dostav hotový model.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="cs" className="dark">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
