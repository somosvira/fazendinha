import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { criarSessao, revogarSessao } from "../src/services/auth/sessao.ts";
import { hojeFazenda } from "../src/services/pecuaria/rebanho/regras.ts";
import { ACESSO_IA_METAS_ATIVO } from "../src/featureFlags.ts";
import { PAPEIS } from "../src/services/auth/papeis.ts";

export async function executar({ page, verificar, base, sitio, prisma, token }) {
  const abrir = caminho => page.goto(base + caminho, { waitUntil: "domcontentloaded" });
  const botao = name => page.getByRole("button", { name, exact: true });
  const alertas = "/pecuaria/rebanho/alertas";
  const colunas = "/api/colunas";
  const painel = "**/api/gerencial/resumo**";

  if (!ACESSO_IA_METAS_ATIVO) await verificar("Acessos · redirecionar IA e Metas suspensas sem disparar consultas", async () => {
    const feitas = [];
    const acompanhar = req => {
      const caminho = new URL(req.url()).pathname;
      if (/^\/api\/(assistente|metas)(\/|$)/.test(caminho)) feitas.push(caminho);
    };
    page.on("request", acompanhar);
    try {
      for (const recurso of ["assistente", "metas"]) {
        await page.goto(base + "/" + recurso, { waitUntil: "networkidle" });
        assert.doesNotMatch(new URL(page.url()).pathname, /^\/(assistente|metas|signin)(\/|$)/);
        assert.ok((await page.locator("#main-content").innerText()).trim().length > 10);
        const bloqueio = await page.request.get(base + "/api/" + recurso, { headers: { Authorization: "Bearer " + token } });
        assert.equal(bloqueio.status(), 503);
        assert.equal((await bloqueio.json()).code, "FEATURE_DISABLED");
      }
      assert.deepEqual(feitas, []);
    } finally {
      page.off("request", acompanhar);
    }
  });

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

  await verificar("Reprodução · compartilhar colunas de manejo e preservar a consulta do gestor", async () => {
    const tabela = "reproducao.manejo";
    const rota = "/pecuaria/reproducao?rotina=ciclos&visao=filas";
    const previa = page.locator(".editor-colunas-previa");
    const abrirEditor = async () => {
      await abrir(rota);
      await page.locator(".manejo-v4").getByRole("button", { name: "Colunas", exact: true }).click();
      await previa.waitFor();
    };
    const gravar = async (nome, metodo) => {
      const retorno = page.waitForResponse(r => r.request().method() === metodo && new URL(r.url()).pathname === colunas + "/" + tabela);
      await botao(nome).click();
      assert.ok((await retorno).ok());
      await previa.waitFor({ state: "hidden" });
    };
    await abrirEditor();
    const padrao = await previa.locator("li").allTextContents();
    assert.ok(padrao.includes("Aptidão"));
    assert.equal(await botao("Tirar Animal").count(), 0);
    await botao("Tirar Aptidão").click();
    await gravar("Salvar para a fazenda", "PUT");
    const salvo = await prisma.configuracaoColunasTabela.findUniqueOrThrow({ where: { tabela } });
    assert.ok(salvo.colunas.includes("animal"));
    assert.ok(!salvo.colunas.includes("aptidao"));

    const gestor = await prisma.usuario.create({ data: {
      nome: "Consulta de manejo", email: randomUUID() + "@example.invalid",
      papel: "gestor", ...PAPEIS.gestor, status: "ATIVO",
    }, select: { id: true } });
    const acesso = await criarSessao(gestor.id);
    const headers = { Authorization: "Bearer " + acesso };
    const perfil = await page.request.get(base + "/api/auth/me", { headers });
    assert.ok(perfil.ok());
    const { usuario } = await perfil.json();
    const outra = await page.context().browser().newPage({
      locale: "pt-BR", viewport: { width: 1366, height: 900 },
      storageState: { cookies: [], origins: [{ origin: base, localStorage: [
        { name: "rionovo:auth-token", value: acesso },
        { name: "rionovo:usuario", value: JSON.stringify(usuario) },
        { name: "terrano:sitio-ativo:" + gestor.id, value: String(sitio.id) },
      ] }] },
    });
    try {
      outra.setDefaultTimeout(12_000);
      await outra.goto(base + rota);
      const manejo = outra.locator(".manejo-v4");
      await manejo.getByText(/Colunas definidas por/).waitFor();
      assert.equal(await manejo.getByRole("button", { name: "Colunas" }).count(), 0);
      assert.equal(await manejo.getByRole("columnheader", { name: /Aptidão/ }).count(), 0);
      const destino = base + colunas + "/" + tabela;
      assert.equal((await outra.request.put(destino, { headers, data: { colunas: ["animal", "aptidao"] } })).status(), 403);
      assert.equal((await outra.request.delete(destino, { headers })).status(), 403);
    } finally {
      await outra.close();
      await revogarSessao(acesso);
    }
    await abrirEditor();
    assert.deepEqual(await previa.locator("li").allTextContents(), padrao.filter(c => c !== "Aptidão"));
    await gravar("Restaurar padrão", "DELETE");
    await abrirEditor();
    assert.deepEqual(await previa.locator("li").allTextContents(), padrao);
    await botao("Cancelar").click();
  }, true);

  await verificar("Reprodução · previsões e regras equivalentes ao painel por sítio", async () => {
    const path = "/api/pecuaria/rebanho/reproducao";
    const sitios = await prisma.propriedade.findMany({ where: { ativo: true }, select: { id: true } });
    assert.ok(sitios.length >= 2);
    for (const { id } of sitios) {
      const consultar = async parametro => {
        const resposta = await page.request.get(base + path + parametro, {
          headers: { Authorization: "Bearer " + token, "X-Propriedade-Id": String(id) },
        });
        assert.ok(resposta.ok());
        return resposta.json();
      };
      const completo = await consultar("");
      const manejo = await consultar("?recorte=filas-manejo");
      const matrizes = await consultar("?recorte=matrizes-programacao");
      const previsto = await consultar("?recorte=partos-previstos");
      const regras = await consultar("?recorte=regras-sanitarias");
      const comparar = itens => itens.slice().sort((a, b) => a.id.localeCompare(b.id));
      const vigentes = completo.animais.filter(a => a.situacao === "GESTANTE" && a.gestacao?.status === "VALIDO" && !a.gestacao.encerradaEm)
        .map(({ animalId, brinco, nome, situacao, gestacao }) => ({
          animalId, brinco, nome, situacao,
          gestacao: { id: gestacao.id, status: gestacao.status, encerradaEm: null, previsaoParto: gestacao.previsaoParto },
        }));
      const porAnimal = (a, b) => a.animalId.localeCompare(b.animalId);
      const paraManejo = completo.animais.map(a => ({
        animalId: a.animalId, situacao: a.situacao, partos: a.partos, tentativasCiclo: a.tentativasCiclo,
        temHistoricoReprodutivo: a.temHistoricoReprodutivo, pendenciasContexto: a.pendenciasContexto,
        gestacao: a.gestacao && { id: a.gestacao.id },
        ultimaTentativa: a.ultimaTentativa && { data: a.ultimaTentativa.data },
        restricoes: a.restricoes.map(({ id }) => ({ id })),
        resumoAcompanhamento: { referencia: a.resumoAcompanhamento.referencia?.tipo ?? null },
      }));
      const hoje = hojeFazenda();
      const avaliadas = itens => itens.map(a => [a.animalId, a.data, a.status].join("/")).sort();
      assert.deepEqual(manejo.animais.sort(porAnimal), paraManejo.sort(porAnimal));
      assert.deepEqual(avaliadas(manejo.avaliacoes), avaliadas(completo.avaliacoes.filter(a => a.status === "VALIDO" && a.data.slice(0, 10) <= hoje)));
      const candidatas = completo.animais.map(({ animalId, brinco, nome, restricoes }) => ({
        animalId, brinco, nome, temRestricao: restricoes.length > 0,
      }));
      assert.deepEqual(matrizes.sort(porAnimal), candidatas.sort(porAnimal));
      assert.deepEqual(previsto.animais.sort(porAnimal), vigentes.sort(porAnimal));
      assert.deepEqual(comparar(regras.regrasSanitarias), comparar(completo.regrasSanitarias));
      assert.deepEqual(Object.keys(previsto), ["animais"]);
      assert.deepEqual(Object.keys(regras), ["regrasSanitarias"]);
      const bytes = [completo, previsto, regras, matrizes, manejo].map(x => Buffer.byteLength(JSON.stringify(x)));
      console.log("PAINEL_REPRODUCAO", id === sitio.id ? "principal" : "outro", vigentes.length, ...bytes);
    }
  });

  await verificar("Partos previstos · abrir o registro somente da matriz escolhida", async () => {
    const caminho = "/api/pecuaria/rebanho/reproducao";
    const pedidos = [];
    const acompanhar = r => {
      const url = new URL(r.url());
      if (url.pathname === caminho) pedidos.push(url.searchParams);
    };
    page.on("request", acompanhar);
    try {
      await abrir("/pecuaria/reproducao?rotina=partos");
      const area = page.getByRole("region", { name: "Partos previstos" });
      const acao = area.getByRole("button", { name: "Registrar parto" }).first();
      await acao.waitFor();
      assert.deepEqual(pedidos.map(p => p.get("recorte")), ["partos-previstos"]);
      await acao.click();
      await page.getByRole("dialog").getByText("Data observada do parto").first().waitFor();
      assert.equal(pedidos.length, 2);
      assert.ok(pedidos[1].get("animalId"));
    } finally {
      page.off("request", acompanhar);
    }
  }, true);

  await verificar("Visitas · recuperar a lista de responsáveis e alternar pessoa externa e equipe", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const caminho = "/api/pecuaria/rebanho/responsaveis";
    await page.route("**" + caminho, r => r.abort(), { times: 1 });
    await abrir("/pecuaria/visitas/nova");
    const campo = page.locator("#visita-responsavel");
    await page.getByText(/Não foi possível carregar as pessoas da fazenda/).waitFor();
    await campo.click();
    await page.locator('[role="option"][data-value="externo"]').click();
    const nome = page.locator("#visita-responsavel-externo");
    await nome.fill("Pessoa de fora");
    const resposta = page.waitForResponse(r => r.url().endsWith(caminho));
    await botao("Tentar novamente").click();
    assert.ok((await resposta).ok());
    assert.equal(await nome.inputValue(), "Pessoa de fora");
    await campo.click();
    await page.getByRole("option", { name: /\(você\)/ }).first().click();
    await nome.waitFor({ state: "hidden" });
    assert.match(await campo.innerText(), /você/);
  }, true);
}
