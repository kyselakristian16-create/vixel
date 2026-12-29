import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;

/**
 * Přeloží Roblox přezdívku na userId a vrátí detailní portrét obličeje zepředu
 * (avatar-headshot) i celý 3D avatar přes veřejné Roblox Thumbnails API.
 */
export async function GET(request: Request) {
  const username = new URL(request.url).searchParams.get("username")?.trim() ?? "";
  if (!USERNAME_RE.test(username)) {
    return NextResponse.json({ error: "Neplatná Roblox přezdívka (3–20 znaků, písmena, čísla, _)." }, { status: 400 });
  }

  try {
    const usersRes = await fetch("https://users.roblox.com/v1/usernames/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usernames: [username], excludeBannedUsers: true }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!usersRes.ok) {
      return NextResponse.json({ error: "Roblox API je momentálně nedostupné." }, { status: 502 });
    }
    const usersData = (await usersRes.json()) as {
      data?: { id?: number; name?: string; displayName?: string }[];
    };
    const found = usersData.data?.[0];
    if (!found?.id) {
      return NextResponse.json({ error: "Uživatel s touto přezdívkou neexistuje." }, { status: 404 });
    }

    async function thumb(url: string): Promise<string | null> {
      try {
        const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
        if (!res.ok) return null;
        const data = (await res.json()) as { data?: { imageUrl?: string }[] };
        return data.data?.[0]?.imageUrl ?? null;
      } catch {
        return null;
      }
    }

    // Detailní portrét obličeje zepředu (hlava) + celé tělo jako záloha
    const headshotUrl = await thumb(
      `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${found.id}&size=420x420&format=Png&isCircular=false`
    );
    const fullUrl = await thumb(
      `https://thumbnails.roblox.com/v1/users/avatar?userIds=${found.id}&size=420x420&format=Png&isCircular=false`
    );

    return NextResponse.json({
      id: found.id,
      username: found.name ?? username,
      displayName: found.displayName ?? found.name ?? username,
      imageUrl: headshotUrl ?? fullUrl,
      headshotUrl,
      fullUrl,
      profileUrl: `https://www.roblox.com/users/${found.id}/profile`,
    });
  } catch {
    return NextResponse.json({ error: "Roblox API je momentálně nedostupné." }, { status: 502 });
  }
}

/** Uloží Roblox přezdívku k přihlášenému profilu (best effort). */
export async function POST(request: Request) {
  let username = "";
  try {
    const body = (await request.json()) as { username?: unknown };
    username = String(body.username ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Neplatný požadavek." }, { status: 400 });
  }
  if (!USERNAME_RE.test(username)) {
    return NextResponse.json({ error: "Neplatná Roblox přezdívka." }, { status: 400 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ saved: false });
  }
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ saved: false }, { status: 401 });
    const { error } = await supabase.rpc("set_roblox_username", { p_username: username });
    return NextResponse.json({ saved: !error });
  } catch {
    return NextResponse.json({ saved: false });
  }
}

