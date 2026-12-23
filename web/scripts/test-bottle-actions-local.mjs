import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const origin = "http://localhost:3115";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3115"], {
  cwd: process.cwd(), env: { ...process.env, NEXT_PUBLIC_NEON_DATABASE_URL: "", NEXT_TELEMETRY_DISABLED: "1" },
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
  const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(chrome) ? chrome : undefined);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.goto(origin);
  await page.getByRole("button", { name: /Adega principal, linha 1, coluna 1,/ }).click();
  await page.getByRole("button", { name: "Mover", exact: true }).click();
  const move = page.getByRole("dialog", { name: "Mover garrafa" });
  await move.getByLabel("Coluna de destino").selectOption("2");
  await move.getByText(/as duas garrafas trocarão de lugar/).waitFor();
  await move.getByRole("button", { name: "Confirmar troca" }).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("adega-inteligente:local-prototype:v1"))?.bottles.find(b => b.id === "sample-bottle-main-1")?.column === 2);
  await page.getByRole("button", { name: "Retirar", exact: true }).click();
  const remove = page.getByRole("dialog", { name: "Retirar garrafa" });
  await remove.getByLabel("Motivo da retirada (opcional)").fill("Degustação");
  await remove.getByRole("button", { name: "Confirmar retirada" }).click();
  const removed = page.getByRole("dialog", { name: "Garrafa retirada" });
  await removed.getByRole("button", { name: "Avaliar vinho" }).click();
  const review = page.getByRole("dialog", { name: "Avaliar garrafa" });
  await review.getByRole("button", { name: "4 estrelas" }).click();
  await review.getByRole("button", { name: "Salvar avaliação" }).click();
  await page.waitForFunction(() => {
    const state = JSON.parse(localStorage.getItem("adega-inteligente:local-prototype:v1"));
    return !state.bottles.some(b => b.id === "sample-bottle-main-1")
      && state.movements.some(m => m.type === "remove" && m.reason === "Degustação")
      && state.reviews.some(r => r.bottleId === "sample-bottle-main-1" && r.rating === 4);
  });
  console.log("Troca, retirada e avaliação opcional aprovadas no Chrome móvel.");
} finally {
  await browser?.close();
  server.kill();
}
