import assert from "node:assert/strict";
import test from "node:test";
import { checkIdentificationQuota, quotaDeniedMessage } from "../../src/lib/identification/quota";

test("limite liberado não faz a segunda verificação", async () => {
  let checked = false;
  assert.equal(await checkIdentificationQuota(async () => true, async () => { checked = true; return true; }), "allowed");
  assert.equal(checked, false);
});

test("'não' do banco com a adega visível é limite de verdade", async () => {
  assert.equal(await checkIdentificationQuota(async () => false, async () => true), "limit_reached");
});

test("'não' do banco sem enxergar a própria adega é login não reconhecido, não limite", async () => {
  assert.equal(await checkIdentificationQuota(async () => false, async () => false), "login_not_recognized");
});

test("mensagens deixam claro qual dos dois problemas aconteceu", () => {
  assert.match(quotaDeniedMessage("limit_reached", "barcode"), /30 identificações por hora/);
  assert.match(quotaDeniedMessage("limit_reached", "photo"), /5 análises de foto por hora/);
  const login = quotaDeniedMessage("login_not_recognized", "barcode");
  assert.match(login, /não reconheceu o seu login/);
  assert.doesNotMatch(login, /Limite/);
});

test("falha ao conferir a adega é propagada (vira 503 na rota), não 'login não reconhecido'", async () => {
  await assert.rejects(
    checkIdentificationQuota(async () => false, async () => { throw new Error("rede caiu"); }),
    /rede caiu/,
  );
});

test("canSeeOwnCellar: erro da consulta lança; consulta vazia é false; com adega é true", async () => {
  const { canSeeOwnCellar } = await import("../../src/lib/identification/providers");
  const request = (result: { data: unknown; error: unknown }) => ({
    userId: "u1",
    accessToken: "t",
    client: { from: () => ({ select: () => ({ limit: async () => result }) }) },
  }) as unknown as Parameters<typeof canSeeOwnCellar>[0];
  await assert.rejects(canSeeOwnCellar(request({ data: null, error: { message: "schema" } })), /Não foi possível confirmar/);
  assert.equal(await canSeeOwnCellar(request({ data: [], error: null })), false);
  assert.equal(await canSeeOwnCellar(request({ data: [{ id: "c1" }], error: null })), true);
});
