import assert from "node:assert/strict";
import test from "node:test";
import { createNeonRepository } from "../../src/lib/neon/neon-repository";
import type { NeonBrowserClient } from "../../src/lib/neon/client";
import { blankWine } from "../../src/lib/wine";
import { freeShelf } from "./fixtures";

test("conta remota não grava uma janela se o banco ainda não suporta a função", async () => {
  const calls: string[] = [];
  const client = { rpc: async (name: string) => { calls.push(name); return { data: null, error: { code: "PGRST202" } }; } } as unknown as NeonBrowserClient;
  const repository = createNeonRepository(client, "cellar");
  const draft = { ...blankWine, name: "Vinho", producer: "Produtor", drinkFromYear: 2026 };
  await assert.rejects(repository.addBottles(draft, freeShelf, [{ row: 1, column: 1, key: "s1:1:1" }]), /atualização do banco está pendente/);
  assert.deepEqual(calls, ["supports_drinking_window"]);
  await assert.rejects(repository.updateWine("wine", draft), /atualização do banco está pendente/);
  assert.deepEqual(calls, ["supports_drinking_window", "supports_drinking_window"]);
});

test("falha de rede ao verificar a função não é confundida com migration pendente", async () => {
  const client = { rpc: async () => ({ data: null, error: { code: "NETWORK" } }) } as unknown as NeonBrowserClient;
  const repository = createNeonRepository(client, "cellar");
  await assert.rejects(repository.updateWine("wine", blankWine), /Não foi possível confirmar/);
});
