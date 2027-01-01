// Exercícios do navegador contra o app real. O executor da suíte cria o contexto
// autenticado e descarta o banco de CI, inclusive as propostas sintéticas abaixo.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { definicaoModelo, secao, textoCSV, vazio } from "../../client/src/relatorios/dados.ts";
import { deslocar, diretorio, schemaManifesto } from "../prisma/seed/contexto.ts";

const botao = (raiz, name) => raiz.getByRole("button", { name, exact: true });

async function gravar(page, caminho, acao, metodo = "POST") {
  const [resposta] = await Promise.all([
    page.waitForResponse(r => r.request().method() === metodo && new URL(r.url()).pathname === caminho),
    acao(),
  ]);
  assert.ok(resposta.ok(), caminho + " HTTP " + resposta.status() +
    (resposta.ok() ? "" : " " + (await resposta.text()).slice(0, 350)));
  return resposta.status() === 204 ? undefined : resposta.json();
}

async function escolher(page, campo, id) {
  await page.getByRole("combobox", { name: campo, exact: true }).click();
  await page.locator('[role="option"][data-value="' + id + '"]').click();
}

async function conferirLargura(page) {
  const [largura, janela] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  assert.ok(largura <= janela + 1, "Página com rolagem horizontal: " + largura + " px para " + janela + " px");
}

async function noCelular(page, tarefa, width = 360) {
  const original = page.viewportSize();
  try {
    await page.setViewportSize({ width, height: 780 });
    await tarefa();
    await conferirLargura(page);
  } finally {
    if (original) await page.setViewportSize(original);
  }
}

async function baixar(page, formato, extensao) {
  const [arquivo] = await Promise.all([
    page.waitForEvent("download"),
    botao(page, "Baixar " + formato).click(),
  ]);
  assert.equal(await arquivo.failure(), null);
  assert.ok(arquivo.suggestedFilename().endsWith("." + extensao));
  const bytes = await readFile(await arquivo.path());
  assert.ok(bytes.length > 60, "Arquivo vazio: " + extensao);
  return bytes;
}

// A mesma definição enviada pelo editor. Medir a ida e volta HTTP separada do
// tempo de navegação, inclusive nas fontes que não têm registros nesta seed.
function casosCatalogo(catalogo) {
  const fontes = new Map(catalogo.fontes.map(f => [f.id, f]));
  return [
    ...catalogo.modelos.flatMap(m => [undefined, ...(m.variacoes ?? [])].map(v => ({
      tipo: v ? "variacao" : "modelo", id: v?.id ?? m.id, eixo: m.eixo ?? fontes.get(m.fonte).eixo,
      definicao: definicaoModelo(m, v), rota: "/modelos/" + m.id + (v ? "?variacao=" + v.id : ""),
    }))),
    ...catalogo.fontes.map(f => ({
      tipo: "fonte", id: f.id, eixo: f.eixo, rota: "/novo?fonte=" + f.id,
      definicao: { ...vazio(), nome: f.nome, secoes: [secao(f, f.campos.map(k => k.id))] },
    })),
  ];
}

function resumir(consultas) {
  const tempos = consultas.map(c => c.ms).sort((a, b) => a - b);
  const fontes = consultas.filter(c => c.tipo === "fonte");
  return {
    consultas: consultas.length, falhas: consultas.filter(c => c.erro).length,
    comDados: consultas.filter(c => c.total > 0).length,
    fontes: fontes.length, campos: fontes.reduce((n, c) => n + c.colunas, 0),
    modelos: consultas.filter(c => c.tipo === "modelo").length,
    variacoes: consultas.filter(c => c.tipo === "variacao").length,
    p50Ms: tempos[Math.ceil(tempos.length * .50) - 1],
    p95Ms: tempos[Math.ceil(tempos.length * .95) - 1], maxMs: tempos.at(-1),
  };
}

async function conferirCatalogo({ page, prisma, verificar, base, sitio, usuario, token, periodo }) {
  const consultas = [];
  const projecoes = ["iep", "espera", "perdas", "concepcoes", "indicadores"];
  const isoladas = new Map();
  let reproducao;
  let casosPrincipais = [];
  let lerPrincipal;
  async function consultar(local) {
    const modo = local.modoFinanceiro;
    const headers = {
      Authorization: "Bearer " + token, "X-Relatorio-Usuario": String(usuario.id),
      "X-Propriedade-Id": String(local.id), "X-Relatorio-Sitios": String(local.id),
    };
    async function pedir(rota, data) {
      const r = await page.request.fetch(base + "/api/relatorios/" + rota, {
        headers, method: data ? "POST" : "GET", data,
      });
      try {
        assert.match(r.headers()["cache-control"] ?? "", /no-store/);
        const corpo = await r.json();
        assert.ok(r.ok(), "HTTP " + r.status() + " " + (corpo.error ?? ""));
        return corpo;
      } finally {
        await r.dispose();
      }
    }
    const catalogo = await pedir("catalogo");
    assert.equal(catalogo.propriedadeId, local.id);
    assert.equal(catalogo.usuarioId, usuario.id);
    assert.deepEqual(catalogo.sitios.map(s => s.id), [local.id]);
    const casos = casosCatalogo(catalogo);
    if (local.id === sitio.id) {
      casosPrincipais = casos;
      lerPrincipal = pedir;
    }
    for (const { tipo, id, eixo, definicao } of casos) {
      const [s] = definicao.secoes;
      const registro = { modo, eixo, tipo, id, nome: definicao.nome, fonte: s.fonte, colunas: s.colunas.length };
      const inicio = performance.now();
      try {
        const { tabelas } = await pedir("consulta", { definicao: { ...definicao, ...periodo }, porPagina: 3 });
        assert.equal(tabelas.length, 1);
        const [t] = tabelas;
        assert.ok(Number.isSafeInteger(t.total) && t.total >= 0);
        assert.equal(t.linhas.length, Math.min(3, t.total));
        assert.ok(t.linhas.every(l => l.length === registro.colunas));
        registro.total = t.total;
        if (local.id === sitio.id && projecoes.includes(id)) isoladas.set(id, t);
      } catch (e) {
        registro.erro = e.message.split("\n")[0].replaceAll(/\b[a-f0-9]{64}\b/gi, "[oculto]");
      }
      registro.ms = Math.round(performance.now() - inicio);
      consultas.push(registro);
    }
    // Pisos do inventário publicado. Uma regressão no catálogo não pode
    // reduzir a quantidade de casos e ainda passar como cobertura completa.
    const resumo = resumir(consultas.filter(c => c.modo === modo));
    const [fontes, campos, modelos] = modo === "CONTAS" ? [98, 1387, 42] : [97, 1366, 41];
    assert.ok(resumo.fontes >= fontes && resumo.campos >= campos && resumo.modelos + resumo.variacoes >= modelos,
      "Catálogo incompleto " + JSON.stringify(resumo));
    assert.deepEqual(consultas.filter(c => c.modo === modo && c.erro), []);
  }
  await verificar("Relatórios · API de fontes, modelos e variações em Contas", () => consultar(sitio));
  await verificar("Relatórios · API · cinco seções de reprodução juntas e separadas", async () => {
    assert.equal(isoladas.size, projecoes.length);
    const secoes = projecoes.map(id => casosPrincipais.find(c => c.id === id).definicao.secoes[0]);
    const definicao = { ...vazio(), ...periodo, nome: "Reprodução QA", secoes };
    const inicio = performance.now();
    const { tabelas } = await lerPrincipal("consulta", { definicao, porPagina: 3 });
    const agrupadasMs = Math.round(performance.now() - inicio);
    assert.deepEqual(tabelas, projecoes.map(id => isoladas.get(id)));
    const separadasMs = consultas.filter(c => projecoes.includes(c.id)).reduce((s, c) => s + c.ms, 0);
    reproducao = { fontes: projecoes, separadasMs, agrupadasMs };
    console.log("RELATORIOS_REPRODUCAO", JSON.stringify(reproducao));
  });
  const gastos = await prisma.propriedade.create({ data: {
    nome: "Gastos QA " + randomUUID().slice(0, 7), modoFinanceiro: "GASTOS",
  } });
  try {
    await verificar("Relatórios · API de fontes, modelos e variações em Gastos", () => consultar(gastos));
    await verificar("Relatórios · consolidar sem gravar e isolar modelos e emissões por sítio",
      () => conferirSitios({ page, prisma, base, sitio, gastos, usuario, token, periodo }));
  } finally {
    await prisma.propriedade.update({ where: { id: gastos.id }, data: { ativo: false } });
  }
  const resumo = Object.entries(Object.groupBy(consultas, c => c.modo)).map(([modo, grupo]) => ({
    modo, ...resumir(grupo),
  }));
  const eixos = Array.from(Map.groupBy(consultas, c => c.modo + "/" + c.eixo).values(), grupo => ({
    modo: grupo[0].modo, eixo: grupo[0].eixo, ...resumir(grupo),
  }));
  console.log("RELATORIOS_CATALOGO", JSON.stringify(resumo));
  const valores = lerPrincipal
    ? await conferirValores(prisma, verificar, sitio.id, periodo, casosPrincipais, lerPrincipal)
    : {};
  console.log("RELATORIOS_VALORES", JSON.stringify(valores));
  await writeFile(join(process.env.RUNNER_TEMP, "homologacao", "relatorios-catalogo.json"),
    JSON.stringify({ periodo, resumo, eixos, consultas, reproducao, valores }, null, 2));

  await verificar("Relatórios · compartilhar com gestor, limitar a edição e revalidar o acesso à fonte",
    () => conferirGestor({ page, prisma, base, sitio, token, periodo }));

  await verificar("Relatórios · API e banco · recusar emissão vazia e filtro sem coluna", async () => {
    const solicitacao = randomUUID();
    const fonte = consultas.find(c => c.modo === sitio.modoFinanceiro && c.tipo === "fonte" && c.total === 0);
    assert.ok(fonte, "A seed deve incluir uma fonte vazia.");
    const definicao = { ...casosPrincipais.find(c => c.id === fonte.id).definicao, ...periodo };
    await assert.rejects(lerPrincipal("emissoes", { definicao, solicitacao }), /HTTP 422 Não há registros/);
    const [s] = definicao.secoes;
    const filtros = [{ indice: s.colunas.length, op: "igual", valor: "QA" }];
    const invalida = { ...definicao, secoes: [{ ...s, filtros }] };
    await assert.rejects(lerPrincipal("emissoes", { definicao: invalida, solicitacao }), /HTTP 422 Coluna de filtro/);
    assert.equal(await prisma.emissaoRelatorioCentral.count({ where: { solicitacao } }), 0);
  });

  await verificar("Relatórios · baixar CSV grande com quatro seções e repetir emissão sem duplicar", async () => {
    // No início do mês há menos fechamentos de nutrição. Inclua o rebanho
    // para exercitar o worker mesmo nesses dias, sem repetir linhas ou colunas.
    const fontes = ["est-movimentos", "custos", "qualidade", "animais"];
    const secoes = fontes.map(f => casosPrincipais.find(c => c.id === f).definicao.secoes[0]);
    const definicao = { ...vazio(), ...periodo, nome: "Exportação completa QA", secoes };
    const solicitacao = randomUUID();
    const r = await lerPrincipal("emissoes", { definicao, solicitacao });
    assert.deepEqual(r.definicao.secoes.map(s => s.fonte), fontes);
    assert.equal(r.tabelas.length, fontes.length);
    assert.ok(r.tabelas.every(t => t.total > 0), "Cada seção deve contribuir com dados para o CSV.");
    const celulas = r.tabelas.reduce((n, t, i) => n + t.total * r.definicao.secoes[i].colunas.length, 0);
    assert.ok(celulas > 25_000, `A seed deve superar 25.000 células para exportar em segundo plano. Obtidas: ${celulas}.`);
    const repetida = await lerPrincipal("emissoes", { definicao, solicitacao });
    assert.equal(repetida.id, r.id);
    assert.equal(await prisma.emissaoRelatorioCentral.count({ where: { solicitacao } }), 1);
    await page.goto(base + "/relatorios/modelos/" + r.id, { waitUntil: "domcontentloaded" });
    await page.locator("#main-content").getByRole("heading", { name: "Resultado salvo" }).waitFor();
    const [bytes] = await Promise.all([baixar(page, "CSV", "csv"), page.waitForEvent("worker")]);
    assert.ok(bytes.equals(Buffer.from(textoCSV(await lerPrincipal("catalogo"), r))),
      "O CSV baixado diverge do conteúdo integral da emissão.");
    console.log("RELATORIOS_CSV", JSON.stringify({ secoes: secoes.length, celulas, bytes: bytes.length }));
  });

  // Abrir cada modelo do sistema e suas variações no navegador. Nos eixos
  // sem modelos, abrir uma fonte pelo mesmo link usado pelas telas de origem.
  const main = page.locator("#main-content");
  for (const [eixo, grupo] of Map.groupBy(casosPrincipais, c => c.eixo)) {
    const modelos = grupo.filter(c => c.tipo !== "fonte");
    const casos = modelos.length ? modelos : grupo.slice(0, 1);
    await verificar("Relatórios · " + eixo + " · " + casos.length + " prévia(s) no navegador", async () => {
      for (const { rota, definicao, tipo } of casos) {
        const { tabelas: [tabela] } = await gravar(page, "/api/relatorios/consulta",
          () => page.goto(base + "/relatorios" + rota, { waitUntil: "domcontentloaded" }));
        await main.getByRole("heading", { level: 1, name: definicao.nome, exact: true }).waitFor();
        const secao = main.locator(".cr-tabela");
        await secao.getByText(tabela.total.toLocaleString("pt-BR") + (tabela.total === 1 ? " registro" : " registros"),
          { exact: true }).waitFor();
        assert.equal(await secao.locator("tbody tr").count(), tabela.linhas.length, definicao.nome);
        if (tipo !== "fonte") assert.equal(await secao.locator("th").count(), definicao.secoes[0].colunas.length);
        if (!tabela.total) await secao.getByText(/Nenhum registro neste recorte/).waitFor();
        await conferirLargura(page);
      }
    });
  }
}

