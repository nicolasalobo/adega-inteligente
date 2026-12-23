import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

// Executa após npm run build. O teste não usa contas nem bancos externos.
const origin = "http://localhost:3112";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3112"], {
  cwd: process.cwd(), env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }, stdio: "ignore", windowsHide: true,
});
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 90; attempt++) {
    if (server.exitCode !== null) throw new Error(`Next encerrou com código ${server.exitCode}.`);
    try { if ((await fetch(origin)).ok) { ready = true; break; } } catch { /* inicializando */ }
    await delay(500);
  }
  assert.ok(ready, "A versão compilada não iniciou.");
  const windowsChrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(windowsChrome) ? windowsChrome : undefined);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await context.addInitScript(() => {
    // Evita que um aviso nativo imprevisível interfira na verificação da ajuda.
    window.addEventListener("beforeinstallprompt", event => {
      if (!event.testPrompt) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, true);
  });
  const page = await context.newPage();
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.getByRole("button", { name: "Instalar app" }).click();
  const help = page.getByRole("dialog", { name: "Instalar a adega" });
  await help.getByText(/iPhone ou iPad/).waitFor();
  await page.keyboard.press("Escape");
  await help.waitFor({ state: "hidden" });
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, { testPrompt: true, prompt: async () => { window.testPromptCalled = true; }, userChoice: Promise.resolve({ outcome: "dismissed" }) });
    window.dispatchEvent(event);
  });
  await page.getByRole("button", { name: "Instalar app" }).click();
  await page.waitForFunction(() => window.testPromptCalled === true);
  const width = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  assert.equal(width.document, width.viewport, "A instalação não deve alargar a tela móvel.");
  const cached = await page.evaluate(async () => {
    const cache = await caches.open("adega-offline-v1");
    return (await cache.keys()).map(request => new URL(request.url).pathname);
  });
  assert.deepEqual(cached, ["/offline.html"], "Somente o aviso público deve ser armazenado.");
  await context.setOffline(true);
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Você está sem conexão" }).waitFor();
  await context.setOffline(false);
  await page.getByRole("link", { name: "Tentar novamente" }).click();
  await page.waitForURL(`${origin}/`);
  await page.getByRole("button", { name: "Instalar app" }).waitFor();
  console.log("PWA: aviso offline e retorno à conexão aprovados no Chrome móvel simulado.");
} finally {
  await browser?.close();
  server.kill();
}
