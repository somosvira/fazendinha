import pg from "pg";
import { setTimeout as aguardar } from "node:timers/promises";
import { Prisma } from "@prisma/client";
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../db.js";
import { alterarConfiguracaoEstoque, obterConfiguracaoEstoque } from "../services/estoque/configuracao.js";
import { estornarMovimentoTx, listarMovimentos, listarSaldos } from "../services/estoque/estoque.js";
import { estornarBaixaManual, registrarBaixaManual } from "../services/estoque/baixas.js";
import { baixaManualSchema } from "../services/estoque/baixas.schemas.js";
import { listarPartidas, prepararPartidasTx } from "../services/estoque/partidas.js";
import { registrarEntradaValorizadaTx, travarValorizacaoTx } from "../services/estoque/valorizacao.js";
import { transacaoEstoque } from "../services/estoque/transacao.js";
import { transferirEstoque } from "../services/estoque/transferencias.js";
import { criarOperacao } from "../services/financeiro/operacoes.js";
import { operacaoSchema } from "../services/financeiro/schemas.js";
import { consultarEstoqueTx } from "../services/gerencial/estoque.js";
import { fatosMinimo } from "../services/notificacoes/vigia.js";
import { consumirEstoqueTx } from "../services/pecuaria/consumo.js";
import { hojeFazenda } from "../services/pecuaria/rebanho/regras.js";
import { buscarEntidades } from "../services/busca.js";

