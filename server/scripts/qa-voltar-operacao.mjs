import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// O jsdom não reproduz a ordem dos ouvintes de popstate do Chrome em window.
// Usar a interface compilada e uma sessão sem acesso a valores ou rascunhos.
const base = "http://127.0.0.1:41875";
const consulta = base + "/financeiro/operacoes?visao=operacoes";
const usuario = {
  id: 7, nome: "Ana", email: "ana@example.test", status: "ATIVO", dono: false, papel: "personalizado",
  abas: ["dashboard", "lancar", "gastos"], areas: ["financeiro"], flags: ["lancar"],
};
const modosPorPropriedade = { 1: "CONTAS" };
const respostas = {
  "/api/auth/me": { usuario },
  "/api/propriedades": [{ id: 1, nome: "Sede", ativo: true, principal: true }],
  "/api/financeiro/cobertura": { modosPorPropriedade },
  "/api/financeiro/configuracoes": {
    modosPorPropriedade, propriedadeIdDestino: 1, contas: [], parceiros: [], categorias: [], centrosCusto: [], produtos: [],
  },
};

const navegador = await chromium.launch({ channel: "chrome" });
try {
  for (const largura of [320, 1440]) {
    const pagina = await navegador.newPage({
      viewport: { width: largura, height: 740 }, hasTouch: largura === 320, isMobile: largura === 320, locale: "pt-BR",
    });
    pagina.setDefaultTimeout(10000);
    const falhas = [];
    pagina.on("pageerror", erro => falhas.push(erro.message));
    await pagina.route("**/api/**", rota => {
      const caminho = new URL(rota.request().url()).pathname;
      if (rota.request().method() !== "GET" || caminho.includes("rascunho")) falhas.push(caminho);
      return rota.fulfill({ json: respostas[caminho] ?? [] });
    });
    await pagina.addInitScript(sessao => {
      localStorage.setItem("rionovo:auth-token", "teste");
      localStorage.setItem("rionovo:usuario", JSON.stringify(sessao));
      localStorage.setItem("terrano:sitio-ativo:" + sessao.id, "1");
    }, usuario);

    await pagina.goto(consulta);
    const acionar = alvo => largura === 320 ? alvo.tap() : alvo.click();
    const nova = pagina.getByRole("button", { name: "Nova operação", exact: true });
    const tipo = pagina.getByRole("combobox", { name: "Tipo de operação" });
    const dialogo = pagina.getByRole("dialog", { name: "Sair sem registrar?" });
    const continuar = dialogo.getByRole("button", { name: "Continuar preenchendo" });
    const sair = dialogo.getByRole("button", { name: "Sair sem registrar" });
    const aguardarFoco = alvo => alvo.and(pagina.locator(":focus")).waitFor();

    await acionar(nova);
    await tipo.waitFor();
    await pagina.goBack();
    await nova.waitFor();
    await acionar(nova);
    await acionar(tipo);
    await acionar(pagina.getByRole("option", { name: "Serviço", exact: true }));
    await aguardarFoco(tipo);
    await pagina.goBack();
    await aguardarFoco(continuar);
    assert.equal(pagina.url(), base + "/financeiro/operacoes/nova");
    await pagina.keyboard.press("Tab");
    await aguardarFoco(sair);
    await pagina.keyboard.press("Tab");
    await aguardarFoco(continuar);
    await pagina.keyboard.press("Escape");
    await aguardarFoco(tipo);
    assert.match(await tipo.innerText(), /Serviço/);

    await pagina.goBack();
    await acionar(continuar);
    await aguardarFoco(tipo);
    assert.match(await tipo.innerText(), /Serviço/);

    await pagina.goBack();
    await acionar(sair);
    await nova.waitFor();
    assert.equal(pagina.url(), consulta);
    assert.deepEqual(falhas, []);
    await pagina.close();
    console.log("Voltar sem rascunho, foco e descarte conferidos em", largura, "px");
  }
} finally {
  await navegador.close();
}
