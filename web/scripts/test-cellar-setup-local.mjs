import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const origin = "http://localhost:3114";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3114"], {
  cwd: process.cwd(),
  env: { ...process.env, NEXT_PUBLIC_NEON_DATABASE_URL: "", NEXT_TELEMETRY_DISABLED: "1" },
  stdio: "ignore", windowsHide: true,
});
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 90; attempt++) {
    if (server.exitCode !== null) throw new Error("O servidor local encerrou.");
    try { if ((await fetch(origin)).ok) { ready = true; break; } } catch { /* inicializando */ }
    await delay(500);
  }
  assert.ok(ready, "O servidor local não iniciou.");
  const windowsChrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(windowsChrome) ? windowsChrome : undefined);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.goto(origin);
  await page.getByRole("button", { name: "Configurar adega" }).click();
  await page.getByLabel("Nome da adega").fill("Adega da cliente");
  await page.getByLabel("Número de prateleiras").selectOption("2");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Nome da prateleira").fill("Parede");
  await page.getByLabel("Linhas").selectOption("3");
  await page.getByLabel("Colunas").selectOption("2");
  await page.getByLabel("Organização").selectOption("structured");
  await page.getByLabel("Coluna 1").fill("Brasil");
  await page.getByLabel("Coluna 2").fill("france");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Nome da prateleira").fill("Armário");
  await page.getByRole("button", { name: "Voltar" }).click();
  assert.equal(await page.getByLabel("Coluna 2").inputValue(), "França");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  const save = page.getByRole("button", { name: "Salvar configuração" });
  assert.equal(await save.isDisabled(), true, "A substituição local exige confirmação.");
  await page.getByRole("checkbox", { name: /Substituir os dados/ }).check();
  await save.click();
  await page.getByText("Adega da cliente", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("Adega da cliente", { exact: true }).waitFor();
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem("adega-inteligente:local-prototype:v1")));
  assert.equal(state.bottles.length, 0);
  assert.deepEqual(state.shelves.map(shelf => shelf.name), ["Parede", "Armário"]);
  assert.deepEqual(state.shelves[0].rule.values, ["Brasil", "França"]);
  console.log("Configuração guiada no Chrome móvel: revisão, confirmação e persistência aprovadas.");
} finally {
  await browser?.close();
  server.kill();
}