// A escolha de modo afeta a instalação inteira. Execute apenas no banco dedicado do CI.
const suite = process.env.ESTOQUE_UNICO_CI === "1" ? describe : describe.skip;
suite("primeira operação da fazenda com estoque único", () => {
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL!);
    if (process.env.GITHUB_ACTIONS !== "true" || url.hostname !== "127.0.0.1" || url.pathname !== "/estoque_unico_ci")
      throw new Error("Use o ensaio de estoque único no CI");
    const [banco] = await prisma.$queryRaw<{ nome: string }[]>`SELECT current_database()::text AS nome`;
    expect(banco.nome).toBe("estoque_unico_ci");
  });

  it("serializa a troca com a primeira entrada nos dois sentidos", async () => {
    const produto = await prisma.produto.create({ data: { nome: "Produto para corrida da configuração" } });
    const sitio = await prisma.propriedade.create({ data: { nome: "Sítio para corrida da configuração" } });
    const valores = { produtoId: produto.id, propriedadeId: sitio.id, quantidade: 1, data: new Date("2026-07-01"),
      tipo: "ENTRADA" as const, origem: "COMPRA" as const, custoUnitario: 3, valorTotal: 3 };
    const conexao = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await conexao.connect();
    const pid: number = (await conexao.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
    async function esperarConcorrente() {
      for (let n = 0; n < 100; n++) {
        const [linha] = await prisma.$queryRaw<{ esperando: boolean }[]>`
          SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE ${pid}::integer = ANY(pg_blocking_pids(pid))) AS esperando`;
        if (linha.esperando) return;
        await aguardar(25);
      }
      throw new Error("O lançamento e a configuração não disputaram a mesma trava");
    }
    try {
      await conexao.query("BEGIN");
      await conexao.query(`INSERT INTO public."MovimentoEstoque"
        (id,"produtoId","propriedadeId",tipo,origem,data,quantidade,"custoUnitario","valorTotal","updatedAt")
        VALUES ('corrida-inicial',$1,$2,'ENTRADA','COMPRA','2026-07-01',1,3,3,now())`, [produto.id, sitio.id]);
      const configuracao = await obterConfiguracaoEstoque();
      const troca = alterarConfiguracaoEstoque({ modo: "UNICO", versaoEsperada: configuracao.versao }, null)
        .then(() => null, (erro: Error) => erro);
      await esperarConcorrente();
      await conexao.query("COMMIT");
      expect((await troca)?.message).toMatch(/histórico|pendências/i);
      await prisma.movimentoEstoque.delete({ where: { id: "corrida-inicial" } });

      await conexao.query("BEGIN");
      await conexao.query(`UPDATE public."ConfiguracaoEstoque" SET modo='UNICO', versao=versao+1 WHERE id=1`);
      const escritorAntigo = prisma.movimentoEstoque.create({ data: valores }).then(() => null, (erro: Error) => erro);
      await esperarConcorrente();
      await conexao.query("COMMIT");
      expect(await escritorAntigo).toBeInstanceOf(Error);
      expect(await prisma.movimentoEstoque.count({ where: { produtoId: produto.id } })).toBe(0);
      const atualizado = await obterConfiguracaoEstoque();
      await alterarConfiguracaoEstoque({ modo: "POR_SITIO", versaoEsperada: atualizado.versao }, null);
    } finally {
      await conexao.query("ROLLBACK");
      await conexao.end();
    }
  }, 20_000);

  it("mantém uma compra parcelada no sítio comprador, consome em outro sítio e conserva quantidade e valor", async () => {
    const comprador = await prisma.propriedade.create({ data: { nome: "Comprador", modoFinanceiro: "GASTOS" } });
    const consumidor = await prisma.propriedade.create({ data: { nome: "Consumidor" } });
    const terceiro = await prisma.propriedade.create({ data: { nome: "Terceiro sítio" } });
    const produto = await prisma.produto.create({ data: { nome: "Ração de teste", unidade: "KG", minimoEstoque: 90,
      categoria: { create: { nome: "Categoria da ração de teste" } } } });
    const fornecedor = await prisma.parceiro.create({ data: { nome: "Fornecedor do teste", papeis: { create: { papel: "FORNECEDOR" } } } });
    const inicial = await obterConfiguracaoEstoque();
    expect(inicial).toMatchObject({ modo: "POR_SITIO", impedimentos: [] });
    const modo = await alterarConfiguracaoEstoque({ modo: "UNICO", versaoEsperada: inicial.versao }, null);
    // Versão antiga do aplicativo grava sem participar da escolha do estoque físico.
    await expect(prisma.movimentoEstoque.create({ data: { propriedadeId: comprador.id, produtoId: produto.id,
      tipo: "ENTRADA", origem: "COMPRA", data: new Date("2026-07-01"), quantidade: 10, custoUnitario: 3, valorTotal: 30 } })).rejects.toThrow();
    const compra = await criarOperacao({ ...operacaoSchema.parse({
      tipo: "COMPRA_ESTOQUE", descricao: "Compra de 100 kg", data: "2026-07-01", parceiroId: fornecedor.id, valorTotal: 300,
      itens: [{ produtoId: produto.id, descricao: "Ração", quantidade: 100, unidade: "kg", valorUnitario: 3, estocavel: true }],
      financeiro: { condicao: "PARCIAL", valorPago: 100, parcelas: [
        { valor: 100, dataVencimento: "2026-08-01" }, { valor: 100, dataVencimento: "2026-09-01" },
      ] },
    }), propriedadeId: comprador.id, usuarioId: null });
    expect(compra.compromissos.map(p => [Number(p.valorOriginal), p.status])).toEqual(expect.arrayContaining([
      [100, "LIQUIDADO"], [100, "PENDENTE"], [100, "PENDENTE"],
    ]));
    // O Worker antigo no sítio consumidor marcaria esta venda como não estocável,
    // dispensando a baixa de forma incorreta. A operação inteira deve ser recusada.
    await expect(prisma.operacao.create({ data: {
      tipo: "VENDA", status: "CONFIRMADA", descricao: "Venda sem baixa pelo escritor antigo", valorTotal: 3,
      propriedadeId: consumidor.id, data: new Date("2026-07-02"), itens: { create: { produtoId: produto.id,
        ordem: 1, descricao: "Ração", quantidade: 1, unidade: "kg", valorUnitario: 3, valorTotal: 3, estocavel: false } },
    } })).rejects.toThrow();
    expect(await prisma.operacao.count({ where: { tipo: "VENDA" } })).toBe(0);
    expect(compra.transacoes).toHaveLength(1);
    expect(compra.transacoes[0]).toMatchObject({ semMovimentoConta: true, movimentos: [], bancoReferencia: null });
    await expect(alterarConfiguracaoEstoque({ modo: "POR_SITIO", versaoEsperada: modo.versao }, null)).rejects.toThrow(/histórico|moviment/i);
    const data = new Date("2026-07-02");
    const consumir = (sitio: number, kg: number) => transacaoEstoque(tx => consumirEstoqueTx(tx, {
      produto, quantidade: new Prisma.Decimal(kg), propriedadeId: sitio, data, campoQuantidade: "quantidade",
      observacao: "Consumo da ração no sítio", origem: "NUTRICAO", usuarioId: null,
    }));
    const consumo = await consumir(consumidor.id, 20);
    expect(Number(consumo.valorProdutoAtribuido)).toBe(60);
    const movimentosParaMinimo = [comprador.id, consumidor.id].map(propriedadeId => ({ propriedadeId, estoqueUnico: true, produto }));
    expect(await fatosMinimo(prisma, movimentosParaMinimo)).toHaveLength(1);
    expect(await fatosMinimo(prisma, movimentosParaMinimo)).toEqual([]);
    const movimentoId = consumo.movimentoEstoqueId!;
    expect(await prisma.movimentoEstoque.findUniqueOrThrow({ where: { id: movimentoId } }))
      .toMatchObject({ propriedadeId: consumidor.id, estoqueUnico: true });
    for (const propriedadeId of [comprador.id, consumidor.id, terceiro.id, null]) {
      expect(await listarSaldos({ propriedadeId, produtoIds: [produto.id] })).toMatchObject([{ saldo: 80, valor: 240 }]);
      const painel = await prisma.$transaction(tx => consultarEstoqueTx(tx, propriedadeId, comprador.id, data));
      expect(painel).toMatchObject({ situacao: "COMPLETO", valorConhecido: "240.00", itens: [{ propriedadeId: null, quantidade: "80.000" }] });
    }
    await expect(transferirEstoque({ chave: crypto.randomUUID(), produtoId: produto.id, origemId: comprador.id, destinoId: consumidor.id,
      quantidade: "1", data: "2026-07-02", motivo: "Transferência entre sítios" }, null)).rejects.toThrow(/único|compartilhado/i);
    await transacaoEstoque(tx => estornarMovimentoTx(tx, movimentoId, { data, propriedadeId: consumidor.id }));
    expect(await listarSaldos({ propriedadeId: terceiro.id, produtoIds: [produto.id] })).toMatchObject([{ saldo: 100, valor: 300 }]);
    expect(await fatosMinimo(prisma, movimentosParaMinimo)).toEqual([]);
    expect(await prisma.transacaoFinanceira.count()).toBe(1);
    const concorrentes = await Promise.allSettled([consumir(consumidor.id, 70), consumir(terceiro.id, 70)]);
    expect(concorrentes.filter(c => c.status === "fulfilled")).toHaveLength(1);
    expect(await fatosMinimo(prisma, movimentosParaMinimo)).toHaveLength(1);
    expect(await listarSaldos({ propriedadeId: null, produtoIds: [produto.id] })).toMatchObject([{ saldo: 30, valor: 90 }]);
  }, 30_000);

  it("mantém uma base por partida compartilhada e protege a cronologia entre sítios", async () => {
    const configuracao = await obterConfiguracaoEstoque();
    if (configuracao.modo !== "UNICO") await alterarConfiguracaoEstoque({ modo: "UNICO", versaoEsperada: configuracao.versao }, null);
    const [a, b] = await Promise.all(["A", "B"].map(nome => prisma.propriedade.create({ data: { nome: "Lote " + nome } })));
    const produto = await prisma.produto.create({ data: { nome: "Insumo com lote comum", unidade: "KG", rastrearPartidas: true,
      categoria: { create: { nome: "Categoria do insumo com lote" } } } });
    const fornecedor = await prisma.parceiro.create({ data: { nome: "Fornecedor do lote comum", papeis: { create: { papel: "FORNECEDOR" } } } });
    const comprar = (propriedadeId: number, preco: number, data: string) => criarOperacao({ ...operacaoSchema.parse({
      tipo: "COMPRA_ESTOQUE", descricao: "Compra de lote comum", data, parceiroId: fornecedor.id, valorTotal: 10 * preco,
      itens: [{ produtoId: produto.id, descricao: "Insumo", quantidade: 10, unidade: "kg", valorUnitario: preco, estocavel: true,
        partidas: [{ nome: "Lote comum", quantidade: 10, validade: "2027-12-31" }] }],
      financeiro: { condicao: "A_PRAZO", parcelas: [{ valor: 10 * preco, dataVencimento: "2026-10-01" }] },
    }), propriedadeId, usuarioId: null });
    await comprar(a.id, 2, "2026-08-01");
    await comprar(b.id, 4, "2026-08-02");
    const bases = await prisma.baseValorizacaoEstoque.findMany({ where: { produtoId: produto.id } });
    expect(bases).toHaveLength(1);
    const lote = bases[0].partidaId!;
    const consumo = await transacaoEstoque(tx => consumirEstoqueTx(tx, { produto, propriedadeId: b.id, quantidade: new Prisma.Decimal(4),
      data: new Date("2026-08-03"), partidaId: lote, campoQuantidade: "quantidade", observacao: "Consumo do lote", origem: "NUTRICAO", usuarioId: null }));
    expect(Number(consumo.valorProdutoAtribuido)).toBe(12);
    await expect(comprar(a.id, 5, "2026-08-01")).rejects.toThrow(/posterior|retroativ|depois|anterior/i);
    const restante = await listarSaldos({ propriedadeId: a.id, produtoIds: [produto.id] });
    expect(restante).toMatchObject([{ saldo: 16, valor: 48 }]);
  }, 20_000);

  it("baixa e estorna embalagens e lotes no estoque único sem atribuir a baixa ao sítio técnico", async () => {
    expect(await obterConfiguracaoEstoque()).toMatchObject({ modo: "UNICO" });
    const origem = await prisma.propriedade.create({ data: { nome: "Recebedor do produto da baixa manual" } });
    const consulta = await prisma.propriedade.create({ data: { nome: "Consulta da baixa sem sítio" } });
    const autor = await prisma.usuario.create({ data: {
      nome: "Operadora da baixa", email: "baixa-manual-ci@example.invalid", papel: "operador",
      areas: ["pecuaria"], flags: ["lancar"], abas: [], status: "ATIVO",
    } });
    const centro = await prisma.centroCusto.create({ data: { nome: "Centro da baixa manual" } });
    const produto = await prisma.produto.create({ data: {
      nome: "Insumo envasado da baixa manual", unidade: "ML", rastrearPartidas: true,
      conteudoEmbalagem: 500, unidadeConteudoEmbalagem: "ML", rotuloEmbalagem: "Frasco",
    } });
    const data = hojeFazenda();
    const dataEntrada = new Date(Date.parse(data) - 86_400_000);
    await transacaoEstoque(async tx => {
      await travarValorizacaoTx(tx, [produto.id]);
      const partidas = await prepararPartidasTx(tx, {
        produtoId: produto.id, propriedadeId: origem.id, data: dataEntrada, tipo: "ENTRADA", quantidade: new Prisma.Decimal(2000), rastrearPartidas: true,
        partidas: [{ quantidade: 1000, validade: dataEntrada.toISOString().slice(0, 10) }, { quantidade: 1000, validade: null }],
      });
      const entrada = await tx.movimentoEstoque.create({ data: {
        produtoId: produto.id, propriedadeId: origem.id, data: dataEntrada, tipo: "ENTRADA", origem: "COMPRA", quantidade: 2000, custoUnitario: 0.02, valorTotal: 40,
        alocacaoPartidaEstoques: { create: partidas.map(p => ({ partidaId: p.partidaId, quantidade: p.quantidade })) },
      } });
      await registrarEntradaValorizadaTx(tx, entrada, partidas);
    });
    const lotes = await listarPartidas(produto.id, consulta.id);
    const vencido = lotes.find(lote => lote.validade)!;
    const desconhecido = lotes.find(lote => !lote.validade)!;
    const entrada = baixaManualSchema.parse({
      chave: crypto.randomUUID(), produtoId: produto.id, modo: "UNICO", tipo: "CONSUMO_INTERNO", data,
      quantidade: "1", unidadeInformada: "EMBALAGEM", embalagemConferida: { conteudoEstoque: "500", unidadeEstoque: "ML" },
      centroCustoId: centro.id, justificativa: "Insumo usado pela equipe", pessoaVinculada: "Pessoa que recebeu",
      partidas: [{ partidaId: desconhecido.id, quantidade: "500", cienciaValidadeDesconhecida: true }],
    });
    const operacoesAnteriores = await prisma.operacao.count();
    const transacoesAnteriores = await prisma.transacaoFinanceira.count();
    await expect(registrarBaixaManual({ ...entrada, embalagemConferida: { conteudoEstoque: "501", unidadeEstoque: "ML" } }, autor))
      .rejects.toMatchObject({ code: "CONFLITO", campo: "embalagemConferida" });
    await expect(registrarBaixaManual({ ...entrada, quantidade: "0.5" }, autor))
      .rejects.toMatchObject({ code: "VALIDACAO", campo: "quantidade" });
    await expect(registrarBaixaManual({ ...entrada, partidas: [{ partidaId: vencido.id, quantidade: "500" }] }, autor)).rejects.toThrow(/vencido/i);
    await expect(registrarBaixaManual({ ...entrada, partidas: [{ partidaId: desconhecido.id, quantidade: "500" }] }, autor)).rejects.toThrow(/ciência/i);
    const [consumo, reenvio] = await Promise.all([registrarBaixaManual(entrada, autor), registrarBaixaManual(entrada, autor)]);
    expect(consumo).toEqual(reenvio);
    expect(consumo).toMatchObject({ quantidade: "500", saldoApos: "1500" });
    const gravacao = await prisma.movimentoEstoque.findUniqueOrThrow({ where: { id: consumo.id } });
    expect(gravacao).toMatchObject({ origem: "CONSUMO_DIRETO", estoqueUnico: true, operacaoId: null, centroCustoId: centro.id });
    expect(Number(gravacao.valorTotal)).toBe(10);
    expect((await listarMovimentos({ movimentoId: consumo.id, propriedadeId: consulta.id })).itens[0]).toMatchObject({
      origem: "CONSUMO_INTERNO", propriedadeId: null, baixaManual: { pessoaVinculada: "Pessoa que recebeu", saldoApos: "1500" },
    });
    expect((await listarMovimentos({ produtoId: produto.id, propriedadeId: gravacao.propriedadeId })).itens.map(m => m.id)).not.toContain(consumo.id);
    const resultados = await buscarEntidades("Insumo usado pela equipe", autor, consulta.id, ["movimento-estoque"]);
    expect(resultados).toEqual([expect.objectContaining({ entidadeId: consumo.id, sublabel: expect.stringContaining("Estoque único"), caminho: `/estoque?aba=movimentacoes&movimentoId=${consumo.id}` })]);

    const perda = await registrarBaixaManual(baixaManualSchema.parse({
      chave: crypto.randomUUID(), produtoId: produto.id, modo: "UNICO", tipo: "PERDA", data,
      quantidade: "150", unidadeInformada: "BASE", motivoPerda: "VENCIMENTO", justificativa: "Validade vencida conferida",
      partidas: [{ partidaId: vencido.id, quantidade: "150" }],
    }), autor);
    expect(perda.saldoApos).toBe("1350");
    const motivo = "Descarte anotado duas vezes";
    const estorno = await estornarBaixaManual(perda.id, motivo, consulta.id, autor.id);
    expect(await estornarBaixaManual(perda.id, motivo, null, autor.id)).toEqual(estorno);
    const { itens } = await listarMovimentos({ produtoId: produto.id, origem: "PERDA", incluirBaixasDaFazenda: true, propriedadeId: consulta.id });
    expect(itens[0]).toMatchObject({ id: perda.id, status: "REVERTIDO", propriedadeId: null, estorno, baixaManual: { motivoPerda: "VENCIMENTO" } });
    const { itens: inversos } = await listarMovimentos({ movimentoId: estorno.id, propriedadeId: consulta.id });
    expect(inversos[0]).toMatchObject({ propriedadeId: null, reversaoDeId: perda.id, tipo: "ENTRADA", valorTotal: 3 });
    expect(await listarSaldos({ propriedadeId: consulta.id, produtoIds: [produto.id] })).toMatchObject([{ saldo: 1500, valor: 30 }]);
    expect(await prisma.operacao.count()).toBe(operacoesAnteriores);
    expect(await prisma.transacaoFinanceira.count()).toBe(transacoesAnteriores);
  }, 30_000);
});
