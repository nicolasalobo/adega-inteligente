type NamedReference = string | { name?: string } | null | undefined;
type SearchCandidate = {
  name?: string | null;
  winery?: NamedReference;
  region?: NamedReference;
  country?: string | null;
  vintage?: string | number | null;
  type?: string | null;
};

const genericWords = new Set(["de", "da", "do", "das", "dos", "del", "the", "and", "of", "vinho", "vino", "wine"]);

function words(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").match(/[a-z0-9]+/g) ?? [];
}

function referenceName(value: NamedReference) {
  return typeof value === "string" ? value : value?.name ?? "";
}

/** A API pode devolver resultados sem relação; exigir evidência textual na ficha. */
export function wineApiCandidateMatchesQuery(candidate: SearchCandidate, query: string) {
  const allTerms = words(query).filter((term) => term.length >= 2);
  const specificTerms = allTerms.filter((term) => !genericWords.has(term));
  const meaningfulTerms = specificTerms.length ? specificTerms : allTerms;
  // Ano ou EAN não deve tornar relevante um rótulo que não corresponde ao nome digitado.
  const textTerms = meaningfulTerms.filter((term) => !/^\d+$/.test(term));
  const terms = textTerms.length ? textTerms : meaningfulTerms;
  if (!terms.length) return false;
  const candidateWords = words([
    candidate.name ?? "", referenceName(candidate.winery), referenceName(candidate.region),
    candidate.country ?? "", candidate.vintage == null ? "" : String(candidate.vintage), candidate.type ?? "",
  ].join(" "));
  return terms.some((term) => candidateWords.some((word) => /^\d+$/.test(term) ? word === term : word.includes(term)));
}
