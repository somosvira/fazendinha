import assert from "node:assert/strict";

export async function executar({ page, verificar, base, sitio }) {
  const abrir = caminho => page.goto(base + caminho, { waitUntil: "domcontentloaded" });
  const botao = name => page.getByRole("button", { name, exact: true });
  const alertas = "/pecuaria/rebanho/alertas";
  const colunas = "/api/colunas";
  const painel = "**/api/gerencial/resumo**";

  await verificar("Painel · espera, escopo e limite de período antes da consulta", async () => {
    const feitas = [];
    const acompanhar = r => feitas.push(new URL(r.url()).pathname);
    page.on("request", acompanhar);
    const { promise, resolve } = Promise.withResolvers();
    const atrasar = async route => { await promise; await route.continue(); };
    await page.route(painel, atrasar, { times: 1 });
    try {
      await abrir("/gerencial");
      await page.getByRole("status", { name: "Consultando as fontes do painel" }).waitFor();
      resolve();
      await page.locator(".ger-contexto").filter({ hasText: sitio.nome }).waitFor();
      await botao("Selecionar período").click();
      const campos = page.locator("#form-periodo-gerencial input");
      await campos.first().fill("01/01/2023");
      await campos.last().fill("02/01/2025");
      await page.getByText("Escolha um período de até 366 dias.").waitFor();
      assert.ok(await botao("Aplicar período").isDisabled());
      assert.equal(feitas.filter(p => p === "/api/gerencial/resumo").length, 1);
      assert.ok(!feitas.includes(colunas));
    } finally {
      resolve();
      await page.unroute(painel, atrasar);
      page.off("request", acompanhar);
    }
  }, true);

  await page.setViewportSize({ width: 320, height: 690 });
  await verificar("Alertas · resumo em uma linha no celular", async () => {
    await abrir(alertas);
    await botao("Ver animais").first().waitFor();
    const cards = page.locator(".alertas-indicadores .dashboard-indicador");
    const posicoes = await cards.evaluateAll(lista => lista.map(c => Math.round(c.getBoundingClientRect().y)));
    assert.equal(posicoes.length, 3);
    assert.equal(new Set(posicoes).size, 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }, true);

  await verificar("Alertas · busca agrupada, resultado vazio e limpeza", async () => {
    await abrir(alertas);
    await botao("Ver animais").first().waitFor();
    const consultas = [];
    const acompanhar = r => {
      const url = new URL(r.url());
      if (url.pathname === "/api" + alertas && url.searchParams.has("busca")) consultas.push(url.searchParams.get("busca"));
    };
    page.on("request", acompanhar);
    try {
      const campo = page.getByRole("textbox", { name: "Buscar animal ou cuidado" }).or(page.getByRole("searchbox", { name: "Buscar animal ou cuidado" }));
      await campo.pressSequentially("qzinexistente");
      await page.getByText("Nenhum alerta com estes filtros").waitFor();
      assert.deepEqual(consultas, ["qzinexistente"]);
      await botao("Limpar filtros").last().click();
      await botao("Ver animais").first().waitFor();
      assert.equal(await campo.inputValue(), "");
    } finally {
      page.off("request", acompanhar);
    }
  }, true);

  await verificar("Alertas · participante, origem do cuidado e retorno ao histórico", async () => {
    await abrir(alertas);
    await botao("Ver animais").first().click();
    await botao("Ver detalhes").first().click();
    const detalhe = page.locator(".alerta-detalhe .alerta-topo");
    await detalhe.waitFor();
    await page.keyboard.press("Escape");
    await detalhe.waitFor({ state: "hidden" });
    await page.getByLabel("Buscar animal neste cuidado", { exact: true }).fill("qzinexistente");
    await botao("Limpar busca").click();
    await botao("Ver detalhes").first().waitFor();
    await botao("Voltar aos cuidados").click();
    await botao("Histórico de alertas").click();
    await botao("Voltar aos cuidados ativos").click();
    await botao("Ver animais").first().waitFor();
  }, true);

  await page.setViewportSize({ width: 1366, height: 900 });
  await verificar("Rebanho · recuperar, personalizar, recarregar e restaurar colunas", async () => {
    const rota = "/pecuaria/rebanho/animais";
    const previa = page.locator(".editor-colunas-previa");
    const titulos = () => previa.locator("li").allTextContents();
    const editor = async () => {
      await botao("Colunas").click();
      await previa.waitFor();
      return titulos();
    };
    const gravar = async (nome, metodo) => {
      const retorno = page.waitForResponse(r => r.request().method() === metodo && new URL(r.url()).pathname.startsWith(colunas + "/"));
      await botao(nome).click();
      assert.ok((await retorno).ok());
      await previa.waitFor({ state: "hidden" });
    };
    await page.route("**" + colunas, r => r.abort(), { times: 1 });
    await abrir(rota);
    await botao("Recarregar colunas").click();
    const padrao = await editor();
    assert.ok(padrao.length > 0);
    await page.getByRole("button", { name: /^Pôr / }).first().click();
    const alteradas = await titulos();
    assert.equal(alteradas.length, padrao.length + 1);
    await gravar("Salvar para a fazenda", "PUT");
    await abrir(rota);
    assert.deepEqual(await editor(), alteradas);
    await gravar("Restaurar padrão", "DELETE");
    await abrir(rota);
    assert.deepEqual(await editor(), padrao);
    await botao("Cancelar").click();
  }, true);
}
