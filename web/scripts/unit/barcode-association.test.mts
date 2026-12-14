import assert from "node:assert/strict";
import test from "node:test";
import { manualBarcodeAssociation } from "../../src/lib/identification/barcode-association";

test("código válido pode ser associado manualmente a uma ficha mesmo sem resultado de catálogo", () => {
  assert.deepEqual(manualBarcodeAssociation("789 2500-0224-45", true), { ean13: "7892500022445", sourceProvider: "user", sourceUrl: null });
  assert.equal(manualBarcodeAssociation("7892500022444", true), null);
  assert.equal(manualBarcodeAssociation("7892500022445", false), null);
});
