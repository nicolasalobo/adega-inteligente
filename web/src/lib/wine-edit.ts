import type { CellarState, Wine } from "@/lib/cellar";
import { wineFitsPosition } from "@/lib/shelf";
import { cleanWineDraft, findDuplicateWine, isValidVintage, type WineDraft } from "@/lib/wine";
import { validateDrinkingWindow } from "@/lib/drinking-window";

/** Valida a ficha completa sem alterar garrafas, avaliações ou histórico. */
export function validateWineEdit(cellar: CellarState, wineId: string, draft: WineDraft) {
  const cleaned = cleanWineDraft(draft);
  if (!cellar.wines.some((wine) => wine.id === wineId)) return "Vinho não encontrado. Atualize a adega.";
  if (!cleaned.name || !cleaned.producer) return "Informe o nome e o produtor do vinho.";
  if (cleaned.vintage && !isValidVintage(cleaned.vintage)) return "Informe uma safra válida ou marque sem safra / não sei.";
  const invalidWindow = validateDrinkingWindow(cleaned);
  if (invalidWindow) return invalidWindow;
  if (findDuplicateWine(cellar.wines.filter((wine) => wine.id !== wineId), cleaned)) return "Já existe outra ficha com este nome, produtor e safra.";
  const candidate: Wine = { ...cleaned, id: wineId };
  for (const bottle of cellar.bottles.filter((item) => item.wineId === wineId)) {
    const shelf = cellar.shelves.find((item) => item.id === bottle.shelfId);
    if (!shelf) return "Não foi possível conferir uma das prateleiras. Atualize a adega.";
    if (shelf.organization === "structured" && (!shelf.rule || !wineFitsPosition(candidate, shelf, bottle.row, bottle.column))) {
      return `A alteração não corresponde à regra de ${shelf.name}, linha ${bottle.row}, coluna ${bottle.column}. Mova a garrafa ou ajuste os dados.`;
    }
  }
  return null;
}
