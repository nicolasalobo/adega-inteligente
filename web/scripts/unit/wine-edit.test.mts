import assert from "node:assert/strict";
import test from "node:test";
import { createLocalRepository } from "../../src/lib/local/local-repository";
import { validateWineEdit } from "../../src/lib/wine-edit";
import { bottle, cellar, countryColumnsShelf, wine } from "./fixtures";

test("editar ficha valida identidade, safra, duplicata e regras das posições", () => {
  const current = wine({ country: "Argentina" });
  const state = cellar({ wines: [current, wine({ id: "w2", name: "Outro", vintage: "2021" })], bottles: [bottle({ shelfId: countryColumnsShelf.id, column: 2 })] });
  assert.equal(validateWineEdit(state, current.id, { ...current, name: "Malbec corrigido" }), null);
  assert.match(validateWineEdit(state, current.id, { ...current, name: " " }) ?? "", /nome e o produtor/);
  assert.match(validateWineEdit(state, current.id, { ...current, vintage: "abc" }) ?? "", /safra válida/);
  assert.match(validateWineEdit(state, current.id, { ...current, name: "Outro", vintage: "2021" }) ?? "", /outra ficha/);
  assert.match(validateWineEdit(state, current.id, { ...current, country: "Brasil" }) ?? "", /Por país, linha 1, coluna 2/);
  assert.match(validateWineEdit(state, "ausente", current) ?? "", /não encontrado/);
});

test("edição local preserva IDs de garrafas, avaliações e movimentos", async () => {
  const current = wine();
  const state = cellar({ wines: [current], bottles: [bottle()], reviews: [{ bottleId: "b1", wineId: "w1", rating: 5, comment: "ótimo" }], movements: [] });
  const update = await createLocalRepository().updateWine(current.id, { ...current, name: "Nome corrigido" });
  const result = update(state);
  assert.equal(result.wines[0].id, current.id);
  assert.equal(result.wines[0].name, "Nome corrigido");
  assert.deepEqual(result.bottles, state.bottles);
  assert.deepEqual(result.reviews, state.reviews);
  assert.deepEqual(result.movements, state.movements);
});
