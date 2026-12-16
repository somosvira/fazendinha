import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../pecuaria/sanidade/alertas/avaliador.js",()=>({marcarReavaliacaoDestinoTx:vi.fn()}));

const mocks = vi.hoisted(() => ({
  protocoloIatfCount: vi.fn(), referenciaFindUnique: vi.fn(),
  produtoCreate: vi.fn(), produtoFindUnique: vi.fn(), produtoUpdate: vi.fn(), produtoFindMany: vi.fn(),
  parceiroFindMany: vi.fn(), centroCustoFindMany: vi.fn(), auditoria: vi.fn(), transaction: vi.fn(), itemFindFirst: vi.fn(),
  movimentoCount: vi.fn(), movimentosAgrupados: vi.fn(), modoEstoque: vi.fn(), itemOperacaoCount: vi.fn(), operacaoAgricolaCount: vi.fn(),
  itemDietaCount: vi.fn().mockResolvedValue(0), categoriaFindUnique: vi.fn(), categoriaFindFirst: vi.fn(),
}));

vi.mock("../../db.js", () => {
  const tx = {
    $executeRaw: vi.fn().mockResolvedValue(0), $queryRaw: vi.fn().mockResolvedValue([]),
    protocoloIatf: {count:mocks.protocoloIatfCount},
    materialGenetico: { count: vi.fn().mockResolvedValue(0) },
    aplicacaoProduto: { count: vi.fn().mockResolvedValue(0) },
    etapaProtocolo: { count: vi.fn().mockResolvedValue(0) },
    itemFechamentoConsumo: { count: vi.fn().mockResolvedValue(0) },
    produtoCatalogo: { findUnique: mocks.referenciaFindUnique },
    produto: { create: mocks.produtoCreate, findUnique: mocks.produtoFindUnique, update: mocks.produtoUpdate },
    parceiro: { findMany: mocks.parceiroFindMany },
    centroCusto: { findMany: mocks.centroCustoFindMany },
    auditoriaFinanceira: { create: mocks.auditoria },
    movimentoEstoque: { count: mocks.movimentoCount, groupBy: mocks.movimentosAgrupados },
    itemOperacao: { count: mocks.itemOperacaoCount },
    operacaoAgricola: { count: mocks.operacaoAgricolaCount },
    itemDieta: { count: mocks.itemDietaCount },
    categoria: { findUnique: mocks.categoriaFindUnique, findFirst: mocks.categoriaFindFirst },
  };
  mocks.transaction.mockImplementation(async (fn: (db: unknown) => unknown) => fn(tx));
  return { prisma: { produto: { findMany: mocks.produtoFindMany }, itemOperacao: { findFirst: mocks.itemFindFirst }, $transaction: mocks.transaction } };
});

vi.mock("./configuracao.js", async original => ({
  ...await original<typeof import("./configuracao.js")>(), modoEstoque: mocks.modoEstoque,
}));

import { atualizarProduto, criarProduto, obterUltimoPreco, produtoDTO } from "./produtos.js";
import { Prisma } from "@prisma/client";
import { uid } from "../../lib/uid.fixture.js";

const base = { codigoReferencia: "REFERENCIA", apresentacao: "Saco", observacao: null, conservacao: null, fabricanteId: null, classificacaoTecnicaId: null, id: uid(1), nome: "Ração", unidade: "KG", minimoEstoque: null, categoriaId: uid(3), ativo: true, categoria: { id: uid(3), nome: "Alimentação", classificacao: "CUSTEIO", } };
const fornecedor = { id: uid(7), nome: "Cooperativa", ativo: true, tipo: "FORNECEDOR", papeis: [{ papel: "FORNECEDOR" }] };
const centro = { id: uid(4), nome: "Pecuária", ativo: true };

import { patchProdutoSchema, type ProdutoInput } from "./produtos.schemas.js";

const input = (over: Partial<ProdutoInput> = {}): ProdutoInput => ({
  nome: "Ração", unidade: "KG",
  minimoEstoque: null, categoriaId: uid(3), centroCustoIds: [], fornecedorIds: [],
  ...over,
});

