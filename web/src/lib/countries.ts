import type { Shelf } from "@/lib/cellar";

/** Nomes usuais em português; valores desconhecidos continuam permitidos. */
export const countryNames = ["África do Sul", "Alemanha", "Argentina", "Austrália", "Áustria", "Brasil", "Canadá", "Chile", "China", "Espanha", "Estados Unidos", "França", "Geórgia", "Grécia", "Hungria", "Itália", "Líbano", "Nova Zelândia", "Portugal", "Reino Unido", "Uruguai"];
const fold = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
const aliases: Record<string, string> = {
  "south africa": "África do Sul", germany: "Alemanha", argentina: "Argentina", australia: "Austrália", austria: "Áustria", brazil: "Brasil", brasil: "Brasil", canada: "Canadá", chile: "Chile", china: "China", spain: "Espanha", espana: "Espanha", usa: "Estados Unidos", eua: "Estados Unidos", "united states": "Estados Unidos", france: "França", georgia: "Geórgia", greece: "Grécia", hungary: "Hungria", italy: "Itália", italia: "Itália", lebanon: "Líbano", "new zealand": "Nova Zelândia", portugal: "Portugal", "united kingdom": "Reino Unido", uk: "Reino Unido", uruguay: "Uruguai",
};
const canonical = new Map(countryNames.map((name) => [fold(name), name]));
for (const [alias, name] of Object.entries(aliases)) canonical.set(alias, name);

export function normalizeCountry(value: string) {
  const clean = value.trim().replace(/\s+/g, " ");
  return canonical.get(fold(clean)) ?? clean;
}

/** Mantém a grafia da regra já salva, para continuar compatível com o banco. */
export function countryForRules(value: string, ruleValues: string[]) {
  const normalized = normalizeCountry(value);
  if (!normalized) return "";
  const exact = ruleValues.find((item) => item.trim().toLocaleLowerCase("pt-BR") === value.trim().toLocaleLowerCase("pt-BR"));
  if (exact) return exact;
  return ruleValues.find((item) => fold(normalizeCountry(item)) === fold(normalized)) ?? normalized;
}

export function countryForShelf(value: string, shelf: Shelf | undefined) {
  return countryForRules(value, shelf?.organization === "structured" && shelf.rule?.criterion === "country" ? shelf.rule.values : []);
}
