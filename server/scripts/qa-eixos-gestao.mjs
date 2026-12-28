import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const botao = (page, name) => page.getByRole("button", { name, exact: true });
const hoje = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dataBR = iso => iso.split("-").reverse().join("/");

export async function executar({ page, verificar, base, sitio, prisma, token, usuario }) {
  const codigo = randomUUID().slice(0, 8);
  const abrir = rota => page.goto(base + rota, { waitUntil: "networkidle" });
  const acao = nome => botao(page, nome).click();

  await verificar("Financeiro · recuperar a visão geral após resposta interrompida durante a leitura", async () => {
    const rota = "**/api/financeiro/dashboard?**";
    const interromper = route => route.fulfill({ status: 200, contentType: "application/json", body: '{"compromissos":' });
    await page.route(rota, interromper, { times: 1 });
    try {
      await abrir("/financeiro");
      await page.getByText(/A resposta ficou incompleta/).waitFor();
      const retorno = page.waitForResponse(r => new URL(r.url()).pathname === "/api/financeiro/dashboard");
      await acao("Tentar novamente");
      const resposta = await retorno;
      assert.ok(resposta.ok());
      assert.ok((await resposta.json()).compromissos);
      await page.getByRole("heading", { name: "Compromissos", exact: true }).waitFor();
      await page.getByText(/A resposta ficou incompleta/).waitFor({ state: "hidden" });
    } finally {
      await page.unroute(rota, interromper);
    }
  });

  await verificar("Painel · datas, filtro e recarga", async () => {
    await abrir("/gerencial");
    await acao("Selecionar período");
    const campos = page.locator("#form-periodo-gerencial input");
    await campos.first().fill("31/02/2025");
    await acao("Aplicar período");
    assert.ok(await campos.first().evaluate(c => !c.validity.valid));
    // Ontem difere do período padrão mesmo no primeiro dia do mês.
    const data = new Date(Date.parse(hoje()) - 86_400_000).toISOString().slice(0, 10);
    await campos.last().fill(dataBR(data));
    await campos.first().fill(dataBR(data));
    const atualizacao = page.waitForResponse(r => r.url().includes("/api/gerencial/resumo?"));
    await acao("Aplicar período");
    const resposta = await atualizacao;
    assert.ok(resposta.ok());
    const painel = await resposta.json();
    assert.deepEqual(painel.periodo, { inicio: data, fim: data });
    assert.equal(painel.escopo.propriedadeId, sitio.id);
    await acao("Atualizar");
    await page.locator(".ger-contexto").filter({ hasText: sitio.nome }).waitFor();
  });

  await verificar("Sítios · alternar escopo, recarregar e voltar ao principal", async () => {
    await abrir("/gerencial");
    for (const nome of ["Sítio arrendado", "Todos os sítios", sitio.nome]) {
      await page.getByRole("button", { name: /^Sítio ativo:/ }).click();
      await page.getByRole("menuitem").filter({ hasText: nome }).click();
      await page.locator(".ger-contexto").filter({ hasText: nome }).waitFor();
      await page.reload();
      await page.locator(".ger-contexto").filter({ hasText: nome }).waitFor();
    }
  });

  await verificar("Reprodução · ativar, validar e desligar um critério opcional no celular", async () => {
    await page.setViewportSize({ width: 360, height: 800 });
    try {
      await abrir("/configuracoes/pecuaria/reproducao/politica");
      const controle = page.locator("#criterio-avaliacao-pos-parto");
      const campo = page.locator("#criterio-avaliacao-pos-parto-valor");
      await controle.uncheck();
      assert.equal(await campo.count(), 0);
      await controle.check();
      await campo.waitFor();
      assert.equal(await controle.getAttribute("aria-controls"), await campo.getAttribute("id"));
      assert.ok(await campo.evaluate(el => document.activeElement === el));
      await campo.fill("");
      assert.equal(await campo.evaluate(el => el.checkValidity()), false);
      await campo.fill("0");
      assert.ok(await campo.evaluate(el => el.checkValidity()));
      await controle.uncheck();
      assert.equal(await campo.count(), 0);
      assert.equal(await controle.getAttribute("aria-controls"), null);
    } finally {
      await page.setViewportSize({ width: 1366, height: 900 });
    }
  });

  await verificar("Busca global · teclado, navegação e histórico", async () => {
    await abrir("/gerencial");
    await page.keyboard.press("Control+k");
    await page.getByPlaceholder("Buscar em tudo…").fill("Estoque");
    await page.getByRole("option").filter({ hasText: /^Estoque/ }).first().click();
    await page.waitForURL(url => url.pathname === "/estoque");
    await page.goBack();
    await page.waitForURL(url => url.pathname === "/gerencial");
    await acao("Buscar no Terrano");
    await page.keyboard.press("Escape");
    await page.getByPlaceholder("Buscar em tudo…").waitFor({ state: "hidden" });
  });

  await verificar("Busca global · páginas locais, falha de rede e repetição em registros", async () => {
    await abrir("/gerencial");
    await page.keyboard.press("Control+k");
    const campo = page.getByPlaceholder("Buscar em tudo…");
    const area = page.getByRole("dialog", { name: "Busca global" });
    const url = "**/api/busca?**";
    const falhar = r => r.abort();
    await page.route(url, falhar, { times: 1 });
    try {
      await area.getByRole("button", { name: "Páginas", exact: true }).click();
      await campo.fill("Estoque");
      await area.getByRole("option").filter({ hasText: /^Estoque/ }).first().waitFor();
      await campo.fill("DEV-037");
      await area.getByRole("button", { name: "Registros", exact: true }).click();
      await area.getByText("Não foi possível buscar os registros").waitFor();
      await area.getByRole("button", { name: "Tentar novamente" }).click();
      await area.getByRole("option").filter({ hasText: "DEV-037" }).first().waitFor();
      await page.keyboard.press("Escape");
      await area.waitFor({ state: "hidden" });
    } finally {
      await page.unroute(url, falhar);
    }
  }, true);

  await verificar("Busca de animais · atalho, resumo e abertura da ficha pelo brinco", async () => {
    await abrir("/pecuaria/rebanho/animais");
    await page.keyboard.press("Control+Shift+k");
    const campo = page.getByRole("searchbox", { name: "Buscar animal", exact: true });
    await campo.fill("DEV-037");
    await page.getByRole("button", { name: "Ver resumo de DEV-037", exact: true }).click();
    await page.getByRole("button", { name: /Ver ficha completa/ }).click();
    await page.waitForURL(url => url.pathname.startsWith("/pecuaria/rebanho/animais/"));
    await page.getByRole("heading", { level: 1, name: /DEV-037/ }).waitFor();
    await page.locator("#ficha-painel-geral").waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Editar dados", exact: true }).waitFor();
  }, true);

  await verificar("Sítios · validar, criar, editar, cancelar e desativar", async () => {
    await abrir("/configuracoes/sitios");
    const nome = "Fazenda de teste " + codigo;
    await acao("Novo sítio");
    await acao("Criar sítio");
    await page.getByText(/Informe um nome com pelo menos/).waitFor();
    await page.locator("#sitio-nome").fill(nome);
    await page.locator("#sitio-uf").fill("mg");
    await acao("Criar sítio");
    await acao("Editar " + nome);
    await page.locator("#sitio-cidade").fill("Juiz de Fora");
    await acao("Salvar sítio");
    await page.getByText("Juiz de Fora — MG", { exact: true }).first().waitFor();
    await acao("Desativar " + nome);
    await acao("Manter ativo");
    await acao("Desativar " + nome);
    await acao("Desativar");
    await botao(page, "Editar " + nome).waitFor({ state: "hidden" });
    const salvo = await prisma.propriedade.findFirstOrThrow({ where: { nome } });
    assert.deepEqual([salvo.ativo, salvo.principal, salvo.cidade, salvo.uf], [false, false, "Juiz de Fora", "MG"]);
  });

  await verificar("Acessos · convidar, entrar, restringir e revogar", async () => {
    const nome = "Equipe QA " + codigo;
    const email = codigo + "@example.test";
    await abrir("/acessos");
    await acao("Convidar pessoa");
    await page.locator("#inv-nome").fill(nome);
    await page.locator("#inv-email").fill(email);
    await page.getByRole("button", { name: /^Secretária/ }).click();
    await acao("Criar convite");
    const link = new URL(await page.getByLabel("Link de acesso", { exact: true }).first().inputValue(), base);
    assert.ok(link.pathname.startsWith("/invite/"));
    await acao("Concluir");
    const convidado = await page.context().browser().newPage({ locale: "pt-BR", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    try {
      convidado.setDefaultTimeout(10_000);
      await convidado.goto(base + link.pathname);
      const senha = randomUUID();
      await convidado.locator("#ds-senha").fill(senha);
      await convidado.locator("#ds-senha2").fill(senha);
      const entrada = convidado.waitForResponse(r => r.url() === base + "/api/auth/convite/aceitar");
      await convidado.locator('form button[type="submit"]').click();
      const resposta = await entrada;
      assert.ok(resposta.ok());
      const sessao = await resposta.json();
      assert.equal(sessao.usuario.papel, "secretaria");
      await convidado.locator("#main-content").waitFor();
      const consultar = rota => convidado.request.get(base + "/api/" + rota, { headers: { Authorization: "Bearer " + sessao.token } });
      assert.equal((await consultar("usuarios")).status(), 403);
      await convidado.goto(base + "/acessos", { waitUntil: "networkidle" });
      assert.equal(await botao(convidado, "Convidar pessoa").count(), 0);
      const conferirConvite = await page.request.get(base + "/api/auth/convite/" + link.pathname.split("/").at(-1));
      assert.equal(conferirConvite.status(), 404);

      // O serviço de e-mail não participa: o administrador emite o link
      // de teste e a redefinição ocorre no formulário de um segundo navegador.
      const reset = await page.request.post(base + "/api/usuarios/" + sessao.usuario.id + "/reset", {
        headers: { Authorization: "Bearer " + token },
      });
      assert.ok(reset.ok());
      const caminho = new URL((await reset.json()).resetLink, base).pathname;
      assert.ok(caminho.startsWith("/reset-password/"));
      const novo = await page.context().browser().newPage({ locale: "pt-BR" });
      try {
        novo.setDefaultTimeout(10_000);
        await novo.goto(base + caminho);
        const senhaNova = randomUUID();
        await novo.locator("#ds-senha").fill(senhaNova);
        await novo.locator("#ds-senha2").fill(senha);
        const enviar = novo.locator('form button[type="submit"]');
        assert.ok(await enviar.isDisabled());
        await novo.locator("#ds-senha2").fill(senhaNova);
        const troca = novo.waitForResponse(r => r.url() === base + "/api/auth/reset-password");
        await enviar.click();
        const alterada = await troca;
        assert.ok(alterada.ok());
        await novo.locator("#main-content").waitFor();
        assert.equal((await consultar("auth/me")).status(), 401);
        sessao.token = (await alterada.json()).token;
        assert.equal((await consultar("auth/me")).status(), 200);
        assert.equal((await page.request.get(base + "/api/auth" + caminho)).status(), 404);
      } finally {
        await novo.close();
      }
      await abrir("/acessos");
      await acao("Ativos");
      await page.getByRole("button").filter({ hasText: nome }).click();
      await acao("Revogar acesso");
      await page.getByRole("dialog", { name: "Revogar acesso?" }).getByRole("button", { name: "Revogar acesso" }).click();
      await page.getByRole("dialog", { name: "Revogar acesso?" }).waitFor({ state: "hidden" });
      assert.equal((await consultar("auth/me")).status(), 401);
      assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { email } })).status, "INATIVO");
    } finally {
      await convidado.close();
    }
  });

  await verificar("Sessão · sair, recarregar e conferir a revogação", async () => {
    await abrir("/financeiro");
    const vizinha = await page.context().newPage();
    try {
      await vizinha.goto(base + "/estoque", { waitUntil: "networkidle" });
      await vizinha.locator("#main-content").waitFor();
      await acao("Menu da conta");
      const [revogacao] = await Promise.all([
        page.waitForResponse(r => r.request().method() === "POST" && r.url() === base + "/api/auth/logout"),
        page.getByRole("menuitem", { name: "Sair" }).click(),
      ]);
      assert.equal(revogacao.status(), 200);
      assert.equal((await revogacao.json()).ok, true);
      await page.locator("#login-email").waitFor();
      await vizinha.locator("#login-email").waitFor();
      assert.equal(await vizinha.locator("#main-content").count(), 0);
    } finally {
      await vizinha.close();
    }
    await page.reload();
    await page.locator("#login-email").waitFor();
    const me = await page.request.get(base + "/api/auth/me", { headers: { Authorization: "Bearer " + token } });
    assert.equal(me.status(), 401);
    await page.locator("#login-email").fill(usuario.email);
    await page.locator("#login-senha").fill(randomUUID());
    const invalida = page.waitForResponse(r => r.url() === base + "/api/auth/login");
    await acao("Entrar");
    assert.equal((await invalida).status(), 401);
    await page.getByText(/e-mail ou senha inválidos/i).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("rionovo:auth-token")), null);
  });

  await verificar("Acesso · recuperar senha, corrigir o endereço e retornar ao login", async () => {
    // Endereço reservado e inexistente na seed. Não há envio de e-mail.
    const email = "nao-cadastrado-" + codigo + "@example.invalid";
    await abrir("/signin");
    await page.locator("#login-email").fill(email);
    await page.getByRole("link", { name: "Esqueci a senha" }).click();
    const endereco = page.locator("#recuperacao-email");
    await endereco.waitFor();
    assert.equal(await endereco.inputValue(), email);
    const resposta = page.waitForResponse(r => r.url() === base + "/api/auth/forgot-password");
    await acao("Enviar link de recuperação");
    assert.ok((await resposta).ok());
    await page.getByText("Confira seu e-mail").waitFor();
    await acao("Usar outro e-mail");
    assert.equal(await endereco.inputValue(), "");
    await endereco.fill(email);
    await page.getByRole("link", { name: "Voltar para entrar" }).click();
    assert.equal(await page.locator("#login-email").inputValue(), email);
    assert.equal(await page.evaluate(() => localStorage.getItem("rionovo:auth-token")), null);
  }, true);
}
