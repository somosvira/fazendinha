import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { executarLeite } from "./qa-eixos-leite.mjs";

// O executor compartilha a sessão do dono e a seed V5. Só as pré-condições
// são criadas pelo Prisma. O navegador grava e o banco confirma os efeitos.
export async function executar({ page, prisma, verificar, base, sitio, usuario, token }) {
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
  const conta = (nome, sitioId = propriedadeId) => prisma.contaFinanceira.create({ data: {
    nome: nome + " " + id, tipo: "BANCO", propriedadeId: sitioId, saldoAbertura: 5000, dataSaldoAbertura: new Date("2020-01-01"),
  } });

  const produto = (nome, rastrearPartidas) => prisma.produto.create({ data: {
    nome: nome + " " + id, unidade: "KG", rastrearPartidas, categoria: { create: { nome: nome + " " + id } },
  } });
  const quantidade = p => page.getByLabel("Somar ou retirar de " + p.nome, { exact: true });
  const custoUnitario = p => page.getByLabel(new RegExp("Valor por .* de " + p.nome));
  const origemValor = p => page.getByLabel("Origem do valor de " + p.nome);
  async function documentar(p, custo) {
    await custoUnitario(p).fill(custo);
    await origemValor(p).fill("Nota fiscal " + id);
  }

  async function continuarEditando() {
    const descarte = page.getByRole("dialog", { name: "Descartar alterações?", exact: true });
    await botao("Continuar editando", descarte).click();
    await descarte.waitFor({ state: "hidden" });
  }

  async function continuarConferencia(voltar, produto, valor, custo) {
    await botao(voltar).click();
    await continuarEditando();
    assert.equal(await quantidade(produto).inputValue(), valor);
    assert.equal(await custoUnitario(produto).inputValue(), custo);
    assert.equal(await origemValor(produto).inputValue(), "Nota fiscal " + id);
  }

  async function consultar(rota, sitioId = propriedadeId) {
    const resposta = await page.request.get(base + "/api" + rota, {
      headers: { Authorization: "Bearer " + token, "X-Propriedade-Id": String(sitioId) },
    });
    assert.ok(resposta.ok(), "GET " + rota + " retornou " + resposta.status());
    return resposta.json();
  }

  async function conferirSaldo(produto, movimentos, saldos) {
    const soma = campo => movimentos.reduce((total, m) => total + (m.tipo === "SAIDA" ? -1 : 1) * Number(m[campo]), 0);
    const esperado = [soma("quantidade"), soma("valorTotal")];
    const linha = saldos.find(s => s.produtoId === produto.id);
    const ficha = await consultar("/estoque/produtos/" + produto.id);
    assert.deepEqual([linha.saldo, linha.valor], esperado);
    assert.deepEqual([Number(ficha.saldo), Number(ficha.valor)], esperado);
    assert.equal(ficha.estadoValor, "CONHECIDO");
    assert.equal(linha.temMovimentacao, true);
  }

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
    const extratos = [];
    const observar = r => {
      if (new URL(r.url()).pathname === "/api/financeiro/extrato-geral") extratos.push(r.url());
    };
    page.on("request", observar);
    try {
      await abrir("/financeiro/contas");
      await botao("Transferir").click();
      assert.deepEqual(extratos, [], "A aba Contas não usa o extrato geral");
    } finally { page.off("request", observar); }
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
    const configuracoes = url => url.pathname === "/api/financeiro/configuracoes";
    const interromperSaldos = route => route.abort("failed");
    try {
      await page.route(configuracoes, interromperSaldos);
      const repetida = await gravar("/financeiro/transferencias", confirmar);
      assert.equal(repetida.id, recibo.id);
      await modal.waitFor({ state: "hidden" });
      await page.getByText("Transferência registrada. Não foi possível atualizar os saldos.", { exact: true }).waitFor();
      assert.equal(await botao("Transferir").count(), 0);
    } finally { await page.unroute(configuracoes, interromperSaldos); }
    await botao("Tentar novamente").click();
    await botao("Transferir").waitFor();
    const movimentos = await prisma.movimentoConta.findMany({
      where: { contaId: { in: [origem.id, destino.id] } }, include: { transacao: true },
    });
    assert.equal(movimentos.length, 2);
    const contas = await consultar("/financeiro/contas");
    const [extrato] = await Promise.all([
      page.waitForResponse(r => new URL(r.url()).pathname === "/api/financeiro/extrato-geral"),
      page.getByRole("tab", { name: "Extrato geral", exact: true }).click(),
    ]);
    assert.ok(extrato.ok());
    const pontas = (await extrato.json()).filter(m => m.transacaoId === recibo.id);
    assert.deepEqual(pontas.map(m => m.id).sort(), movimentos.map(m => m.id).sort());
    for (const [contaId, direcao, saldo] of [[origem.id, "SAIDA", 4000], [destino.id, "ENTRADA", 6000]]) {
      const m = movimentos.find(m => m.contaId === contaId);
      assert.equal(m.direcao, direcao);
      assert.equal(m.valor.toFixed(2), "1000.00");
      assert.equal(m.transacaoId, recibo.id);
      assert.equal(m.transacao.criadoPorId, usuario.id);
      assert.equal(m.transacao.propriedadeId, propriedadeId);
      const resumo = contas.find(c => c.id === contaId);
      assert.equal(resumo.temMovimentos, true);
      assert.equal(Number(resumo.saldoAtual), saldo);
      assert.deepEqual(resumo.ultimaOperacao, {
        tipo: m.transacao.tipo, descricao: m.transacao.descricao, data: m.transacao.data.toISOString(), propriedadeId,
      });
    }
  });

  const acaoEstoque = async nome => {
    await botao("Movimentar estoque").click();
    await page.getByRole("menuitem", { name: nome, exact: true }).click();
  };

  await verificar("Estoque · abrir cadastro, perda e ajuste sob demanda e descartar o rascunho do produto", async () => {
    await abrir("/estoque");
    await page.getByRole("table", { name: "Saldos de estoque" }).waitFor();
    await botao("Cadastrar produto").click();
    const cadastro = page.getByRole("dialog", { name: "Novo produto", exact: true });
    const nome = "Cadastro cancelado " + id;
    await cadastro.getByLabel("Nome do produto", { exact: true }).fill(nome);
    await page.keyboard.press("Escape");
    await continuarEditando();
    assert.equal(await cadastro.getByLabel("Nome do produto", { exact: true }).inputValue(), nome);
    await page.keyboard.press("Escape");
    await botao("Descartar alterações").click();
    await cadastro.waitFor({ state: "hidden" });
    assert.equal(await prisma.produto.count({ where: { nome } }), 0);

    await botao("Movimentar estoque").click();
    const perda = page.getByRole("menuitem", { name: "Registrar perda" });
    await perda.waitFor();
    const [ativos, config] = await Promise.all([
      prisma.propriedade.count({ where: { ativo: true } }),
      prisma.configuracaoEstoque.findUniqueOrThrow({ where: { id: 1 } }),
    ]);
    const transferir = page.getByRole("menuitem", { name: "Transferir estoque", exact: true });
    if (config.modo === "POR_SITIO" && ativos > 1) await transferir.waitFor();
    else assert.equal(await transferir.count(), 0);
    await perda.click();
    const baixa = page.getByRole("dialog", { name: "Dar baixa", exact: true });
    await botao("Confirmar baixa", baixa).waitFor();
    await botao("Produto", baixa).waitFor();
    await page.keyboard.press("Escape");
    await baixa.waitFor({ state: "hidden" });

    await acaoEstoque("Ajustar quantidade");
    await page.getByRole("heading", { name: "Ajustar quantidade", level: 1, exact: true }).waitFor();
    await botao("Voltar ao Estoque").click();
    await page.getByRole("table", { name: "Saldos de estoque" }).waitFor();
  });

  await verificar("Estoque · conferir saldo, documentar o lote novo e retomar duas linhas interrompidas", async () => {
    const a = await produto("Adubo", false);
    const b = await produto("Cal", true);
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
    const previaA = await gravar("/estoque/ajustes/previa", () => quantidade(a).fill("1"));
    assert.deepEqual([previaA.saldoAnterior, previaA.saldoNovo, previaA.valorTotal], [2, 3, 6]);
    const recalculadas = [];
    const acompanharPrevia = pedido => {
      if (pedido.method() === "POST" && new URL(pedido.url()).pathname === "/api/estoque/ajustes/previa") {
        recalculadas.push(pedido.postDataJSON().produtoId);
      }
    };
    page.on("request", acompanharPrevia);
    let interrupcao;
    try {
      await quantidade(b).fill("3");
      await page.getByRole("combobox", { name: "Lote de " + b.nome, exact: true }).click();
      await page.getByRole("option", { name: "Lote novo", exact: true }).click();
      const validade = page.getByLabel("Validade do lote novo de " + b.nome);
      await validade.fill("2099-06-30");
      await documentar(b, "8");
      await continuarConferencia("Voltar ao Estoque", b, "3", "8");
      assert.equal(await quantidade(a).inputValue(), "1");
      assert.equal(await validade.inputValue(), "2099-06-30");
      interrupcao = await interromper("/estoque/ajustes", async () => {
        await confirmar();
        await page.getByText(/2 precisam de nova conferência/).waitFor();
      });
    } finally { page.off("request", acompanharPrevia); }
    assert.deepEqual([...new Set(recalculadas)], [b.id], "A edição do lote deve recalcular somente o respectivo produto");
    const { pedidos, recibo } = interrupcao;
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
    const saldos = await consultar("/estoque/saldos");
    for (const [p, previsto] of [[a, [[2, 12], [1, 6]]], [b, [[20, 120], [3, 24]]]]) {
      const movimentos = await prisma.movimentoEstoque.findMany({
        where: { produtoId: p.id }, orderBy: { seq: "asc" },
        include: { alocacaoPartidaEstoques: { include: { partida: true } } },
      });
      assert.deepEqual(movimentos.map(m => [Number(m.quantidade), Number(m.valorTotal)]), previsto);
      assert.ok(movimentos.every(m => m.propriedadeId === propriedadeId && m.criadoPorId === usuario.id && m.tipo === "AJUSTE"));
      await conferirSaldo(p, movimentos, saldos);
      if (p === a) assert.equal(movimentos[1].id, recibo.id);
      else {
        const lotes = movimentos.map(m => m.alocacaoPartidaEstoques[0].partida);
        assert.notEqual(lotes[0].id, lotes[1].id);
        assert.equal(lotes[1].validade.toISOString().slice(0, 10), "2099-06-30");
      }
    }
  });

  await verificar("Estoque · manter o preço por frasco na conferência, no saldo e na ficha", async () => {
    const nome = "Solução " + id;
    const frasco = await prisma.produto.create({ data: {
      nome, categoria: { create: { nome } }, unidade: "ML", rastrearPartidas: false,
      controlePorCaixa: true, unidadePrincipal: "EMBALAGEM", permiteFracionamento: true,
      conteudoEmbalagem: 1000, unidadeConteudoEmbalagem: "ML", rotuloEmbalagem: "Frasco",
    } });
    await abrir("/estoque?conferir=1&produto=" + frasco.id);
    await quantidade(frasco).fill("1");
    await documentar(frasco, "12,98");
    const tabela = page.getByRole("table", { name: "Produtos para conferir" });
    await tabela.getByText("+R$ 12,98", { exact: true }).waitFor();
    await botao("Revisar e confirmar").click();
    const modal = page.getByRole("dialog", { name: "Revisar 1 ajuste", exact: true });
    await modal.getByRole("row", { name: /Efeito no estoque/ }).getByText("+R$ 12,98", { exact: true }).waitFor();
    const salvo = await gravar("/estoque/ajustes", () => botao("Confirmar 1 ajuste", modal).click());
    assert.deepEqual([salvo.quantidadeContada, salvo.valorTotal, salvo.custoUnitario], [1000, 12.98, 0.013]);
    const movimentos = await prisma.movimentoEstoque.findMany({ where: { produtoId: frasco.id }, include: { operacao: true } });
    assert.equal(movimentos.length, 1);
    assert.equal(movimentos[0].operacao.valorTotal.toFixed(2), "12.98");
    assert.deepEqual(movimentos[0].evidenciaValor.custoEmbalagem, { fator: "1000", unidade: "ML", valor: 12.98 });
    await conferirSaldo(frasco, movimentos, await consultar("/estoque/saldos"));
    await abrir("/estoque?conferir=1&produto=" + frasco.id);
    await tabela.getByText("R$ 12,98", { exact: true }).waitFor();

    // A conferência seguinte já tem base de custo. Trocar a medida no cadastro
    // entre revisão e confirmação não autoriza um ajuste de dois frascos.
    const previa = await gravar("/estoque/ajustes/previa", () => quantidade(frasco).fill("1"));
    assert.deepEqual([previa.diferenca, previa.valorTotal], [1000, 12.98]);
    await botao("Revisar e confirmar").click();
    await modal.waitFor();
    const cadastro = await page.request.patch(base + "/api/estoque/produtos/" + frasco.id, {
      headers: { Authorization: "Bearer " + token, "X-Propriedade-Id": String(propriedadeId) },
      data: { conteudoEmbalagem: "500", unidadeConteudoEmbalagem: "ML" },
    });
    assert.ok(cadastro.ok(), "Falha ao alterar a medida do frasco na revisão");
    const [recusa] = await Promise.all([
      page.waitForResponse(r => new URL(r.url()).pathname === "/api/estoque/ajustes" && r.request().method() === "POST"),
      botao("Confirmar 1 ajuste", modal).click(),
    ]);
    assert.equal(recusa.status(), 409);
    assert.equal((await recusa.json()).campo, "medidaEmbalagem");
    await tabela.getByRole("alert").filter({ hasText: /embalagem mudou/ }).waitFor();
    assert.equal(await prisma.movimentoEstoque.count({ where: { produtoId: frasco.id } }), 1);
    await conferirSaldo(frasco, movimentos, await consultar("/estoque/saldos"));
    await quantidade(frasco).fill("");
  });

  await verificar("Estoque · consultar histórico sob demanda, repetir uma leitura interrompida e abrir o ajuste pelo teclado", async () => {
    const movimentos = url => url.pathname === "/api/estoque/movimentos";
    const entradas = url => movimentos(url) && url.searchParams.get("tipo") === "ENTRADA";
    const consultas = [];
    const contar = pedido => {
      const url = new URL(pedido.url());
      if (movimentos(url)) consultas.push(url.search);
    };
    page.on("request", contar);
    try {
      await abrir("/estoque");
      await page.getByRole("table", { name: "Saldos de estoque" }).waitFor();
      assert.deepEqual(consultas, [], "Produtos não precisa do histórico nem das últimas entradas");
    } finally { page.off("request", contar); }

    const interromperEntrada = route => route.abort("failed");
    const card = page.getByRole("region", { name: "Últimas entradas" });
    try {
      await page.route(entradas, interromperEntrada);
      await page.getByRole("tab", { name: "Movimentações" }).click();
      await card.getByText(/Não foi possível consultar as últimas entradas/).waitFor();
      assert.equal(await card.getByText("Nenhuma entrada registrada ainda.").count(), 0);
    } finally { await page.unroute(entradas, interromperEntrada); }
    const [releitura] = await Promise.all([
      page.waitForResponse(r => entradas(new URL(r.url()))),
      botao("Tentar novamente", card).click(),
    ]);
    assert.ok(releitura.ok());
    await card.getByRole("button", { name: "Tentar novamente" }).waitFor({ state: "hidden" });

    const nome = "Cal " + id;
    const [resposta] = await Promise.all([
      page.waitForResponse(r => {
        const url = new URL(r.url());
        return movimentos(url) && url.searchParams.get("q") === nome;
      }),
      page.getByRole("searchbox", { name: "Buscar movimento" }).fill(nome),
    ]);
    assert.ok(resposta.ok());
    const { itens, total } = await resposta.json();
    const registrados = await prisma.movimentoEstoque.findMany({
      where: { propriedadeId, produto: { nome } }, orderBy: [{ data: "desc" }, { seq: "desc" }],
    });
    assert.equal(total, 2);
    assert.deepEqual(itens.map(m => [m.id, m.valorTotal]), registrados.map(m => [m.id, Number(m.valorTotal)]));
    const tabela = page.getByRole("table", { name: "Histórico de movimentos" });
    await tabela.getByRole("row", { name: new RegExp("Ver movimento de " + nome) }).first().press("Enter");
    const detalhe = page.getByRole("dialog", { name: new RegExp("#" + itens[0].seq + " · " + nome) });
    await detalhe.getByText("R$ 24,00", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await detalhe.waitFor({ state: "hidden" });
    assert.equal(await page.getByRole("searchbox", { name: "Buscar movimento" }).inputValue(), nome);
  });

  async function prepararPagamento(sitioId, nome) {
    await abrir("/gestao/pessoas?propriedadeId=" + sitioId);
    await botao("Novo colaborador").click();
    await page.getByRole("textbox", { name: "Nome", exact: true }).fill(nome);
    await page.getByLabel(/Valor combinado/).fill("1200,00");
    await botao("Cancelar", page.getByRole("dialog", { name: "Novo colaborador" })).click();
    await continuarEditando();
    assert.equal(await page.getByRole("textbox", { name: "Nome", exact: true }).inputValue(), nome);
    assert.equal(await page.getByLabel(/Valor combinado/).inputValue(), "1200,00");
    await gravar("/pessoas", () => botao("Salvar").click());
    const vinculo = await prisma.vinculoFuncionario.findFirstOrThrow({ where: { propriedadeId: sitioId, funcionario: { nome } } });
    await abrir("/financeiro/gastos-recorrentes?propriedadeId=" + sitioId);
    await botao("Preparar folha").click();
    await page.getByLabel("Valor líquido de " + nome).fill("1140,35");
    const folha = await gravar("/financeiro/folha/preparacao", () => botao("Confirmar preparação").click());
    await botao("Ações para " + nome).click();
    await page.getByRole("menuitem", { name: "Registrar pagamento" }).click();
    const modal = page.getByRole("dialog", { name: "Registrar pagamento" });
    return { vinculo, folha, modal };
  }

  await verificar("Pessoas e folha · cadastrar, preparar o valor líquido, pagar e conferir o débito", async () => {
    const banco = await conta("Folha");
    const nome = "Colaborador " + id;
    const { vinculo, folha, modal } = await prepararPagamento(propriedadeId, nome);
    await selecionar(modal, "Conta de saída", banco.nome);
    const [pagamento, releitura] = await Promise.all([
      gravar("/financeiro/folha/" + folha.id + "/pagamentos", () => botao("Confirmar pagamento", modal).click()),
      page.waitForResponse(r => new URL(r.url()).pathname === "/api/financeiro/folha" && r.request().method() === "GET"),
    ]);
    await modal.waitFor({ state: "hidden" });
    assert.ok(releitura.ok());
    const consulta = new URL(releitura.url());
    assert.equal(consulta.origin, base);
    assert.equal(consulta.searchParams.get("itens"), "nenhum");
    const { folha: resumo } = await releitura.json();
    assert.equal(resumo.id, folha.id);
    assert.ok(!Object.hasOwn(resumo, "itens"));
    consulta.searchParams.delete("itens");
    const { folha: comEquipe } = await consultar("/financeiro/folha" + consulta.search);
    assert.deepEqual(resumo.resumo, comEquipe.resumo);
    assert.deepEqual(resumo.parcelas, comEquipe.parcelas);
    const item = await prisma.itemFolhaSalarial.findFirstOrThrow({ where: { folhaId: folha.id, vinculoId: vinculo.id }, include: { compromisso: true } });
    assert.equal(item.valorDevido.toFixed(2), "1140.35");
    assert.equal(item.compromisso.status, "LIQUIDADO");
    const pago = comEquipe.itens.find(i => i.id === item.id);
    assert.equal(pago.situacao, item.compromisso.status);
    assert.equal(pago.pago, item.valorDevido.toFixed(2));
    assert.equal(pago.emAberto, "0.00");
    const debitos = await prisma.movimentoConta.findMany({ where: { contaId: banco.id }, include: { transacao: true } });
    assert.deepEqual(debitos.map(d => [d.direcao, d.valor.toFixed(2), d.transacao.operacaoId]), [["SAIDA", "1140.35", pagamento.operacaoId]]);
    await page.getByText("Abrir operação", { exact: true }).click();
    await page.waitForURL(url => url.pathname.endsWith("/" + pagamento.operacaoId));
    await page.getByRole("heading", { name: "Pagamento de folha salarial", level: 1, exact: true }).waitFor();
    await page.getByRole("heading", { name: "Baixas por funcionário", level: 2, exact: true }).waitFor();
    await page.getByText(nome, { exact: true }).first().waitFor();
  });

  const viewport = page.viewportSize();
  const trocarSitio = id => page.evaluate(({ chave, id }) => {
    if (id == null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, String(id));
    sessionStorage.setItem(chave, String(id ?? 0));
  }, { chave: "terrano:sitio-ativo:" + usuario.id, id });

  let numeroSitio = 0;
  async function verificarEmSitio(nome, modoFinanceiro, bancosReferencia, testar) {
    let temporario;
    try {
      await verificar(nome, async () => {
        temporario = await prisma.propriedade.create({ data: {
          nome: "Conferência " + modoFinanceiro + " " + (++numeroSitio) + " " + id, modoFinanceiro, bancosReferencia,
        } });
        await trocarSitio(temporario.id);
        await testar(temporario);
      });
    } finally {
      if (temporario) {
        await trocarSitio(propriedadeId);
        await prisma.propriedade.update({ where: { id: temporario.id }, data: { ativo: false } });
        await abrir("/financeiro");
      }
    }
  }

  await verificarEmSitio("Estoque · transferir entre sítios com reenvio e conservar custo e quantidade", "CONTAS", [], async local => {
    const p = await produto("Composto", false);
    await abrir("/estoque?conferir=1&produto=" + p.id);
    await quantidade(p).fill("4");
    await documentar(p, "6.50");
    await botao("Revisar e confirmar").click();
    await gravar("/estoque/ajustes", () => botao("Confirmar 1 ajuste").click());
    await page.getByText("1 ajuste registrado.", { exact: true }).waitFor();

    await abrir("/estoque");
    await page.getByRole("table", { name: "Saldos de estoque" }).waitFor();
    await acaoEstoque("Transferir estoque");
    const modal = page.getByRole("dialog", { name: "Transferir estoque entre sítios" });
    await modal.getByLabel("Sítio de destino").click();
    await page.getByRole("option", { name: sitio.nome, exact: true }).click();
    await botao("Produto", modal).click();
    const seletor = page.getByRole("dialog", { name: "Selecionar produto", exact: true });
    await seletor.getByRole("searchbox", { name: "Buscar produto" }).fill(p.nome);
    await seletor.getByRole("radio", { name: new RegExp(p.nome) }).check();
    await botao("Confirmar seleção", seletor).click();
    await modal.getByRole("spinbutton", { name: /^Quantidade/ }).fill("4");
    await modal.getByLabel("Motivo", { exact: true }).fill("Reposição do sítio principal");
    const confirmar = () => botao("Confirmar transferência", modal).click();
    const { pedidos, recibo } = await interromper("/estoque/transferencias", async () => {
      await confirmar();
      await modal.getByText(/Falha de conexão/).waitFor();
    });
    assert.equal(pedidos.length, 1);
    assert.ok(pedidos[0].chave);
    const reenvio = await gravar("/estoque/transferencias", confirmar);
    assert.equal(reenvio.operacaoId, recibo.operacaoId);
    await modal.waitFor({ state: "hidden" });

    const movimentos = await prisma.movimentoEstoque.findMany({ where: { produtoId: p.id }, orderBy: { seq: "asc" } });
    assert.deepEqual(movimentos.map(m => [m.tipo, m.propriedadeId, Number(m.quantidade), Number(m.valorTotal)]), [
      ["AJUSTE", local.id, 4, 26], ["SAIDA", local.id, 4, 26], ["ENTRADA", propriedadeId, 4, 26],
    ]);
    assert.ok(movimentos.slice(1).every(m => m.origem === "TRANSFERENCIA" && m.operacaoId === recibo.operacaoId));
    const saldosOrigem = await consultar("/estoque/saldos", local.id);
    const origem = saldosOrigem.find(linha => linha.produtoId === p.id);
    assert.deepEqual([origem.saldo, origem.valor], [0, 0]);
    await conferirSaldo(p, movimentos, await consultar("/estoque/saldos"));
  });

  async function prepararServico(descricao, valor) {
    const prestador = await prisma.parceiro.create({ data: {
      nome: "Oficina " + randomUUID().slice(0, 8), papeis: { create: [{ papel: "PRESTADOR_SERVICO" }] },
    } });
    await abrir("/financeiro/operacoes/nova");
    await selecionar(page, "Tipo de operação", /^Serviço$/);
    await selecionar(page, "Prestador de serviço", prestador.nome);
    await page.getByLabel("Descrição", { exact: true }).fill(descricao);
    await page.getByLabel("Valor total da operação", { exact: true }).fill(valor);
    return prestador;
  }

  await verificarEmSitio("Financeiro · rever a conta e renovar a ciência ao mudar o saldo antes da confirmação", "CONTAS", [], async local => {
    const despesa = await conta("Despesa", local.id);
    const reserva = await conta("Reserva", local.id);
    const descricao = "Conserto " + id;
    await prepararServico(descricao, "5100.29");
    await selecionar(page, "Condição financeira", "Liquidação integral na operação");
    await selecionar(page, "Conta financeira", despesa.nome);
    const rota = "/financeiro/operacoes/rascunho/confirmacao";
    const modal = page.getByRole("dialog", { name: "Saldo negativo na conta" });
    const confirmar = botao(/^Confirmar operação/);
    const aceitar = botao("Confirmar com saldo negativo", modal);
    async function conferirAviso(acao, atual, projetado) {
      const [resposta] = await Promise.all([
        page.waitForResponse(r => new URL(r.url()).pathname === "/api" + rota && r.request().method() === "POST"),
        acao.click(),
      ]);
      assert.equal(resposta.status(), 409);
      const { code, saldoNegativo } = await resposta.json();
      assert.equal(code, "SALDO_NEGATIVO");
      assert.deepEqual([saldoNegativo.propriedadeId, saldoNegativo.contaId, saldoNegativo.saldoAtual, saldoNegativo.valorPagamento, saldoNegativo.saldoProjetado],
        [local.id, despesa.id, atual, "5100.29", projetado]);
      const saldoFormatado = Number(projetado).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
      await modal.getByText("Saldo após pagamento: " + saldoFormatado, { exact: true }).waitFor();
      assert.equal(await prisma.operacao.count({ where: { propriedadeId: local.id, tipo: "SERVICO" } }), 0);
      assert.equal(await prisma.movimentoConta.count({ where: { contaId: despesa.id, direcao: "SAIDA" } }), 0);
    }
    await conferirAviso(confirmar, "5000.00", "-100.29");
    await botao("Revisar conta", modal).click();
    await modal.waitFor({ state: "hidden" });
    assert.equal(await page.getByLabel("Descrição", { exact: true }).inputValue(), descricao);
    await conferirAviso(confirmar, "5000.00", "-100.29");

    // Uma transferência pela API credita a conta enquanto a tela exibe a confirmação.
    const transferencia = await page.request.post(base + "/api/financeiro/transferencias", {
      headers: { Authorization: "Bearer " + token, "X-Propriedade-Id": String(local.id) },
      data: {
        chave: randomUUID(), contaOrigemId: reserva.id, contaDestinoId: despesa.id, valor: 100.28,
        data: new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()),
      },
    });
    assert.ok(transferencia.ok(), "Falha ao movimentar a conta entre as duas confirmações");
    await conferirAviso(aceitar, "5100.28", "-0.01");
    await modal.getByText(/O saldo mudou/).waitFor();
    const operacao = await gravar(rota, () => aceitar.click());
    await page.waitForURL(url => url.pathname.endsWith("/" + operacao.id));
    const extrato = await prisma.movimentoConta.findMany({ where: { contaId: despesa.id }, orderBy: { seq: "asc" } });
    assert.deepEqual(extrato.map(m => [m.direcao, m.valor.toFixed(2)]), [["ENTRADA", "100.28"], ["SAIDA", "5100.29"]]);
    const contas = await consultar("/financeiro/contas", local.id);
    assert.equal(Number(contas.find(c => c.id === despesa.id).saldoAtual), -0.01);
    assert.equal(Number(contas.find(c => c.id === reserva.id).saldoAtual), 4899.72);
  });

  await verificarEmSitio("Compromissos · gerar parcelas, limitar o valor e quitar a primeira em duas baixas", "CONTAS", [], async local => {
    const banco = await conta("Parcelas", local.id);
    const descricao = "Reparo do trator " + id;
    const prestador = await prepararServico(descricao, "240.50");
    await selecionar(page, "Condição financeira", "Liquidação integral a prazo");
    await botao("Gerar parcelas").click();
    await page.getByLabel("Quantidade de parcelas", { exact: true }).fill("2");
    await gravar("/financeiro/operacoes/simulacao-parcelas", () => botao("Gerar").click());
    await page.getByLabel("Valor da parcela 2", { exact: true }).waitFor();
    for (const n of [1, 2]) {
      assert.equal(Number(await page.getByLabel("Valor da parcela " + n, { exact: true }).inputValue()), 120.25);
    }
    const operacao = await gravar("/financeiro/operacoes/rascunho/confirmacao", () => botao(/^Confirmar operação/).click());
    await page.waitForURL(url => url.pathname.endsWith("/" + operacao.id));
    const parcelas = () => prisma.compromissoFinanceiro.findMany({
      where: { operacaoId: operacao.id }, orderBy: { numeroParcela: "asc" }, include: { liquidacoes: true },
    });
    const registrada = await prisma.operacao.findUniqueOrThrow({ where: { id: operacao.id } });
    assert.deepEqual([registrada.propriedadeId, registrada.parceiroId, registrada.valorTotal.toFixed(2)], [local.id, prestador.id, "240.50"]);
    const iniciais = await parcelas();
    assert.deepEqual(iniciais.map(p => [p.numeroParcela, p.status, p.valorOriginal.toFixed(2)]), [
      [1, "PENDENTE", "120.25"], [2, "PENDENTE", "120.25"],
    ]);
    assert.ok(iniciais[1].dataVencimento > iniciais[0].dataVencimento);
    await abrir("/financeiro/compromissos?status=todos&situacao=pagar");
    await page.getByRole("searchbox", { name: "Buscar compromisso" }).fill(descricao);
    const tabela = page.getByRole("table", { name: "Compromissos financeiros" });
    const linha = n => tabela.getByRole("row").filter({ hasText: "(" + n + "/2) " + descricao });
    const pagar = async (restante, valor, situacao) => {
      const [resposta] = await Promise.all([
        page.waitForResponse(r => new URL(r.url()).pathname === "/api/financeiro/contas" && r.request().method() === "GET"),
        botao("Registrar pagamento", linha(1)).click(),
      ]);
      assert.ok(resposta.ok());
      assert.equal(await resposta.request().headerValue("x-propriedade-id"), String(local.id));
      assert.deepEqual((await resposta.json()).map(c => c.id), [banco.id]);
      const modal = page.getByRole("dialog", { name: "Registrar pagamento" });
      await selecionar(modal, "Conta", banco.nome);
      const campo = modal.getByLabel("Valor", { exact: true });
      const confirmar = botao("Confirmar liquidação", modal);
      assert.equal(Number(await campo.inputValue()), restante);
      await campo.fill("120.26");
      assert.ok(await confirmar.isDisabled());
      await campo.fill(valor);
      const transacao = await gravar("/financeiro/compromissos/" + iniciais[0].id + "/liquidacoes", () => confirmar.click());
      assert.equal(transacao.propriedadeId, local.id);
      assert.equal(transacao.operacaoId, operacao.id);
      await modal.waitFor({ state: "hidden" });
      await linha(1).getByText(situacao, { exact: true }).waitFor();
      await linha(2).getByText("Pendente", { exact: true }).waitFor();
      return transacao.id;
    };
    const primeira = await pagar(120.25, "40.15", "Parcial");
    assert.deepEqual((await parcelas()).map(p => p.status), ["PARCIAL", "PENDENTE"]);
    const segunda = await pagar(80.10, "80.10", "Liquidado");
    const finais = await parcelas();
    assert.deepEqual(finais.map(p => [p.status, p.liquidacoes.length]), [["LIQUIDADO", 2], ["PENDENTE", 0]]);
    const movimentos = await prisma.movimentoConta.findMany({ where: { contaId: banco.id }, orderBy: { seq: "asc" } });
    assert.deepEqual(movimentos.map(m => [m.transacaoId, m.direcao, m.valor.toFixed(2)]), [
      [primeira, "SAIDA", "40.15"], [segunda, "SAIDA", "80.10"],
    ]);
    const contas = await consultar("/financeiro/contas", local.id);
    assert.deepEqual(contas.map(c => [c.id, Number(c.saldoAtual), c.ultimaOperacao.propriedadeId]), [[banco.id, 4879.75, local.id]]);
    assert.ok(!(await consultar("/financeiro/contas")).some(c => c.id === banco.id));

    const homonima = await conta("Parcelas");
    await trocarSitio(null);
    await abrir("/financeiro/contas");
    await botao("Transferir").click();
    const transferencia = page.getByRole("dialog", { name: "Nova transferência" });
    await selecionar(transferencia, "Conta de origem", banco.nome + " · " + local.nome);
    await transferencia.getByText("Não há outra conta ativa neste sítio.", { exact: true }).waitFor();
    const destino = transferencia.getByRole("combobox", { name: "Conta de destino", exact: true });
    assert.ok(await destino.isDisabled());
    await selecionar(transferencia, "Conta de origem", homonima.nome + " · " + sitio.nome);
    await destino.click();
    await page.getByRole("option").filter({ hasText: sitio.nome }).first().waitFor();
    assert.equal(await page.getByRole("option").filter({ hasText: local.nome }).count(), 0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await transferencia.waitFor({ state: "hidden" });
  });

  async function avulsa(gastos, banco, tipo, descricao, valor) {
    await abrir("/financeiro/operacoes?visao=avulsos");
    await botao("Nova transação avulsa").click();
    const modal = page.getByRole("dialog", { name: "Nova transação avulsa" });
    await modal.getByText(gastos.nome, { exact: true }).waitFor();
    if (tipo === "RECEBIMENTO") await selecionar(modal, "Tipo", "Recebimento");
    await modal.getByLabel("Valor", { exact: true }).fill(valor);
    await selecionar(modal, "Banco (opcional)", banco);
    await modal.getByLabel("Descrição", { exact: true }).fill(descricao);
    const t = await gravar("/financeiro/transacoes", () => botao("Registrar transação", modal).click());
    assert.equal(t.tipo, tipo);
    assert.equal(t.propriedadeId, gastos.id);
    await page.getByRole("dialog").getByRole("heading", { name: descricao, exact: true }).waitFor();
    return t;
  }

  const bancoFolha = "Banco da folha " + id;
  await verificarEmSitio("Folha · conciliar parte de uma saída existente e desfazer sem duplicar o gasto", "GASTOS", [bancoFolha], async local => {
    const nome = "Conciliação " + id;
    const saida = await avulsa(local, bancoFolha, "PAGAMENTO", "Débito com salários " + id, "1500.00");
    const { folha, vinculo, modal } = await prepararPagamento(local.id, nome);
    await botao("Já lancei no Financeiro · Vincular saída", modal).click();
    await selecionar(modal, "Débito existente de " + nome, saida.descricao);
    const pagamento = await gravar("/financeiro/folha/" + folha.id + "/pagamentos", () => botao("Confirmar conciliação", modal).click());
    await modal.waitFor({ state: "hidden" });
    const data = saida.data.slice(0, 10);
    const periodo = "inicio=" + data + "&fim=" + data;
    async function conferir(conciliado) {
      const [debitos, balanco, analise] = await Promise.all([
        consultar("/financeiro/folha/debitos?" + periodo, local.id),
        consultar("/financeiro/lancamentos-realizados?visao=balanco&pagina=1&" + periodo, local.id),
        consultar("/financeiro/analise-categorias?base=pagamentos&" + periodo, local.id),
      ]);
      assert.deepEqual(debitos.itens.map(d => [d.id, d.disponivel]), [[saida.id, conciliado ? "359.65" : "1500.00"]]);
      assert.equal(Number(balanco.totais.saidas), 1500);
      assert.deepEqual(balanco.itens.map(t => t.id), [saida.id]);
      assert.deepEqual(balanco.itens[0].operacoesFolha.map(op => [op.id, Number(op.valor)]), conciliado ? [[pagamento.operacaoId, 1140.35]] : []);
      assert.equal(analise.total, "1500.00");
      assert.deepEqual(analise.linhas.map(l => [l.operacaoId, l.categoria, l.valor]), conciliado ? [
        [pagamento.operacaoId, "Salários", "1140.35"], [null, "Sem categoria", "359.65"],
      ] : [[null, "Sem categoria", "1500.00"]]);

      const transacoes = await prisma.transacaoFinanceira.findMany({
        where: { propriedadeId: local.id }, include: { movimentos: true, debitosFolha: true, liquidacoes: true },
      });
      assert.deepEqual(transacoes.map(t => [t.id, t.status, t.valorTotal.toFixed(2), t.movimentos.length]), [[saida.id, "CONFIRMADA", "1500.00", 0]]);
      const [t] = transacoes;
      assert.deepEqual(t.debitosFolha.map(d => [d.pagamentoId, d.valor.toFixed(2), d.conciliado, !d.revogadoEm]), [[pagamento.operacaoId, "1140.35", true, conciliado]]);
      const item = await prisma.itemFolhaSalarial.findFirstOrThrow({ where: { folhaId: folha.id, vinculoId: vinculo.id }, include: { compromisso: true } });
      assert.deepEqual(t.liquidacoes.map(l => [l.itemFolhaId, l.valor.toFixed(2), !l.revogadoEm]), [[item.id, "1140.35", conciliado]]);
      assert.equal(item.compromisso.status, conciliado ? "LIQUIDADO" : "PENDENTE");
    }
    await conferir(true);
    await page.getByText("Abrir operação", { exact: true }).click();
    await page.waitForURL(url => url.pathname.endsWith("/" + pagamento.operacaoId));
    await page.getByRole("table", { name: "Baixas por funcionário" }).getByText("Conciliada", { exact: true }).waitFor();
    await botao("Estornar pagamento de folha").click();
    const estorno = page.getByRole("dialog", { name: "Estornar pagamento de folha" });
    await estorno.getByRole("textbox", { name: /Motivo do estorno/ }).fill("Débito incorreto na conciliação");
    const cancelada = await gravar("/financeiro/operacoes/" + pagamento.operacaoId + "/estorno", () => botao("Confirmar estorno", estorno).click());
    assert.equal(cancelada.status, "CANCELADA");
    await conferir(false);
  });

  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await verificar("Pessoas no celular · buscar, revisar a função e conferir a ficha do colaborador pago", async () => {
      const nome = "Colaborador " + id;
      await abrir("/gestao/pessoas?propriedadeId=" + propriedadeId);
      const [resposta] = await Promise.all([
        page.waitForResponse(r => {
          const url = new URL(r.url());
          return url.pathname === "/api/pessoas" && url.searchParams.get("q") === nome;
        }),
        page.getByRole("searchbox", { name: "Buscar pessoas" }).fill(nome),
      ]);
      assert.ok(resposta.ok());
      const lista = await resposta.json();
      assert.equal(lista.total, 1);
      const [pessoa] = lista.itens;
      const [vinculo] = pessoa.vinculos;
      assert.equal(vinculo.remuneracoes, null);
      assert.equal(vinculo.propriedadeId, propriedadeId);
      await page.getByRole("list", { name: "Pessoas" }).getByRole("button", { name: new RegExp(nome) }).click();
      await botao("Editar vínculo").click();
      const modal = page.getByRole("dialog", { name: "Editar vínculo" });
      const funcao = modal.getByLabel("Função", { exact: true });
      const atividade = "Ordenha " + id;
      await funcao.fill(atividade);
      await page.keyboard.press("Escape");
      await continuarEditando();
      assert.equal(await funcao.inputValue(), atividade);
      const atualizada = await gravar("/pessoas/" + pessoa.id + "/vinculos/" + vinculo.id, () => botao("Salvar", modal).click(), "PATCH");
      await modal.waitFor({ state: "hidden" });
      await page.getByText(atividade, { exact: true }).waitFor();
      assert.equal(atualizada.vinculos[0].remuneracoes[0].valor, "1200.00");
      const registro = await prisma.vinculoFuncionario.findUniqueOrThrow({ where: { id: vinculo.id } });
      assert.equal(registro.funcao, atividade);
      await botao("Ver pagamentos").click();
      await page.getByText("R$ 1.140,35", { exact: true }).first().click();
      await page.getByRole("heading", { name: "Pagamento de folha salarial", level: 1, exact: true }).waitFor();
      await page.getByRole("list", { name: "Baixas por funcionário" }).getByText(nome, { exact: true }).waitFor();
      const retorno = new URL(page.url()).searchParams.get("returnTo");
      assert.ok(retorno?.startsWith("/gestao/pessoas/" + pessoa.id + "?"));
      assert.equal(new URL(retorno, base).searchParams.get("pagamentos"), vinculo.id);
    });

    await verificar("Estoque móvel · ajustar a ficha, dar baixa por avaria e estornar a saída", async () => {
      const p = await produto("Farelo", false);
      await abrir("/estoque?conferir=1&produto=" + p.id);
      await quantidade(p).fill("10");
      await documentar(p, "8");
      await continuarConferencia("Voltar ao produto", p, "10", "8");
      await botao("Revisar e confirmar").click();
      await gravar("/estoque/ajustes", () => botao("Confirmar 1 ajuste").click());
      await page.getByText("1 ajuste registrado.", { exact: true }).waitFor();
      await botao("Voltar ao produto").click();
      await botao("Dar baixa").click();
      const modal = page.getByRole("dialog", { name: "Dar baixa", exact: true });
      await modal.getByText("Perda", { exact: true }).click();
      await modal.getByRole("spinbutton", { name: /^Quantidade/ }).fill("2.5");
      await selecionar(modal, "Motivo da perda", "Avaria");
      await modal.getByLabel("Justificativa", { exact: true }).fill("Embalagem danificada");
      const baixa = await gravar("/estoque/baixas", () => botao("Confirmar baixa", modal).click());
      assert.equal(Number(baixa.saldoApos), 7.5);
      await botao("Ver baixa registrada").click();
      await botao("Estornar baixa").click();
      const estornar = page.getByRole("dialog", { name: "Estornar baixa", exact: true });
      await estornar.getByLabel("Motivo do estorno", { exact: true }).fill("Embalagem intacta");
      const inverso = await gravar("/estoque/baixas/" + baixa.id + "/estornos", () => botao("Confirmar estorno", estornar).click());
      await estornar.waitFor({ state: "hidden" });
      const movimentos = await prisma.movimentoEstoque.findMany({
        where: { produtoId: p.id }, orderBy: { seq: "asc" }, include: { baixaManual: true },
      });
      assert.ok(movimentos.every(m => m.propriedadeId === propriedadeId && m.criadoPorId === usuario.id));
      assert.deepEqual(movimentos.map(m => [m.tipo, m.status, Number(m.quantidade), Number(m.valorTotal)]), [
        ["AJUSTE", "CONFIRMADO", 10, 80], ["SAIDA", "REVERTIDO", 2.5, 20], ["ENTRADA", "CONFIRMADO", 2.5, 20],
      ]);
      assert.equal(movimentos[1].id, baixa.id);
      assert.equal(movimentos[1].baixaManual.motivoPerda, "AVARIA");
      assert.equal(movimentos[2].id, inverso.id);
      assert.equal(movimentos[2].reversaoDeId, baixa.id);
      await conferirSaldo(p, movimentos, await consultar("/estoque/saldos"));
    });

    const banco = "Cooperativa " + id;
    await verificarEmSitio("Gastos e Balanço no celular · receber, pagar, estornar e abrir o histórico sem movimentar contas", "GASTOS", [banco], async gastos => {
      const entrada = await avulsa(gastos, banco, "RECEBIMENTO", "Venda " + id, "420.25");
      const saida = await avulsa(gastos, banco, "PAGAMENTO", "Frete " + id, "115.35");
      await botao("Estornar transação").click();
      await page.getByLabel("Motivo do estorno", { exact: true }).fill("Frete incluído na venda");
      const estorno = await gravar("/financeiro/transacoes/" + saida.id + "/estorno", () => botao("Confirmar estorno").click());
      await botao("Ver estorno").click();
      await botao("Ver transação original").click();
      await botao("Ver estorno").waitFor();
      const transacoes = await prisma.transacaoFinanceira.findMany({
        where: { propriedadeId: gastos.id }, orderBy: { seq: "asc" }, include: { movimentos: true },
      });
      assert.deepEqual(transacoes.map(t => [t.id, t.status, t.valorTotal.toFixed(2)]), [
        [entrada.id, "CONFIRMADA", "420.25"], [saida.id, "REVERTIDA", "115.35"], [estorno.id, "CONFIRMADA", "115.35"],
      ]);
      assert.equal(transacoes[2].reversaoDeId, saida.id);
      assert.ok(transacoes.every(t => t.semMovimentoConta && !t.movimentos.length && t.bancoReferencia === banco && t.criadoPorId === usuario.id));

      const [resposta] = await Promise.all([
        page.waitForResponse(r => {
          const url = new URL(r.url());
          return url.pathname === "/api/financeiro/lancamentos-realizados" && url.searchParams.get("visao") === "balanco";
        }),
        abrir("/financeiro/balanco"),
      ]);
      assert.ok(resposta.ok());
      const resumo = await resposta.json();
      assert.equal(Number(resumo.totais.entradas), 420.25);
      assert.equal(Number(resumo.totais.saidas), 0);
      assert.equal(resumo.itens.length, 3);
      assert.ok(resumo.itens.every(i => i.propriedadeId === gastos.id));
      assert.equal(Number(resumo.itens.find(i => i.id === estorno.id).valorRealizado), -115.35);
      const tabela = page.getByRole("table", { name: "Lançamentos do balanço" });
      await tabela.getByText(entrada.descricao, { exact: true }).waitFor();
      await tabela.getByText(estorno.descricao, { exact: true }).click();
      const historico = page.getByRole("table", { name: "Histórico do lançamento avulso" });
      await historico.getByText(saida.descricao, { exact: true }).click();
      await page.getByRole("heading", { name: saida.descricao, exact: true }).waitFor();

      await trocarSitio(null);
      await abrir("/financeiro/balanco");
      const venda = tabela.getByRole("row").filter({ hasText: entrada.descricao });
      await venda.getByText(gastos.nome, { exact: true }).waitFor();
      assert.equal(await tabela.getByRole("columnheader").count(), 2);
      await abrir("/financeiro/operacoes?visao=avulsos");
      const [consulta] = await Promise.all([
        page.waitForResponse(r => {
          const url = new URL(r.url());
          return url.pathname === "/api/financeiro/transacoes" && url.searchParams.get("busca") === entrada.descricao;
        }),
        page.getByRole("searchbox", { name: "Buscar transações avulsas" }).fill(entrada.descricao),
      ]);
      assert.ok(consulta.ok());
      assert.deepEqual((await consulta.json()).itens.map(t => t.id), [entrada.id]);
      const avulsos = page.getByRole("list", { name: "Pagamentos e recebimentos avulsos" });
      await avulsos.getByText(gastos.nome, { exact: true }).waitFor();
      await avulsos.getByText(entrada.descricao, { exact: true }).click();
      await page.getByRole("dialog").getByText(gastos.nome, { exact: true }).waitFor();
    });
  } finally {
    if (viewport) await page.setViewportSize(viewport);
  }

  await executarLeite({ page, base, token, prisma, verificarEmSitio, conta, abrir, consultar, gravar, selecionar });
}
