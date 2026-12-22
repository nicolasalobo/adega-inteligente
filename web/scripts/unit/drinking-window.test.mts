import assert from "node:assert/strict";
import test from "node:test";
import { drinkingStatus, urgentDrinkingWineCount, validateDrinkingWindow, winesReadyToDrink } from "../../src/lib/drinking-window";
import { bottle, wine } from "./fixtures";

test("janela de consumo classifica os cinco estados e os limites", () => {
  const window = { drinkFromYear: 2025, drinkUntilYear: 2030 };
  assert.equal(drinkingStatus({}, 2026), "sem_janela");
  assert.equal(drinkingStatus(window, 2024), "cedo");
  assert.equal(drinkingStatus(window, 2025), "pronto");
  assert.equal(drinkingStatus(window, 2030), "ultimo_ano");
  assert.equal(drinkingStatus(window, 2031), "passou");
  assert.equal(drinkingStatus({ drinkFromYear: 2026 }, 2027), "pronto");
  assert.equal(drinkingStatus({ drinkUntilYear: 2026 }, 2026), "ultimo_ano");
});

test("valida anos opcionais e ordem da janela", () => {
  assert.equal(validateDrinkingWindow({}), null);
  assert.equal(validateDrinkingWindow({ drinkFromYear: 2026, drinkUntilYear: 2026 }), null);
  assert.match(validateDrinkingWindow({ drinkFromYear: 2027, drinkUntilYear: 2026 }) ?? "", /início/);
  for (const value of [1899, 10000, 2026.5, NaN]) assert.ok(validateDrinkingWindow({ drinkFromYear: value }));
});

test("prontos inclui apenas vinhos com garrafas e ordena os mais urgentes primeiro", () => {
  const wines = [wine({ id: "ready", drinkFromYear: 2020, drinkUntilYear: 2030 }), wine({ id: "late", drinkUntilYear: 2020 }), wine({ id: "last", drinkUntilYear: 2026 }), wine({ id: "early", drinkFromYear: 2030 }), wine({ id: "absent", drinkUntilYear: 2020 })];
  const bottles = wines.filter((item) => item.id !== "absent").map((item) => bottle({ id: `b-${item.id}`, wineId: item.id }));
  assert.deepEqual(winesReadyToDrink(wines, bottles, 2026).map((item) => item.id), ["late", "last", "ready"]);
  assert.equal(urgentDrinkingWineCount(wines, bottles, 2026), 2);
  assert.equal(urgentDrinkingWineCount([wines[0]], [bottles[0]], 2026), 0);
  assert.equal(urgentDrinkingWineCount([wines[1]], [], 2026), 0, "vinho sem garrafa ativa não gera aviso");
});