// Chamadas reais, inclusive para recusar escritas com um modelo que seria
// válido no sítio de origem. Não registrar tokens ou respostas nos artefatos.
function clienteApi(page, base, token, sitioId) {
  return async (rota, data, status = 200, method = data ? "POST" : "GET") => {
    const r = await page.request.fetch(base + "/api/" + rota, {
      method, data, headers: {
        ...(token && { Authorization: "Bearer " + token }),
        ...(sitioId && { "X-Propriedade-Id": String(sitioId) }),
      },
    });
    try {
      assert.equal(r.status(), status, method + " " + rota + " retornou HTTP " + r.status());
      return await r.json();
    } finally {
      await r.dispose();
    }
  };
}

function definicaoAnimais(periodo) {
  return {
    ...vazio(), ...periodo, nome: "Brincos QA " + randomUUID().slice(0, 7),
    secoes: [{ fonte: "animais", colunas: [{ fonte: "animais", campo: "animal" }], filtros: [] }],
  };
}

async function conferirSitios({ page, prisma, base, sitio, gastos, usuario, token, periodo }) {
  const dono = clienteApi(page, base, token, sitio.id);
  const outro = clienteApi(page, base, token, gastos.id);
  const todos = clienteApi(page, base, token);
  const definicao = definicaoAnimais(periodo);
  const modelo = { definicao, compartilhado: true };
  const salvo = await dono("relatorios/modelos", modelo, 201);
  try {
    const emitida = await dono("relatorios/emissoes", { definicao, solicitacao: randomUUID() }, 201);
    const url = "relatorios/catalogo?incluir=" + salvo.id;
    const catalogo = await todos(url);
    assert.equal(catalogo.propriedadeId, null);
    assert.deepEqual([catalogo.salvos, catalogo.emissoes], [[], []]);
    const ids = catalogo.sitios.map(s => s.id);
    assert.ok(ids.includes(sitio.id) && ids.includes(gastos.id));
    const { tabelas } = await todos("relatorios/consulta", { definicao });
    assert.equal(tabelas.length, ids.length);
    for (const [id, api] of [[sitio.id, dono], [gastos.id, outro]]) {
      const individual = await api("relatorios/consulta", { definicao });
      assert.deepEqual(tabelas[ids.indexOf(id)], individual.tabelas[0]);
    }
    assert.ok(tabelas[ids.indexOf(sitio.id)].total > 0);
    assert.equal(tabelas[ids.indexOf(gastos.id)].total, 0);
    assert.ok(!(await outro(url)).salvos.some(m => m.id === salvo.id));
    await outro("relatorios/emissoes/" + emitida.id, undefined, 404);
    await outro("relatorios/modelos/" + salvo.id, { ...modelo, versao: salvo.versao }, 409, "PUT");
    const solicitacao = randomUUID();
    await todos("relatorios/modelos", modelo, 422);
    await todos("relatorios/emissoes", { definicao, solicitacao }, 422);
    assert.equal(await prisma.emissaoRelatorioCentral.count({ where: { solicitacao } }), 0);
    assert.equal(await prisma.modeloRelatorioCentral.count({
      where: { autorId: usuario.id, definicao: { path: ["nome"], equals: definicao.nome } },
    }), 1);

    const estado = await page.context().storageState();
    for (const origem of estado.origins)
      origem.localStorage = origem.localStorage.filter(s => s.name !== "terrano:sitio-ativo:" + usuario.id);
    const consolidado = await page.context().browser().newPage({ storageState: estado, locale: "pt-BR" });
    try {
      consolidado.setDefaultTimeout(12_000);
      await consolidado.goto(base + "/relatorios/novo?fonte=animais&campo=animal");
      const main = consolidado.locator("#main-content");
      await main.getByText(/Todos os sítios · Os resultados são separados/).waitFor();
      await main.locator(".cr-tabela tbody tr").first().waitFor();
      assert.equal(await botao(main, "Gerar relatório").count(), 0);
      assert.ok(await botao(main, "Salvar modelo").isDisabled());
    } finally {
      await consolidado.close();
    }
  } finally {
    await dono("relatorios/modelos/" + salvo.id + "?versao=" + salvo.versao, undefined, 200, "DELETE");
  }
}

