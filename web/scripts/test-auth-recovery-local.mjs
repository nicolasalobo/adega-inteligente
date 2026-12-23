import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const origin = "http://localhost:3116";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3116"], {
  cwd: process.cwd(), env: { ...process.env, NEXT_PUBLIC_NEON_DATABASE_URL: "https://ep-fake.c-1.us-east-2.aws.neon.tech/neondb", NEXT_TELEMETRY_DISABLED: "1" },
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
  const requests = [];
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!url.hostname.endsWith(".neon.tech")) return route.continue();
    const headers = { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    requests.push({ path: url.pathname, method: request.method(), body: request.postDataJSON() });
    return route.fulfill({ status: 200, headers, json: url.pathname.endsWith("get-session") ? null : { status: true } });
  });
  await page.goto(origin);
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await page.getByRole("status").filter({ hasText: "Demonstração com dados fictícios" }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("adega-inteligente:local-prototype:v1")), null, "A demonstração temporária não deve gravar a coleção.");
  await page.getByLabel("Buscar vinho na adega").fill("Pinot Noir");
  await page.getByText("Pinot Noir", { exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Voltar ao login" }).click();
  await page.getByRole("button", { name: "Entrar na adega" }).waitFor();
  await page.getByRole("button", { name: "Esqueci minha senha" }).click();
  await page.getByLabel("E-mail").fill("cliente@example.test");
  await page.getByRole("button", { name: "Enviar link" }).click();
  await page.getByRole("status").filter({ hasText: "Se houver uma conta" }).waitFor();
  assert.ok(requests.some(r => r.method === "POST" && r.path.endsWith("request-password-reset") && r.body.email === "cliente@example.test"));
  await page.goto(origin + "/redefinir-senha?token=token-sintetico");
  await page.getByLabel("Nova senha", { exact: true }).fill("senha-de-teste-123");
  await page.getByLabel("Confirmar nova senha").fill("outra-senha-123");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await page.getByRole("alert").filter({ hasText: "As senhas precisam ser iguais" }).waitFor();
  assert.equal(new URL(page.url()).search, "", "O token deve sair da barra de endereço.");
  await page.getByLabel("Confirmar nova senha").fill("senha-de-teste-123");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await page.getByRole("status").filter({ hasText: "Sua senha foi atualizada" }).waitFor();
  assert.ok(requests.some(r => r.method === "POST" && r.path.endsWith("reset-password") && r.body.token === "token-sintetico"));
  const offlinePage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await offlinePage.route("**/*.neon.tech/**", route => route.abort());
  await offlinePage.goto(origin);
  await offlinePage.getByRole("status").filter({ hasText: "Não foi possível conectar ao serviço de acesso" }).waitFor();
  await offlinePage.getByRole("button", { name: "Explorar demonstração" }).click();
  await offlinePage.getByRole("status").filter({ hasText: "Demonstração com dados fictícios" }).waitFor();
  console.log("Recuperação de senha aprovada no Chrome com serviço de autenticação simulado.");
} finally {
  await browser?.close();
  server.kill();
}
