import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { criarSessao, revogarSessao } from "../src/services/auth/sessao.ts";
import { PAPEIS } from "../src/services/auth/papeis.ts";

// Mesmo contrato do app instalado. Não há dispositivo externo ou envio push.
export async function executar({ contexto, acompanhar, base, prisma, usuario, token, sitio }) {
  await conferirPainel(contexto, acompanhar, base);
  const app = await contexto.browser().newPage({
    storageState: await contexto.storageState(), locale: "pt-BR", timezoneId: "America/Sao_Paulo",
    viewport: { width: 320, height: 720 }, hasTouch: true, isMobile: true,
  });
  const verificar = acompanhar(app);
  app.setDefaultTimeout(10000);
  const url = base + "/api/notificacoes/caixa";
  const headers = { authorization: "Bearer " + token };
  const sino = app.locator(".app-movel-sininho");
  const titulo = "Entrada QA " + randomUUID().slice(0, 6);
  const aviso = (sufixo, idade) => prisma.notificacaoUsuario.create({
    data: {
      usuarioId: usuario.id, titulo: titulo + sufixo, tipo: "estoque", corpo: "Estoque do sítio",
      url: "/estoque", createdAt: new Date(Date.now() - idade),
    },
  });
  const aberto = app.getByRole("dialog", { name: "Notificações" });
  const resumo = async () => (await app.request.get(url + "?resumo=1", { headers })).json();
  const inicial = await resumo();
  try {
    const anterior = await aviso(" anterior", 3000);
    await aviso(" há 31 dias", 31 * 86_400_000);
    await verificar("Avisos · contador leve e janela dos últimos 30 dias no aplicativo", async () => {
      const pedidos = [];
      app.on("request", req => { if (req.url().startsWith(url)) pedidos.push(req.url()); });
      await app.goto(base + "/app", { waitUntil: "networkidle" });
      await sino.locator(".app-movel-sininho-numero").waitFor();
      assert.deepEqual(pedidos, [url + "?resumo=1"]);
      assert.deepEqual(await resumo(), { novas: inicial.novas + 1 });
      assert.equal((await app.request.get(url)).status(), 401);
    }, true);

    await verificar("Avisos · falha de rede, tentar de novo, chegada simultânea e destino", async () => {
      await app.route(url, route => route.abort(), { times: 1 });
      await sino.click();
      const tentar = aberto.getByRole("button", { name: "Tentar novamente" });
      await tentar.waitFor();
      assert.equal((await prisma.notificacaoUsuario.findUniqueOrThrow({ where: { id: anterior.id } })).lidaEm, null);
      await app.route(url + "/lidas**", async route => {
        await aviso(" novo", 0);
        await route.continue();
      }, { times: 1 });
      const leitura = app.waitForResponse(r => r.url().startsWith(url + "/lidas?ate="));
      await tentar.click();
      assert.ok((await leitura).ok());
      assert.ok((await prisma.notificacaoUsuario.findUniqueOrThrow({ where: { id: anterior.id } })).lidaEm);
      assert.equal(await aberto.getByText(titulo + " há 31 dias").count(), 0);
      assert.equal((await resumo()).novas, 1);
      await aberto.getByText(titulo + " anterior").click();
      await app.waitForURL(base + "/estoque");
      await app.getByRole("heading", { name: "Estoque", exact: true }).first().waitFor();
      await app.evaluate(() => window.dispatchEvent(new Event("terrano:caixa-notificacoes")));
      await app.getByRole("button", { name: "Notificações: 1 nova" }).waitFor();
      await sino.click();
      await aberto.getByText(titulo + " novo").waitFor();
      assert.ok(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }, true);

    await verificar("Avisos · preferências no ambiente de teste e persistência no banco", async () => {
      if (!await aberto.isVisible()) await sino.click();
      await aberto.getByRole("button", { name: "Configurar avisos" }).click();
      await aberto.getByText(/ainda não foram ligadas|não recebe notificações|Tela de Início/).waitFor();
      const endpoint = base + "/api/notificacoes";
      const antes = await (await app.request.get(endpoint, { headers })).json();
      assert.equal(antes.disponivel, false);
      const alterar = async desligadas => app.request.put(endpoint + "/preferencias", { headers, data: { desligadas } });
      try {
        assert.ok((await alterar(["estoque"])).ok());
        const depois = await (await app.request.get(endpoint, { headers })).json();
        assert.deepEqual(depois.tipos.filter(t => !t.ligado).map(t => t.id), ["estoque"]);
        assert.deepEqual((await prisma.preferenciaNotificacao.findUniqueOrThrow({ where: { usuarioId: usuario.id } })).desligadas, ["estoque"]);
        assert.equal((await alterar(["invalido"])).status(), 400);
      } finally {
        assert.ok((await alterar(antes.tipos.filter(t => !t.ligado).map(t => t.id))).ok());
      }
    }, true);
  } finally {
    await app.close();
    await prisma.notificacaoUsuario.deleteMany({ where: { usuarioId: usuario.id, titulo: { startsWith: titulo } } });
  }

  // Um aviso histórico pode apontar para uma aba que o perfil de hoje não inclui.
  const gestor = await prisma.usuario.create({ data: {
    nome: "Consulta de avisos", email: randomUUID() + "@example.invalid",
    papel: "gestor", ...PAPEIS.gestor, status: "ATIVO",
  }, select: { id: true } });
  const acesso = await criarSessao(gestor.id);
  const tela = await contexto.browser().newPage({
    viewport: { width: 320, height: 720 }, hasTouch: true, isMobile: true,
    locale: "pt-BR", timezoneId: "America/Sao_Paulo",
  });
  tela.setDefaultTimeout(12000);
  try {
    await acompanhar(tela)("Avisos · abrir o sítio da operação sem oferecer ao gestor uma aba de lançamento", async () => {
      const autorizacao = { Authorization: "Bearer " + acesso };
      const { usuario: perfil } = await (await tela.request.get(base + "/api/auth/me", { headers: autorizacao })).json();
      assert.ok(perfil.abas.includes("dashboard") && !perfil.abas.includes("lancar"));
      const outro = await prisma.propriedade.findFirstOrThrow({ where: { ativo: true, id: { not: sitio.id } } });
      const chave = "terrano:sitio-ativo:" + gestor.id;
      await tela.addInitScript(({ acesso, perfil, chave, id }) => {
        localStorage.setItem("rionovo:auth-token", acesso);
        localStorage.setItem("rionovo:usuario", JSON.stringify(perfil));
        localStorage.setItem(chave, String(id));
      }, { acesso, perfil, chave, id: outro.id });
      const original = "/financeiro/operacoes/" + randomUUID() + "?propriedadeId=" + sitio.id;
      const legado = await prisma.notificacaoUsuario.create({ data: {
        usuarioId: gestor.id, titulo, tipo: "financeiro", corpo: "Operação conferida", url: original,
      } });
      const lista = await (await tela.request.get(url, { headers: autorizacao })).json();
      const destino = lista.itens.find(item => item.id === legado.id).url;
      assert.equal(destino, "/financeiro?propriedadeId=" + sitio.id);
      await tela.goto(base + "/app", { waitUntil: "networkidle" });
      assert.equal(await tela.evaluate(chave => localStorage.getItem(chave), chave), String(outro.id));
      await tela.locator(".app-movel-sininho").click();
      await tela.getByRole("dialog", { name: "Notificações" }).getByText(titulo, { exact: true }).click();
      await tela.waitForURL(u => u.pathname === "/financeiro");
      await tela.waitForFunction(({ chave, id }) => localStorage.getItem(chave) === String(id), { chave, id: sitio.id });
      assert.equal((await prisma.notificacaoUsuario.findUniqueOrThrow({ where: { id: legado.id } })).url, original);
    }, true);
  } finally {
    await tela.close();
    await revogarSessao(acesso);
    await prisma.notificacaoUsuario.deleteMany({ where: { usuarioId: gestor.id } });
  }
}

// Exercita a consulta gerencial do #555 separadamente da caixa de notificações.
async function conferirPainel(contexto, acompanhar, base) {
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(15000);
  const verificar = acompanhar(pagina);
  const painel = pagina.locator(".av-pagina");
  const navegacao = painel.getByRole("navigation", { name: "Visualização dos avisos" });
  const requisicoes = [];
  pagina.on("request", r => {
    if (new URL(r.url()).pathname.startsWith("/api/avisos")) requisicoes.push(r);
  });
  try {
    await verificar("Avisos gerenciais · recuperar consulta, abrir cartão e fechar o detalhe", async () => {
      await pagina.route("**/api/avisos?*", rota => rota.abort(), { times: 1 });
      await pagina.goto(base + "/avisos");
      await painel.getByRole("button", { name: "Atualizar e limpar filtros" }).click();
      await painel.locator(".av-quadro").waitFor();
      assert.equal(await painel.getByRole("alert").count(), 0);
      const item = painel.locator(".av-item").first();
      const titulo = await item.locator(".av-assunto strong").innerText();
      await item.click();
      const ficha = pagina.getByRole("dialog", { name: "Detalhes do aviso" });
      await ficha.getByText("Origem", { exact: true }).waitFor();
      assert.equal(await ficha.locator("div > h2").filter({ hasText: titulo }).count(), 1);
      await pagina.keyboard.press("Escape");
      await ficha.waitFor({ state: "hidden" });
    }, true);

    await verificar("Avisos gerenciais · filtro, busca sem resultado e retorno à agenda", async () => {
      await pagina.goto(base + "/avisos");
      await painel.locator(".av-quadro").waitFor();
      await painel.getByLabel("Eixo", { exact: true }).selectOption("estoque");
      await pagina.waitForURL(u => u.searchParams.get("filtro") === "estoque");
      const termo = "sem-correspondência-" + randomUUID();
      const busca = painel.getByRole("searchbox", { name: "Buscar nos avisos" });
      const consulta = pagina.waitForResponse(r => r.request().headers()["x-busca-avisos"] === encodeURIComponent(termo));
      await busca.fill(termo);
      const resposta = await consulta;
      assert.ok(resposta.ok());
      assert.equal(new URL(resposta.url()).searchParams.get("filtro"), "estoque");
      assert.ok(!resposta.url().includes(encodeURIComponent(termo)));
      await painel.locator(".av-quadro").waitFor();
      assert.equal(await painel.locator(".av-item").count(), 0);
      const limpar = pagina.waitForResponse(r => new URL(r.url()).pathname === "/api/avisos" && !r.request().headers()["x-busca-avisos"]);
      await busca.fill("");
      assert.ok((await limpar).ok());
      await painel.locator(".av-quadro").waitFor();
      await navegacao.getByRole("button", { name: /^Amanhã/ }).click();
      await painel.locator(".av-amanha").waitFor();
      await navegacao.getByRole("button", { name: "Agenda" }).click();
      const semana = painel.getByRole("region", { name: "Semana" });
      await semana.waitFor();
      const anterior = new URL(pagina.url()).searchParams.get("data");
      assert.ok(anterior);
      await semana.getByRole("button", { name: "Próxima semana" }).click();
      const proxima = new Date(Date.parse(anterior) + 7 * 86400000).toISOString().slice(0, 10);
      await pagina.waitForURL(u => u.searchParams.get("data") === proxima);
      await semana.waitFor();
      await pagina.goBack();
      await pagina.waitForURL(u => u.searchParams.get("data") === anterior);
      await semana.locator('button[aria-pressed="true"]').waitFor();
      assert.equal(await painel.getByRole("alert").count(), 0);
      assert.ok(requisicoes.length > 0 && requisicoes.every(r => r.method() === "GET"));
    }, true);
  } finally {
    await pagina.close();
  }
}
