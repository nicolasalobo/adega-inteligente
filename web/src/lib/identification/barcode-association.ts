import type { BarcodeAssociation } from "@/lib/cellar-repository";
import { normalizeEan13 } from "@/lib/identification/ean13";

/** O código pode ser associado manualmente mesmo quando nenhum catálogo o reconhece. */
export function manualBarcodeAssociation(input: string, canPersist: boolean): BarcodeAssociation | null {
  const ean13 = normalizeEan13(input);
  return canPersist && ean13 ? { ean13, sourceProvider: "user", sourceUrl: null } : null;
}
