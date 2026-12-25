import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// O executor compartilha a sessão do dono e a seed V5. Só as pré-condições
// são criadas pelo Prisma. O navegador grava e o banco confirma os efeitos.
export async function executar({ page, prisma, verificar, base, sitio, usuario }) {
  const destino = new URL(process.env.DATABASE_URL);
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.ok(["postgresql:", "postgres:"].includes(destino.protocol));
  assert.equal(destino.hostname, "127.0.0.1");
  assert.equal(destino.pathname, "/fazendinha_seedatev3");
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));

  const id = randomUUID().slice(0, 8);
  const propriedadeId = sitio.id;
  const botao = (nome, escopo = page) => escopo.getByRole("button", { name: nome, exact: true });
  const abrir = rota => page.goto(base + rota);
  const conta = nome => prisma.contaFinanceira.create({ data: {
    nome: nome + " " + id, tipo: "BANCO", propriedadeId, saldoAbertura: 5000, dataSaldoAbertura: new Date("2020-01-01"),
  } });

  async function gravar(rota, confirmar, metodo = "POST") {
    const [resposta] = await Promise.all([
      page.waitForResponse(r => r.request().method() === metodo && new URL(r.url()).pathname === "/api" + rota),
      confirmar(),
    ]);
    assert.ok(resposta.ok(), metodo + " " + rota + " retornou " + resposta.status());
    return resposta.json();
  }

  async function selecionar(modal, rotulo, nome) {
    await modal.getByRole("combobox", { name: rotulo, exact: true }).click();
    await page.getByRole("option").filter({ hasText: nome }).click();
  }

  // O primeiro envio chega ao servidor, mas seu recibo não chega à página.
  // Os demais são interrompidos antes do servidor. Nenhum recibo é fabricado.
  async function interromper(rota, enviar) {
    const url = base + "/api" + rota;
    const pedidos = [];
    let gravado;
    const falhar = async route => {
      pedidos.push(route.request().postDataJSON());
      if (pedidos.length === 1) gravado = await route.fetch();
      await route.abort("failed");
    };
    await page.route(url, falhar);
    try {
      await enviar();
      assert.equal(gravado?.status(), 201, "O primeiro envio deve ter sido gravado");
      return { pedidos, recibo: await gravado.json() };
    } finally {
      await page.unroute(url, falhar);
      await gravado?.dispose();
    }
  }

  await verificar("Financeiro · transferência preserva as duas pontas quando se perde o recibo", async () => {
    const origem = await conta("Origem");
    const destino = await conta("Destino");
    await abrir("/financeiro/contas");
    await botao("Transferir").click();
    const modal = page.getByRole("dialog", { name: "Nova transferência" });
    await selecionar(modal, "Conta de origem", origem.nome);
    await selecionar(modal, "Conta de destino", destino.nome);
    await modal.getByLabel("Valor", { exact: true }).fill("1000");
    const confirmar = () => botao("Registrar transferência", modal).click();
    const { pedidos, recibo } = await interromper("/financeiro/transferencias", async () => {
      await confirmar();
      await modal.getByText(/Falha de conexão/).waitFor();
    });
    assert.equal(pedidos.length, 1);
    assert.ok(pedidos[0].chave);
    const repetida = await gravar("/financeiro/transferencias", confirmar);
    assert.equal(repetida.id, recibo.id);
    await modal.waitFor({ state: "hidden" });
    const movimentos = await prisma.movimentoConta.findMany({
      where: { contaId: { in: [origem.id, destino.id] } }, include: { transacao: true },
    });
    assert.equal(movimentos.length, 2);
    for (const [contaId, direcao] of [[origem.id, "SAIDA"], [destino.id, "ENTRADA"]]) {
      const m = movimentos.find(m => m.contaId === contaId);
      assert.equal(m.direcao, direcao);
      assert.equal(m.valor.toFixed(2), "1000.00");
      assert.equal(m.transacaoId, recibo.id);
      assert.equal(m.transacao.criadoPorId, usuario.id);
      assert.equal(m.transacao.propriedadeId, propriedadeId);
    }
  });

  await verificar("Estoque · conferir saldo, documentar o lote novo e retomar duas linhas interrompidas", async () => {
    const produto = (nome, rastrearPartidas) => prisma.produto.create({ data: {
      nome: nome + " " + id, unidade: "KG", rastrearPartidas, categoria: { create: { nome: nome + " " + id } },
    } });
    const a = await produto("Adubo", false);
    const b = await produto("Cal", true);
    const quantidade = p => page.getByLabel("Somar ou retirar de " + p.nome, { exact: true });
    async function documentar(p, custo) {
      await page.getByLabel(new RegExp("Valor por .* de " + p.nome)).fill(custo);
      await page.getByLabel("Origem do valor de " + p.nome).fill("Nota fiscal " + id);
    }
    async function confirmar() {
      await page.getByText("2 produtos alterados", { exact: true }).waitFor();
      await botao("Revisar e confirmar").click();
      await botao("Confirmar 2 ajustes").click();
    }
    const concluir = () => page.getByText("2 ajustes registrados.", { exact: true }).waitFor();
    await abrir("/estoque?conferir=1");
    await quantidade(a).fill("2");
    await documentar(a, "6");
    await quantidade(b).fill("-1");
    await page.getByText(/A retirada passa do saldo/).waitFor();
    assert.equal(await quantidade(a).inputValue(), "2");
    await quantidade(b).fill("20");
    await documentar(b, "6");
    await confirmar();
    await concluir();

    await abrir("/estoque?conferir=1");
    await quantidade(a).fill("1");
    await quantidade(b).fill("3");
    await page.getByLabel("Lote de " + b.nome, { exact: true }).selectOption("novo");
    await page.getByLabel("Validade do lote novo de " + b.nome).fill("2099-06-30");
    await documentar(b, "8");
    const { pedidos, recibo } = await interromper("/estoque/ajustes", async () => {
      await confirmar();
      await page.getByText(/2 precisam de nova conferência/).waitFor();
    });
    assert.deepEqual(pedidos.map(p => [p.produtoId, p.saldoEsperado, p.diferenca]), [[a.id, 2, 1], [b.id, 20, 3]]);
    assert.ok(pedidos.every(p => p.chave));
    assert.notEqual(pedidos[0].chave, pedidos[1].chave);
    const reenvios = [];
    const capturar = r => {
      if (r.method() === "POST" && new URL(r.url()).pathname === "/api/estoque/ajustes") reenvios.push(r.postDataJSON());
    };
    page.on("request", capturar);
    try {
      await confirmar();
      await concluir();
    } finally { page.off("request", capturar); }
    assert.deepEqual(reenvios, pedidos);
    for (const [p, previsto] of [[a, [[2, 12], [1, 6]]], [b, [[20, 120], [3, 24]]]]) {
      const movimentos = await prisma.movimentoEstoque.findMany({
        where: { produtoId: p.id }, orderBy: { seq: "asc" },
        include: { alocacaoPartidaEstoques: { include: { partida: true } } },
      });
      assert.deepEqual(movimentos.map(m => [Number(m.quantidade), Number(m.valorTotal)]), previsto);
      assert.ok(movimentos.every(m => m.propriedadeId === propriedadeId && m.criadoPorId === usuario.id && m.tipo === "AJUSTE"));
      if (p === a) assert.equal(movimentos[1].id, recibo.id);
      else {
        const lotes = movimentos.map(m => m.alocacaoPartidaEstoques[0].partida);
        assert.notEqual(lotes[0].id, lotes[1].id);
        assert.equal(lotes[1].validade.toISOString().slice(0, 10), "2099-06-30");
      }
    }
  });

  await verificar("Pessoas e folha · cadastrar, preparar o valor líquido, pagar e conferir o débito", async () => {
    const banco = await conta("Folha");
    const nome = "Colaborador " + id;
    await abrir("/gestao/pessoas?propriedadeId=" + propriedadeId);
    await botao("Novo colaborador").click();
    await page.getByRole("textbox", { name: "Nome", exact: true }).fill(nome);
    await page.getByLabel(/Valor combinado/).fill("1200,00");
    await gravar("/pessoas", () => botao("Salvar").click());
    const vinculo = await prisma.vinculoFuncionario.findFirstOrThrow({ where: { propriedadeId, funcionario: { nome } } });
    await abrir("/financeiro/gastos-recorrentes?propriedadeId=" + propriedadeId);
    await botao("Preparar folha").click();
    await page.getByLabel("Valor líquido de " + nome).fill("1140,35");
    const folha = await gravar("/financeiro/folha/preparacao", () => botao("Confirmar preparação").click());
    await botao("Ações para " + nome).click();
    await page.getByRole("menuitem", { name: "Registrar pagamento" }).click();
    const modal = page.getByRole("dialog", { name: "Registrar pagamento" });
    await selecionar(modal, "Conta de saída", banco.nome);
    const pagamento = await gravar("/financeiro/folha/" + folha.id + "/pagamentos", () => botao("Confirmar pagamento", modal).click());
    await modal.waitFor({ state: "hidden" });
    const item = await prisma.itemFolhaSalarial.findFirstOrThrow({ where: { folhaId: folha.id, vinculoId: vinculo.id }, include: { compromisso: true } });
    assert.equal(item.valorDevido.toFixed(2), "1140.35");
    assert.equal(item.compromisso.status, "LIQUIDADO");
    const debitos = await prisma.movimentoConta.findMany({ where: { contaId: banco.id }, include: { transacao: true } });
    assert.deepEqual(debitos.map(d => [d.direcao, d.valor.toFixed(2), d.transacao.operacaoId]), [["SAIDA", "1140.35", pagamento.operacaoId]]);
    await page.getByText("Abrir operação", { exact: true }).click();
    await page.waitForURL(url => url.pathname.endsWith("/" + pagamento.operacaoId));
    await page.getByRole("heading", { name: "Pagamento de folha salarial", level: 2, exact: true }).waitFor();
    await page.getByText(nome, { exact: true }).first().waitFor();
  });
}