async function comPerfil({ page, base, sitio, token }, papel, testar) {
  const dono = clienteApi(page, base, token, sitio.id);
  const convite = await dono("usuarios", {
    nome: "Equipe QA " + papel, email: randomUUID() + "@example.test", papel,
  }, 201);
  const conta = "usuarios/" + convite.usuario.id;
  try {
    const publico = clienteApi(page, base);
    const sessao = await publico("auth/convite/aceitar", {
      token: new URL(convite.conviteLink, base).pathname.split("/").at(-1), senha: randomUUID(),
    });
    const perfil = clienteApi(page, base, sessao.token, sitio.id);
    const navegador = await page.context().browser().newPage({ locale: "pt-BR", storageState: {
      cookies: [], origins: [{ origin: new URL(base).origin, localStorage: [
        { name: "rionovo:auth-token", value: sessao.token },
        { name: "rionovo:usuario", value: JSON.stringify(sessao.usuario) },
        { name: "terrano:sitio-ativo:" + sessao.usuario.id, value: String(sitio.id) },
      ] }],
    } });
    try {
      navegador.setDefaultTimeout(12_000);
      await testar({ dono, conta, sessao, perfil, navegador });
    } finally {
      await navegador.close();
    }
  } finally {
    await dono(conta, undefined, 200, "DELETE");
  }
}

async function conferirGestor({ page, prisma, base, sitio, token, periodo }) {
  const definicao = definicaoAnimais(periodo);
  const modelo = { definicao, compartilhado: true };
  await comPerfil({ page, base, sitio, token }, "gestor", async ({ dono, conta, sessao, perfil: gestor, navegador }) => {
    const salvo = await dono("relatorios/modelos", modelo, 201);
    const caminho = "relatorios/modelos/" + salvo.id;
    const incluir = "relatorios/catalogo?incluir=" + salvo.id;
    try {
      const catalogo = await gestor(incluir);
      assert.equal(catalogo.podeExportar, false);
      assert.equal(catalogo.salvos.find(m => m.id === salvo.id)?.proprio, false);
      await gestor(caminho, { ...modelo, versao: salvo.versao }, 409, "PUT");
      await gestor(caminho + "?versao=" + salvo.versao, undefined, 409, "DELETE");
      await gestor("relatorios/emissoes", { definicao, solicitacao: randomUUID() }, 403);
      await navegador.goto(base + "/relatorios");
      const main = navegador.locator("#main-content");
      await botao(main, "Compartilhados").click();
      await main.locator(".cr-cartao").filter({ hasText: definicao.nome }).click();
      await main.locator(".cr-tabela tbody tr").first().waitFor();
      assert.equal(await botao(main, "Excluir modelo").count(), 0);
      assert.equal(await botao(main, "Gerar relatório").count(), 0);
      await dono(conta, { flags: ["verValores", "exportar"] }, 200, "PATCH");
      const emitida = await gestor("relatorios/emissoes", { definicao, solicitacao: randomUUID() }, 201);
      const historico = "relatorios/emissoes/" + emitida.id;
      assert.equal((await gestor(historico)).id, emitida.id);
      await dono(historico, undefined, 404);
      await dono(conta, { areas: ["financeiro"] }, 200, "PATCH");
      const restrito = await gestor(incluir);
      assert.ok(!restrito.salvos.some(m => m.id === salvo.id));
      assert.ok(!restrito.emissoes.some(m => m.id === emitida.id));
      await gestor("relatorios/consulta", { definicao }, 403);
      await gestor(historico, undefined, 404);
      await navegador.reload();
      await main.getByText("Este modelo não está disponível neste sítio.", { exact: true }).waitFor();
      assert.equal(await main.locator(".cr-tabela").count(), 0);
      assert.equal(await prisma.emissaoRelatorioCentral.count({ where: { autorId: sessao.usuario.id } }), 1);
    } finally {
      await dono(caminho + "?versao=" + salvo.versao, undefined, 200, "DELETE");
    }
  });
}

async function conferirRetomada({ page, prisma, base, sitio, token }) {
  await comPerfil({ page, base, sitio, token }, "secretaria", async ({ dono, sessao, perfil, navegador }) => {
    const rota = "configuracao-inicial";
    const inicial = await perfil(rota);
    assert.deepEqual(inicial.eixos.map(e => e.id), ["financeiro"]);
    assert.equal(inicial.concluidos, 0);
    assert.equal(inicial.dispensado, false);
    const antes = await dono(rota);
    const main = navegador.locator("#main-content");
    const continuar = botao(main, "Continuar configuração");
    const concluir = botao(main, "Concluir");
    const financeiro = main.getByRole("region", { name: "Financeiro", exact: true });
    const conferir = botao(financeiro, "Marcar como conferido");
    const hub = () => navegador.waitForURL(url => url.pathname === "/configuracoes");
    await navegador.goto(base + "/configuracoes/inicial");
    await gravar(navegador, "/api/configuracao-inicial/dispensar", () => botao(main, "Sair e continuar depois").click());
    await hub();
    await continuar.waitFor();
    const dispensado = await perfil(rota);
    assert.equal(dispensado.dispensado, true);
    assert.equal(dispensado.pendente, true);
    const conta = await prisma.usuario.findUniqueOrThrow({
      where: { id: sessao.usuario.id }, select: { configuracaoInicialDispensadaEm: true },
    });
    assert.ok(conta.configuracaoInicialDispensadaEm);
    await navegador.reload();
    await continuar.click();
    await conferir.waitFor();
    const item = "financeiro.categorias";
    const where = { item_escopo: { item, escopo: "geral" } };
    try {
      const novo = await gravar(navegador, "/api/configuracao-inicial/marcacoes", () => conferir.click());
      assert.deepEqual([novo.concluidos, novo.total, novo.pendente], [1, 1, false]);
      await financeiro.getByText("Essenciais concluídos", { exact: true }).waitFor();
      const progresso = main.getByRole("progressbar", { name: "Eixos concluídos" });
      assert.equal(await progresso.getAttribute("aria-valuenow"), "1");
      assert.equal(await progresso.getAttribute("aria-valuemax"), "1");
      await concluir.click();
      await hub();
      await main.locator(".pec-config-grid").waitFor();
      await navegador.reload();
      await main.locator(".pec-config-grid").waitFor();
      await main.getByLabel("Carregando progresso da configuração inicial").waitFor({ state: "hidden" });
      assert.equal(await continuar.count(), 0);
      assert.equal((await perfil(rota)).pendente, false);
      const geral = await dono(rota);
      assert.equal(geral.dispensado, antes.dispensado);
      assert.equal(geral.concluidos, antes.concluidos + 1);
      assert.equal(geral.eixos.find(e => e.id === "financeiro").concluido, true);
      assert.equal((await prisma.conferenciaConfiguracaoInicial.findUniqueOrThrow({ where })).usuarioId, sessao.usuario.id);
    } finally {
      if ((await prisma.conferenciaConfiguracaoInicial.findUnique({ where }))?.usuarioId === sessao.usuario.id) {
        await perfil(rota + "/marcacoes", { tipo: "CONFERIDO", item, propriedadeId: null, marcado: false });
      }
    }
  });
}

// Mesmos dois métodos de storage substituídos em financeiro/relatorios.test.ts.
// Só a geração e o download passam pelo Hono no processo do teste. Não iniciar
// servidor, filas ou jobs. Rascunho, histórico e detalhe usam HTTP normalmente.
async function comPdfEmMemoria(page, base, testar) {
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.NODE_ENV, "test");
  assert.equal(process.env.STORAGE_NAMESPACE, "test");
  assert.equal(process.env.R2_ACCOUNT_ID, "seed-ci-inerte");
  assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
  const { mock } = await import("node:test");
  const { S3Client } = await import("@aws-sdk/client-s3");
  const bloqueio = mock.method(S3Client.prototype, "send", () => { throw Error("R2 bloqueado no teste"); });
  const objetos = new Map();
  const simulados = [bloqueio];
  try {
    const { getStorage } = await import("../src/lib/storage.ts");
    const storage = await getStorage();
    simulados.push(mock.method(storage, "putObject", async ({ key, body, contentType }) => {
      assert.equal(contentType, "application/pdf");
      assert.ok(!objetos.has(key));
      objetos.set(key, Buffer.from(body));
      return { storageDriver: "r2", bucket: "seed-ci-inerte", storageKey: key };
    }));
    simulados.push(mock.method(storage, "getObjectBuffer", async ({ key }) => {
      assert.ok(objetos.has(key));
      return Buffer.from(objetos.get(key));
    }));
    const { Hono } = await import("hono");
    const { authMiddleware } = await import("../src/middleware/auth.ts");
    const { exigeArea } = await import("../src/middleware/permissao.ts");
    const { relatoriosFinanceirosRouter } = await import("../src/routes/relatorios-financeiros.ts");
    const app = new Hono().use("/api/*", authMiddleware).use("/api/financeiro/*", exigeArea("financeiro"))
      .route("/api", relatoriosFinanceirosRouter);
    const caminho = "/api/financeiro/relatorios";
    const padrao = url => url.origin === base && (url.pathname === caminho || url.pathname.startsWith(caminho + "/"));
    const atender = async rota => {
      const req = rota.request();
      const { pathname } = new URL(req.url());
      if (!(pathname === caminho && req.method() === "POST") && !pathname.endsWith("/download")) return rota.continue();
      const resposta = await app.request(req.url(), {
        method: req.method(), headers: await req.allHeaders(), body: req.postDataBuffer() ?? undefined,
      });
      await rota.fulfill({
        status: resposta.status, headers: Object.fromEntries(resposta.headers), body: Buffer.from(await resposta.arrayBuffer()),
      });
    };
    await page.route(padrao, atender);
    try {
      await testar(objetos);
    } finally {
      await page.unroute(padrao, atender);
    }
  } finally {
    const tentativas = bloqueio.mock.callCount();
    for (const simulado of simulados.reverse()) simulado.mock.restore();
    console.log("RELATORIO_FINANCEIRO_STORAGE", JSON.stringify({
      emissaoEDownload: "Hono no processo do teste", armazenamento: "memória", objetos: objetos.size, tentativasR2: tentativas,
    }));
    assert.equal(tentativas, 0);
  }
}

