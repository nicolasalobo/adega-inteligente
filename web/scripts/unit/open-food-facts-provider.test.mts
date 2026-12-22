import assert from "node:assert/strict";
import test from "node:test";
import { openFoodFactsLookup } from "../../src/lib/identification/providers";
import { identifyBarcode } from "../../src/lib/identification/service";

test("catálogo de código rejeita resposta para outro produto e dados em formato inesperado", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ status: 1, product: { code: "8436559528924", product_name: "Outro produto" } });
    await assert.rejects(openFoodFactsLookup("7892500022445"), /código diferente/);
    globalThis.fetch = async () => Response.json({ status: 1, product: { product_name: "Sem código" } });
    await assert.rejects(openFoodFactsLookup("7892500022445"), /código diferente/);
    globalThis.fetch = async () => Response.json({ status: "success", product: { code: "7892500022445", product_name: " Vinho ", brands: ["Formato inesperado"], quantity: "750 ml" } });
    const product = await openFoodFactsLookup("7892500022445");
    assert.equal(product?.product_name, "Vinho");
    assert.equal(product?.brands, "");
    assert.equal(product?.quantity, "750 ml");
    globalThis.fetch = async () => Response.json({ status: "success_with_warnings", product: { code: "7892500022445", product_name: "Vinho" } });
    assert.equal((await openFoodFactsLookup("7892500022445"))?.product_name, "Vinho");
    globalThis.fetch = async () => Response.json({ status: "failure", product: { code: "7892500022445" } });
    await assert.rejects(openFoodFactsLookup("7892500022445"), /não confirmou/);
    globalThis.fetch = async () => Response.json({ status: "success" });
    await assert.rejects(openFoodFactsLookup("7892500022445"), /não retornou/);
    globalThis.fetch = async () => new Response("", { status: 404 });
    assert.equal(await openFoodFactsLookup("7892500022445"), null);
  } finally { globalThis.fetch = originalFetch; }
});

test("resposta v3 válida chega como sugestão revisável ao fluxo de identificação", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ status: "success", product: { code: "7892500022445", product_name: "Vinho Exemplo", brands: "Produtor Exemplo" } });
    const result = await identifyBarcode("7892500022445", {
      findAssociations: async () => [], openFoodFacts: openFoodFactsLookup,
      wineApi: async () => [], webSearch: async () => [], resolveWithAi: async () => ({ candidateId: null, rationale: "" }),
    }, { allowWineApi: false, allowWebSearch: false, allowAiResolution: false });
    assert.equal(result.status, "identified");
    assert.equal(result.candidates[0].name, "Vinho Exemplo");
    assert.equal(result.candidates[0].vintage, "");
    assert.ok(result.candidates[0].fieldsToReview.includes("identidade do rótulo"));
  } finally { globalThis.fetch = originalFetch; }
});
