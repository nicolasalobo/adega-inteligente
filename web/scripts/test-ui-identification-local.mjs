import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const baseUrl = "http://localhost:3103";
const chromePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3103"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    NEXT_PUBLIC_NEON_DATABASE_URL: "",
    DATABASE_URL: "",
    WINEAPI_API_KEY: "",
    ENABLE_WINEAPI_IDENTIFICATION: "false",
    BRAVE_SEARCH_API_KEY: "",
    ENABLE_EXTERNAL_WEB_SEARCH: "false",
    OPENAI_API_KEY: "",
    ENABLE_OPENAI_IDENTIFICATION: "false",
    NEXT_TELEMETRY_DISABLED: "1",
  },
  stdio: "ignore",
});

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 90; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Next dev server exited with ${server.exitCode}.`);
    try {
      const response = await fetch(baseUrl);
      if (response.ok) { ready = true; break; }
    } catch { /* the server is still compiling */ }
    await delay(500);
  }
  assert.equal(ready, true, "local-only UI server did not become ready");

  browser = await chromium.launch({ headless: true, executablePath: chromePath, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  const context = await browser.newContext({
    permissions: ["camera"],
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const blockedRequests = [];
  page.on("request", (request) => {
    if (/neon\.tech|openfoodfacts\.org|wineapi\.io|api\.openai\.com|search\.brave\.com/i.test(request.url())) {
      blockedRequests.push(request.url());
    }
  });

  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  const pageWidth = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }));
  assert.equal(pageWidth.document, pageWidth.viewport, "mobile page must not overflow horizontally");
  await page.getByRole("button", { name: "Registrar vinho" }).click();
  const modal = page.getByRole("dialog", { name: "Adicionar à adega" });
  await modal.waitFor({ state: "visible" });
  const modalWidth = await modal.evaluate((element) => element.getBoundingClientRect().width);
  assert.ok(modalWidth <= pageWidth.viewport, "wine form must fit the mobile viewport");

  const ean = modal.getByLabel("EAN-13");
  const scanButton = modal.getByRole("button", { name: "Abrir câmera para ler o código" });
  const scanStyle = await scanButton.evaluate((element) => ({ fontSize: parseFloat(getComputedStyle(element).fontSize), height: element.getBoundingClientRect().height }));
  assert.ok(scanStyle.fontSize >= 12 && scanStyle.height >= 44, "o botão do scanner precisa ter texto visível e tamanho para toque");
  await ean.fill("7892500022444");
  await modal.getByRole("alert").filter({ hasText: "EAN-13 inválido" }).waitFor({ state: "visible" });
  await ean.fill("7892500022445");
  assert.equal(await modal.getByRole("button", { name: "Consultar" }).isDisabled(), true, "lookup must remain disabled without authenticated Neon");

  await scanButton.click();
  const scanner = page.getByRole("dialog", { name: "Scanner de código de barras" });
  await scanner.waitFor({ state: "visible" });
  await page.waitForFunction(() => {
    const video = document.querySelector(".scanner-preview video");
    const message = document.querySelector(".barcode-scanner [role=status]")?.textContent ?? "";
    return video?.srcObject instanceof MediaStream || /não foi possível|negado|nenhuma câmera|HTTPS/i.test(message);
  }, { timeout: 6000 }).catch(() => {});
  const activeScannerTracks = await scanner.locator("video").evaluate((video) => {
    const tracks = video.srcObject instanceof MediaStream ? video.srcObject.getTracks() : [];
    window.__scannerTracks = tracks;
    return tracks.length;
  });
  await scanner.getByRole("button", { name: "Cancelar scanner" }).click();
  await scanner.waitFor({ state: "hidden" });
  if (activeScannerTracks > 0) {
    const tracksReleased = await page.evaluate(() =>
      window.__scannerTracks?.every((track) => track.readyState === "ended") ?? false,
    );
    assert.equal(tracksReleased, true, "cancel must stop camera media tracks");
  }
  await modal.waitFor({ state: "visible" });

  await modal.getByPlaceholder("Ex.: Malbec Reserva").fill("Vinho de regressão local");
  await modal.getByPlaceholder("Ex.: Bodega del Valle").fill("Produtor de teste");
  const country = modal.getByLabel("País", { exact: true });
  await country.fill("franca");
  await country.blur();
  assert.equal(await country.inputValue(), "França", "o país conhecido deve ser padronizado");
  await modal.locator("button.picker-cell:not(:disabled)").first().click();
  const submitButton = modal.locator("button[type=submit].primary-button");
  assert.equal(await submitButton.isDisabled(), true, "safra desconhecida precisa de escolha explícita");
  await modal.getByPlaceholder("Ex.: 2020").fill("1899");
  assert.equal(await submitButton.isDisabled(), true, "safra inválida não pode avançar");
  await modal.getByLabel("Sem safra / não sei").check();
  await modal.getByLabel("Beber a partir de").fill("2021");
  await modal.getByLabel("Beber até").fill("2020");
  assert.equal(await submitButton.isDisabled(), true, "janela invertida não pode avançar");
  await modal.getByLabel("Beber a partir de").fill("2019");
  await modal.getByRole("checkbox", { name: /ao salvar, associar o EAN-13 7892500022445/ }).check();
  if (await submitButton.isDisabled()) {
    const selectedCount = await modal.locator("button.picker-cell[aria-pressed=true]").count();
    const shortage = await modal.locator(".picker-shortage").allInnerTexts();
    throw new Error(`Cadastro local não habilitou salvar. Selecionadas: ${selectedCount}. ${shortage.join(" ")}`);
  }
  await submitButton.click();
  const review = page.getByRole("dialog", { name: "Revise antes de salvar" });
  const reviewWidth = await review.evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth }));
  assert.ok(reviewWidth.scroll <= reviewWidth.client + 1, "revisão deve caber no celular sem rolagem horizontal");
  await review.getByText("Vinho de regressão local", { exact: true }).waitFor();
  await review.getByText("Sem safra / não sei", { exact: true }).waitFor();
  await review.getByText("França", { exact: true }).waitFor();
  await review.getByText(/Linha \d+ · Coluna \d+/).first().waitFor();
  await review.getByRole("button", { name: "Confirmar e adicionar" }).click();
  await page.getByRole("status").filter({ hasText: "garrafa adicionada à adega" }).waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Registrar vinho" }).click();
  const again = page.getByRole("dialog", { name: "Adicionar à adega" });
  await again.getByLabel("Nome, produtor ou safra").fill("regressao local");
  await again.getByRole("button", { name: "Buscar", exact: true }).click();
  await again.getByLabel("Vinhos da sua adega").getByRole("button", { name: /Vinho de regressão local/ }).click();
  assert.equal(await again.getByPlaceholder("Ex.: Malbec Reserva").inputValue(), "Vinho de regressão local");
  assert.equal(await again.getByPlaceholder("Ex.: Bodega del Valle").inputValue(), "Produtor de teste");
  await again.getByLabel("Sem safra / não sei").check();
  await again.locator("button.picker-cell:not(:disabled)").first().click();
  await again.getByRole("button", { name: "Revisar cadastro" }).click();
  const repeatReview = page.getByRole("dialog", { name: "Revise antes de salvar" });
  const confirmDuplicate = repeatReview.getByRole("button", { name: "Confirmar e adicionar" });
  assert.equal(await confirmDuplicate.isDisabled(), true, "duplicata exige confirmação explícita");
  await repeatReview.getByLabel(/Este vinho já existe/).check();
  await confirmDuplicate.click();
  await repeatReview.waitFor({ state: "hidden" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByLabel("Buscar vinho na adega").fill("7892500022445");
  await page.getByText("Vinho de regressão local", { exact: true }).waitFor();
  assert.equal(await page.locator("article.wine-list-row").count(), 1, "a associação confirmada deve persistir e permitir busca local pelo código");
  await page.getByLabel("Buscar vinho na adega").fill("");
  await page.getByRole("button", { name: /Prontos para beber/ }).click();
  await page.getByText("Vinho de regressão local", { exact: true }).waitFor({ state: "visible" });
  await page.getByText("Janela encerrada", { exact: true }).waitFor({ state: "visible" });
  await page.getByRole("button", { name: /no último ano ou após a janela/ }).waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Editar ficha de Vinho de regressão local" }).click();
  const editWine = page.getByRole("dialog", { name: "Editar vinho" });
  assert.equal(await editWine.getByLabel("Beber a partir de").inputValue(), "2019");
  await editWine.getByLabel("Beber a partir de").fill("");
  await editWine.getByLabel("Beber até").fill("");
  await editWine.getByRole("button", { name: "Salvar ficha" }).click();
  await page.getByRole("button", { name: /no último ano ou após a janela/ }).waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Ver todos os vinhos" }).click();
  await page.getByText("Vinho de regressão local", { exact: true }).waitFor();
  assert.deepEqual(blockedRequests, [], "local-only UI test must never reach Neon or external APIs");
  console.log(`UI local: EAN inválido bloqueado, scanner cancelável (${activeScannerTracks} tracks ativos antes do cancelamento), safra explícita, revisão, confirmação de duplicata e persistência aprovados; nenhuma API externa foi chamada.`);
} finally {
  await browser?.close();
  server.kill();
}
