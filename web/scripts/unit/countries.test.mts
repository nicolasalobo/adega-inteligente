import assert from "node:assert/strict";
import test from "node:test";
import { countryForRules, countryForShelf, normalizeCountry } from "../../src/lib/countries";
import { countryColumnsShelf, freeShelf } from "./fixtures";

test("padroniza países conhecidos e preserva países não listados", () => {
  assert.equal(normalizeCountry("  franca  "), "França");
  assert.equal(normalizeCountry("FRANCE"), "França");
  assert.equal(normalizeCountry("usa"), "Estados Unidos");
  assert.equal(normalizeCountry("Brasil"), "Brasil");
  assert.equal(normalizeCountry("  País   personalizado  "), "País personalizado");
  assert.equal(normalizeCountry("  "), "");
});

test("preserva grafia de regra existente para o banco e não transforma países diferentes", () => {
  const legacy = { ...countryColumnsShelf, rule: { ...countryColumnsShelf.rule!, values: ["franca", "Brasil"] } };
  assert.equal(countryForShelf("FRANÇA", legacy), "franca");
  assert.equal(countryForShelf("france", legacy), "franca");
  assert.equal(countryForShelf("chile", legacy), "Chile");
  assert.equal(countryForShelf("franca", freeShelf), "França");
  assert.equal(countryForRules("usa", ["EUA"]), "EUA");
  assert.equal(countryForRules("França", ["franca", "França"]), "França");
  assert.equal(countryForRules("Argentina", ["Brasil"]), "Argentina");
});
