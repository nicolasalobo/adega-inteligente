import type { Bottle, Wine } from "@/lib/cellar";

export type DrinkingStatus = "cedo" | "pronto" | "ultimo_ano" | "passou" | "sem_janela";
export type DrinkingWindow = Pick<Wine, "drinkFromYear" | "drinkUntilYear">;

export function validateDrinkingWindow(window: DrinkingWindow) {
  const from = window.drinkFromYear ?? null;
  const until = window.drinkUntilYear ?? null;
  if ([from, until].some((year) => year !== null && (!Number.isInteger(year) || year < 1900 || year > 9999))) return "Informe anos de consumo entre 1900 e 9999.";
  if (from !== null && until !== null && from > until) return "O início da janela não pode ser posterior ao fim.";
  return null;
}

export function drinkingStatus(window: DrinkingWindow, currentYear: number): DrinkingStatus {
  const from = window.drinkFromYear ?? null;
  const until = window.drinkUntilYear ?? null;
  if (from === null && until === null) return "sem_janela";
  if (from !== null && currentYear < from) return "cedo";
  if (until !== null && currentYear > until) return "passou";
  if (until !== null && currentYear === until) return "ultimo_ano";
  return "pronto";
}

export const drinkingStatusLabels: Record<DrinkingStatus, string> = {
  cedo: "Ainda cedo",
  pronto: "Pronto para beber",
  ultimo_ano: "Último ano da janela",
  passou: "Janela encerrada",
  sem_janela: "Sem janela de consumo",
};

/** Só rótulos com garrafas ativas, em ordem de urgência e prazo. */
export function winesReadyToDrink(wines: Wine[], bottles: Bottle[], currentYear: number) {
  const activeIds = new Set(bottles.map((bottle) => bottle.wineId));
  const priority: Record<DrinkingStatus, number> = { passou: 0, ultimo_ano: 1, pronto: 2, cedo: 3, sem_janela: 4 };
  return wines.filter((wine) => activeIds.has(wine.id) && priority[drinkingStatus(wine, currentYear)] <= 2)
    .sort((a, b) => priority[drinkingStatus(a, currentYear)] - priority[drinkingStatus(b, currentYear)] ||
      (a.drinkUntilYear ?? Infinity) - (b.drinkUntilYear ?? Infinity) || a.name.localeCompare(b.name, "pt-BR"));
}

export function urgentDrinkingWineCount(wines: Wine[], bottles: Bottle[], currentYear: number) {
  return winesReadyToDrink(wines, bottles, currentYear).filter((wine) => {
    const status = drinkingStatus(wine, currentYear);
    return status === "ultimo_ano" || status === "passou";
  }).length;
}
