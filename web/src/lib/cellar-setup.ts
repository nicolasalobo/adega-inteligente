import type { ShelfInput } from "@/lib/cellar-repository";
import type { ShelfAxis, WineCriterion } from "@/lib/cellar";
import { normalizeCountry } from "@/lib/countries";
import { requiredRuleValueCount } from "@/lib/shelf";
import { cleanText } from "@/lib/wine";

export type CellarSetup = { name: string; shelves: ShelfInput[] };

export function newSetupShelf(index: number): ShelfInput {
  return { name: `Prateleira ${index + 1}`, rows: 5, columns: 10, organization: "free" };
}

/** Keep entered categories when the number of rows or columns changes. */
export function setupRuleValues(values: string[], axis: ShelfAxis, rows: number, columns: number) {
  return Array.from({ length: requiredRuleValueCount(axis, rows, columns) }, (_, index) => values[index] ?? "");
}

export function cleanSetupShelf(shelf: ShelfInput): ShelfInput {
  const rule = shelf.rule;
  return {
    name: cleanText(shelf.name), rows: shelf.rows, columns: shelf.columns, organization: shelf.organization,
    ...(shelf.organization === "structured" && rule ? {
      rule: { ...rule, values: rule.values.map(value => rule.criterion === "country" ? normalizeCountry(value) : cleanText(value)) },
    } : {}),
  };
}

const criteria: WineCriterion[] = ["country", "region", "grape", "vintage", "custom"];

export function validateCellarSetup(setup: CellarSetup): string | null {
  if (!cleanText(setup.name) || cleanText(setup.name).length > 120) return "Informe um nome de até 120 caracteres para a adega.";
  if (setup.shelves.length < 1 || setup.shelves.length > 20) return "Escolha de 1 a 20 prateleiras.";
  for (const [index, shelf] of setup.shelves.entries()) {
    if (!cleanText(shelf.name) || cleanText(shelf.name).length > 120) return `Informe um nome de até 120 caracteres para a prateleira ${index + 1}.`;
    if (![shelf.rows, shelf.columns].every(value => Number.isInteger(value) && value >= 1 && value <= 20)) return `Confira o tamanho da prateleira ${index + 1}.`;
    if (shelf.organization === "structured") {
      const rule = shelf.rule;
      if (!rule || !criteria.includes(rule.criterion) || !["row", "column"].includes(rule.axis)
        || rule.values.length !== requiredRuleValueCount(rule.axis, shelf.rows, shelf.columns)
        || rule.values.some(value => !cleanText(value))) return `Preencha uma categoria para cada linha ou coluna da prateleira ${index + 1}.`;
    } else if (shelf.organization !== "free") return "Escolha a organização da prateleira.";
  }
  return null;
}
