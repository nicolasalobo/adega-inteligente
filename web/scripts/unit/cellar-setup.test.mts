import assert from "node:assert/strict";
import test from "node:test";
import { cleanSetupShelf, newSetupShelf, setupRuleValues, validateCellarSetup } from "../../src/lib/cellar-setup";

test("configuração guiada valida cada dimensão e cada categoria", () => {
  const shelf = newSetupShelf(0);
  assert.equal(validateCellarSetup({ name: "Minha adega", shelves: [shelf] }), null);
  assert.ok(validateCellarSetup({ name: "", shelves: [shelf] }));
  assert.ok(validateCellarSetup({ name: "Adega", shelves: [] }));
  assert.ok(validateCellarSetup({ name: "Adega", shelves: [{ ...shelf, rows: 21 }] }));
  const structured = { ...shelf, organization: "structured" as const, columns: 2, rule: { criterion: "country" as const, axis: "column" as const, values: ["Brasil", ""] } };
  assert.ok(validateCellarSetup({ name: "Adega", shelves: [structured] }));
  structured.rule.values[1] = "france";
  const cleaned = cleanSetupShelf(structured);
  assert.deepEqual(cleaned.rule?.values, ["Brasil", "França"]);
  assert.equal(validateCellarSetup({ name: "Adega", shelves: [cleaned] }), null);
});

test("redimensionar preserva as categorias na mesma posição", () => {
  assert.deepEqual(setupRuleValues(["Brasil", "Chile"], "column", 5, 3), ["Brasil", "Chile", ""]);
  assert.deepEqual(setupRuleValues(["Brasil", "Chile"], "row", 1, 3), ["Brasil"]);
});