describe("cadastro de produtos (estoque)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.protocoloIatfCount.mockResolvedValue(0);
    mocks.categoriaFindFirst.mockResolvedValue({ id: uid(3) });
    mocks.produtoCreate.mockImplementation(async ({ data }) => ({ ...base, ...data, fornecedores: [], centrosCusto: [] }));
    mocks.produtoFindUnique.mockResolvedValue({ ...base, fornecedores: [], centrosCusto: [] });
    mocks.produtoUpdate.mockImplementation(async ({ data }) => ({
      ...base, ...data,
      fornecedores: (data.fornecedores?.create ?? []).map(({ fornecedorId }: { fornecedorId: string }) => ({ fornecedor: { ...fornecedor, id: fornecedorId } })),
      centrosCusto: (data.centrosCusto?.create ?? []).map(({ centroCustoId }: { centroCustoId: string }) => ({ centroCusto: { ...centro, id: centroCustoId } })),
    }));
    mocks.parceiroFindMany.mockResolvedValue([fornecedor]);
    mocks.centroCustoFindMany.mockResolvedValue([centro]);
    mocks.movimentoCount.mockResolvedValue(0);
    mocks.movimentosAgrupados.mockResolvedValue([]);
    mocks.modoEstoque.mockResolvedValue("POR_SITIO");
    mocks.itemOperacaoCount.mockResolvedValue(0);
    mocks.operacaoAgricolaCount.mockResolvedValue(0);
  });

  it.each([undefined, { carenciaLeiteHoras: null, carenciaCarneHoras: 0 }])("serviço recusa criar produto sanitário incompleto mesmo sem o validador HTTP", async (perfilSanitario) => {
    await expect(criarProduto(input({ usoSanitario: true, perfilSanitario }), 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "perfilSanitario.carenciaLeiteHoras" });
    expect(mocks.produtoCreate).not.toHaveBeenCalled();
  });
  it("cadastra embalagem estruturada da fazenda e expõe o fator na unidade de estoque", async () => {
    const resultado = await criarProduto(input({ conteudoEmbalagem: "500", unidadeConteudoEmbalagem: "G", rotuloEmbalagem: "Sachê" }), 9);
    expect(mocks.produtoCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ conteudoEmbalagem: "500", unidadeConteudoEmbalagem: "G", rotuloEmbalagem: "Sachê" }),
    }));
    expect(resultado).toMatchObject({
      conteudoEmbalagem: "0.5", embalagem: { conteudo: "500", unidadeConteudo: "G", rotulo: "Sachê", origem: "fazenda" },
      embalagemPropria: { conteudo: "500", unidadeConteudo: "G", rotulo: "Sachê" },
    });
  });
  it("controla caixas com fator um ou via uma embalagem de caixa estruturada", async () => {
    const caixa = await criarProduto(input({ unidade: "CX", controlePorCaixa: true, minimoEstoque: 2, avisoReposicao: 3 }), 9);
    expect(caixa).toMatchObject({ controlePorCaixa: true, fatorCaixa: "1", minimoEstoque: "2", avisoReposicao: "3" });
    const embalagem = await criarProduto(input({ unidade: "UN", controlePorCaixa: true, conteudoEmbalagem: "100", unidadeConteudoEmbalagem: "UN", rotuloEmbalagem: "Caixa" }), 9);
    expect(embalagem).toMatchObject({ controlePorCaixa: true, fatorCaixa: "100", avisoReposicao: null });
  });
  it("exige embalagem conferida e valida faixa de aviso no cadastro e na edição", async () => {
    await expect(criarProduto(input({ controlePorCaixa: true, apresentacao: "Caixa de 5 KG" }), 9)).rejects.toMatchObject({ campo: "controlePorCaixa" });
    await expect(criarProduto(input({ controlePorCaixa: true, apresentacao: "Saco de 5 KG" }), 9)).rejects.toMatchObject({ campo: "controlePorCaixa" });
    await expect(criarProduto(input({ minimoEstoque: 2, avisoReposicao: 1 }), 9)).rejects.toMatchObject({ campo: "avisoReposicao" });
    mocks.produtoFindUnique.mockResolvedValue({ ...base, avisoReposicao: new Prisma.Decimal(5), fornecedores: [], centrosCusto: [] });
    await expect(atualizarProduto(uid(1), { minimoEstoque: 6 }, 9)).rejects.toMatchObject({ campo: "avisoReposicao" });
    expect(mocks.produtoCreate).not.toHaveBeenCalled();
    expect(mocks.produtoUpdate).not.toHaveBeenCalled();
  });
  it("permite controlar e fracionar uma embalagem estruturada conferida", async () => {
    const resultado = await criarProduto(input({
      unidade: "ML", controlePorCaixa: true, unidadePrincipal: "BASE", permiteFracionamento: true,
      conteudoEmbalagem: "500", unidadeConteudoEmbalagem: "ML", rotuloEmbalagem: "Frasco",
    }), 9);
    expect(resultado).toMatchObject({
      unidade: "ML", controlePorCaixa: true, unidadePrincipal: "BASE", permiteFracionamento: true,
      fatorCaixa: "500", rotuloRetirada: "Frasco", unidadeContagem: null,
    });
  });
  it("conta frascos com unidade de estoque UN e fator um, sem presumir o conteúdo", async () => {
    const resultado = await criarProduto(input({
      unidade: "UN", controlePorCaixa: true, unidadePrincipal: "EMBALAGEM", unidadeContagem: "Frasco",
    }), 9);
    expect(resultado).toMatchObject({
      unidade: "UN", unidadePrincipal: "EMBALAGEM", permiteFracionamento: false,
      fatorCaixa: "1", rotuloRetirada: "Frasco", unidadeContagem: "Frasco", embalagem: null,
    });
  });
  it("não permite conteúdo de uma unidade e meia em uma embalagem contada por peças", async () => {
    await expect(criarProduto(input({
      unidade: "UN", controlePorCaixa: true, conteudoEmbalagem: "1.5", unidadeConteudoEmbalagem: "UN",
    }), 9)).rejects.toMatchObject({ campo: "conteudoEmbalagem" });
    expect(mocks.produtoCreate).not.toHaveBeenCalled();
  });
  it("recusa fracionamento sem conteúdo conferido e denominação de contagem com conteúdo", async () => {
    await expect(criarProduto(input({
      unidade: "UN", controlePorCaixa: true, unidadeContagem: "Frasco", permiteFracionamento: true,
    }), 9)).rejects.toMatchObject({ campo: "permiteFracionamento" });
    await expect(criarProduto(input({
      unidade: "UN", controlePorCaixa: true, unidadeContagem: "Frasco", conteudoEmbalagem: "12", unidadeConteudoEmbalagem: "UN",
    }), 9)).rejects.toMatchObject({ campo: "unidadeContagem" });
    expect(mocks.produtoCreate).not.toHaveBeenCalled();
  });
  it("aceita desativação pelo cliente anterior e desliga o fracionamento", async () => {
    const anterior = {
      ...base, controlePorCaixa: true, unidadePrincipal: "EMBALAGEM", permiteFracionamento: true,
      conteudoEmbalagem: new Prisma.Decimal(5), unidadeConteudoEmbalagem: "KG", rotuloEmbalagem: "Saco",
      fornecedores: [], centrosCusto: [],
    };
    mocks.produtoFindUnique.mockResolvedValue(anterior);
    mocks.produtoUpdate.mockImplementation(async ({ data }) => ({ ...anterior, ...data }));
    const resultado = await atualizarProduto(uid(1), { controlePorCaixa: false }, 9);
    expect(resultado).toMatchObject({
      controlePorCaixa: false, unidadePrincipal: "BASE", permiteFracionamento: false, fatorCaixa: "5",
    });
  });
  it("recusa cadastro estruturado incompleto ou incompatível com a unidade de estoque", async () => {
    await expect(criarProduto(input({ conteudoEmbalagem: "500" }), 9)).rejects.toMatchObject({ campo: "unidadeConteudoEmbalagem" });
    await expect(criarProduto(input({ conteudoEmbalagem: "500", unidadeConteudoEmbalagem: "ML" }), 9)).rejects.toMatchObject({ campo: "unidadeConteudoEmbalagem" });
    expect(mocks.produtoCreate).not.toHaveBeenCalled();
  });
  it.each([
    { anteriorApresentacao: "Frasco 500 mL", patch: { apresentacao: "Frasco 100 mL" }, conteudo: "100", origem: "fazenda" },
    { anteriorApresentacao: "Frasco 500 mL", patch: { apresentacao: null }, conteudo: "250", origem: "catalogo" },
    { anteriorApresentacao: null, patch: { restaurarApresentacao: true }, conteudo: "250", origem: "catalogo" },
  ])("reavalia o fator estruturado após editar ou restaurar a apresentação", async ({ anteriorApresentacao, patch, conteudo, origem }) => {
    const anterior = {
      ...base, unidade: "ML", apresentacao: anteriorApresentacao,
      conteudoEmbalagem: new Prisma.Decimal(500), unidadeConteudoEmbalagem: "ML", rotuloEmbalagem: "Frasco",
      produtoCatalogo: { id: uid(9), nome: "Produto", ativo: true, apresentacao: "Frasco 250 mL", unidadeSugerida: "ML" },
      fornecedores: [], centrosCusto: [],
    };
    mocks.produtoFindUnique.mockResolvedValue(anterior);
    mocks.produtoUpdate.mockImplementation(async ({ data }) => ({ ...anterior, ...data }));
    const dto = await atualizarProduto(uid(1), patchProdutoSchema.parse(patch), 9);
    expect(mocks.produtoUpdate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ conteudoEmbalagem: null, unidadeConteudoEmbalagem: null, rotuloEmbalagem: null }),
    }));
    expect(dto).toMatchObject({ conteudoEmbalagem: conteudo, embalagem: { origem } });
  });
  it.each([null, { id: uid(9), nome: "Produto", ativo: true, apresentacao: "Frasco 250 mL", unidadeSugerida: "ML" }])(
    "preserva a embalagem estruturada ao salvar fornecedor com apresentação nula repetida", async (produtoCatalogo) => {
      const anterior = {
        ...base, unidade: "ML", apresentacao: null,
        conteudoEmbalagem: new Prisma.Decimal(500), unidadeConteudoEmbalagem: "ML", rotuloEmbalagem: "Frasco",
        produtoCatalogo, fornecedores: [], centrosCusto: [],
      };
      mocks.produtoFindUnique.mockResolvedValue(anterior);
      mocks.produtoUpdate.mockImplementation(async ({ data }) => ({ ...anterior, ...data, fornecedores: [] }));
      const dto = await atualizarProduto(uid(1), { apresentacao: null, fornecedorIds: [fornecedor.id] }, 9);
      const { data } = mocks.produtoUpdate.mock.calls[0][0];
      expect(data).toMatchObject({ fornecedores: { create: [{ fornecedorId: fornecedor.id }] } });
      for (const campo of ["conteudoEmbalagem", "unidadeConteudoEmbalagem", "rotuloEmbalagem"]) expect(data).not.toHaveProperty(campo);
      expect(dto).toMatchObject({ conteudoEmbalagem: "500", embalagem: { origem: "fazenda" } });
    },
  );

  it("ativar uso sanitário exige carências explícitas", async () => {
    await expect(atualizarProduto(uid(1), { usoSanitario: true }, 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "perfilSanitario.carenciaLeiteHoras" });
    expect(mocks.produtoUpdate).not.toHaveBeenCalled();
  });

  it("editar outro dado do legado conserva carência desconhecida", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, usoSanitario: true, perfilSanitarioProduto: { carenciaLeiteHoras: null, carenciaCarneHoras: 0 }, fornecedores: [], centrosCusto: [] });
    await atualizarProduto(uid(1), { nome: "Legado revisado", perfilSanitario: { carenciaLeiteHoras: null, carenciaCarneHoras: 0 } }, 9);
    expect(mocks.produtoUpdate.mock.calls[0][0].data.perfilSanitarioProduto.upsert.update.carenciaLeiteHoras).toBeNull();
  });

  it("legado sem perfil pode editar nome sem inventar prazos", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, usoSanitario: true, perfilSanitarioProduto: null, fornecedores: [], centrosCusto: [] });
    await atualizarProduto(uid(1), { nome: "Legado revisado" }, 9);
    expect(mocks.produtoUpdate.mock.calls[0][0].data).not.toHaveProperty("perfilSanitarioProduto");
  });

  it.each(["carenciaLeiteHoras", "carenciaCarneHoras"] as const)("recusa apagar %s conhecida", async (campo) => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, usoSanitario: true, perfilSanitarioProduto: { carenciaLeiteHoras: 0, carenciaCarneHoras: 48 }, fornecedores: [], centrosCusto: [] });
    await expect(atualizarProduto(uid(1), { perfilSanitario: { carenciaLeiteHoras: 0, carenciaCarneHoras: 48, [campo]: null } }, 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: `perfilSanitario.${campo}` });
    expect(mocks.produtoUpdate).not.toHaveBeenCalled();
  });

  it("mudar perfil audita antes/depois sem regravar aplicações", async () => {
    const anterior = { ...base, usoSanitario: true, perfilSanitarioProduto: { carenciaLeiteHoras: null, carenciaCarneHoras: 48 }, fornecedores: [], centrosCusto: [] };
    mocks.produtoFindUnique.mockResolvedValue(anterior);
    mocks.produtoUpdate.mockResolvedValue({ ...anterior, perfilSanitarioProduto: { carenciaLeiteHoras: 0, carenciaCarneHoras: 72 } });
    await atualizarProduto(uid(1), { perfilSanitario: { carenciaLeiteHoras: 0, carenciaCarneHoras: 72 } }, 9);
    expect(mocks.produtoUpdate.mock.calls[0][0].data).toEqual({ perfilSanitarioProduto: { upsert: { create: { carenciaLeiteHoras: 0, carenciaCarneHoras: 72 }, update: { carenciaLeiteHoras: 0, carenciaCarneHoras: 72 } } } });
    expect(mocks.auditoria).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ usuarioId: 9, estadoAnterior: expect.objectContaining({ perfilSanitario: expect.objectContaining({ carenciaLeiteHoras: null }) }), estadoPosterior: expect.objectContaining({ perfilSanitario: expect.objectContaining({ carenciaLeiteHoras: 0, carenciaCarneHoras: 72 }) }) }) }));
  });

  it("preserva uso sanitário referenciado por plano IATF ainda sem aplicações", async () => {
    mocks.protocoloIatfCount.mockResolvedValue(1);
    await expect(atualizarProduto(uid(1),{usoSanitario:false})).rejects.toMatchObject({code:"CONFLITO",campo:"usoSanitario"});
    expect(mocks.produtoUpdate).not.toHaveBeenCalled();
  });
  it("mantém atributos ampliados omitidos na atualização", async () => {
    const dto = await atualizarProduto(uid(1), { nome: "Novo" });
    expect(dto).toMatchObject({ codigoReferencia: "REFERENCIA", apresentacao: "Saco" });
    expect(mocks.produtoUpdate.mock.calls[0][0].data).not.toHaveProperty("codigoReferencia");
  });
  it("cria produto sem exigir fornecedor nem centro de custo", async () => {
    await criarProduto(input(), 9);
    expect(mocks.produtoCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ nome: "Ração", fornecedores: { create: [] }, centrosCusto: { create: [] } }) }));
    expect(mocks.parceiroFindMany).not.toHaveBeenCalled();
    expect(mocks.centroCustoFindMany).not.toHaveBeenCalled();
    expect(mocks.auditoria).toHaveBeenCalled();
  });

  it("substitui o catálogo por vários fornecedores e centros de custo sem alterar movimentos", async () => {
    const segundoFornecedor = { ...fornecedor, id: uid(8), nome: "Agropecuária" };
    const segundoCentro = { ...centro, id: uid(5), nome: "Agronomia" };
    mocks.parceiroFindMany.mockResolvedValue([fornecedor, segundoFornecedor]);
    mocks.centroCustoFindMany.mockResolvedValue([centro, segundoCentro]);
    await atualizarProduto(uid(1), { fornecedorIds: [uid(7), uid(8)], centroCustoIds: [uid(4), uid(5)] }, 9);
    expect(mocks.produtoUpdate).toHaveBeenCalledWith(expect.objectContaining({
      data: {
        fornecedores: { deleteMany: {}, create: [{ fornecedorId: uid(7) }, { fornecedorId: uid(8) }] },
        centrosCusto: { deleteMany: {}, create: [{ centroCustoId: uid(4) }, { centroCustoId: uid(5) }] },
      },
    }));
    expect(mocks.produtoUpdate.mock.calls[0][0].data).not.toHaveProperty("movimentos");
  });

  it("patch parcial sem centroCustoIds preserva os centros existentes", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, fornecedores: [], centrosCusto: [{ centroCustoId: uid(4), centroCusto: centro }] });
    await atualizarProduto(uid(1), { nome: "Ração premium" }, 9);
    const data = mocks.produtoUpdate.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("centrosCusto");
    expect(data).not.toHaveProperty("fornecedores");
  });

  it("rejeita parceiro que não seja fornecedor ativo", async () => {
    mocks.parceiroFindMany.mockResolvedValue([{ ...fornecedor, papeis: [{ papel: "CLIENTE" }] }]);
    await expect(criarProduto(input({ fornecedorIds: [uid(7)] }), 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "fornecedorIds" });
    expect(mocks.produtoCreate).not.toHaveBeenCalled();
  });

  it("rejeita centro de custo inativo", async () => {
    mocks.centroCustoFindMany.mockResolvedValue([{ ...centro, ativo: false }]);
    await expect(criarProduto(input({ centroCustoIds: [uid(4)] }), 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "centroCustoIds" });
    expect(mocks.produtoCreate).not.toHaveBeenCalled();
  });

  it("recusa referência já adotada sem alterar o produto existente", async () => {
    mocks.referenciaFindUnique.mockResolvedValue({ id: uid(50), ativo: true, nome: "Ração", apresentacao: null });
    mocks.produtoFindUnique.mockResolvedValue({ id: uid(51), nome: "Existente" });
    await expect(criarProduto(input({ produtoCatalogoId: uid(50) }), 9)).rejects.toMatchObject({ code: "CONFLITO", campo: "produtoCatalogoId" });
    expect(mocks.produtoCreate).not.toHaveBeenCalled(); expect(mocks.produtoUpdate).not.toHaveBeenCalled();
  });
  it("recusa referência inativa e categoria inativa antes de escrever", async () => {
    mocks.referenciaFindUnique.mockResolvedValue({ id: uid(50), ativo: false });
    await expect(criarProduto(input({ produtoCatalogoId: uid(50) }), 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "produtoCatalogoId" });
    mocks.categoriaFindFirst.mockResolvedValue(null);
    await expect(criarProduto(input(), 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "categoriaId" });
    expect(mocks.produtoCreate).not.toHaveBeenCalled();
  });
  it("exige categoria em todo produto no create", async () => {
    await expect(criarProduto(input({ categoriaId: null as unknown as string }), 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "categoriaId", message: "Produto precisa de uma categoria" });
    expect(mocks.produtoCreate).not.toHaveBeenCalled();
  });

  it("cria com categoria e não grava nenhum atributo de estoque no cadastro", async () => {
    await criarProduto(input(), 9);
    const data = mocks.produtoCreate.mock.calls[0][0].data;
    expect(data).toMatchObject({ categoriaId: uid(3) });
    expect(data).not.toHaveProperty("estocavel");
  });

  it("patch que remove a categoria é rejeitado", async () => {
    await expect(atualizarProduto(uid(1), { categoriaId: null as unknown as string }, 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "categoriaId" });
    expect(mocks.produtoUpdate).not.toHaveBeenCalled();
  });

  it("patch de produto legado sem categoria exige informar a categoria", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, categoriaId: null, categoria: null, fornecedores: [], centrosCusto: [] });
    await expect(atualizarProduto(uid(1), { nome: "Ração premium" }, 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "categoriaId" });
    await atualizarProduto(uid(1), { nome: "Ração premium", categoriaId: uid(3) }, 9);
    expect(mocks.produtoUpdate).toHaveBeenCalledTimes(1);
  });

  it("produto legado sem categoria ainda pode ser ativado/desativado", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, categoriaId: null, categoria: null, fornecedores: [], centrosCusto: [] });
    await atualizarProduto(uid(1), { ativo: false }, 9);
    expect(mocks.produtoUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { ativo: false } }));
  });
  it("impede que saldos opostos de sítios diferentes escondam estoque ao desativar", async () => {
    mocks.movimentosAgrupados.mockResolvedValue([
      { propriedadeId: 1, tipo: "ENTRADA", _sum: { quantidade: new Prisma.Decimal(10) } },
      { propriedadeId: 2, tipo: "SAIDA", _sum: { quantidade: new Prisma.Decimal(10) } },
    ]);
    await expect(atualizarProduto(uid(1), { ativo: false }, 9)).rejects.toMatchObject({ code: "CONFLITO", campo: "ativo" });
    expect(mocks.produtoUpdate).not.toHaveBeenCalled();
  });

  it("no estoque único aceita saldo comum zerado sem apagar movimentos", async () => {
    mocks.modoEstoque.mockResolvedValue("UNICO");
    mocks.movimentosAgrupados.mockResolvedValue([
      { propriedadeId: 1, tipo: "ENTRADA", _sum: { quantidade: new Prisma.Decimal(10) } },
      { propriedadeId: 2, tipo: "SAIDA", _sum: { quantidade: new Prisma.Decimal(10) } },
    ]);
    await expect(atualizarProduto(uid(1), { ativo: false }, 9)).resolves.toMatchObject({ ativo: false });
    expect(mocks.movimentosAgrupados).toHaveBeenCalledWith(expect.objectContaining({
      where: { produtoId: uid(1), estoqueUnico: true, status: { in: ["CONFIRMADO", "REVERTIDO"] } },
    }));
    expect(mocks.produtoUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { ativo: false } }));
  });

  it("permite reativar cadastro preexistente com saldo", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, ativo: false, fornecedores: [], centrosCusto: [] });
    await expect(atualizarProduto(uid(1), { ativo: true }, 9)).resolves.toMatchObject({ ativo: true });
    expect(mocks.movimentosAgrupados).not.toHaveBeenCalled();
  });

});

