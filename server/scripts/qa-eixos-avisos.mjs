import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Mesmo contrato do app instalado. Não há dispositivo externo ou envio push.
export async function executar({ contexto, acompanhar, base, prisma, usuario, token }) {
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
}
