import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

// EAN-13 7892500022445, codificado com os padrões de barras EAN-13. A imagem
// é entregue como vídeo sintético; a decodificação continua sendo a do app.
const left = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const alternate = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const digits = "7892500022445";
const parity = "LGLGLG"; // primeiro dígito 7
const leftHalf = [...digits.slice(1, 7)].map((digit, index) => (parity[index] === "L" ? left : alternate)[Number(digit)]).join("");
const rightHalf = [...digits.slice(7)].map((digit) => [...left[Number(digit)]].map((bit) => bit === "1" ? "0" : "1").join("")).join("");
const barcode = `101${leftHalf}01010${rightHalf}101`;
assert.equal(barcode.length, 95);

const origin = "http://localhost:3113";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3113"], {
  cwd: process.cwd(), env: { ...process.env, NEXT_PUBLIC_NEON_DATABASE_URL: "", NEXT_TELEMETRY_DISABLED: "1" },
  stdio: "ignore", windowsHide: true,
});
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 90; attempt++) {
    if (server.exitCode !== null) throw new Error(`Servidor encerrou: ${server.exitCode}`);
    try { if ((await fetch(origin)).ok) { ready = true; break; } } catch { /* iniciando */ }
    await delay(500);
  }
  assert.ok(ready, "servidor local não iniciou");
  const windowsChrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(windowsChrome) ? windowsChrome : undefined);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await context.addInitScript((bars) => {
    window.__testCameraTracks = [];
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 640; canvas.height = 480;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white"; ctx.fillRect(0, 0, 640, 480);
      ctx.fillStyle = "black";
      for (let i = 0; i < bars.length; i++) if (bars[i] === "1") ctx.fillRect(130 + i * 4, 110, 4, 260);
      const stream = canvas.captureStream(10);
      window.__testCameraTracks.push(...stream.getTracks());
      return stream;
    } });
  }, barcode);
  const page = await context.newPage();
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => localStorage.getItem("adega-inteligente:local-prototype:v1") !== null);
  await page.evaluate(() => {
    const key = "adega-inteligente:local-prototype:v1";
    const cellar = JSON.parse(localStorage.getItem(key));
    cellar.barcodes = [{ wineId: "wine-pinot-noir", ean13: "7892500022445" }];
    localStorage.setItem(key, JSON.stringify(cellar));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Ler código para encontrar vinho" }).click();
  await page.waitForFunction((code) => document.querySelector('#cellar-search')?.value === code, digits, { timeout: 15000 });
  await page.getByText("Pinot Noir", { exact: true }).waitFor();
  assert.equal(await page.locator("article.wine-list-row").count(), 1);
  await page.waitForFunction(() => window.__testCameraTracks.length > 0 && window.__testCameraTracks.every((track) => track.readyState === "ended"));

  await page.getByRole("button", { name: "Registrar vinho" }).click();
  await page.getByRole("button", { name: "Abrir câmera para ler o código" }).click();
  await page.waitForFunction((code) => document.querySelector('input[inputmode="numeric"][maxlength="17"]')?.value === code, digits, { timeout: 15000 });
  await page.waitForFunction(() => window.__testCameraTracks.length >= 2 && window.__testCameraTracks.every((track) => track.readyState === "ended"));
  assert.equal(await page.getByRole("checkbox", { name: /ao salvar, associar o EAN-13/ }).isChecked(), false, "leitura não deve confirmar associação automaticamente");
  console.log("Câmera sintética: o leitor decodificou EAN-13 na busca e no cadastro, liberou a câmera e não confirmou a associação sozinho.");
} finally {
  await browser?.close();
  server.kill();
}