describe("troca de unidade com movimento/dieta registrados", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.produtoUpdate.mockImplementation(async ({ data }) => ({ ...base, ...data, fornecedores: [], centrosCusto: [] }));
    mocks.movimentoCount.mockResolvedValue(0);
    mocks.itemOperacaoCount.mockResolvedValue(0);
    mocks.operacaoAgricolaCount.mockResolvedValue(0);
  });

  it("produto sem movimento nem histórico pode trocar de unidade", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, unidade: "KG", fornecedores: [], centrosCusto: [] });
    await atualizarProduto(uid(1), { unidade: "SC" }, 9);
    expect(mocks.produtoUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ unidade: "SC" }) }));
  });

  it("protege unidade e situação histórica do predecessor mesmo sem movimentos nem itens financeiros", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, ativo: false, unidade: "UN", fornecedores: [], centrosCusto: [],
      sucessorEmbalagem: { id: uid(20), nome: "Ração em gramas" } });
    await expect(atualizarProduto(uid(1), { unidade: "G" }, 9)).rejects.toMatchObject({ code: "CONFLITO", campo: "unidade" });
    await expect(atualizarProduto(uid(1), { ativo: true }, 9)).rejects.toMatchObject({ code: "CONFLITO", campo: "ativo" });
    expect(mocks.movimentoCount).not.toHaveBeenCalled();
    expect(mocks.produtoUpdate).not.toHaveBeenCalled();

    await atualizarProduto(uid(1), { nome: "Ração anterior", unidade: "UN" }, 9);
    expect(mocks.produtoUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ nome: "Ração anterior", unidade: "UN" }) }));
  });

  it("produto com movimento de estoque não pode trocar de unidade", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, unidade: "KG", fornecedores: [], centrosCusto: [] });
    mocks.movimentoCount.mockResolvedValue(3);
    await expect(atualizarProduto(uid(1), { unidade: "SC" }, 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "unidade" });
    expect(mocks.produtoUpdate).not.toHaveBeenCalled();
  });

  it("produto com item de operação (compra/venda) não pode trocar de unidade", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, unidade: "KG", fornecedores: [], centrosCusto: [] });
    mocks.itemOperacaoCount.mockResolvedValue(1);
    await expect(atualizarProduto(uid(1), { unidade: "SC" }, 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "unidade" });
    expect(mocks.produtoUpdate).not.toHaveBeenCalled();
  });


  it("produto sem nenhum histórico continua livre para trocar de unidade", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, unidade: "KG", fornecedores: [], centrosCusto: [] });
    await atualizarProduto(uid(1), { unidade: "SC" }, 9);
    expect(mocks.produtoUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ unidade: "SC" }) }));
  });

  it("produto com movimento mas SEM trocar a unidade continua passando", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, unidade: "KG", fornecedores: [], centrosCusto: [] });
    mocks.movimentoCount.mockResolvedValue(3);
    await atualizarProduto(uid(1), { nome: "Ração premium" }, 9);
    expect(mocks.produtoUpdate).toHaveBeenCalled();
    expect(mocks.movimentoCount).not.toHaveBeenCalled();
  });

  it("mesma unidade enviada explicitamente não dispara a checagem", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, unidade: "KG", fornecedores: [], centrosCusto: [] });
    mocks.movimentoCount.mockResolvedValue(3);
    await atualizarProduto(uid(1), { unidade: "KG" }, 9);
    expect(mocks.produtoUpdate).toHaveBeenCalled();
    expect(mocks.movimentoCount).not.toHaveBeenCalled();
  });
});

