import assert from "node:assert/strict";
import test from "node:test";
import { wineApiCandidateMatchesQuery } from "../../src/lib/wineapi-relevance";

const wine = { name: "Quara Estate Malbec", winery: { name: "Bodega El Esteco" }, region: { name: "Cafayate" }, country: "Argentina", vintage: 2016, type: "red" };

test("mantém resultados relacionados a nome, produtor, região, país ou safra", () => {
  for (const query of ["Quara Estate Malbec", "ESTECO", "cafayate", "Argentina", "2016", "vinho quara"]) {
    assert.equal(wineApiCandidateMatchesQuery(wine, query), true, query);
  }
  assert.equal(wineApiCandidateMatchesQuery({ name: "Carménère" }, "carmenere"), true);
});

test("descarta resultados genéricos sem evidência textual, inclusive quando a consulta é um EAN", () => {
  for (const query of ["7892500022445", "8436559528924", "zzzzzzabcdef987654", "vinho inexistente", "2017", ""]) {
    assert.equal(wineApiCandidateMatchesQuery(wine, query), false, query);
  }
  assert.equal(wineApiCandidateMatchesQuery(wine, "outro vinho 2016"), false, "safra comum não comprova o nome");
});

test("aceita código numérico somente quando ele aparece integralmente nos campos consultados", () => {
  assert.equal(wineApiCandidateMatchesQuery({ name: "Rótulo 7892500022445" }, "7892500022445"), true);
  assert.equal(wineApiCandidateMatchesQuery({ name: "Rótulo 78925000224450" }, "7892500022445"), false);
});
