import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../db.js";
import { exigirBancoIntegracaoPecuaria } from "../../lib/banco-pecuaria-integration.fixture.js";
import { limparMovimentosValorizadosFixture } from "../../test/estoque-valorizado.fixture.js";
import { normalizarNomeCatalogo } from "./catalogos.js";
import { adotarProdutoCatalogoTx, buscarProdutos, listarCatalogo, resolverProdutoIdTx } from "./produtos-catalogo.js";
import { buscaProdutosSchema } from "./produtos-catalogo.schemas.js";
import { criarOperacao, estornarOperacao } from "../financeiro/operacoes.js";
import { operacaoSchema } from "../financeiro/schemas.js";
import { hojeFazenda } from "../pecuaria/rebanho/regras";

const comBanco = process.env.PECUARIA_DB_INTEGRATION === "1" ? describe : describe.skip;

// Fixtures próprias (sítio, fornecedor, categoria e itens de catálogo com fonte QA); nada do seed é alterado.
comBanco("Adoção de item do catálogo com PostgreSQL", () => {
  const run = randomUUID().slice(0, 8);
  const fonte = "QA_CATALOGO_ADOCAO";
  const ids = { categoria: "", centro: "", itens: [] as string[], propriedade: 0, parceiro: "", prestador: "" };

  async function criarItem(sufixo: string, extra: { ativo?: boolean; servico?: boolean } = {}) {
    const nome = `QA Catálogo ${run} ${sufixo}`;
    const item = await prisma.produtoCatalogo.create({ data: { id: randomUUID(), fonte, codigoOrigem: `${run}-${sufixo}`, nome, nomeNormalizado: normalizarNomeCatalogo(nome),
      apresentacao: extra.servico ? null : "Frasco 50 mL", unidadeSugerida: extra.servico ? "UN" : "ML",
      usoSanitario: !extra.servico, versaoCatalogo: 1, ...extra } });
    ids.itens.push(item.id);
    return item;
  }

  beforeAll(async () => {
    exigirBancoIntegracaoPecuaria();
    ids.categoria = (await prisma.categoria.create({ data: { nome: `QA Catálogo adoção ${run}`, usoSanitario: true } })).id;
    ids.centro = (await prisma.centroCusto.create({ data: { nome: `QA Centro catálogo ${run}` } })).id;
    ids.propriedade = (await prisma.propriedade.create({ data: { nome: `QA Catálogo ${run}` } })).id;
    ids.prestador = (await prisma.parceiro.create({ data: { nome: `QA Prestador catálogo ${run}`, tipo: "FORNECEDOR", papeis: { create: { papel: "PRESTADOR_SERVICO" } } } })).id;
    ids.parceiro = (await prisma.parceiro.create({ data: { nome: `QA Fornecedor catálogo ${run}`, tipo: "FORNECEDOR", papeis: { create: { papel: "FORNECEDOR" } } } })).id;
  });

  afterAll(async () => {
    const produtos = await prisma.produto.findMany({ where: { OR: [{ produtoCatalogoId: { in: ids.itens } }, { nome: { startsWith: `QA Catálogo ${run}` } }] }, select: { id: true } });
    const produtoIds = produtos.map((p) => p.id);
    if (ids.propriedade) {
      const where = { propriedadeId: ids.propriedade };
      const operacoes = await prisma.operacao.findMany({ where, select: { id: true, compromissos: { select: { id: true } } } });
      const operacaoIds = operacoes.map(op => op.id);
      const compromissoIds = operacoes.flatMap(op => op.compromissos.map(compromisso => compromisso.id));
      await prisma.auditoriaFinanceira.deleteMany({ where: { entidadeId: { in: [...operacaoIds, ...compromissoIds] } } });
      await prisma.compromissoFinanceiro.deleteMany({ where: { id: { in: compromissoIds } } });
      await limparMovimentosValorizadosFixture(produtoIds);
      await prisma.itemOperacao.deleteMany({ where: { operacaoId: { in: operacaoIds } } });
      await prisma.operacao.deleteMany({ where });
    }
    await prisma.auditoriaFinanceira.deleteMany({ where: { entidade: "Produto", entidadeId: { in: produtoIds } } });
    await prisma.produto.deleteMany({ where: { id: { in: produtoIds } } });
    await prisma.produtoCatalogo.deleteMany({ where: { id: { in: ids.itens } } });
    if (ids.categoria) await prisma.categoria.deleteMany({ where: { id: ids.categoria } });
    if (ids.centro) await prisma.centroCusto.deleteMany({ where: { id: ids.centro } });
    await prisma.parceiro.deleteMany({ where: { id: { in: [ids.parceiro, ids.prestador] } } });
    if (ids.propriedade) await prisma.propriedade.deleteMany({ where: { id: ids.propriedade } });
  });

  it("busca literal por nome ou fabricante, com paginação e sem duplicar o item", async () => {
    const nome = `Marca-Água${run}`;
    const fabricante = await prisma.fabricanteProduto.create({ data: { codigoOrigem: run, nome, nomeNormalizado: normalizarNomeCatalogo(nome) } });
    const item = await criarItem(`dose${run}10%`);
    try {
      await prisma.produtoCatalogo.update({ where: { id: item.id }, data: { fabricanteId: fabricante.id } });
      await criarItem(`dose${run}100`);
      const consulta = (busca: string) => listarCatalogo({ busca, pagina: 2, porPagina: 1 });
      for (const termo of [`agua${run}`, `dose${run}10%`]) {
        expect(await consulta(termo)).toMatchObject({ pagina: 1, total: 1, itens: [{ id: item.id }] });
        expect((await buscarProdutos({ q: termo, limite: 10, origem: "catalogo" }))).toMatchObject({ total: 1, itens: [{ id: item.id }] });
      }
      expect(await consulta(`dose${run}1_0`)).toEqual({ pagina: 1, porPagina: 1, total: 0, itens: [] });
      expect(await consulta(`dose${run}`)).toMatchObject({ pagina: 2, total: 2 });
    } finally {
      await prisma.produtoCatalogo.update({ where: { id: item.id }, data: { fabricanteId: null } });
      await prisma.fabricanteProduto.delete({ where: { id: fabricante.id } });
    }
  });

  it("duas adoções simultâneas do mesmo item resolvem para um único Produto", async () => {
    const item = await criarItem("concorrente");
    const adotar = (atraso: number) => prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_sleep(${atraso})`;
      const id = await adotarProdutoCatalogoTx(tx, item.id, { categoriaId: ids.categoria });
      // Segura a transação aberta para que a outra encontre a linha ainda não confirmada.
      await tx.$executeRaw`SELECT pg_sleep(0.4)`;
      return id;
    }, { timeout: 20_000 });
    const [a, b] = await Promise.all([adotar(0), adotar(0.1)]);
    expect(a).toBe(b);
    const produtos = await prisma.produto.findMany({ where: { produtoCatalogoId: item.id } });
    expect(produtos).toHaveLength(1);
    expect(produtos[0]).toMatchObject({ nome: `${item.nome} (Frasco 50 mL)`, unidade: "ML", categoriaId: ids.categoria, usoSanitario: true,
      nomeAlterado: false, apresentacao: null, fabricanteId: null, classificacaoTecnicaId: null });
    expect(await prisma.auditoriaFinanceira.count({ where: { entidade: "Produto", entidadeId: a, acao: "CRIADO" } })).toBe(1);
  }, 30_000);

  it("nome já usado por outro Produto: conflito que identifica o existente, sem fusão; item inativo é recusado", async () => {
    const item = await criarItem("homonimo");
    const inativo = await criarItem("inativo", { ativo: false });
    const abortar = new Error("Rollback intencional");
    await expect(prisma.$transaction(async (tx) => {
      const existente = await tx.produto.create({ data: { nome: `${item.nome} (Frasco 50 mL)`, categoriaId: ids.categoria } });
      await expect(adotarProdutoCatalogoTx(tx, item.id, { categoriaId: ids.categoria })).rejects.toMatchObject({
        code: "CONFLITO", campo: "produtoCatalogoId", produtoExistente: { id: existente.id, nome: existente.nome } });
      expect(await tx.produto.findFirst({ where: { produtoCatalogoId: item.id } })).toBeNull();
      expect(await tx.produto.findUniqueOrThrow({ where: { id: existente.id } })).toMatchObject({ produtoCatalogoId: null });
      await expect(resolverProdutoIdTx(tx, { produtoCatalogoId: inativo.id, categoriaId: ids.categoria })).rejects.toMatchObject({ code: "VALIDACAO", campo: "produtoCatalogoId" });
      throw abortar;
    }, { timeout: 20_000 })).rejects.toBe(abortar);
    expect(await prisma.produto.count({ where: { nome: { startsWith: item.nome } } })).toBe(0);
  }, 30_000);

  it("compra que falha depois da adoção não deixa Produto", async () => {
    const item = await criarItem("compra");
    // Unidade que não é de nenhum produto conhecido: o item é adotado com a unidade sugerida (mL) e a conferência
    // de unidade, que vem depois da adoção, recusa a linha. A transação inteira precisa desfazer a adoção.
    const input = operacaoSchema.parse({ tipo: "COMPRA_ESTOQUE", data: hojeFazenda(), descricao: `QA compra ${run}`, parceiroId: ids.parceiro,
      financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" },
      itens: [{ produtoCatalogoId: item.id, categoriaId: ids.categoria, descricao: "Item do catálogo", quantidade: 1, unidade: "frasco", valorTotal: 10 }] });
    await expect(criarOperacao({ ...input, propriedadeId: ids.propriedade, usuarioId: null })).rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.unidade" });
    expect(await prisma.produto.count({ where: { produtoCatalogoId: item.id } })).toBe(0);
  }, 30_000);

  it("separa referências de serviço e de estoque, mantendo o serviço adotado em Meus produtos do consumo direto", async () => {
    const servico = await criarItem("seletor servico", { servico: true });
    const fisico = await criarItem("seletor fisico");
    const buscar = (origem: "catalogo" | "meus", destino: "consumo_direto" | "estoque") =>
      buscarProdutos(buscaProdutosSchema.parse({ q: `QA Catálogo ${run} seletor`, origem, destino }));

    expect(await buscar("catalogo", "consumo_direto")).toMatchObject({ total: 1, itens: [{ id: servico.id }] });
    expect(await buscar("catalogo", "estoque")).toMatchObject({ total: 1, itens: [{ id: fisico.id }] });

    const produtoId = await prisma.$transaction(tx => adotarProdutoCatalogoTx(tx, servico.id, { categoriaId: ids.categoria }));
    expect(await buscar("catalogo", "consumo_direto")).toMatchObject({ total: 0, itens: [] });
    expect(await buscar("meus", "consumo_direto")).toMatchObject({ total: 1, itens: [{ id: produtoId, servico: true }] });
    expect(await buscar("meus", "estoque")).toMatchObject({ total: 0, itens: [] });
  });

  it("adota serviço em consumo direto com centro de custo e cancela o compromisso sem movimentar estoque", async () => {
    const servico = await criarItem("prestacao", { servico: true });
    const fisico = await criarItem("insumo");
    const data = hojeFazenda();
    const entrada = operacaoSchema.parse({
      tipo: "COMPRA_CONSUMO_DIRETO", data, descricao: `QA Serviço financeiro ${run}`, parceiroId: ids.prestador,
      financeiro: { condicao: "A_PRAZO", parcelas: [{ valor: 42, dataVencimento: data }] },
      itens: [{ produtoCatalogoId: servico.id, categoriaId: ids.categoria, descricao: servico.nome,
        quantidade: 1, unidade: "un", valorTotal: 42, estocavel: true }],
    });
    const contexto = { propriedadeId: ids.propriedade, usuarioId: null };

    await expect(criarOperacao({ ...entrada, ...contexto })).rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.centroCustoId" });
    expect(await prisma.produto.count({ where: { produtoCatalogoId: servico.id } })).toBe(0);

    const item = { ...entrada.itens[0], centroCustoId: ids.centro };
    await expect(criarOperacao({ ...entrada, ...contexto, itens: [{ ...item, produtoCatalogoId: fisico.id }] }))
      .rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.produtoCatalogoId" });
    expect(await prisma.produto.count({ where: { produtoCatalogoId: fisico.id } })).toBe(0);

    const operacao = await criarOperacao({ ...entrada, ...contexto, itens: [item] });
    const produto = await prisma.produto.findUniqueOrThrow({ where: { produtoCatalogoId: servico.id } });
    const compromisso = await prisma.compromissoFinanceiro.findFirstOrThrow({ where: { operacaoId: operacao.id } });
    expect(produto).toMatchObject({ servico: true, unidade: "UN", categoriaId: ids.categoria });
    expect(operacao.itens).toMatchObject([{ produtoId: produto.id, centroCustoId: ids.centro, estocavel: false }]);
    expect(compromisso).toMatchObject({ tipo: "PAGAR", status: "PENDENTE" });
    expect(compromisso.valorOriginal.toFixed(2)).toBe("42.00");
    expect(await prisma.movimentoEstoque.count({ where: { produtoId: produto.id } })).toBe(0);

    await expect(estornarOperacao(operacao.id, "Cancelamento de teste", contexto)).resolves.toMatchObject({ status: "CANCELADA" });
    expect(await prisma.compromissoFinanceiro.findUniqueOrThrow({ where: { id: compromisso.id } }))
      .toMatchObject({ status: "CANCELADO" });
    expect(await prisma.itemOperacao.count({ where: { operacaoId: operacao.id, produtoId: produto.id, estocavel: false } })).toBe(1);
    expect(await prisma.movimentoEstoque.count({ where: { produtoId: produto.id } })).toBe(0);
  }, 30_000);

  it("rejeita serviço em compra de estoque e inventário e impede gravação direta de movimento", async () => {
    const servico = await criarItem("estoque bloqueado", { servico: true });
    const data = hojeFazenda();
    const contexto = { propriedadeId: ids.propriedade, usuarioId: null };
    const item = { categoriaId: ids.categoria, descricao: servico.nome, quantidade: 1, unidade: "un", valorTotal: 42 };
    const conferirEntradas = async (referencia: { produtoCatalogoId: string } | { produtoId: string }) => {
      for (const tipo of ["COMPRA_ESTOQUE", "INVENTARIO_INICIAL"] as const) {
        const entrada = operacaoSchema.parse({
          tipo, data, descricao: `QA Entrada física ${run}`, parceiroId: ids.parceiro,
          documentacaoValor: { referencia: "QA_SERVICO", evidencia: "Valor fictício documentado para este ensaio" },
          financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" }, itens: [{ ...item, ...referencia }],
        });
        await expect(criarOperacao({ ...entrada, ...contexto })).rejects.toMatchObject({ code: "VALIDACAO", campo: "itens.0.produtoId" });
      }
    };

    await conferirEntradas({ produtoCatalogoId: servico.id });
    expect(await prisma.produto.count({ where: { produtoCatalogoId: servico.id } })).toBe(0);

    const produtoId = await prisma.$transaction(tx => adotarProdutoCatalogoTx(tx, servico.id, { categoriaId: ids.categoria }));
    await conferirEntradas({ produtoId });
    await expect(prisma.$executeRaw`
      INSERT INTO public."MovimentoEstoque" (id, "produtoId", "propriedadeId", tipo, origem, data, quantidade, "updatedAt")
      VALUES (${randomUUID()}, ${produtoId}, ${ids.propriedade}, 'ENTRADA', 'COMPRA', ${data}::date, 1, now())
    `).rejects.toThrow("Serviço não movimenta estoque físico");
    expect(await prisma.movimentoEstoque.count({ where: { produtoId } })).toBe(0);
  }, 30_000);
});
