import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../lib/uid.fixture.js";

const mocks = vi.hoisted(() => ({
  avisos: new Map(),
  produto: vi.fn(),
  produtoExistente: vi.fn(),
  produtoAdotado: vi.fn(),
  produtoCatalogo: vi.fn(),
  adotarProduto: vi.fn(),
  operacao: vi.fn(),
  movimento: vi.fn(),
  lote: vi.fn(),
  valorEntrada: vi.fn(),
  item: vi.fn(),
  comprovante: vi.fn(),
  compromisso: vi.fn(),
  transacao: vi.fn(),
  rascunho: vi.fn(),
  excluirRascunho: vi.fn(),
}));

vi.mock("../estoque/valorizacao.js", () => ({
  travarValorizacaoTx: vi.fn(),
  registrarEntradaValorizadaTx: mocks.valorEntrada,
}));
vi.mock("../../db.js", () => {
  const rascunhoOperacao = { findUnique: mocks.rascunho, deleteMany: mocks.excluirRascunho };
  const tx = {
    $executeRaw: vi.fn(),
    $queryRaw: mocks.adotarProduto,
    periodoFinanceiro: { findUnique: vi.fn().mockResolvedValue(null) },
    parceiro: { findFirst: vi.fn().mockResolvedValue({ tipo: "FORNECEDOR", papeis: [{ papel: "FORNECEDOR" }] }) },
    propriedade: { findUnique: vi.fn().mockResolvedValue({ modoFinanceiro: "GASTOS" }) },
    categoria: { findFirst: vi.fn(async ({ where }) => ({ id: where.id, nome: "Categoria de teste" })) },
    produto: { findMany: mocks.produto, findUnique: mocks.produtoExistente, findUniqueOrThrow: mocks.produtoAdotado },
    produtoCatalogo: { findUnique: mocks.produtoCatalogo },
    partidaProduto: { findFirst: mocks.lote },
    operacao: {
      create: mocks.operacao,
      findUniqueOrThrow: vi.fn(async () => ({ id: "op" })),
    },
    itemOperacao: { update: mocks.item },
    movimentoEstoque: { create: mocks.movimento },
    auditoriaFinanceira: {
      findFirst: vi.fn(async ({ where }) => mocks.avisos.get(where.acao) ?? null),
      create: vi.fn(async ({ data }) => { mocks.avisos.set(data.acao, data); }),
    },
    compromissoFinanceiro: { create: mocks.compromisso },
    transacaoFinanceira: { create: mocks.transacao },
    documentoFinanceiro: { updateMany: mocks.comprovante },
    rascunhoOperacao,
  };
  return { prisma: { $transaction: (fn: (banco: typeof tx) => unknown) => fn(tx), rascunhoOperacao } };
});

import { criarOperacao } from "./operacoes.js";
import { confirmarRascunho } from "./rascunhos.js";
import { operacaoSchema } from "./schemas.js";

const D = (valor: string | number) => new Prisma.Decimal(valor);
const produtoId = uid(2);
const lotes = [uid(3), uid(4)];
const chave = uid(5);
const produto = {
  id: produtoId, unidade: "ML", apresentacao: "Frasco 500 mL", produtoCatalogo: null, centrosCusto: [], rastrearPartidas: false,
};
const item = {
  estocavel: true, produtoId, descricao: "Produto da fazenda", quantidade: 5, unidade: "embalagem", valorTotal: 100,
  embalagemConferida: { conteudoEstoque: "500", unidadeEstoque: "ML" },
};
const compra = {
  tipo: "COMPRA_ESTOQUE", data: "2026-12-08", descricao: "Entrada de produto da fazenda", chave, parceiroId: uid(7),
  financeiro: { condicao: "A_PRAZO", parcelas: [{ valor: 100, dataVencimento: "2026-12-09" }] }, itens: [item],
};
const dados = (entrada: unknown) => ({ ...operacaoSchema.parse(entrada), propriedadeId: 1, usuarioId: 10 });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.avisos.clear();
  mocks.produto.mockResolvedValue([produto]);
  mocks.produtoExistente.mockResolvedValue(null);
  mocks.operacao.mockImplementation(async ({ data }) => ({ id: "op", itens: data.itens.create.map((i: object) => ({ ...i, id: "item" })) }));
  mocks.lote.mockImplementation(async ({ where }) => ({ id: where.id, produtoId, codigo: where.id, nome: "Lote", validade: null }));
  mocks.movimento.mockImplementation(async ({ data }) => ({ ...data, id: "movimento" }));
  mocks.excluirRascunho.mockResolvedValue({ count: 1 });
});

