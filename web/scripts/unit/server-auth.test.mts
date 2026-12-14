import assert from "node:assert/strict";
import test from "node:test";
import { getAuthenticatedNeonRequest } from "../../src/lib/neon/server-auth";

const baseUrl = "https://ep-test.example.neon.tech/neondb";
const userId = "98c89d30-c200-4f00-9f7e-7d29c30f6a03";
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
// Um JWT sintaticamente válido, mas sem assinatura confiável.
const token = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ sub: userId })}.ZmFrZQ`;
const request = () => new Request("http://localhost/api/wineapi/search", {
  headers: { authorization: `Bearer ${token}` },
});

test("sessão exige validação do token e acesso à própria adega pela Data API", async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.NEXT_PUBLIC_NEON_DATABASE_URL;
  process.env.NEXT_PUBLIC_NEON_DATABASE_URL = baseUrl;
  try {
    let calls = 0;
    globalThis.fetch = async (input, init) => {
      calls++;
      assert.match(String(input), /ep-test\.apirest\.example\.neon\.tech\/neondb\/rest\/v1\/cellars/);
      assert.match(String(input), new RegExp(`owner_id=eq\\.${userId}`));
      assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${token}`);
      return new Response(JSON.stringify({ message: "JWT signature invalid" }), { status: 401, headers: { "content-type": "application/json" } });
    };
    assert.equal(await getAuthenticatedNeonRequest(request()), null, "JWT forjado não pode autorizar a pesquisa");
    assert.equal(calls, 1);

    globalThis.fetch = async () => new Response("[]", { headers: { "content-type": "application/json" } });
    assert.equal(await getAuthenticatedNeonRequest(request()), null, "resposta anônima ou sem adega não autoriza a pesquisa");

    globalThis.fetch = async () => new Response(JSON.stringify([{ id: "cellar-1" }]), { headers: { "content-type": "application/json" } });
    assert.equal((await getAuthenticatedNeonRequest(request()))?.userId, userId);

    globalThis.fetch = async () => { throw new Error("Data API indisponível"); };
    assert.equal(await getAuthenticatedNeonRequest(request()), null, "falha de rede não deve autorizar a pesquisa");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_NEON_DATABASE_URL;
    else process.env.NEXT_PUBLIC_NEON_DATABASE_URL = originalUrl;
  }
});
