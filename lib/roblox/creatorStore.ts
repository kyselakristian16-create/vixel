/**
 * Vyhledávání ve veřejném Roblox Creator Store (Toolbox API).
 * Bez přihlášení – používá se veřejné API, které používá i Studio Toolbox.
 */

export type StoreModel = {
  assetId: number;
  name: string;
  creator: string;
  verified: boolean;
  upVotes: number;
  downVotes: number;
  voteCount: number;
  upVotePercent: number;
  hasScripts: boolean;
  triangles: number;
};

type MarketplaceResponse = {
  data?: { id?: number }[];
};

type DetailsRow = {
  asset?: {
    id?: number;
    name?: string;
    typeId?: number;
    hasScripts?: boolean;
    modelTechnicalDetails?: {
      objectMeshSummary?: { triangles?: number };
    };
  };
  creator?: { name?: string; isVerifiedCreator?: boolean };
  voting?: {
    upVotes?: number;
    downVotes?: number;
    voteCount?: number;
    upVotePercent?: number;
  };
  fiatProduct?: { isFree?: boolean; purchasable?: boolean };
};

const TOOLBOX_BASE = "https://apis.roblox.com/toolbox-service/v1";
const HEADERS = {
  Accept: "application/json",
  "User-Agent": "Vixel/1.0 (Roblox Studio plugin assistant)",
};

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: HEADERS,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Roblox Creator Store vrátil HTTP ${res.status}.`);
  }
  return (await res.json()) as T;
}

/**
 * Najde nejlépe hodnocené bezplatné modely pro dotaz.
 * Vrací je seřazené od nejlepšího (skóre = hodnocení × váha počtu hlasů).
 */
export async function searchCreatorStoreModels(query: string, limit = 12): Promise<StoreModel[]> {
  const searchUrl =
    `${TOOLBOX_BASE}/marketplace/10?keyword=${encodeURIComponent(query)}` +
    `&limit=${Math.max(5, Math.min(limit, 30))}`;
  const search = await fetchJson<MarketplaceResponse>(searchUrl);

  const ids: number[] = [];
  for (const item of search.data ?? []) {
    const id = Number(item?.id);
    if (Number.isInteger(id) && id > 0 && !ids.includes(id)) ids.push(id);
  }
  if (ids.length === 0) return [];

  const detailsUrl = `${TOOLBOX_BASE}/items/details?assetIds=${ids.join(",")}`;
  const details = await fetchJson<{ data?: DetailsRow[] }>(detailsUrl);

  const models: StoreModel[] = [];
  for (const row of details.data ?? []) {
    const id = Number(row.asset?.id);
    if (!Number.isInteger(id) || id <= 0) continue;
    if (row.asset?.typeId !== undefined && row.asset.typeId !== 10) continue;
    // Jen bezplatné modely (Creator Store prodává za reálné peníze).
    if (row.fiatProduct?.isFree !== true) continue;

    const voting = row.voting ?? {};
    const voteCount = Number(voting.voteCount ?? 0);
    const upVotes = Number(voting.upVotes ?? 0);
    const downVotes = Number(voting.downVotes ?? 0);
    const upVotePercent =
      Number(voting.upVotePercent ?? (voteCount > 0 ? Math.round((upVotes / voteCount) * 100) : 0)) || 0;

    models.push({
      assetId: id,
      name: String(row.asset?.name ?? "Model"),
      creator: String(row.creator?.name ?? ""),
      verified: row.creator?.isVerifiedCreator === true,
      upVotes,
      downVotes,
      voteCount,
      upVotePercent,
      hasScripts: row.asset?.hasScripts === true,
      triangles: Number(row.asset?.modelTechnicalDetails?.objectMeshSummary?.triangles ?? 0) || 0,
    });
  }

  // Malé/rozbité objekty ("wall", "ruin", "part", "broken", "door", "prop")
  // silně penalizujeme, celé stavby s hodnocením a hlasy naopak zvýhodníme.
  const BAD = ["wall", "ruin", "part", "broken", "door", "prop"];
  const WHOLE = ["house", "mansion", "castle", "building", "tree", "car", "truck", "tower", "shop", "hut", "cabin", "bridge"];
  const score = (m: StoreModel) => {
    const lower = m.name.toLowerCase();
    let s = (m.upVotePercent / 100) * Math.sqrt(m.voteCount + 1);
    if (BAD.some((w) => lower.includes(w))) s *= 0.15;
    if (WHOLE.some((w) => lower.includes(w))) s *= 1.35;
    if (m.voteCount < 5) s *= 0.5;
    return s;
  };
  models.sort((a, b) => score(b) - score(a));
  return models;
}