describe("entradas com quantidade em embalagens", () => {
  it("conserva preço e total da compra, lança frascos em mL e valoriza os lotes", async () => {
    mocks.produto.mockResolvedValue([{ ...produto, rastrearPartidas: true }]);
    await criarOperacao(dados({ ...compra, itens: [{ ...item, partidas: lotes.map((partidaId, i) => ({ partidaId, quantidade: i + 2 })) }] }));
    expect(mocks.operacao.mock.calls[0][0].data).toMatchObject({
      valorTotal: D(100),
      itens: { create: [{
        quantidade: D(5), unidade: "embalagem", valorUnitario: D(20), valorTotal: D(100),
        embalagemSnapshot: { versao: 1, conteudo: "500", unidadeEstoque: "ML", quantidadeEstoque: "2500", rotulo: "Frasco", origem: "fazenda" },
      }] },
    });
    expect(mocks.movimento.mock.calls[0][0].data).toMatchObject({
      origem: "COMPRA", quantidade: D(2500), custoUnitario: D("0.04"), valorTotal: D(100),
      alocacaoPartidaEstoques: { create: [{ partidaId: lotes[0], quantidade: D(1000) }, { partidaId: lotes[1], quantidade: D(1500) }] },
    });
    expect(mocks.item.mock.calls[0][0].data.partidasSnapshot).toMatchObject([
      { partidaId: lotes[0], quantidade: "2", quantidadeEstoque: "1000" },
      { partidaId: lotes[1], quantidade: "3", quantidadeEstoque: "1500" },
    ]);
    expect(mocks.valorEntrada).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ quantidade: D(2500) }),
      [expect.objectContaining({ partidaId: lotes[0], quantidade: D(1000) }), expect.objectContaining({ partidaId: lotes[1], quantidade: D(1500) })]);
    expect(mocks.compromisso).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ valorOriginal: D(100) }) }));
  });

  it("confirma um inventário em gramas pelo rascunho e conserva o valor zerado documentado", async () => {
    const inventario = {
      ...compra, tipo: "INVENTARIO_INICIAL", parceiroId: undefined, financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" },
      documentacaoValor: { referencia: "Inventário físico", evidencia: "Entrada inicial de cinco sachês doados." },
      itens: [{ ...item, valorTotal: 0, embalagemConferida: { conteudoEstoque: "500", unidadeEstoque: "G" } }],
    };
    mocks.rascunho.mockResolvedValueOnce({ id: uid(8), versao: 2, dados: { operacao: inventario } }).mockResolvedValue(null);
    mocks.produto.mockResolvedValue([{ ...produto, unidade: "G", apresentacao: "Sachê 500 g" }]);
    const opcoes = { previa: { envolveAnimais: false, animais: 0 } };
    await expect(confirmarRascunho(1, 10, 2, chave, opcoes)).resolves.toEqual({ id: "op" });
    await expect(confirmarRascunho(1, 10, 2, chave, opcoes)).resolves.toEqual({ id: "op" });
    expect(mocks.movimento).toHaveBeenCalledTimes(1);
    expect(mocks.movimento.mock.calls[0][0].data).toMatchObject({
      origem: "INVENTARIO_INICIAL", quantidade: D(2500), custoUnitario: D(0), valorTotal: D(0),
      evidenciaValor: { referencia: "Inventário físico", valorTotal: "0.00" },
    });
    expect(mocks.compromisso).not.toHaveBeenCalled();
    expect(mocks.transacao).not.toHaveBeenCalled();
  });

  it("recupera a compra da chave mesmo após alteração na apresentação, sem entrada duplicada", async () => {
    const entrada = dados(compra);
    await criarOperacao(entrada);
    mocks.produto.mockResolvedValue([{ ...produto, apresentacao: "Frasco 200 mL" }]);
    await expect(criarOperacao(entrada)).resolves.toEqual({ id: "op" });
    expect(mocks.movimento).toHaveBeenCalledTimes(1);
    expect(mocks.produto).toHaveBeenCalledTimes(1);
    await expect(criarOperacao(dados({ ...compra, itens: [{ ...item, quantidade: 6 }] }))).rejects.toMatchObject({ code: "CONFLITO" });
  });

  it("preserva o envio anterior de compra por embalagem com catálogo estruturado", async () => {
    const { embalagemConferida: _, ...itemLegado } = item;
    mocks.produto.mockResolvedValue([{
      ...produto, apresentacao: null, produtoCatalogo: { unidadeSugerida: "ML", conteudoEmbalagem: D(500) },
    }]);
    await criarOperacao(dados({ ...compra, itens: [itemLegado] }));
    expect(mocks.movimento.mock.calls[0][0].data.quantidade).toEqual(D(2500));
    expect(mocks.operacao.mock.calls[0][0].data.itens.create[0].embalagemSnapshot.origem).toBe("catalogo");
  });

  it("adota referência nova sugerida em UN na unidade física da embalagem comprovada", async () => {
    const produtoCatalogoId = uid(44);
    const referencia = { id: produtoCatalogoId, nome: "Produto comercial", ativo: true, unidadeSugerida: "UN", apresentacao: "Frasco de 500 mL" };
    mocks.produtoCatalogo.mockResolvedValue(referencia);
    const adotado = { ...produto, apresentacao: null, fornecedores: [], produtoCatalogo: referencia };
    mocks.adotarProduto.mockResolvedValue([{ id: produtoId }]);
    mocks.produto.mockResolvedValue([adotado]);
    mocks.produtoAdotado.mockResolvedValue(adotado);
    const { produtoId: _, ...itemCatalogo } = item;
    await criarOperacao(dados({ ...compra, itens: [{ ...itemCatalogo, produtoCatalogoId, categoriaId: uid(1) }] }));
    expect(mocks.adotarProduto.mock.calls[0][3]).toBe("ML");
    expect(mocks.movimento.mock.calls[0][0].data).toMatchObject({ produtoId, quantidade: D(2500) });
  });

  it("conserva UN quando outro fluxo já adotou a referência", async () => {
    mocks.produtoExistente.mockResolvedValue({ id: produtoId });
    mocks.produto.mockResolvedValue([{ ...produto, unidade: "UN" }]);
    const { produtoId: _, ...itemCatalogo } = item;
    await expect(criarOperacao(dados({ ...compra, itens: [{ ...itemCatalogo, produtoCatalogoId: uid(44) }] })))
      .rejects.toMatchObject({ code: "CONFLITO", campo: "itens.0.unidade" });
    expect(mocks.adotarProduto).not.toHaveBeenCalled();
    expect(mocks.movimento).not.toHaveBeenCalled();
  });

  it.each([
    { item: { ...item, quantidade: 2.5 }, campo: "itens.0.quantidade" },
    { item: { ...item, partidas: [{ partidaId: lotes[0], quantidade: 0.5 }] }, campo: "itens.0.partidas.0.quantidade" },
    { item: { ...item, quantidade: 2_000_000 }, campo: "itens.0.quantidade" },
    { item: { ...item, embalagemConferida: { ...item.embalagemConferida, conteudoEstoque: "200" } }, campo: "itens.0.unidade" },
  ])("recusa quantidade ou conferência inválida em $campo antes de criar a compra", async (caso) => {
    await expect(criarOperacao(dados({ ...compra, itens: [caso.item] }))).rejects.toMatchObject({ campo: caso.campo });
    expect(mocks.operacao).not.toHaveBeenCalled();
    expect(mocks.movimento).not.toHaveBeenCalled();
  });
});
