import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import { prisma } from "../dist/db.js";
import { criarSessao } from "../dist/services/auth/sessao.js";

// O job de PR descarta este banco ao terminar. Nunca rodar nas bases da fazenda.
const destino = new URL(process.env.DATABASE_URL);
assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(destino.hostname, "localhost");
assert.equal(destino.pathname, "/fazendinha_folha_ui_ci");

const base = "http://127.0.0.1:41875";
const navegador = await chromium.launch({ channel: "chrome", headless: true });
const pagina = await navegador.newPage({ locale: "pt-BR", timezoneId: "America/Sao_Paulo", hasTouch: true, viewport: { width: 1440, height: 960 } });
pagina.setDefaultTimeout(15000);
pagina.on("pageerror", err => console.error("Interface:", err.message));
pagina.on("response", async resposta => {
  if (resposta.status() >= 400 && resposta.url().includes("/api/")) {
    console.error(resposta.status(), new URL(resposta.url()).pathname, await resposta.text().catch(() => ""));
  }
});
try {
  const sufixo = randomUUID();
  const sitio = await prisma.propriedade.create({ data: { nome: "Sítio de teste " + sufixo } });
  const usuario = await prisma.usuario.create({ data: {
    nome: "Gestão de teste", email: sufixo + "@example.test", status: "ATIVO", papel: "secretaria",
    areas: ["financeiro"], abas: ["lancar", "caixinha", "gastos"], flags: ["verValores", "lancar"],
  } });
  const conta = await prisma.contaFinanceira.create({ data: {
    nome: "Conta folha " + sufixo.slice(0, 8), tipo: "BANCO", propriedadeId: sitio.id,
    saldoAbertura: 5000, dataSaldoAbertura: new Date("2020-01-01T00:00:00Z"),
  } });
  const token = await criarSessao(usuario.id, "CI da folha");
  await pagina.addInitScript(({ token, usuario, sitioId }) => {
    localStorage.setItem("rionovo:auth-token", token);
    localStorage.setItem("rionovo:usuario", JSON.stringify(usuario));
    localStorage.setItem("terrano:sitio-ativo:" + usuario.id, String(sitioId));
  }, { token, usuario, sitioId: sitio.id });
  const nomes = ["Pessoa Alfa ", "Pessoa Beta "].map(prefixo => prefixo + sufixo.slice(0, 8));
  for (const nome of nomes) {
    await pagina.goto(base + "/gestao/pessoas?propriedadeId=" + sitio.id);
    await pagina.getByRole("button", { name: "Novo colaborador" }).click();
    await pagina.getByRole("textbox", { name: "Nome", exact: true }).fill(nome);
    await pagina.getByLabel(/Valor combinado/).fill("1000,00");
    const gravada = pagina.waitForResponse(r => new URL(r.url()).pathname === "/api/pessoas" && r.request().method() === "POST");
    await pagina.getByRole("button", { name: "Salvar", exact: true }).click();
    assert.ok((await gravada).ok());
  }
  await pagina.goto(base + "/financeiro/gastos-recorrentes?propriedadeId=" + sitio.id);
  await pagina.getByRole("button", { name: "Preparar folha" }).click();
  for (const nome of nomes) await pagina.getByLabel("Valor líquido de " + nome).fill("1000,00");
  await pagina.getByRole("button", { name: "Confirmar preparação" }).click();
  await pagina.getByRole("button", { name: "Ações para " + nomes[0] }).click();
  await pagina.getByRole("menuitem", { name: "Registrar pagamento" }).click();
  assert.equal(await pagina.getByLabel(/Valor a baixar/).count(), 0);

  async function confirmarPagamento() {
    const modal = pagina.getByRole("dialog");
    await modal.getByLabel("Conta de saída", { exact: true }).click();
    await pagina.getByRole("option", { name: new RegExp(conta.nome) }).click();
    const gravada = pagina.waitForResponse(r => new URL(r.url()).pathname.endsWith("/pagamentos") && r.request().method() === "POST");
    await modal.getByRole("button", { name: "Confirmar pagamento" }).click();
    const resposta = await gravada;
    assert.equal(resposta.status(), 201, await resposta.text());
    await modal.waitFor({ state: "hidden" });
    return resposta.json();
  }

  const individual = await confirmarPagamento();
  assert.equal(Number(individual.valor), 1000);
  // O Chrome pode redirecionar um toque próximo ao botão de pagamento.
  // Tocar no saldo deve abrir a ficha, inclusive com a folha parcialmente paga.
  const voltarParaFolha = pagina.url();
  await pagina.setViewportSize({ width: 320, height: 740 });
  await pagina.goto(base + "/financeiro/compromissos?propriedadeId=" + sitio.id);
  const lista = pagina.getByRole("list", { name: "Compromissos financeiros" });
  await lista.getByRole("button", { name: "Pagar todos" }).waitFor();
  await lista.locator(".fin-lista-movel-valor").tap();
  const ficha = pagina.getByRole("dialog", { name: "Detalhes do compromisso" });
  await ficha.waitFor();
  await ficha.getByRole("button", { name: "Fechar", exact: true }).tap();
  await ficha.waitFor({ state: "hidden" });
  await pagina.goto(voltarParaFolha);
  await pagina.setViewportSize({ width: 390, height: 844 });
  await pagina.getByRole("button", { name: "Pagar todos", exact: true }).click();
  const pagamento = pagina.getByRole("dialog");
  const todos = pagamento.getByRole("checkbox", { name: "Selecionar todos", exact: true });
  await todos.waitFor();
  assert.ok(await todos.isChecked());
  assert.equal(await pagamento.getByText(nomes[0], { exact: true }).count(), 0);
  await todos.click();
  assert.ok(await pagamento.getByRole("button", { name: "Confirmar pagamento" }).isDisabled());
  await todos.click();
  await pagina.getByRole("dialog").getByText(nomes[1], { exact: true }).waitFor();
  const lote = await confirmarPagamento();
  assert.equal(Number(lote.valor), 1000);
  assert.notEqual(individual.operacaoId, lote.operacaoId);
  await pagina.getByText("Abrir operação", { exact: true }).click();
  await pagina.waitForURL(url => url.pathname.endsWith("/" + lote.operacaoId));
  // O histórico do navegador muda antes da renderização. A tela anterior ainda contém os dois nomes.
  await pagina.getByRole("heading", { name: "Pagamento de folha salarial", level: 2, exact: true }).waitFor();
  assert.equal(await pagina.getByText(nomes[0], { exact: true }).count(), 0);
  await pagina.getByText(nomes[1], { exact: true }).first().waitFor();
  const movimentos = await prisma.movimentoConta.findMany({ where: { contaId: conta.id }, orderBy: { valor: "asc" } });
  assert.deepEqual(movimentos.map(m => [m.direcao, m.valor.toFixed(2)]), [["SAIDA", "1000.00"], ["SAIDA", "1000.00"]]);
  const parcelas = await prisma.itemFolhaSalarial.findMany({ where: { folha: { propriedadeId: sitio.id } }, include: { compromisso: true } });
  assert.equal(new Set(parcelas.map(p => p.compromissoId)).size, 1);
  assert.deepEqual(parcelas.map(p => p.compromisso.status), ["LIQUIDADO", "LIQUIDADO"]);
  console.log("Cadastro, preparação, pagamento integral individual no desktop e baixa em lote no celular conferidos na interface, operação e caixa.");
} catch (erro) {
  console.error("Página do cenário sintético:", pagina.url(), await pagina.locator("body").innerText().catch(() => ""));
  throw erro;
} finally {
  await navegador.close();
  await prisma.$disconnect();
}
