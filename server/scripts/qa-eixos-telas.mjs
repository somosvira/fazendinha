import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { COMANDOS } from "../../client/src/lib/searchIndex.ts";
import { tabToPath } from "../../client/src/router.ts";

// A lista complementar garante que links guardados que saíram da busca
// ainda funcionem. IA e Metas seguem suspensas por decisão do produto.
const caminhos = new Set([
  ...COMANDOS.filter(c => !["assistente", "metas"].includes(c.tab)).map(c => c.caminho),
  ...["plano", "pec-relatorios", "pec-alertas", "lei-condominios"].map(tabToPath),
  "/configuracoes/financeiro", "/configuracoes/inicial", "/configuracoes/pecuaria",
]);
const redirecionamentos = new Map([
  ["/pecuaria/relatorios", "/relatorios"],
  ["/financeiro/configuracoes/categorias", "/financeiro/configuracoes?aba=categorias"],
]);

// Mede a abertura no build de produção com a API da seed. Registra apenas
// caminhos, sem parâmetros, identificadores de sessão nem valores de negócio.
function observarAbertura() {
  const estados = new Set();
  const painel = window.medidasDeAbertura = { estados: [], saltos: 0, maiorPintura: 0, bloqueio: 0 };
  const medir = () => {
    for (const item of document.querySelectorAll('#main-content [aria-busy="true"], #main-content [role="status"], [role="dialog"] [aria-busy="true"]')) {
      const estado = item.getAttribute("aria-label") ?? item.textContent?.trim();
      if (estado && /carregando|consultando|atualizando|buscando|preparando/i.test(estado)) estados.add(estado.slice(0, 70));
    }
    painel.estados = [...estados];
  };
  let pendente = false;
  new MutationObserver(() => {
    if (pendente) return;
    pendente = true;
    requestAnimationFrame(() => { pendente = false; medir(); });
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-busy"] });
  for (const type of ["largest-contentful-paint", "layout-shift", "longtask"]) {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue;
    new PerformanceObserver(lista => {
      for (const m of lista.getEntries()) {
        if (type === "layout-shift" && !m.hadRecentInput) painel.saltos += m.value;
        if (type === "longtask") painel.bloqueio += Math.max(0, m.duration - 50);
        if (type === "largest-contentful-paint") painel.maiorPintura = Math.round(m.startTime);
      }
    }).observe({ type, buffered: true });
  }
}

async function abrir(page, base, rota, amostras) {
  await page.goto(base + rota, { waitUntil: "networkidle" });
  const main = page.locator("#main-content");
  await main.waitFor();
  await page.locator("#root > .abertura, .terrano-intro").first().waitFor({ state: "hidden" });
  // O módulo da área pode começar a consultar a API depois do networkidle.
  // O texto acessível do esqueleto não comprova que a página foi aberta.
  await main.locator('[aria-busy="true"]:visible').first().waitFor({ state: "hidden" });
  const medidasRede = await page.evaluate(() => {
    const recursos = performance.getEntriesByType("resource");
    const api = recursos.filter(r => new URL(r.name).pathname.startsWith("/api/"));
    const dados = window.medidasDeAbertura;
    return {
      estados: dados.estados, maiorPintura: dados.maiorPintura,
      bloqueio: Math.round(dados.bloqueio), saltos: +dados.saltos.toFixed(4),
      js: recursos.filter(r => new URL(r.name).pathname.endsWith(".js")).reduce((n, r) => n + r.decodedBodySize, 0),
      api: api.map(r => ({ caminho: new URL(r.name).pathname, ms: Math.round(r.duration), fim: Math.round(r.responseEnd), bytes: r.decodedBodySize })),
    };
  });
  amostras.push({ rota, ...medidasRede });
  // No link direto o cadastro fica em um portal fora do conteúdo principal.
  const novoAnimal = rota === "/pecuaria/rebanho/animais/novo";
  const conteudo = novoAnimal ? page.getByRole("dialog", { name: "Novo animal" }) : main;
  if (novoAnimal) {
    await conteudo.locator("#form-novo-animal #novo-animal-brinco").waitFor();
    await conteudo.locator('button[form="form-novo-animal"]:enabled').waitFor();
    await conteudo.getByRole("button", { name: "Salvar animal" }).click();
    await conteudo.getByText("Informe o brinco", { exact: true }).waitFor();
  }
  const texto = (await conteudo.innerText()).trim();
  assert.ok(texto.length > 10, "Sem conteúdo em " + rota);
  assert.doesNotMatch(texto, /Não foi possível abrir|Você não tem acesso|Erro ao carregar/i);
  const destino = new URL(page.url());
  const esperado = new URL(redirecionamentos.get(rota) ?? rota, base);
  assert.equal(destino.pathname, esperado.pathname);
  if (esperado.pathname.endsWith("/avisos")) {
    await main.locator(".av-quadro").waitFor();
    assert.equal(await main.locator(".av-erro").count(), 0, "Fonte indisponível em " + rota);
    assert.equal(await main.locator(".av-coluna").count(), 4);
    if (esperado.pathname === "/avisos") {
      const eixos = await main.locator('select[aria-label="Eixo"] option').evaluateAll(lista => lista.map(opcao => opcao.value));
      const app = await page.evaluate(() => sessionStorage.getItem("terrano:modo-app") === "1");
      assert.deepEqual(eixos.sort(), app ? ["", "estoque", "financeiro"] : ["", "estoque", "financeiro", "pecuaria"]);
    }
  }
  if (esperado.searchParams.has("aba") && esperado.pathname === "/financeiro/configuracoes") {
    assert.equal(destino.searchParams.get("aba"), esperado.searchParams.get("aba"));
  }
  if (esperado.searchParams.get("leiteSecao") === "producao") {
    async function conferirDatas(inicio, fim) {
      // Os rótulos podem ser desenhados em outra camada SVG pelo Recharts.
      const eixo = main.locator(".leite-grafico-area svg text").filter({ hasText: /^\d{2}\/\d{2}(?:\/\d{2})?$/ });
      await eixo.first().waitFor();
      const rotulos = await eixo.allTextContents();
      const mesmoAno = inicio.slice(0, 4) === fim.slice(0, 4);
      const rotulo = dia => dia.slice(8) + "/" + dia.slice(5, 7) + (mesmoAno ? "" : "/" + dia.slice(2, 4));
      assert.equal(rotulos[0], rotulo(inicio), "Início do período no eixo de produção");
      assert.equal(rotulos.at(-1), rotulo(fim), "Fim do período no eixo de produção");
      if (inicio === fim) assert.equal(rotulos.length, 1, "Um dia deve ter um único rótulo");
      const cortes = await eixo.evaluateAll(datas => datas.filter(data => {
        const limite = data.closest("svg").getBoundingClientRect();
        const caixa = data.getBoundingClientRect();
        return caixa.left < limite.left - 1 || caixa.right > limite.right + 1;
      }).length);
      assert.equal(cortes, 0, "Data cortada no eixo de produção do leite");
    }
    await page.waitForURL(url => url.searchParams.has("inicio") && url.searchParams.has("fim"));
    const periodo = new URL(page.url()).searchParams;
    const inicio = periodo.get("inicio");
    const fim = periodo.get("fim");
    assert.ok(inicio && fim && inicio <= fim, "Período da produção ausente ou inválido");
    await conferirDatas(inicio, fim);
    // No dia 1 o link da busca cobre apenas hoje. Conferir também uma semana
    // com as duas extremidades, inclusive na virada do mês e do ano.
    if (inicio === fim) {
      const desde = new Date(Date.parse(fim) - 6 * 86_400_000).toISOString().slice(0, 10);
      const semana = new URL(esperado);
      semana.searchParams.set("inicio", desde);
      semana.searchParams.set("fim", fim);
      await page.goto(semana.href, { waitUntil: "networkidle" });
      await conferirDatas(desde, fim);
    }
    if (page.viewportSize().width < 600) {
      await main.getByRole("button", { name: "Filtros", exact: true }).click();
      const filtros = page.getByRole("dialog", { name: "Filtros", exact: true });
      await filtros.getByRole("button", { name: /^Período da produção:/ }).click();
      const opcoes = page.getByRole("group", { name: "Períodos predefinidos" });
      await opcoes.getByRole("button", { name: "Período personalizado" }).click();
      const calendario = page.getByRole("button", { name: "Aplicar período", exact: true });
      await calendario.waitFor();
      const cabe = await calendario.evaluate(botao => {
        const painel = botao.closest('[data-slot="popover-content"]');
        const caixa = painel.getBoundingClientRect();
        return caixa.top >= -1 && caixa.bottom <= window.innerHeight + 1;
      });
      assert.ok(cabe, "Calendário fora da área visível no filtro de produção");
      await page.getByRole("button", { name: "Cancelar", exact: true }).click();
      await filtros.getByRole("button", { name: "Fechar", exact: true }).click();
    }
  }
  if (page.viewportSize().width === 390) {
    if (esperado.searchParams.get("leiteSecao") === "coletas") {
      const data = page.locator(".fin-lista-movel-campo").filter({ hasText: "Data física" }).first().locator("dd");
      const linhas = await data.evaluate(el => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight));
      assert.ok(linhas < 1.5, "A data da coleta se dividiu em duas linhas");
    }
    if (rota === "/pecuaria/nutricao?aba=receitas") {
      const nome = page.locator(".receita-compacta li span").first();
      assert.ok(await nome.evaluate(el => el.clientWidth >= 120), "Nome do ingrediente espremido pelo cartão");
    }
  }
  // O shell recorta o excesso horizontal. A largura do documento sozinha
  // não detecta a seta de próxima página ou o segundo valor fora do cartão.
  const cortes = await main.locator(".repro-vg-rodape nav, .ger-indicador dd, .ger-valor, .ger-barras-diretas").evaluateAll(elementos =>
    elementos.filter(el => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1).map(el => el.className || el.tagName));
  assert.deepEqual(cortes, [], "Controle ou indicador cortado em " + rota);
  if (esperado.pathname === "/estoque" && esperado.searchParams.has("conferir")) {
    const campos = main.locator(".conferencia-estoque :is(.conferencia-tabela, .conferencia-cartoes) input[inputmode]");
    assert.ok(await campos.count() <= 15, "A conferência deve renderizar somente a página atual");
  }
  const medidas = await page.evaluate(() => {
    const busca = document.querySelector(".app-header-busca span");
    return {
      largura: document.documentElement.scrollWidth,
      buscaCortada: !!busca && busca.clientWidth > 0 && busca.scrollWidth > busca.clientWidth + 1,
    };
  });
  assert.ok(medidas.largura <= page.viewportSize().width + 1, "Página ultrapassou a tela com " + medidas.largura + "px");
  assert.ok(!medidas.buscaCortada, "Busca cortada no cabeçalho");
}

export async function executar({ contexto, acompanhar, base }) {
  const estado = await contexto.storageState();
  // Separar a sessão do aplicativo instalado da sessão do navegador móvel.
  // O modo de consulta é persistente por aba e não deve afetar os formulários.
  await Promise.all(["1366", "390", "320", "app"].map(async perfil => {
    const width = perfil === "app" ? 320 : Number(perfil);
    const amostras = [];
    const page = await contexto.browser().newPage({
      storageState: estado, viewport: { width, height: width === 1366 ? 900 : 844 },
      locale: "pt-BR", timezoneId: "America/Sao_Paulo", hasTouch: width < 600, isMobile: width < 600,
    });
    page.setDefaultTimeout(12_000);
    const verificar = acompanhar(page);
    try {
      await page.addInitScript(observarAbertura);
      if (perfil === "320") {
        // Atraso apenas nas respostas reais da API, para observar telas intermediárias.
        await page.route("**/api/**", async route => {
          if (route.request().method() === "GET") await new Promise(r => setTimeout(r, 220));
          await route.continue();
        });
      }
      if (perfil === "app") {
        await page.goto(base + "/app");
        await page.waitForURL(url => url.pathname === "/financeiro");
        for (const rota of ["/financeiro", "/financeiro/contas", "/financeiro/compromissos", "/financeiro/operacoes",
          "/financeiro/gastos-recorrentes", "/gestao/pessoas", "/financeiro/relatorios", "/estoque",
          "/avisos", "/financeiro/avisos", "/estoque/avisos"]) {
          await verificar("App " + width + " " + rota, async () => {
            await abrir(page, base, rota, amostras);
            assert.equal(await page.evaluate(() => sessionStorage.getItem("terrano:modo-app")), "1");
            assert.equal(await page.getByRole("button", { name: /^(Nova operação|Transferir|Novo colaborador|Criar a pagar|Criar a receber|Movimentar)$/ }).count(), 0);
          }, true);
        }
      } else {
        for (const rota of caminhos) await verificar(width + " " + rota, () => abrir(page, base, rota, amostras), true);
      }
    } finally {
      await page.close();
      await writeFile(join(process.env.RUNNER_TEMP, "homologacao", "abertura-" + perfil + ".json"), JSON.stringify(amostras, null, 2));
    }
  }));
}
