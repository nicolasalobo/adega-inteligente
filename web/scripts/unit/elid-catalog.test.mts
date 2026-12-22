import assert from "node:assert/strict";
import test from "node:test";
import { elidCandidates, relevantElidMatch, searchElid } from "../../src/lib/elid-catalog";

test("catálogo aberto rejeita sugestões sem todos os termos e nunca inventa safra", () => {
  const quara = { elid: "AR-CFY-QEST01", display_name: "Quara Estate, Malbec, Cafayate", producer_name: "Quara Estate", wine: "Malbec" };
  const unrelated = { elid: "FR-MDC-CAEN01", display_name: "Chateau Carmenere, Medoc", producer_name: "Carmenere" };
  assert.equal(relevantElidMatch(quara, "Quara Estate Malbec 2016"), true);
  assert.equal(relevantElidMatch(unrelated, "Panul Carmenere"), false);
  assert.equal(relevantElidMatch(quara, "7892500022445"), false);
  const result = elidCandidates({ data: [quara, unrelated, { ...quara, elid: "../../bad" }] }, "Quara Estate Malbec 2016");
  assert.equal(result.length, 1);
  assert.equal(result[0].name, "Malbec");
  assert.equal(result[0].source, "elid");
  assert.equal(result[0].vintage, null);
  assert.deepEqual(elidCandidates({ data: "malformed" }, "quara"), []);
});

test("busca textual recupera rótulo quando o resolvedor sugere vinho sem relação", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (input) => String(input).includes("/match")
      ? Response.json({ data: [{ elid: "FR-MDC-CAEN01", display_name: "Chateau Carmenere", producer_name: "Carmenere" }] })
      : Response.json({ data: [{ elid: "CL-COV-MERC07", display_name: "Marchigue, Panul Gran Reserva Carménère", producer_name: "Marchigue", wine: "Panul Gran Reserva Carménère" }] });
    const result = await searchElid("Panul Carmenere");
    assert.equal(result.length, 1);
    assert.equal(result[0].id, "elid:CL-COV-MERC07");
    assert.equal(result[0].vintage, null);
  } finally { globalThis.fetch = originalFetch; }
});

test("adaptador consulta o catálogo com identificação e trata falha sem retornar candidatos", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (input, init) => {
      assert.equal(String(input), "https://elid.wine/api/v1/match");
      assert.match(new Headers(init?.headers).get("User-Agent") ?? "", /AdegaInteligente/);
      assert.deepEqual(JSON.parse(String(init?.body)), { raw: "Quara Malbec", top_n: 5 });
      return Response.json({ data: [{ elid: "AR-CFY-QEST01", display_name: "Quara Malbec", producer_name: "Quara", wine: "Malbec" }] });
    };
    assert.equal((await searchElid("Quara Malbec")).length, 1);
    globalThis.fetch = async () => new Response("", { status: 429 });
    await assert.rejects(searchElid("Quara Malbec"));
  } finally { globalThis.fetch = originalFetch; }
});
