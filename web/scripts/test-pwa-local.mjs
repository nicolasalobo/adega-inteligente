import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const origin = "http://localhost:3111";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3111"], {
  cwd: process.cwd(),
  env: { ...process.env, NEXT_PUBLIC_NEON_DATABASE_URL: "", WINEAPI_API_KEY: "", NEXT_TELEMETRY_DISABLED: "1" },
  stdio: "ignore", windowsHide: true,
});
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 90; attempt++) {
    if (server.exitCode !== null) throw new Error(`Next encerrou com código ${server.exitCode}.`);
    try { if ((await fetch(origin)).ok) { ready = true; break; } } catch { /* inicializando */ }
    await delay(500);
  }
  assert.ok(ready, "O servidor local não iniciou.");
  const windowsChrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(windowsChrome) ? windowsChrome : undefined);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto(origin, { waitUntil: "networkidle" });
  const manifestLink = await page.locator('link[rel="manifest"]').getAttribute("href");
  assert.ok(manifestLink, "A página precisa indicar o manifesto.");
  const response = await page.request.get(new URL(manifestLink, origin).href);
  assert.equal(response.status(), 200);
  const manifest = await response.json();
  assert.equal(manifest.display, "standalone");
  assert.equal(new URL(manifest.start_url, origin).origin, origin);
  assert.ok(manifest.name && manifest.short_name);
  for (const size of [192, 512]) {
    const icon = manifest.icons.find((item) => item.sizes?.split(" ").includes(`${size}x${size}`));
    assert.ok(icon, `Falta ícone ${size}x${size}.`);
    const iconResponse = await page.request.get(new URL(icon.src, origin).href);
    assert.equal(iconResponse.status(), 200);
    const bytes = await iconResponse.body();
    assert.equal(bytes.subarray(1, 4).toString(), "PNG");
    assert.equal(bytes.readUInt32BE(16), size);
    assert.equal(bytes.readUInt32BE(20), size);
  }
  const dimensions = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }));
  assert.equal(dimensions.document, dimensions.viewport, "A página inicial não deve transbordar horizontalmente no celular.");
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  // Playwright cria um contexto anônimo por padrão; esse aviso é do ambiente de teste.
  const appErrors = installabilityErrors.filter((item) => item.errorId !== "in-incognito");
  assert.deepEqual(appErrors, [], `Chromium relatou falhas de instalação: ${JSON.stringify(appErrors)}`);
  console.log("PWA local: manifesto, ícones, layout móvel e verificação do Chromium aprovados (exceto aviso de contexto anônimo do teste). Instalação em aparelho físico não foi testada.");
} finally {
  await browser?.close();
  server.kill();
}
