import assert from "node:assert/strict";
import { tabToPath } from "../../client/src/router.ts";

// IA e Metas estão suspensas por feature flag. As páginas de edição e as
// transições de estado ficam nos roteiros funcionais de cada eixo.
const abas = [
  "pessoas", "recorrentes", "gerencial", "dashboard", "gastos", "lancar",
  "caixinha", "balanco", "plano", "relatorios", "relatorio", "acessos", "config",
  "sitios", "cadastros", "pec-rebanho", "pec-alertas", "pec-sanidade", "pec-nutricao",
  "pec-leite", "pec-bezerreiro", "pec-reproducao", "pec-visitas", "pec-relatorios",
  "estoque", "lei-arremates", "lei-condominios",
];
const caminhos = [...abas.map(tabToPath), "/pecuaria/rebanho/animais", "/pecuaria/rebanho/lotes",
  "/financeiro/operacoes/nova", "/configuracoes/financeiro/folha", "/configuracoes/inicial",
  "/configuracoes/pecuaria", "/relatorios/novo", "/leiloes/arremates/novo"];

export async function executar({ page, verificar, base }) {
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const rota of caminhos) {
      await verificar(width + " " + rota, async () => {
        await page.goto(base + rota, { waitUntil: "networkidle" });
        const main = page.locator("#main-content");
        await main.waitFor();
        const texto = (await main.innerText()).trim();
        assert.ok(texto.length > 10, "Sem conteúdo em " + rota);
        assert.doesNotMatch(texto, /Não foi possível abrir|Você não tem acesso|Erro ao carregar/i);
        const destino = new URL(page.url()).pathname;
        assert.equal(destino, rota);
        const largura = await page.evaluate(() => document.documentElement.scrollWidth);
        assert.ok(largura <= width + 1, "Página ultrapassou a tela com " + largura + "px");
      }, true);
    }
  }
}
