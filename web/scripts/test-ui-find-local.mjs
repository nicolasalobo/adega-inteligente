import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

// Encontrar vinho (docs/MVP.md 3.3.2) na demonstração local: busca sem acento, filtro por país
// e localização que abre o mapa com a posição destacada, em até 3 toques a partir da tela inicial.
const baseUrl = "http://localhost:3105";
const chromePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3105"], {
  cwd: process.cwd(),
  env: { ...process.env, NEXT_PUBLIC_NEON_DATABASE_URL: "", NEXT_TELEMETRY_DISABLED: "1" },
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

  browser = await chromium.launch({ headless: true, executablePath: chromePath });
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => localStorage.getItem("adega-inteligente:local-prototype:v1") !== null);
    await page.evaluate(() => {
      const key = "adega-inteligente:local-prototype:v1";
      const state = JSON.parse(localStorage.getItem(key));
      state.barcodes = [{ wineId: "wine-pinot-noir", ean13: "7892500022445" }];
      localStorage.setItem(key, JSON.stringify(state));
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    const scannerButton = page.getByRole("button", { name: "Ler código para encontrar vinho" });
    if (viewport.width === 390) {
      const dimensions = await scannerButton.evaluate((button) => ({ width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height, font: parseFloat(getComputedStyle(button).fontSize) }));
      assert.ok(dimensions.width >= 44 && dimensions.height >= 44 && dimensions.font >= 12, "leitor precisa ser acessível no celular");
    }
    await scannerButton.click();
    await page.getByRole("dialog", { name: "Scanner de código de barras" }).getByRole("button", { name: "Cancelar scanner" }).click();
    await page.getByLabel("Buscar vinho na adega").fill("7892500022445");
    await page.getByRole("status").filter({ hasText: "Busca por código na sua adega" }).waitFor();
    assert.equal(await page.locator("article.wine-list-row").count(), 1, "EAN deve encontrar a ficha associada");
    await page.getByText("Pinot Noir", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Abrir no mapa: Brancos & especiais · Linha 1 · Coluna 2" }).click();
    assert.equal(await page.locator(".shelf-cell.selected.dimmed").count(), 0, "vinho encontrado por EAN permanece destacado no mapa");
    await page.getByLabel("Buscar vinho na adega").fill("");
    let taps = 0;

    // Uma busca sem resultados leva o termo ao cadastro, inclusive no celular.
    await page.getByLabel("Buscar vinho na adega").fill("Vinho desconhecido");
    const nameRegistration = page.getByRole("button", { name: "Buscar este nome no cadastro" });
    await nameRegistration.waitFor();
    if (viewport.width === 390) {
      const height = await nameRegistration.evaluate(element => element.getBoundingClientRect().height);
      assert.ok(height >= 44, "a ação de cadastro deve ser fácil de tocar");
    }
    await nameRegistration.click();
    const addDialog = page.getByRole("dialog", { name: "Adicionar à adega" });
    assert.equal(await addDialog.getByLabel("Nome, produtor ou safra").inputValue(), "Vinho desconhecido");
    await addDialog.getByRole("button", { name: "Fechar" }).click();
    await page.getByLabel("Buscar vinho na adega").fill("8436559528924");
    await page.getByRole("button", { name: "Cadastrar com este código" }).click();
    assert.equal(await addDialog.getByLabel("EAN-13", { exact: true }).inputValue(), "8436559528924");
    await addDialog.getByText(/Conferi no rótulo: ao salvar, associar/).waitFor();
    await addDialog.getByRole("button", { name: "Fechar" }).click();
    await page.getByLabel("Buscar vinho na adega").fill("");

    await page.getByRole("button", { name: "Meus vinhos" }).click(); taps += 1;
    await page.getByLabel("Buscar vinho na adega").fill("franca");
    await page.getByText("Pinot Noir", { exact: true }).waitFor();
    assert.equal(await page.locator("article.wine-list-row").count(), 1, "'franca' deve encontrar só o vinho da França");

    await page.getByLabel("Buscar vinho na adega").fill("");
    const countries = page.getByRole("group", { name: "Filtrar por país" });
    await countries.getByRole("button", { name: /^Brasil/ }).click();
    assert.equal(await page.locator("article.wine-list-row").count(), 3, "filtro Brasil deve mostrar os 3 vinhos brasileiros");
    await countries.getByRole("button", { name: /^Todos/ }).click();

    await page.getByLabel("Buscar vinho na adega").fill("franca");
    await page.getByRole("button", { name: "Abrir no mapa: Brancos & especiais · Linha 1 · Coluna 2" }).click(); taps += 1;
    const selected = page.locator(".shelf-cell.selected");
    await selected.waitFor();
    assert.equal(await selected.getAttribute("aria-label"), "Brancos & especiais, linha 1, coluna 2, Pinot Noir de Domaine des Pins");
    assert.ok(taps <= 3, `garrafa encontrada em ${taps} toques; o limite é 3`);
    if (viewport.width === 390) {
      const moveButton = page.getByRole("button", { name: "Mover", exact: true });
      const moveStyle = await moveButton.evaluate((element) => ({ fontSize: parseFloat(getComputedStyle(element).fontSize), height: element.getBoundingClientRect().height }));
      assert.ok(moveStyle.fontSize >= 12 && moveStyle.height >= 44, "ação Mover deve ter texto visível e alvo adequado no celular");
      await page.getByRole("button", { name: "Editar ficha", exact: true }).click();
      await page.getByRole("dialog", { name: "Editar vinho" }).getByRole("button", { name: "Cancelar" }).click();
      await page.getByRole("button", { name: "Nova prateleira", exact: true }).click();
      const editor = page.getByRole("dialog", { name: "Nova prateleira" });
      await editor.getByLabel("Nome da prateleira").fill("Mapa grande");
      await editor.getByLabel("Linhas").selectOption("20");
      await editor.getByLabel("Colunas").selectOption("10");
      await editor.getByRole("button", { name: /Organizar por critério/ }).click();
      await editor.getByText("Preencher várias colunas de uma vez").click();
      await editor.getByLabel("Valor para o intervalo").fill("Estados Unidos");
      await editor.getByRole("button", { name: "Aplicar ao intervalo" }).click();
      await editor.locator(".rule-preview").getByText("Coluna 2", { exact: true }).waitFor();
      await editor.getByRole("button", { name: "Criar prateleira" }).click();
      await editor.getByRole("alert").filter({ hasText: "Preencha exatamente 10 categorias" }).waitFor();
      await editor.getByLabel("Valor para o intervalo").fill("Brasil");
      await editor.getByLabel("Da coluna").fill("2");
      await editor.getByLabel("Até a coluna").fill("10");
      await editor.getByRole("button", { name: "Aplicar ao intervalo" }).click();
      assert.equal(await editor.getByLabel("Valores na ordem da prateleira").inputValue(), ["Estados Unidos", ...Array(9).fill("Brasil")].join(", "));
      await editor.getByRole("button", { name: "Criar prateleira" }).click();
      const grid = page.locator(".shelf-grid");
      assert.equal(await grid.locator(".shelf-cell").count(), 200);
      assert.equal(await page.getByLabel("Categorias das colunas").locator("span").count(), 10);
      const aligned = await page.evaluate(() => {
        const labels = [...document.querySelectorAll(".rack-column-rules span")];
        const cells = [...document.querySelectorAll(".shelf-grid .shelf-cell")].slice(0, 10);
        return labels.every((label, index) => Math.abs(label.getBoundingClientRect().left - cells[index].getBoundingClientRect().left) < 1);
      });
      assert.equal(aligned, true, "categorias devem ficar alinhadas às posições, inclusive com nomes longos");
      const cellSize = await grid.locator(".shelf-cell").first().evaluate((element) => ({ width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height }));
      assert.ok(cellSize.width >= 44 && cellSize.height >= 44, "posições do mapa precisam ter pelo menos 44px");
      const scroll = await page.locator(".rack-content").evaluate((element) => ({ width: element.clientWidth, content: element.scrollWidth }));
      assert.ok(scroll.content > scroll.width, "mapa grande deve permitir rolagem horizontal");
      const lastCell = page.getByRole("button", { name: "Mapa grande, linha 20, coluna 10, posição livre" });
      await lastCell.click();
      await page.getByText("Um espaço esperando por um vinho.").waitFor();
      await page.waitForFunction(() => {
        const panel = document.querySelector(".position-panel");
        return panel && panel.getBoundingClientRect().top < window.innerHeight;
      });
      const width = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
      assert.equal(width.viewport, width.document, "mapa grande não deve quebrar a largura da página");
    }
    await page.close();
  }
  console.log("UI local encontrar vinho: busca sem acento, filtro por país e localização abrindo o mapa destacado em 2 toques (desktop e celular) aprovados.");
} finally {
  await browser?.close();
  server.kill();
}
