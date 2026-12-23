import assert from "node:assert/strict";
import test from "node:test";
import { authMessage, isAuthConnectionError } from "../../src/lib/auth-messages";

test("erros de acesso aparecem em português sem expor detalhes internos", () => {
  assert.match(authMessage({ code: "INVALID_EMAIL_OR_PASSWORD" }), /E-mail ou senha incorretos/);
  assert.match(authMessage({ code: "EMAIL_NOT_VERIFIED" }), /Confirme seu e-mail/);
  assert.match(authMessage({ status: 429 }), /Muitas tentativas/);
  assert.match(authMessage({ code: "INVALID_TOKEN" }), /expirou/);
  assert.match(authMessage(new Error("Failed to fetch")), /internet/);
  assert.doesNotMatch(authMessage(new Error("internal database detail")), /database/);
});

test("falhas de rede na entrada permitem mostrar a demonstração", () => {
  assert.equal(isAuthConnectionError(new Error("Failed to fetch")), true);
  assert.equal(isAuthConnectionError({ status: 0, message: "Network error" }), true);
  assert.equal(isAuthConnectionError({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid credentials" }), false);
});