async function conferirFinanceiro({ page, prisma, base, sitio, usuario, token, periodo }) {
  const api = clienteApi(page, base, token, sitio.id);
  const caminho = "financeiro/relatorios";
  const rascunho = caminho + "/rascunho";
  const nome = "Compras QA " + randomUUID().slice(0, 7);
  const tipos = ["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "COMPRA_ANIMAIS", "SERVICO"];
  const data = { gte: new Date(periodo.inicio), lt: new Date(deslocar(periodo.fim, 1)) };
  const operacoes = await prisma.operacao.findMany({
    where: { propriedadeId: sitio.id, data, status: "CONFIRMADA", tipo: { in: tipos } },
    select: { id: true, valorTotal: true, itens: { select: { valorTotal: true } } },
  });
  const previstos = operacoes.flatMap(o => (o.itens.length ? o.itens : [o])
    .map(i => [o.id, i.valorTotal.toFixed(2)]));
  const centavos = valor => Math.round(Number(valor) * 100);
  const total = previstos.reduce((s, [, valor]) => s + centavos(valor), 0);
  assert.ok(total > 0);
  const moeda = (total / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const main = page.locator("#main-content");
  const campo = main.getByRole("textbox", { name: "Nome do relatório" });
  const lista = base + "/" + caminho;
  assert.equal(await api(rascunho), null);
  const inicial = await api(rascunho, { configuracao: {
    nome: nome + " preliminar", dataInicio: periodo.inicio, dataFim: periodo.fim, tipos, status: ["CONFIRMADA"], regime: "ambos",
  } }, 200, "PUT");
  try {
    await page.goto(lista);
    await botao(main, "Continuar rascunho").click();
    const salvo = await gravar(page, "/api/" + rascunho, () => campo.fill(nome), "PUT");
    assert.equal(salvo.versao, inicial.versao + 1);
    await main.getByText("Rascunho salvo", { exact: true }).waitFor();
    await page.reload();
    assert.equal(await campo.inputValue(), nome);
    await comPdfEmMemoria(page, base, async objetos => {
      const [emitido, arquivo] = await Promise.all([
        gravar(page, "/api/" + caminho, () => botao(main, "Gerar relatório").click()),
        page.waitForEvent("download", { timeout: 30_000 }),
      ]);
      assert.equal(arquivo.suggestedFilename(), nome + ".pdf");
      const pdf = await readFile(await arquivo.path());
      const registro = await prisma.relatorioFinanceiro.findUniqueOrThrow({ where: { id: emitido.id } });
      assert.equal(registro.status, "CONCLUIDO");
      assert.equal(registro.autorId, usuario.id);
      assert.equal(registro.propriedadeId, sitio.id);
      assert.equal(registro.storageKey, "test/relatorios-financeiros/" + sitio.id + "/" + emitido.id + ".pdf");
      assert.deepEqual(registro.snapshot.configuracao, salvo.configuracao);
      assert.equal(await api(rascunho), null);
      const { composicao } = registro.snapshot;
      assert.equal(composicao.totalLinhas, previstos.length);
      assert.deepEqual(composicao.linhas.map(l => [l.operacaoId, l.valor]).sort(), previstos.sort());
      assert.equal(centavos(composicao.despesas.total), total);
      for (const grupos of [composicao.porTipo, composicao.despesas.porCentro, composicao.despesas.porCategoria, composicao.despesas.porGrupo]) {
        assert.equal(grupos.reduce((s, g) => s + centavos(g.total), 0), total);
      }
      assert.ok(pdf.equals(objetos.get(registro.storageKey)));
      assert.equal(pdf.subarray(0, 8).toString(), "%PDF-1.4");
      const { extractText } = await import("unpdf");
      const { text, totalPages } = await extractText(new Uint8Array(pdf), { mergePages: true });
      const compacto = s => s.replace(/\s+/g, "");
      assert.ok(totalPages > 0 && text.includes(nome));
      assert.ok(compacto(text).includes(compacto("Compras e serviços (competência)" + moeda)), "Resumo do PDF divergente");
      await page.goto(lista);
      await main.getByText(nome, { exact: true }).click();
      const valor = main.getByRole("region", { name: "Compras e serviços", exact: true }).locator("strong").first();
      assert.equal(compacto(await valor.innerText()), compacto(moeda));
      assert.ok(pdf.equals(await baixar(page, "PDF", "pdf")), "O histórico entregou outro PDF");
      console.log("RELATORIO_FINANCEIRO_PDF", JSON.stringify({
        operacoes: operacoes.length, itens: previstos.length, totalCentavos: total, paginas: totalPages, bytes: pdf.length,
      }));
    });
  } finally {
    await prisma.rascunhoRelatorioFinanceiro.deleteMany({ where: { id: inicial.id, propriedadeId: sitio.id, criadoPorId: usuario.id } });
    // O arquivo foi temporário. Não deixar uma emissão sem PDF para os demais eixos.
    await prisma.relatorioFinanceiro.deleteMany({ where: { autorId: usuario.id, propriedadeId: sitio.id, nome } });
  }
}

// Verificações sobre a seed V5 antes de alterar centros, modelos e arremates.
// Ler também as páginas seguintes. A matriz acima só pede a primeira prévia.
async function conferirValores(prisma, verificar, propriedadeId, periodo, casos, pedir) {
  // Guardar nos artefatos só os totais que passaram nas respectivas comparações.
  const conferidos = {};
  const data = { gte: new Date(periodo.inicio), lte: new Date(periodo.fim) };
  const dia = d => d?.toISOString().slice(0, 10) ?? null;
  const dias = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
  const centavos = n => {
    assert.notEqual(n, null);
    return Math.round(Number(n) * 100);
  };
  const perto = (real, esperado) => {
    if (esperado === null) assert.equal(real, null);
    else assert.ok(typeof real === "number" && Math.abs(real - esperado) < 1e-7, real + " ≠ " + esperado);
  };
  async function ler(id, parametros = {}) {
    const definicao = { ...casos.find(c => c.id === id).definicao, ...periodo, ...parametros };
    const campos = definicao.secoes[0].colunas.map(c => c.campo);
    const linhas = [];
    for (let pagina = 1; ; pagina++) {
      const { tabelas: [t] } = await pedir("consulta", { definicao, paginas: [pagina], porPagina: 100 });
      assert.ok(t.linhas.length > 0, "A seed deve ter dados para " + id);
      for (const r of t.linhas) linhas.push(Object.fromEntries(campos.map((k, i) => [k, r[i]])));
      if (linhas.length >= t.total) {
        assert.equal(linhas.length, t.total);
        return linhas;
      }
    }
  }

  await verificar("Relatórios · API e banco · 1026 e 1027, compras e classificação ABC", async () => {
    const operacoes = await prisma.operacao.findMany({
      where: { propriedadeId, data, status: "CONFIRMADA",
        tipo: { in: ["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "COMPRA_ANIMAIS", "SERVICO"] } },
      select: { valorTotal: true, itens: { select: { valorTotal: true } } },
    });
    const valores = operacoes.flatMap(o => (o.itens.length ? o.itens : [o]).map(i => centavos(i.valorTotal)));
    const compras = await ler(1026);
    const curva = await ler(1027);
    assert.deepEqual(compras.map(i => centavos(i.valor)).sort(), valores.sort());
    const total = valores.reduce((s, n) => s + n, 0);
    assert.ok(total > 0);
    let acumulado = 0;
    const percentual = n => Math.round(n * 1_000_000 / total) / 10_000;
    for (const [i, r] of curva.entries()) {
      assert.equal(r.classe, acumulado * 100 < 80 * total ? "A" : acumulado * 100 < 95 * total ? "B" : "C");
      if (i > 0) assert.ok(curva[i - 1].gasto >= r.gasto);
      acumulado += centavos(r.gasto);
      perto(r.parcela, percentual(centavos(r.gasto)));
      perto(r.acumulado, percentual(acumulado));
    }
    assert.equal(acumulado, total);
    conferidos.compras = { operacoes: operacoes.length, itens: compras.length, totalCentavos: total, gruposABC: curva.length };
  });

  await verificar("Relatórios · API e banco · 1004, 60, 64 e 1050, animais, peso e arrobas", async () => {
    const corte = data.lte;
    const ativos = await prisma.animal.findMany({
      where: {
        dataEntrada: { lte: corte }, baixas: { none: { estornadaEm: null, data: { lte: corte } } },
        localizacoes: { some: { propriedadeId, desde: { lte: corte }, OR: [{ ate: null }, { ate: { gt: corte } }] } },
      },
      select: { brinco: true, sexo: true, pesagens: {
        where: { data: { lte: corte }, precisao: { notIn: ["ESTIMADO", "INFORMADO"] }, contextoHistorico: { not: "EXTERNO" } },
        orderBy: [{ data: "desc" }, { id: "desc" }], take: 1, select: { data: true, pesoKg: true },
      } },
    });
    const animais = await ler(1004);
    assert.deepEqual(animais.map(a => [a.animal, a.peso]).sort(),
      ativos.map(a => [a.brinco, a.pesagens[0]?.pesoKg.toNumber() ?? null]).sort());
    const femeas = ativos.filter(a => a.sexo === "F").map(a => a.brinco).sort();
    for (const id of [60, 64]) assert.deepEqual((await ler(id)).map(a => a.animal).sort(), femeas);
    const faixas = await ler(1050);
    assert.equal(faixas.reduce((s, f) => s + f.cabecas, 0), ativos.length);
    for (const [sexo, grupo] of Map.groupBy(ativos, a => a.sexo)) {
      const pesos = grupo.flatMap(a => a.pesagens).filter(p => dias(dia(p.data), periodo.fim) <= 30);
      const elegiveis = faixas.filter(f => f.sexo === sexo && f.arrobas != null);
      assert.equal(elegiveis.reduce((s, f) => s + f.cabecas, 0), pesos.length);
      perto(elegiveis.reduce((s, f) => s + f.arrobas, 0), pesos.reduce((s, p) => s + p.pesoKg.toNumber(), 0) / 30);
    }
    conferidos.rebanho = {
      ativos: ativos.length, femeas: femeas.length, comPeso: animais.filter(a => a.peso != null).length,
      comPesoRecente: faixas.filter(f => f.arrobas != null).reduce((n, f) => n + f.cabecas, 0),
    };
  });

  await verificar("Relatórios · API e banco · 1012, 1053 e 1034, lactações, pico, persistência e projeção", async () => {
    // A seed tem lactações iniciadas até 700 dias antes da data de corte.
    // No ano das ordenhas, só as lactações mais novas ficam sem pares pós-pico.
    const lactacoes = await prisma.lactacaoAnimal.findMany({
      where: { propriedadeId, inicio: { lte: data.lte } }, orderBy: [{ inicio: "desc" }, { id: "asc" }],
      select: { id: true, Animal: { select: { brinco: true } }, inicio: true, encerradaEm: true },
    });
    const historico = { inicio: dia(lactacoes.at(-1).inicio) };
    const modelo = await ler(1012, historico);
    const persistencia = await ler(1053, historico);
    const controles = Map.groupBy(await ler("controles", historico), c => c.lactacaoId);
    assert.equal(modelo.length, lactacoes.length);
    assert.equal(persistencia.length, lactacoes.length);
    assert.ok(persistencia.some(l => l.pares > 0), "A seed deve incluir controles comparáveis após o pico.");
    assert.ok(persistencia.some(l => l.pares === 0), "A seed deve incluir lactações sem série suficiente.");
    for (const [i, l] of lactacoes.entries()) {
      const serie = (controles.get(l.id) ?? []).sort((a, b) => a.data.localeCompare(b.data));
      const pico = serie.length ? Math.max(...serie.map(c => c.litros)) : null;
      const indice = serie.findIndex(c => c.litros === pico);
      const r = modelo[i];
      assert.equal(r.animal, l.Animal.brinco);
      assert.equal(r.inicio, dia(l.inicio));
      assert.equal(r.encerramento, dia(l.encerradaEm));
      assert.equal(r.duracao, dias(r.inicio, r.encerramento && r.encerramento < periodo.fim ? r.encerramento : periodo.fim));
      assert.equal(r.controles, serie.length);
      assert.equal(r.pico, pico);
      assert.equal(r.dataPico, serie[indice]?.data ?? null);
      assert.equal(persistencia[i].animal, r.animal);
      assert.equal(persistencia[i].inicio, r.inicio);
      assert.equal(persistencia[i].controles, r.controles);
      assert.equal(persistencia[i].pico, pico);
      const pares = [];
      if (new Set(serie.map(c => c.origem)).size === 1) {
        for (let j = indice + 1; j < serie.length; j++) {
          const a = serie[j - 1], b = serie[j];
          if (Math.min(a.litros, b.litros) <= 0 || a.data === b.data) { pares.length = 0; break; }
          pares.push(100 + (b.litros / a.litros - 1) * 3000 / dias(a.data, b.data));
        }
      }
      assert.equal(persistencia[i].pares, pares.length);
      perto(persistencia[i].persistencia, pares.length ? pares.reduce((a, b) => a + b, 0) / pares.length : null);
    }
    const meses = await ler(1034);
    assert.equal(meses.length, 12);
    for (const [i, m] of meses.entries()) {
      if (i) assert.equal(m.inicio, meses[i - 1].fim);
      assert.equal(m.fim, m.inicio + m.entradas - m.secagens);
      assert.ok(m.fim >= 0);
    }
    conferidos.leite = {
      inicio: historico.inicio, lactacoes: lactacoes.length, controles: modelo.reduce((n, l) => n + l.controles, 0),
      pares: persistencia.reduce((n, l) => n + l.pares, 0), mesesProjetados: meses.length,
    };
  });

  await verificar("Relatórios · API · 62, produção e desfrute com e sem área", async () => {
    const base = await ler("arrobas");
    const porArea = await ler(62, { areaHa: 32 });
    assert.equal(base.length, porArea.length);
    for (const r of base) {
      const outra = porArea.find(x => x.categoria === r.categoria);
      const produzido = r.incluidos ? r.final + r.vendas - r.compras - r.inicial : null;
      perto(r.producao, produzido);
      perto(r.desfrute, produzido != null && r.inicial > 0 ? 100 * produzido / r.inicial : null);
      assert.equal(r.porHa, null);
      assert.equal(outra.area, 32);
      perto(outra.porHa, produzido == null ? null : produzido / 32);
    }
    conferidos.arrobas = { categorias: base.length, comProducao: base.filter(r => r.producao != null).length };
  });

  await verificar("Relatórios · API · 1030 e 1063, custos identificados e pendentes", async () => {
    const fonte = await ler("cus-consumos");
    const resumo = itens => itens.map(r => JSON.stringify([r.data, r.produto, r.centro, r.unidade, r.quantidade, r.custo])).sort();
    for (const r of fonte) {
      if (r.cobertura === "Identificado") assert.ok(r.centro && typeof r.custo === "number");
      else assert.equal(r.custo, null);
    }
    for (const id of [1030, 1063]) assert.deepEqual(resumo(await ler(id)), resumo(fonte));
    conferidos.consumos = { itens: fonte.length, comCusto: fonte.filter(r => r.custo != null).length };
  });
  return conferidos;
}

export async function executar({ page, prisma, verificar, base, sitio, usuario, contexto, acompanhar, token }) {
  // Os 365 dias até a data da seed incluem a atividade mais recente mesmo
  // quando o CI atravessa a meia-noite ou a virada do ano.
  const { dataBase } = schemaManifesto.parse(JSON.parse(await readFile(join(diretorio, "manifesto.json"), "utf8")));
  const periodo = { inicio: deslocar(dataBase, -364), fim: dataBase, dias: undefined };
  const chave = "terrano:sitio-ativo:" + usuario.id;
  const tamanho = page.viewportSize();
  const anterior = await page.evaluate(chave => [sessionStorage.getItem(chave), localStorage.getItem(chave)], chave);
  const definirSitio = valores => page.evaluate(({ chave, valores }) => {
    [sessionStorage, localStorage].forEach((storage, i) => {
      if (valores[i] == null) storage.removeItem(chave);
      else storage.setItem(chave, valores[i]);
    });
  }, { chave, valores });
  try {
    await definirSitio([String(sitio.id), String(sitio.id)]);
    await conferirCatalogo({ page, prisma, verificar, base, sitio, usuario, token, periodo });
    await verificar("Financeiro · retomar rascunho, conciliar compras e reabrir PDF com storage em memória",
      () => conferirFinanceiro({ page, prisma, base, sitio, usuario, token, periodo }));
    await conferirFluxos({ page, prisma, verificar, base, sitio, usuario, token });
    const celular = await contexto.browser().newPage({
      storageState: await contexto.storageState(),
      viewport: { width: 360, height: 780 },
      locale: "pt-BR", timezoneId: "America/Sao_Paulo", hasTouch: true, isMobile: true,
    });
    celular.setDefaultTimeout(12_000);
    try {
      await conferirFluxosMoveis({ page: celular, prisma, registrar: acompanhar(celular), base, sitio, usuario });
    } finally {
      await celular.close();
    }
    await verificar("Configuração inicial · dispensar por pessoa, retomar e concluir o eixo do perfil",
      () => conferirRetomada({ page, prisma, base, sitio, token }));
  } finally {
    if (tamanho) await page.setViewportSize(tamanho);
    await definirSitio(anterior);
  }
}

async function conferirFluxos({ page, prisma, verificar, base, sitio, usuario, token }) {
  const marca = randomUUID().slice(0, 7);
  const titulo = "Centros QA " + marca;
  const tituloGrafico = "Centros por situação " + marca;
  const nomeCentro = "Centro QA " + marca;
  const renomeado = "Atualizado QA " + marca;
  const abrir = rota => page.goto(base + rota, { waitUntil: "domcontentloaded" });
  const main = page.locator("#main-content");
  const autor = { propriedadeId: sitio.id, autorId: usuario.id };
  const porTitulo = { ...autor, definicao: { path: ["nome"], equals: titulo } };

  await verificar("Relatórios · montar duas colunas e gráfico e reabrir modelo privado", async () => {
    await prisma.centroCusto.create({ data: { nome: nomeCentro, ordem: -1 } });
    await abrir("/relatorios/novo?fonte=fin-centros&campo=centro&propriedadeId=" + sitio.id);
    const campos = main.getByRole("complementary", { name: "Campos do relatório" });
    await campos.getByRole("textbox", { name: "Buscar campo", exact: true }).fill("Situação do centro");
    await botao(campos, "Situação do centro").click();
    await main.getByRole("columnheader", { name: /Situação do centro/ }).waitFor();
    await main.getByRole("cell", { name: nomeCentro }).waitFor();
    await botao(main, "Adicionar gráfico").click();
    const grafico = page.getByRole("dialog", { name: "Adicionar gráfico" });
    await grafico.getByRole("textbox", { name: /Título do gráfico/ }).fill(tituloGrafico);
    await grafico.getByRole("combobox", { name: /Eixo horizontal/ }).selectOption("1");
    await botao(grafico, "Aplicar gráfico").click();
    const desenho = main.getByRole("figure", { name: tituloGrafico }).locator(".cr-visual svg");
    await desenho.first().waitFor();
    await botao(main, "Salvar modelo").click();
    const dialogo = page.getByRole("dialog", { name: "Salvar modelo" });
    await dialogo.getByRole("textbox", { name: "Nome do relatório" }).fill(titulo);
    const { id } = await gravar(page, "/api/relatorios/modelos", () => botao(dialogo, "Salvar modelo").click());
    await main.getByRole("heading", { name: titulo }).waitFor();
    const modelo = await prisma.modeloRelatorioCentral.findUniqueOrThrow({ where: { id } });
    assert.equal(modelo.autorId, usuario.id);
    assert.equal(modelo.propriedadeId, sitio.id);
    assert.equal(modelo.compartilhado, false);
    assert.deepEqual(modelo.definicao.secoes[0].colunas.map(c => c.campo), ["centro", "situacao"]);
    assert.deepEqual(modelo.definicao.secoes[0].graficos, [{
      tipo: "coluna", eixo: 1, calculo: "contagem", valores: [0], titulo: tituloGrafico,
    }]);
    await page.reload();
    await main.getByRole("heading", { name: titulo }).waitFor();
    await desenho.first().waitFor();
    await main.getByRole("cell", { name: nomeCentro }).waitFor();
  });

  await verificar("Relatórios · emitir, conferir persistência e histórico no celular", async () => {
    await abrir("/relatorios?propriedadeId=" + sitio.id);
    await botao(main, "Meus relatórios").click();
    await main.locator(".cr-cartao").filter({ hasText: titulo }).click();
    await main.getByRole("cell", { name: nomeCentro }).waitFor();
    await botao(main, "Gerar relatório").click();
    const modal = page.getByRole("dialog", { name: "Gerar relatório" });
    const { id } = await gravar(page, "/api/relatorios/emissoes", () => botao(modal, "Guardar em Emissões").click());
    await botao(main, "Baixar CSV").waitFor();
    const emissao = await prisma.emissaoRelatorioCentral.findUniqueOrThrow({ where: { id } });
    assert.equal(emissao.propriedadeId, sitio.id);
    assert.equal(emissao.autorId, usuario.id);
    assert.ok(emissao.resultado[0].linhas.some(l => l[0] === nomeCentro));
    const [t] = emissao.resultado;
    assert.equal(t.graficos[0].pontos.reduce((total, p) => total + p.valores[0], 0), t.total);
    // O modelo deve acompanhar a origem e os arquivos da emissão devem
    // continuar representando a posição registrada, inclusive no celular.
    const centro = await prisma.centroCusto.findFirstOrThrow({ where: { nome: nomeCentro } });
    await prisma.centroCusto.update({ where: { id: centro.id }, data: { nome: renomeado } });
    await abrir("/relatorios?propriedadeId=" + sitio.id);
    await botao(main, "Meus relatórios").click();
    await main.locator(".cr-cartao").filter({ hasText: titulo }).click();
    await main.getByRole("cell", { name: renomeado }).waitFor();
    await noCelular(page, async () => {
      await abrir("/relatorios?propriedadeId=" + sitio.id);
      await botao(main, "Emissões").click();
      await main.locator(".cr-cartao").filter({ hasText: titulo }).click();
      await main.getByRole("heading", { name: "Resultado salvo" }).waitFor();
      await main.getByRole("cell", { name: nomeCentro }).waitFor();
      await main.getByRole("figure", { name: tituloGrafico }).locator(".cr-visual svg").first().waitFor();
    });
  });

  await verificar("Relatórios · retornar a Emissões em 320 px e imprimir tabela e gráfico do histórico", async () => {
    await noCelular(page, async () => {
      await abrir("/relatorios?propriedadeId=" + sitio.id);
      const aba = botao(main, "Emissões");
      const cartao = main.locator(".cr-cartao").filter({ hasText: titulo });
      await aba.click();
      await cartao.click();
      await main.getByRole("cell", { name: nomeCentro }).waitFor();
      await botao(main, "Relatórios").click();
      await cartao.waitFor();
      assert.equal(await aba.getAttribute("aria-pressed"), "true");
      assert.ok(await aba.evaluate(b => {
        const r = b.getBoundingClientRect(), faixa = b.parentElement.getBoundingClientRect();
        return r.left >= faixa.left - 1 && r.right <= faixa.right + 1;
      }), "O retorno deixou a aba Emissões fora da área visível.");
      await cartao.click();
      await main.getByRole("cell", { name: nomeCentro }).waitFor();
      // Captura o documento no instante em que seria entregue à janela de
      // impressão. Não abre o diálogo nativo nem envia dados a uma impressora.
      const impressao = await page.evaluateHandle(() => {
        const estado = { original: window.print, documento: null };
        window.print = () => {
          const papel = document.querySelector("article.cr-papel");
          estado.documento = {
            linhas: papel?.querySelector("table")?.textContent,
            grafico: papel?.querySelector("figure")?.getAttribute("aria-label"),
            desenho: !!papel?.querySelector(".cr-visual svg.recharts-surface"),
          };
        };
        return estado;
      });
      try {
        await botao(main, "Imprimir").click();
        await page.waitForFunction(estado => estado.documento !== null, impressao);
        const documento = await impressao.evaluate(estado => estado.documento);
        assert.ok(documento.linhas.includes(nomeCentro) && !documento.linhas.includes(renomeado));
        assert.equal(documento.grafico, tituloGrafico);
        assert.equal(documento.desenho, true);
      } finally {
        await impressao.evaluate(estado => { window.print = estado.original; });
        await impressao.dispose();
      }
      assert.equal(await prisma.emissaoRelatorioCentral.count({ where: porTitulo }), 1);
    }, 320);
  });

  for (const [formato, extensao] of [["CSV", "csv"], ["Excel", "xlsx"], ["PDF", "pdf"]]) {
    await verificar("Relatórios · conferir arquivo " + formato + " sem duplicar emissão", async () => {
      await abrir("/relatorios?propriedadeId=" + sitio.id);
      await botao(main, "Emissões").click();
      await main.locator(".cr-cartao").filter({ hasText: titulo }).click();
      const bytes = await baixar(page, formato, extensao);
      if (extensao === "csv") {
        assert.ok(bytes.toString("utf8").includes(nomeCentro));
        assert.ok(!bytes.toString("utf8").includes(renomeado));
      }
      if (extensao === "xlsx") {
        const zip = unzipSync(bytes);
        assert.ok(strFromU8(zip["xl/worksheets/sheet1.xml"]).includes(nomeCentro));
        assert.ok(!strFromU8(zip["xl/worksheets/sheet1.xml"]).includes(renomeado));
        assert.match(strFromU8(zip["xl/charts/chart1.xml"]), /<c:barChart>/);
      }
      if (extensao === "pdf") {
        assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
        assert.ok(bytes.subarray(-100).includes("%%EOF"));
      }
      assert.equal(await prisma.emissaoRelatorioCentral.count({ where: porTitulo }), 1);
    });
  }

  await verificar("Leilões · compra manual, entrada da matriz e parcelas no Financeiro", async () => {
    const leiloeira = await prisma.parceiro.create({ data: { nome: "Leiloeira QA " + marca } });
    const centro = await prisma.centroCusto.findFirstOrThrow({ where: { ativo: true } });
    await abrir("/leiloes/arremates/novo");
    const form = main.locator("form.lei-arremate");
    await form.getByRole("textbox", { name: /^Leilão \*/ }).fill("Leilão manual " + marca);
    await form.getByRole("textbox", { name: /^Lote \*/ }).fill("001");
    await escolher(page, "Leiloeira", leiloeira.id);
    await form.getByRole("textbox", { name: /^Nome \*/ }).fill("Aurora " + marca);
    await form.getByRole("textbox", { name: /^Brinco/ }).fill("QA" + marca);
    await form.getByLabel("Data de nascimento", { exact: true }).fill("01/03/2022");
    await form.getByRole("spinbutton", { name: /^Lance por parcela/ }).fill("25");
    await form.getByRole("spinbutton", { name: /^Parcelas/ }).fill("2");
    await form.getByRole("spinbutton", { name: /^Comissão/ }).fill("1.13");
    await escolher(page, "Centro de custo", centro.id);
    assert.match(await form.getByLabel("Nota cheia").innerText(), /50,57/);
    const recibo = await gravar(page, "/api/leiloes/arremates", () => botao(form, "Registrar arremate").click());
    assert.equal(recibo.condominioId, null);
    await main.getByText("Aurora " + marca, { exact: true }).first().waitFor();
    const compra = await prisma.arremateLeilao.findUniqueOrThrow({
      where: { id: recibo.arremateId },
      include: { operacao: { include: { compromissos: true, itens: { include: { animal: true } } } } },
    });
    assert.equal(compra.propriedadeId, sitio.id);
    assert.equal(compra.criadoPorId, usuario.id);
    assert.equal(compra.notaCheia.toFixed(2), "50.57");
    assert.equal(compra.operacao.valorTotal.toFixed(2), "50.57");
    assert.equal(compra.operacao.tipo, "COMPRA_ANIMAIS");
    assert.deepEqual(compra.operacao.compromissos.map(c => c.valorOriginal.toFixed(2)).sort(), ["0.57", "25.00", "25.00"]);
    assert.equal(compra.operacao.itens.find(i => i.animal)?.animal.brinco, "QA" + marca);
    await page.reload();
    await main.getByText("Aurora " + marca, { exact: true }).first().waitFor();
  });

  await verificar("Leilões · conferir proposta, registrar condomínio e ajustar sócios", async () => {
    const [leiloeira, socioA, socioB] = await Promise.all(["Leiloeira", "Sócio A", "Sócio B"].map(nome =>
      prisma.parceiro.create({ data: { nome: nome + " da proposta " + marca } })));
    const centro = await prisma.centroCusto.findFirstOrThrow({ where: { ativo: true } });
    const animal = "Brisa " + marca;
    const ontem = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    // A entrada desta etapa é a proposta consolidada. Não aciona extração nem abre arquivo remoto.
    const proposta = await prisma.propostaArremate.create({ data: {
      propriedadeId: sitio.id, criadoPorId: usuario.id,
      campos: {
        tipos: ["NOTA_LEILAO"], chaveDedupe: null, avisos: [], plano: null,
        leilao: { nome: "Leilão da proposta " + marca, data: ontem, lote: "002", numeroNota: "000142",
          leiloeiraNome: leiloeira.nome, leiloeiraId: leiloeira.id, leiloeiraDocumento: null, vendedorNome: null },
        animal: { nome: animal, sexo: "F", nascimento: "2022-05-01", registro: "RG" + marca },
        valores: { lanceParcela: 100, parcelas: 3, comissaoPct: 5 },
        compradores: [
          { nome: sitio.nome, papel: "NOS", documento: null, percentual: 50 },
          ...[socioA, socioB].map(s => ({ nome: s.nome, papel: "SOCIO", parceiroId: s.id, documento: null, percentual: 25 })),
        ],
        origens: { "animal.registro": "conferir", "leilao.numeroNota": "lido" },
      },
    } });
    await abrir("/leiloes/arremates");
    await main.locator(".lei-proposta").filter({ hasText: animal }).click();
    const form = main.locator("form.lei-arremate");
    await form.getByRole("textbox", { name: /^Brinco/ }).fill("QB" + marca);
    await escolher(page, "Centro de custo", centro.id);
    const confirmar = botao(form, "Registrar arremate");
    assert.ok(await confirmar.isDisabled(), "Ainda falta conferir o registro da matriz");
    await main.getByRole("checkbox", { name: "Revisei: Registro (ABCZ)" }).check();
    const caminho = "/api/leiloes/arremates";
    const [pedido, recibo] = await Promise.all([
      page.waitForRequest(r => r.method() === "POST" && new URL(r.url()).pathname === caminho),
      gravar(page, caminho, () => confirmar.click()),
    ]);
    await main.getByRole("heading", { name: animal }).waitFor();
    const gravada = await prisma.propostaArremate.findUniqueOrThrow({
      where: { id: proposta.id }, include: { arremate: { include: { operacao: true } } },
    });
    assert.equal(gravada.situacao, "REGISTRADA");
    assert.equal(gravada.arremateId, recibo.arremateId);
    assert.equal(gravada.arremate.numeroNota, "000142");
    assert.equal(gravada.arremate.notaCheia.toFixed(2), "315.00");
    assert.equal(gravada.arremate.operacao.valorTotal.toFixed(2), "157.50");
    await botao(main, "Ajustar percentuais").click();
    const dialogo = page.getByRole("dialog", { name: /Ajustar percentuais/ });
    await dialogo.getByLabel("Participação de " + socioA.nome).fill("20");
    await dialogo.getByLabel("Participação de " + socioB.nome).fill("30");
    await dialogo.getByRole("textbox", { name: /^Motivo/ }).fill("Transferência parcial entre os sócios " + marca);
    const vigencia = dialogo.getByLabel("Vale a partir de", { exact: true });
    const dataInicial = await vigencia.inputValue();
    await vigencia.fill("31/02/2026");
    await botao(dialogo, "Salvar nova composição").click();
    assert.ok(await vigencia.evaluate(campo => !campo.validity.valid));
    assert.equal(await prisma.composicaoCondominio.count({ where: { condominioId: recibo.condominioId } }), 1);
    await vigencia.fill(dataInicial);
    await gravar(page, "/api/leiloes/condominios/" + recibo.condominioId + "/composicoes",
      () => botao(dialogo, "Salvar nova composição").click());
    await noCelular(page, async () => {
      await page.reload();
      await main.getByRole("heading", { name: animal }).waitFor();
      await main.getByText("Transferência parcial entre os sócios " + marca, { exact: false }).first().waitFor();
      await abrir("/leiloes/condominios");
      const linha = main.getByText(animal, { exact: true }).first();
      await linha.waitFor();
      for (const situacao of ["encerrados", "todos", "ativos"]) {
        const [resposta] = await Promise.all([
          page.waitForResponse(r => {
            const url = new URL(r.url());
            return url.pathname === "/api/leiloes/condominios" && url.searchParams.get("situacao") === situacao;
          }),
          escolher(page, "Situação", situacao),
        ]);
        assert.ok(resposta.ok());
        const registros = await resposta.json();
        assert.equal(registros.some(c => c.id === recibo.condominioId), situacao !== "encerrados");
        if (registros.length) await main.getByRole("searchbox", { name: "Buscar", exact: true }).waitFor();
        else await main.getByText("Nenhum condomínio encerrado.", { exact: true }).waitFor();
        await linha.waitFor({ state: situacao === "encerrados" ? "hidden" : "visible" });
        await conferirLargura(page);
      }
    });
    // Após a transferência, o reenvio da compra ainda precisa reconhecer as cotas originais.
    const original = pedido.postDataJSON();
    assert.ok(original.chave);
    const headers = { Authorization: "Bearer " + token, "X-Propriedade-Id": String(sitio.id) };
    const repetido = await page.request.post(base + caminho, { headers, data: original });
    assert.equal(repetido.status(), 201);
    assert.deepEqual(await repetido.json(), recibo);
    await repetido.dispose();
    const divergente = await page.request.post(base + caminho, {
      headers, data: { ...original, leilao: { ...original.leilao, numeroNota: "000143" } },
    });
    assert.equal(divergente.status(), 409);
    assert.equal((await divergente.json()).code, "CONFLITO");
    await divergente.dispose();
    assert.equal(await prisma.arremateLeilao.count({ where: { operacaoId: recibo.operacaoId } }), 1);
    const versoes = await prisma.composicaoCondominio.findMany({ where: { condominioId: recibo.condominioId }, include: { cotas: true } });
    assert.equal(versoes.length, 2);
    const vigentes = versoes.filter(v => !v.vigenteAte);
    assert.equal(vigentes.length, 1);
    const { cotas } = vigentes[0];
    assert.equal(cotas.find(c => c.propria).percentual.toNumber(), 50);
    assert.equal(cotas.find(c => c.parceiroId === socioA.id).percentual.toNumber(), 20);
    assert.equal(cotas.find(c => c.parceiroId === socioB.id).percentual.toNumber(), 30);
  });

  const marcacoes = "/api/configuracao-inicial/marcacoes";
  const painel = main.locator(".ci-conteudo");
  await verificar("Configuração inicial · suspender e restabelecer o leite somente no sítio ativo", async () => {
    await abrir("/configuracoes/inicial?eixo=leite&sitio=" + sitio.id);
    const produz = painel.getByRole("switch", { name: sitio.nome + " produz leite" });
    const ordenhas = painel.getByText("Ordenhas e fonte da produção", { exact: true });
    await ordenhas.waitFor();
    const where = { item_escopo: { item: "leite", escopo: String(sitio.id) } };
    await gravar(page, marcacoes, () => produz.click());
    await ordenhas.waitFor({ state: "hidden" });
    const salvo = await prisma.conferenciaConfiguracaoInicial.findUniqueOrThrow({ where });
    assert.equal(salvo.tipo, "NAO_SE_APLICA");
    assert.equal(salvo.usuarioId, usuario.id);
    await page.reload();
    await produz.waitFor();
    assert.equal(await produz.isChecked(), false);
    await gravar(page, marcacoes, () => produz.click());
    await ordenhas.waitFor();
    assert.equal(await prisma.conferenciaConfiguracaoInicial.findUnique({ where }), null);
  });
}

async function conferirFluxosMoveis({ page, prisma, registrar, base, sitio, usuario }) {
  const marca = randomUUID().slice(0, 7);
  const main = page.locator("#main-content");
  const abrir = rota => page.goto(base + rota, { waitUntil: "domcontentloaded" });
  const verificar = (nome, tarefa) => registrar(nome, async () => {
    await tarefa();
    await page.locator("#root > .abertura, .terrano-intro").first().waitFor({ state: "hidden" });
    await conferirLargura(page);
  }, true);

  const centro = "Centro móvel " + marca;
  const nome = "Recorte móvel " + marca;
  await verificar("Relatórios · criar do zero, filtrar e reabrir o modelo no celular", async () => {
    await prisma.centroCusto.create({ data: { nome: centro } });
    await abrir("/relatorios");
    const grupos = main.locator(".cr-grupo");
    await grupos.first().waitFor();
    const total = await grupos.count();
    assert.ok(total > 1);
    await escolher(page, "Filtrar por eixo", "Rebanho");
    await main.getByRole("button", { name: /^Rebanho\s*\d/ }).waitFor();
    assert.equal(await grupos.count(), 1);
    await escolher(page, "Filtrar por eixo", "");
    await grupos.nth(total - 1).waitFor();
    assert.equal(await grupos.count(), total);
    await botao(main, "Criar do zero").click();
    const campos = page.getByRole("dialog", { name: "Campos do relatório" });
    await campos.getByRole("textbox", { name: "Buscar campo" }).fill("Centros de custo");
    const fonte = campos.getByRole("heading", { name: "Centros de custo", exact: true }).locator("..");
    await botao(fonte, "Centro de custo").click();
    await botao(fonte, "Situação do centro").click();
    await botao(campos, "Ver prévia · 2 colunas").click();
    await botao(main, "Filtros").click();
    const filtros = page.getByRole("dialog", { name: "Filtros do relatório" });
    await botao(filtros, "Adicionar filtro").click();
    await botao(filtros, "Aplicar filtros").click();
    await filtros.getByRole("alert").filter({ hasText: /Preencha os valores/ }).waitFor();
    await filtros.getByLabel("Valor do filtro").fill(centro);
    await botao(filtros, "Aplicar filtros").click();
    await main.getByRole("cell", { name: centro }).waitFor();
    assert.equal(await main.locator(".cr-tabela tbody tr").count(), 1);
    await conferirLargura(page);
    await botao(main, "Salvar modelo").click();
    const salvar = page.getByRole("dialog", { name: "Salvar modelo" });
    await salvar.getByLabel("Nome do relatório").fill(nome);
    const { id } = await gravar(page, "/api/relatorios/modelos", () => botao(salvar, "Salvar modelo").click());
    await main.getByRole("heading", { name: nome }).waitFor();
    await page.reload();
    await main.getByRole("cell", { name: centro }).waitFor();
    assert.equal(await main.locator(".cr-tabela tbody tr").count(), 1);
    const salvo = await prisma.modeloRelatorioCentral.findUniqueOrThrow({ where: { id } });
    assert.deepEqual(salvo.definicao.secoes[0].filtros, [{ indice: 0, op: "igual", valor: centro }]);
    assert.equal(salvo.propriedadeId, sitio.id);
  });

  await verificar("Relatórios · atualizar, compartilhar e excluir o modelo de teste no celular", async () => {
    const antigo = await prisma.modeloRelatorioCentral.findFirstOrThrow({ where: {
      propriedadeId: sitio.id, autorId: usuario.id, definicao: { path: ["nome"], equals: nome },
    } });
    const caminho = "/api/relatorios/modelos/" + antigo.id;
    const revisado = nome + " revisado";
    await abrir("/relatorios/modelos/" + antigo.id);
    await botao(main, "Personalizar").click();
    await botao(main, "Salvar modelo").click();
    const salvar = page.getByRole("dialog", { name: "Salvar modelo" });
    await salvar.getByLabel("Nome do relatório").fill(revisado);
    await salvar.getByRole("button", { name: /^Compartilhar com o sítio/ }).click();
    await gravar(page, caminho, () => botao(salvar, "Salvar modelo").click(), "PUT");
    await main.getByRole("heading", { name: revisado }).waitFor();
    const where = { id: antigo.id };
    const salvo = await prisma.modeloRelatorioCentral.findUniqueOrThrow({ where });
    assert.equal(salvo.versao, antigo.versao + 1);
    assert.equal(salvo.compartilhado, true);
    assert.equal(salvo.definicao.nome, revisado);
    await abrir("/relatorios");
    await botao(main, "Compartilhados").click();
    await main.locator(".cr-cartao").filter({ hasText: revisado }).click();
    await main.getByRole("cell", { name: centro }).waitFor();
    await botao(main, "Excluir modelo").click();
    const excluir = page.getByRole("dialog", { name: "Excluir modelo?" });
    await gravar(page, caminho, () => botao(excluir, "Excluir modelo").click(), "DELETE");
    await botao(main, "Meus relatórios").waitFor();
    assert.equal(await prisma.modeloRelatorioCentral.findUnique({ where }), null);
    assert.equal(await main.locator(".cr-cartao").filter({ hasText: revisado }).count(), 0);
  });

  await verificar("Leilões · descartar proposta ilegível e conferir persistência no celular", async () => {
    const motivo = "Documento repetido " + marca;
    const proposta = await prisma.propostaArremate.create({ data: {
      propriedadeId: sitio.id, criadoPorId: usuario.id, situacao: "ILEGIVEL", motivo: "Sem leitura",
      campos: { tipos: [], chaveDedupe: null, leilao: {}, animal: {}, valores: {}, plano: null, compradores: [], origens: {}, avisos: [] },
    } });
    await abrir("/leiloes/arremates/conferir/" + proposta.id);
    await botao(main, "Descartar…").click();
    await page.getByLabel("Motivo", { exact: true }).fill(motivo);
    await gravar(page, "/api/leiloes/propostas/" + proposta.id + "/descartar", () => botao(page, "Descartar proposta").click());
    await page.waitForURL(base + "/leiloes/arremates");
    await abrir("/leiloes/arremates/conferir/" + proposta.id);
    await main.getByText("Esta proposta foi descartada.").waitFor();
    await main.getByText("Motivo: " + motivo).waitFor();
    const atual = await prisma.propostaArremate.findUniqueOrThrow({ where: { id: proposta.id } });
    assert.equal(atual.situacao, "DESCARTADA");
    assert.equal(atual.arremateId, null);
    assert.equal(atual.resolvidoPorId, usuario.id);
  });

  await verificar("Leilões · validar, salvar e retirar identificação fictícia no celular", async () => {
    const where = { id: 1 };
    const originais = (await prisma.configuracaoLeiloes.findUnique({ where }))?.documentosComprador ?? [];
    const consultar = () => prisma.configuracaoLeiloes.findUniqueOrThrow({ where });
    const documento = "00000000000000";
    const abrirConfiguracao = async () => {
      await abrir("/leiloes/arremates");
      await botao(main, "Nossos CPF/CNPJ").click();
      const dialogo = page.getByRole("dialog", { name: /Nossos CPF\/CNPJ/ });
      await dialogo.getByLabel("CPF ou CNPJ 1", { exact: true }).waitFor();
      return dialogo;
    };
    const salvar = async dialogo => {
      await gravar(page, "/api/leiloes/configuracao", () => botao(dialogo, "Salvar").click(), "PUT");
      await dialogo.waitFor({ state: "hidden" });
    };
    const identificador = "CPF ou CNPJ " + (originais.length + 1);
    const entrada = await abrirConfiguracao();
    if (originais.length) await botao(entrada, "+ Adicionar CPF ou CNPJ").click();
    const campo = entrada.getByLabel(identificador, { exact: true });
    for (const invalido of ["123", "texto"]) {
      await campo.fill(invalido);
      assert.ok(await botao(entrada, "Salvar").isDisabled());
    }
    await campo.fill(documento);
    await salvar(entrada);
    const atualizado = await consultar();
    assert.equal(atualizado.atualizadoPorId, usuario.id);
    assert.deepEqual(atualizado.documentosComprador, [...originais, documento]);
    const revisao = await abrirConfiguracao();
    assert.equal(await revisao.getByLabel(identificador, { exact: true }).inputValue(), "00.000.000/0000-00");
    await botao(revisao, "Remover " + identificador).click();
    await salvar(revisao);
    assert.deepEqual((await consultar()).documentosComprador, originais);
  });

  const marcacoes = "/api/configuracao-inicial/marcacoes";
  const painel = main.locator(".ci-conteudo");
  await verificar("Configuração inicial · percorrer os oito eixos no celular", async () => {
    await abrir("/configuracoes/inicial?eixo=sitios");
    const nav = main.getByRole("navigation", { name: "Eixos da configuração" });
    await nav.waitFor();
    const eixos = ["Sítios e acessos", "Financeiro", "Rebanho", "Produção de leite", "Reprodução", "Sanidade", "Nutrição", "Genética"];
    assert.equal(await nav.getByRole("button").count(), eixos.length);
    for (const nome of eixos) {
      const passo = nav.getByRole("button", { name: new RegExp("^" + nome) });
      await passo.click();
      await painel.getByRole("heading", { name: nome, exact: true }).waitFor();
      assert.equal(await passo.getAttribute("aria-current"), "step");
      await conferirLargura(page);
    }
  });

  await verificar("Configuração inicial · conferir, abrir o cadastro, retornar e desfazer no celular", async () => {
    await abrir("/configuracoes/inicial?eixo=financeiro");
    const eixo = painel.getByRole("heading", { name: "Financeiro", exact: true });
    await eixo.waitFor();
    const conferir = botao(painel, "Marcar como conferido");
    const desfazer = botao(painel, "Desfazer conferência");
    const where = { item_escopo: { item: "financeiro.categorias", escopo: "geral" } };
    await gravar(page, marcacoes, () => conferir.click());
    await desfazer.waitFor();
    const salvo = await prisma.conferenciaConfiguracaoInicial.findUniqueOrThrow({ where });
    assert.equal(salvo.usuarioId, usuario.id);
    assert.equal(salvo.tipo, "CONFERIDO");
    await page.reload();
    await desfazer.waitFor();
    await botao(painel, "Revisar").click();
    await page.waitForURL(base + "/financeiro/configuracoes");
    await botao(page, "Voltar à configuração inicial").click();
    await eixo.waitFor();
    await gravar(page, marcacoes, () => desfazer.click());
    await conferir.waitFor();
    assert.equal(await prisma.conferenciaConfiguracaoInicial.findUnique({ where }), null);
  });
}