describe("obterUltimoPreco", () => {
  it("normaliza preço da embalagem para a unidade de estoque pelo snapshot da compra", async () => {
    mocks.itemFindFirst.mockResolvedValue({
      valorUnitario: new Prisma.Decimal(100), valorTotal: new Prisma.Decimal(100),
      embalagemSnapshot: { versao: 1, quantidadeEstoque: "100", conteudo: "100", unidadeEstoque: "ML" },
      operacao: { data: new Date("2026-11-17"), parceiro: null },
    });
    expect(await obterUltimoPreco(uid(12))).toEqual({
      valorUnitario: "1", valorUnitarioEmbalagem: "100", embalagemConferida: { conteudoEstoque: "100", unidadeEstoque: "ML" },
      data: "2026-11-17", parceiro: null,
    });
  });
  const item = (valor: string, parceiro: { id: string; nome: string } | null) => ({ valorUnitario: new Prisma.Decimal(valor), operacao: { data: new Date("2026-09-01T00:00:00Z"), parceiro } });
  beforeEach(() => vi.clearAllMocks());

  it("prefere a última compra confirmada do fornecedor informado", async () => {
    mocks.itemFindFirst.mockResolvedValueOnce(item("7.5", { id: uid(4), nome: "Cooperativa" }));
    expect(await obterUltimoPreco(uid(12), { parceiroId: uid(4), propriedadeId: 3 })).toEqual({ valorUnitario: "7.5", data: "2026-09-01", parceiro: { id: uid(4), nome: "Cooperativa" } });
    expect(mocks.itemFindFirst).toHaveBeenCalledTimes(1);
    expect(mocks.itemFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { produtoId: uid(12), operacao: { tipo: { in: ["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO"] }, status: "CONFIRMADA", propriedadeId: 3, parceiroId: uid(4) } },
      orderBy: [{ operacao: { data: "desc" } }, { operacao: { numero: "desc" } }],
    }));
  });

  it("sem compra do fornecedor, cai na última compra de qualquer fornecedor", async () => {
    mocks.itemFindFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(item("6", { id: uid(9), nome: "Agro Sul" }));
    expect(await obterUltimoPreco(uid(12), { parceiroId: uid(4) })).toEqual({ valorUnitario: "6", data: "2026-09-01", parceiro: { id: uid(9), nome: "Agro Sul" } });
    expect(mocks.itemFindFirst.mock.calls[1][0].where.operacao).not.toHaveProperty("parceiroId");
  });

  it("sem histórico devolve null", async () => {
    mocks.itemFindFirst.mockResolvedValue(null);
    expect(await obterUltimoPreco(uid(12))).toBeNull();
    expect(mocks.itemFindFirst).toHaveBeenCalledTimes(1);
  });
});

