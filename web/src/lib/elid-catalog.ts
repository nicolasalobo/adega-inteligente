import type { WineCatalogCandidate } from "@/lib/wineapi-catalog";

type ElidMatch = { elid?: unknown; display_name?: unknown; producer_name?: unknown; wine?: unknown };
const ignored = new Set(["de", "da", "do", "das", "dos", "del", "the", "of", "vinho", "vino", "wine"]);
const words = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR").match(/[a-z0-9]+/g) ?? [];

/** Exige evidência para todos os termos textuais, sem inferir safra a partir do nome buscado. */
export function relevantElidMatch(item: ElidMatch, query: string) {
  const terms = words(query).filter((term) => term.length >= 2 && !ignored.has(term) && !/^\d+$/.test(term));
  if (!terms.length) return false;
  const candidateWords = words([item.display_name, item.producer_name, item.wine].filter((value): value is string => typeof value === "string").join(" "));
  return terms.every((term) => candidateWords.some((word) => word.includes(term)));
}

/** Match é uma identidade de vinho, não uma confirmação de safra. */
export function elidCandidates(payload: unknown, query: string): WineCatalogCandidate[] {
  if (!payload || typeof payload !== "object" || !("data" in payload) || !Array.isArray(payload.data)) return [];
  return (payload.data as ElidMatch[]).filter((item) => item && typeof item.elid === "string" && /^[A-Z0-9-]{3,80}$/.test(item.elid)
    && typeof item.display_name === "string" && Boolean(item.display_name.trim()) && relevantElidMatch(item, query)).slice(0, 5)
    .map((item) => ({
      id: `elid:${item.elid as string}`,
      source: "elid" as const,
      name: (typeof item.wine === "string" && item.wine.trim() ? item.wine : item.display_name as string).trim().slice(0, 200),
      winery: typeof item.producer_name === "string" ? item.producer_name.trim().slice(0, 200) : null,
      vintage: null, type: null, region: null, country: null,
    }));
}

export async function searchElid(query: string) {
  const response = await fetch("https://elid.wine/api/v1/match", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "AdegaInteligente/1.0 (+https://github.com/nicolasalobo/adega-inteligente)" },
    body: JSON.stringify({ raw: query, top_n: 5 }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`ELID respondeu ${response.status}.`);
  const matches = elidCandidates(await response.json(), query);
  if (matches.length) return matches;

  // O resolvedor pode errar mesmo com produto no catálogo. Tente uma busca
  // textual limitada e exija novamente todos os termos antes de mostrar algo.
  const terms = words(query).filter((term) => term.length >= 2 && !ignored.has(term) && !/^\d+$/.test(term));
  if (terms.length < 2) return [];
  const url = new URL("https://elid.wine/api/v1/wines");
  url.searchParams.set("q", terms[0]);
  url.searchParams.set("limit", "50");
  const searchResponse = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "AdegaInteligente/1.0 (+https://github.com/nicolasalobo/adega-inteligente)" },
    cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!searchResponse.ok) throw new Error(`ELID respondeu ${searchResponse.status}.`);
  return elidCandidates(await searchResponse.json(), query);
}
