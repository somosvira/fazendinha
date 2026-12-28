import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const rebanho = "/pecuaria/rebanho";
const leite = rebanho + "/leite";
const operacoes = leite + "/comercial/operacoes";
const antes = (dia, dias) => new Date(Date.parse(dia) - dias * 86_400_000).toISOString().slice(0, 10);
const botao = (tela, name) => tela.getByRole("button", { name, exact: true });
const campo = (tela, nome) => tela.getByLabel(nome, { exact: true });

// As origens são preparadas pela API com as regras de produção reais.
// Cada jornada cria seu próprio sítio, sem mudar o calendário do principal.
export async function executarLeite({ page, base, token, prisma, verificarEmSitio, conta, abrir, consultar, gravar, selecionar }) {
  const banco = new URL(process.env.DATABASE_URL);
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(banco.hostname, "127.0.0.1");
  assert.equal(banco.pathname, "/fazendinha_seedatev3");
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));

  async function escolher(tela, nome, valor) {
    await tela.getByRole("combobox", { name: new RegExp("^" + nome) }).click();
    await page.locator('[role="option"][data-value="' + valor + '"]').click();
  }

  async function selecionarProduto(tela, nome, produto) {
    await botao(tela, nome).click();
    const modal = page.getByRole("dialog", { name: "Selecionar produto", exact: true });
    await modal.getByRole("searchbox", { name: "Buscar produto" }).fill(produto.nome);
    await modal.getByRole("radio", { name: new RegExp(produto.nome) }).check();
    await botao(modal, "Confirmar seleção").click();
    await modal.waitFor({ state: "hidden" });
  }

  async function preparar({ id: propriedadeId }) {
    const dia = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const codigo = randomUUID().slice(0, 8);
    const headers = { Authorization: "Bearer " + token, "X-Propriedade-Id": String(propriedadeId) };
    const enviar = (rota, data) => page.request.post(base + "/api" + rota, { data, headers });
    const criar = async (rota, data) => {
      const resposta = await enviar(rota, data);
      if (!resposta.ok()) throw new Error("POST " + rota + " HTTP " + resposta.status() + " " + await resposta.text());
      return resposta.json();
    };
    const produto = await prisma.produto.create({ data: {
      nome: "Leite QA " + codigo, unidade: "L", rastrearPartidas: false, categoria: { create: { nome: "Ordenha " + codigo } },
    } });
    const animal = await criar(rebanho + "/animais", {
      propriedadeId, chaveCadastro: randomUUID(), brinco: "QA-L-" + codigo, sexo: "F", origem: "COMPRADO",
      dataNascimento: antes(dia, 1100), dataEntrada: antes(dia, 8), aptidao: "LEITE", partosAntesDaEntrada: 1,
    });
    await criar(rebanho + "/reproducao/lactacoes", {
      propriedadeId, chave: randomUUID(), animalId: animal.id, inicio: antes(dia, 30), motivo: "Lactação em andamento na aquisição",
    });
    const { vigente } = await consultar(leite + "/configuracoes?data=" + dia, propriedadeId);
    assert.equal(vigente.fonteProducao, "GERAL");
    const parcela = { responsavel: "Ordenhador " + codigo, versaoEsperada: 0 };
    const { parcelas } = await criar(leite + "/geral/parcelas", {
      chave: randomUUID(), propriedadeId, dataOperacional: dia, posicaoId: vigente.ordenhas[0].posicaoId,
      parcelas: [
        { ...parcela, natureza: "COMERCIAL", litros: 40, animaisOrigem: [animal.id], recipiente: "Tanque comercial" },
        { ...parcela, natureza: "NAO_COMERCIAL", litros: 5, recipiente: "Balde separado", declaracaoDireta: { justificativa: "Lote segregado na ordenha" } },
      ],
    });
    const { entradas } = await criar(leite + "/geral/parcelas/confirmacoes", {
      chave: randomUUID(),
      parcelas: parcelas.map(p => ({
        chave: randomUUID(), medicaoId: p.id, versaoEsperada: p.versao, produtoId: produto.id, motivoNatureza: "Volumes segregados na ordenha",
      })),
    });
    const origem = natureza => entradas.find(e => e.medicaoId === parcelas.find(p => p.natureza === natureza).id).id;
    const movimentos = () => prisma.movimentoEstoque.findMany({
      where: { produtoId: produto.id }, orderBy: { seq: "asc" },
      select: { id: true, tipo: true, origem: true, quantidade: true, propriedadeId: true, valorTotal: true },
    });
    const conferir = async (total, comercial) => {
      const saldo = await consultar(leite + "/estoque?produtoId=" + produto.id, propriedadeId);
      assert.ok(saldo.confiavel && saldo.comercial.confiavel);
      assert.deepEqual([saldo.propriedadeId, Number(saldo.quantidadeLitros), Number(saldo.comercial.quantidadeLitros)], [propriedadeId, total, comercial]);
      assert.deepEqual([saldo.estadoValor, saldo.valorTotal], ["PENDENTE", null], "O preço de venda não atribui custo de produção");
      const ficha = await consultar("/estoque/produtos/" + produto.id, propriedadeId);
      assert.deepEqual([Number(ficha.saldo), ficha.valor], [total, null]);
    };
    await conferir(45, 40);
    return { produto, dia, codigo, origem, movimentos, conferir, enviar };
  }

  await verificarEmSitio("Leite · coletar sem preço, fechar por volume reconhecido e receber sem uma segunda baixa", "CONTAS", [], async local => {
    const { dia, codigo, produto, movimentos, conferir, enviar } = await preparar(local);
    const comprador = await prisma.parceiro.create({ data: {
      nome: "Laticínio " + codigo, papeis: { create: [{ papel: "CLIENTE" }] },
    } });
    const centro = await prisma.centroCusto.create({ data: { nome: "Leite " + codigo } });
    const contaLeite = await conta("Laticínio", local.id);
    const referencia = "Venda " + codigo;
    const romaneio = "Romaneio " + codigo;
    await abrir("/pecuaria/leite?leiteSecao=vendas&novaOperacaoLeite=1&vendasDe=" + dia + "&vendasAte=" + dia);
    const nova = page.getByRole("dialog", { name: "Nova operação por período" });
    await escolher(nova, "Comprador", comprador.id);
    await campo(nova, "Referência").fill(referencia);
    const periodo = await gravar(operacoes, () => botao(nova, "Confirmar abertura").click());
    const rota = operacoes + "/" + periodo.id;
    await abrir("/pecuaria/leite?leiteSecao=coletas");
    await botao(page, "Registrar retirada").click();
    const coleta = page.getByRole("dialog", { name: "Registrar retirada" });
    await escolher(coleta, "Operação aberta", periodo.id);
    await botao(coleta, "Registrar retirada").click();
    await selecionarProduto(coleta, "Produto de leite", produto);
    await campo(coleta, "Referência da coleta").fill(romaneio);
    // Há 45 L físicos. Os 5 L segregados não podem completar os 41 L da tentativa.
    await campo(coleta, "Litros retirados").fill("41");
    const [recusa] = await Promise.all([
      page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === "/api" + rota + "/retiradas"),
      botao(coleta, "Confirmar retirada").click(),
    ]);
    assert.ok([409, 422].includes(recusa.status()));
    assert.match((await recusa.json()).error, /saldo|comercial|disponível|insuficiente/i);
    await conferir(45, 40);
    await campo(coleta, "Litros retirados").fill("15,375");
    const retirada = await gravar(rota + "/retiradas", () => botao(coleta, "Confirmar retirada").click());
    await conferir(29.625, 24.625);
    const fisico = await movimentos();
    assert.equal(fisico.length, 3);
    const baixa = fisico.find(m => m.id === retirada.movimentoId);
    assert.deepEqual([baixa.origem, baixa.tipo, Number(baixa.quantidade), baixa.valorTotal], ["RETIRADA_LEITE", "SAIDA", 15.375, null]);
    assert.equal(await prisma.operacao.count({ where: { propriedadeId: local.id } }), 0);
    await abrir("/pecuaria/leite?leiteSecao=coletas");
    await page.getByText("Preço pendente", { exact: true }).waitFor();
    await page.getByRole("link", { name: "Abrir operação e coletas" }).click();
    const acordo = page.getByRole("dialog", { name: "Detalhe da operação" });
    await botao(acordo, "Conferir fechamento").click();
    await campo(acordo, "Litros reconhecidos em " + romaneio).fill("15");
    await campo(acordo, "Diferença em " + romaneio).fill("Desconto de volume no romaneio");
    await campo(acordo, "Preço negociado por litro (R$)").fill("2,575");
    await campo(acordo, "Ajuste monetário (R$)").fill("0,25");
    await campo(acordo, "Motivo do ajuste (quando houver)").fill("Bonificação de qualidade");
    await campo(acordo, "Motivo e referência do acordo").fill(referencia);
    await escolher(acordo, "Centro de custo da receita", centro.id);
    await escolher(acordo, "Condição financeira", "A_PRAZO");
    await acordo.getByRole("textbox", { name: /^Vencimento/ }).fill(dia.split("-").reverse().join("/"));
    const [previa, fechamento] = await Promise.all([
      page.waitForResponse(r => new URL(r.url()).pathname === "/api" + rota + "/previa-fechamento"),
      gravar(rota + "/fechamentos", () => botao(acordo, "Confirmar fechamento").click()),
    ]);
    // 15 L reconhecidos a R$ 2,575 = R$ 38,625. Arredonda uma vez antes dos R$ 0,25 de bonificação.
    assert.equal(Number((await previa.json()).valorTotal), 38.88);
    const venda = await consultar(rota, local.id);
    assert.deepEqual([venda.status, Number(venda.retiradoLitros), Number(venda.fechamento.volumeReconhecido), venda.fechamento.valorTotal],
      ["FECHADA", 15.375, 15, "38.88"]);
    const operacaoId = fechamento.operacaoId;
    const parcelas = () => prisma.compromissoFinanceiro.findMany({ where: { operacaoId }, include: { liquidacoes: true } });
    const pendentes = await parcelas();
    assert.deepEqual(pendentes.map(p => [p.tipo, p.status, p.valorOriginal.toFixed(2)]), [["RECEBER", "PENDENTE", "38.88"]]);
    const extrato = () => prisma.movimentoConta.findMany({ where: { contaId: contaLeite.id } });
    assert.equal((await extrato()).length, 0);
    assert.deepEqual(await movimentos(), fisico);
    await abrir("/financeiro/compromissos?status=todos&situacao=receber");
    const linha = page.getByRole("table", { name: "Compromissos financeiros" }).getByRole("row").filter({ hasText: referencia });
    await botao(linha, "Registrar recebimento").click();
    const receber = page.getByRole("dialog", { name: "Registrar recebimento" });
    await selecionar(receber, "Conta", contaLeite.nome);
    assert.equal(Number(await campo(receber, "Valor").inputValue()), 38.88);
    const liquidar = "/financeiro/compromissos/" + pendentes[0].id + "/liquidacoes";
    const [pedido, recibo] = await Promise.all([
      page.waitForRequest(r => new URL(r.url()).pathname === "/api" + liquidar && r.method() === "POST"),
      gravar(liquidar, () => botao(receber, "Confirmar liquidação").click()),
    ]);
    assert.equal(recibo.operacaoId, operacaoId);
    await linha.getByText("Liquidado", { exact: true }).waitFor();
    const repetido = await enviar(liquidar, pedido.postDataJSON());
    assert.ok(repetido.ok(), "O reenvio do recebimento deve devolver o mesmo recibo");
    assert.equal((await repetido.json()).id, recibo.id);
    assert.deepEqual((await parcelas()).map(p => [p.status, p.liquidacoes.length]), [["LIQUIDADO", 1]]);
    assert.deepEqual((await extrato()).map(m => [m.transacaoId, m.direcao, m.valor.toFixed(2)]), [[recibo.id, "ENTRADA", "38.88"]]);
    const contas = await consultar("/financeiro/contas", local.id);
    assert.deepEqual(contas.map(c => [c.id, Number(c.saldoAtual)]), [[contaLeite.id, 5038.88]]);
    assert.deepEqual(await movimentos(), fisico);
    await conferir(29.625, 24.625);
  });

  await verificarEmSitio("Leite · distinguir retirada para casa e descarte por origem, sem venda nem recebimento", "CONTAS", [], async local => {
    const { codigo, produto, origem, movimentos, conferir } = await preparar(local);
    const destinos = "/pecuaria/leite?leiteSecao=destinos&destinosAba=";
    await abrir(destinos + "retiradas");
    await botao(page, "Registrar retirada interna").click();
    const casa = page.getByRole("dialog", { name: "Registrar retirada interna" });
    await selecionarProduto(casa, "Produto de leite", produto);
    await escolher(casa, "Origem do leite", origem("COMERCIAL"));
    await casa.getByRole("combobox", { name: /^Responsável/ }).click();
    await page.getByRole("option", { name: /^Pessoa de fora da fazenda/ }).click();
    const responsavel = "Responsável " + codigo;
    await campo(casa, "Nome do responsável").fill(responsavel);
    await campo(casa, "Volume (L)").fill("3,125");
    await campo(casa, "Motivo da saída").fill("Consumo da casa");
    const interna = await gravar(leite + "/retiradas-internas", () => botao(casa, "Confirmar retirada interna").click());
    assert.deepEqual([interna.destino, interna.responsavel, interna.entradaId, interna.saldoOrigemAntes, interna.saldoOrigemDepois],
      ["CASA", responsavel, origem("COMERCIAL"), 40, 36.875]);
    await conferir(41.875, 36.875);
    await abrir(destinos + "descarte");
    await botao(page, "Registrar descarte").click();
    const descarte = page.getByRole("dialog", { name: "Registrar descarte físico" });
    await selecionarProduto(descarte, "Produto para descarte", produto);
    await escolher(descarte, "Origem descartada", origem("NAO_COMERCIAL"));
    await campo(descarte, "Litros descartados").fill("5");
    await campo(descarte, "Motivo do descarte").fill("Eliminação do leite segregado");
    const perda = await gravar(leite + "/descartes", () => botao(descarte, "Confirmar descarte físico").click());
    assert.deepEqual([perda.entradaId, perda.saldoOrigemAntes, perda.saldoOrigemDepois], [origem("NAO_COMERCIAL"), 5, 0]);
    await conferir(36.875, 36.875);
    const saidas = (await movimentos()).filter(m => m.tipo === "SAIDA");
    assert.deepEqual(saidas.map(m => [m.propriedadeId, m.origem, Number(m.quantidade), m.valorTotal]), [
      [local.id, "NUTRICAO", 3.125, null], [local.id, "PERDA", 5, null],
    ]);
    assert.equal(await prisma.operacao.count({ where: { propriedadeId: local.id } }), 0);
    assert.equal(await prisma.transacaoFinanceira.count({ where: { propriedadeId: local.id } }), 0);
  });
}
