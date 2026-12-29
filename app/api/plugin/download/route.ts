import { readFile } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Stažení VixelPlugin.lua jedním kliknutím. */
export async function GET() {
  try {
    const filePath = path.join(process.cwd(), "roblox-plugin", "VixelPlugin.lua");
    const source = await readFile(filePath, "utf8");
    return new Response(source, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": 'attachment; filename="VixelPlugin.lua"',
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response("Plugin se nepodařilo načíst.", { status: 500 });
  }
}
