import assert from "node:assert/strict";
import test from "node:test";
import { wineApiSearch } from "../../src/lib/identification/providers";

test("adaptador da WineAPI não transforma sugestões sem relação em candidatos de EAN", async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.WINEAPI_API_KEY;
  const previousFlag = process.env.ENABLE_WINEAPI_IDENTIFICATION;
  process.env.WINEAPI_API_KEY = "test-only";
  process.env.ENABLE_WINEAPI_IDENTIFICATION = "true";
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ results: [
      { id: "1", name: "Quara Estate Malbec", winery: "Quara", vintage: 2016, type: "red", country: "Argentina", region: null },
      { id: "2", name: "Château Réal Martin Blanc", winery: "Outro", vintage: 2024, type: "white", country: "França", region: null },
    ] }), { headers: { "content-type": "application/json" } });
    assert.deepEqual((await wineApiSearch("Quara Malbec")).map((wine) => wine.id), ["1"]);
    assert.deepEqual(await wineApiSearch("7892500022445"), []);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.WINEAPI_API_KEY; else process.env.WINEAPI_API_KEY = previousKey;
    if (previousFlag === undefined) delete process.env.ENABLE_WINEAPI_IDENTIFICATION; else process.env.ENABLE_WINEAPI_IDENTIFICATION = previousFlag;
  }
});