describe("produto adotado do catálogo (herança)", () => {
  const fabricanteCatalogo = { id: uid(20), nome: "Zoetis", ativo: true };
  const classificacaoCatalogo = { id: uid(21), nome: "Endectocidas", ativo: true };
  const produtoCatalogo = {
    id: uid(30), nome: "Ivomec", apresentacao: "Frasco 50 mL", ativo: true,
    fabricanteId: fabricanteCatalogo.id, fabricante: fabricanteCatalogo,
    classificacaoTecnicaId: classificacaoCatalogo.id, classificacaoTecnica: classificacaoCatalogo,
    principiosAtivos: [{ ordem: 1, principioAtivo: { id: uid(40), nome: "Ivermectina" } }, { ordem: 2, principioAtivo: { id: uid(41), nome: "Abamectina" } }],
  };
  const adotado = { ...base, nome: "Ivomec (Frasco 50 mL)", apresentacao: null, fabricante: null, classificacaoTecnica: null,
    produtoCatalogoId: produtoCatalogo.id, produtoCatalogo, nomeAlterado: false, fornecedores: [], centrosCusto: [] };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.protocoloIatfCount.mockResolvedValue(0);
    mocks.categoriaFindFirst.mockResolvedValue({ id: uid(3) });
    mocks.produtoFindUnique.mockResolvedValue(adotado);
    mocks.produtoUpdate.mockImplementation(async ({ data }) => ({ ...adotado, ...data, fornecedores: [], centrosCusto: [] }));
  });

  it("DTO devolve valores efetivos, origem de cada campo e princípios ativos do catálogo", () => {
    const dto = produtoDTO(adotado as never);
    expect(dto).toMatchObject({
      apresentacao: "Frasco 50 mL", fabricanteId: uid(20), fabricante: fabricanteCatalogo, classificacaoTecnicaId: uid(21), classificacaoTecnica: classificacaoCatalogo,
      produtoCatalogoId: uid(30), nomeAlterado: false, catalogo: { id: uid(30), nomeCompleto: "Ivomec (Frasco 50 mL)", ativo: true },
      origemCampos: { nome: "catalogo", apresentacao: "catalogo", fabricante: "catalogo", classificacaoTecnica: "catalogo" },
      principiosAtivos: [{ id: uid(40), nome: "Ivermectina", ordem: 1 }, { id: uid(41), nome: "Abamectina", ordem: 2 }],
    });
  });

  it("DTO de valor alterado pela fazenda prevalece sobre o catálogo", () => {
    const fabricanteFazenda = { id: uid(22), nome: "Ourofino", ativo: true };
    const dto = produtoDTO({ ...adotado, apresentacao: "Caixa", fabricanteId: fabricanteFazenda.id, fabricante: fabricanteFazenda, nomeAlterado: true } as never);
    expect(dto).toMatchObject({ apresentacao: "Caixa", fabricante: fabricanteFazenda, classificacaoTecnica: classificacaoCatalogo });
    expect(dto.origemCampos).toEqual({ nome: "fazenda", apresentacao: "fazenda", fabricante: "fazenda", classificacaoTecnica: "catalogo" });
  });

  it("DTO de produto manual não herda nem tem princípios ativos", () => {
    const dto = produtoDTO({ ...base, fornecedores: [], centrosCusto: [] } as never);
    expect(dto).toMatchObject({ apresentacao: "Saco", produtoCatalogoId: null, catalogo: null, principiosAtivos: [] });
    expect(dto.origemCampos).toEqual({ nome: "fazenda", apresentacao: "fazenda", fabricante: "fazenda", classificacaoTecnica: "fazenda" });
  });

  it("renomear produto adotado marca nomeAlterado", async () => {
    await atualizarProduto(uid(1), { nome: "Ivomec da fazenda" }, 9);
    expect(mocks.produtoUpdate.mock.calls[0][0].data).toMatchObject({ nome: "Ivomec da fazenda", nomeAlterado: true });
  });

  it("restaurarNome volta ao nome completo do catálogo e não grava a flag como coluna", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...adotado, nome: "Outro nome", nomeAlterado: true });
    await atualizarProduto(uid(1), { restaurarNome: true }, 9);
    const data = mocks.produtoUpdate.mock.calls[0][0].data;
    expect(data).toMatchObject({ nome: "Ivomec (Frasco 50 mL)", nomeAlterado: false });
    expect(data).not.toHaveProperty("restaurarNome");
  });

  it("null nos herdáveis restaura a herança", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...adotado, apresentacao: "Caixa", fabricanteId: uid(22), fabricante: { id: uid(22), nome: "Ourofino", ativo: true } });
    const dto = await atualizarProduto(uid(1), { apresentacao: null, fabricanteId: null, classificacaoTecnicaId: null }, 9);
    expect(mocks.produtoUpdate.mock.calls[0][0].data).toMatchObject({ apresentacao: null, fabricanteId: null, classificacaoTecnicaId: null });
    expect(dto).toMatchObject({ apresentacao: "Frasco 50 mL", fabricanteId: uid(20), origemCampos: { apresentacao: "catalogo", fabricante: "catalogo" } });
  });

  it("restaurar nome junto com novo nome, ou em produto manual, é recusado", async () => {
    await expect(atualizarProduto(uid(1), { restaurarNome: true, nome: "Outro" }, 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "restaurarNome" });
    mocks.produtoFindUnique.mockResolvedValue({ ...base, fornecedores: [], centrosCusto: [] });
    await expect(atualizarProduto(uid(1), { restaurarNome: true }, 9)).rejects.toMatchObject({ code: "VALIDACAO", campo: "restaurarNome" });
    expect(mocks.produtoUpdate).not.toHaveBeenCalled();
  });

  it("restaurar nome com colisão vira 409 (CONFLITO)", async () => {
    mocks.produtoUpdate.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("único", { code: "P2002", clientVersion: "x", meta: { target: ["nome"] } }));
    await expect(atualizarProduto(uid(1), { restaurarNome: true }, 9)).rejects.toMatchObject({ code: "CONFLITO", campo: "nome" });
  });

  it("produto manual renomeado segue como hoje, sem nomeAlterado", async () => {
    mocks.produtoFindUnique.mockResolvedValue({ ...base, fornecedores: [], centrosCusto: [] });
    await atualizarProduto(uid(1), { nome: "Ração nova" }, 9);
    expect(mocks.produtoUpdate.mock.calls[0][0].data).not.toHaveProperty("nomeAlterado");
  });
});
