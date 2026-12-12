import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../lib/uid.fixture.js";
import { baixaManualSchema } from "./baixas.schemas.js";

const mocks = vi.hoisted(() => ({ transacao: vi.fn(), modo: vi.fn(), estornarMovimento: vi.fn() }));
vi.mock("./transacao.js", () => ({ transacaoEstoque: mocks.transacao }));
vi.mock("./configuracao.js", async original => ({ ...await original<typeof import("./configuracao.js")>(), modoEstoque: mocks.modo }));
vi.mock("./estoque.js", async original => ({ ...await original<typeof import("./estoque.js")>(), estornarMovimentoTx: mocks.estornarMovimento }));
import { estornarBaixaManual, registrarBaixaManual } from "./baixas.js";

const produto = { id: uid(1), ativo: true, rastrearPartidas: false, unidade: "ML", servico: false, apresentacao: "Frasco 500 ml" };
const propriedadeId = 2;
const autor = { id: 7, nome: "Operador" };
const centro = { id: uid(3), nome: "Produção" };
const dados = baixaManualSchema.parse({
  produtoId: produto.id, chave: uid(5), modo: "POR_SITIO", origemId: propriedadeId, tipo: "CONSUMO_INTERNO",
  data: "2026-01-08", quantidade: "1", unidadeInformada: "BASE", centroCustoId: centro.id, justificativa: "Justificativa detalhada",
});

const transacao = () => ({
  $executeRaw: vi.fn().mockResolvedValue(0),
  baixaManualEstoque: { findUnique: vi.fn().mockResolvedValue(null) },
  propriedade: { findFirst: vi.fn().mockResolvedValue({ id: propriedadeId }) },
  produto: { findFirst: vi.fn().mockResolvedValue(produto) },
  centroCusto: { findFirst: vi.fn().mockResolvedValue(centro) },
  movimentoEstoque: { groupBy: vi.fn().mockResolvedValue([{ tipo: "ENTRADA", _sum: { quantidade: new Prisma.Decimal(1000) } }]), create: vi.fn(), findFirst: vi.fn() },
  periodoFinanceiro: { findUnique: vi.fn().mockResolvedValue({ status: "FECHADO" }) },
});
let tx: ReturnType<typeof transacao>;
beforeEach(() => {
  vi.resetAllMocks();
  tx = transacao();
  mocks.transacao.mockImplementation((fn: (client: typeof tx) => unknown) => fn(tx));
  mocks.modo.mockResolvedValue("POR_SITIO");
});

describe("registrarBaixaManual", () => {
  it("impede consumo manual de produto controlado por caixa", async () => {
    tx.produto.findFirst.mockResolvedValueOnce({ ...produto, controlePorCaixa: true });
    await expect(registrarBaixaManual(dados, autor)).rejects.toMatchObject({ code: "VALIDACAO", campo: "produtoId" });
    expect(tx.movimentoEstoque.create).not.toHaveBeenCalled();
  });

  it("consulta o período do sítio e da data do fato e recusa mês fechado antes de criar movimento", async () => {
    await expect(registrarBaixaManual(dados, autor)).rejects.toMatchObject({ code: "PERIODO_FECHADO" });
    expect(tx.periodoFinanceiro.findUnique).toHaveBeenCalledWith({ where: { propriedadeId_ano_mes: { propriedadeId, mes: 1, ano: 2026 } } });
    expect(tx.movimentoEstoque.create).not.toHaveBeenCalled();
  });

  it("rejeita sítio inativo e mudança concorrente de modo sem usar saldo de outro sítio", async () => {
    tx.propriedade.findFirst.mockResolvedValueOnce(null);
    await expect(registrarBaixaManual(dados, autor)).rejects.toMatchObject({ campo: "origemId", code: "VALIDACAO" });
    expect(tx.propriedade.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: propriedadeId, ativo: true } }));
    mocks.modo.mockResolvedValueOnce("UNICO");
    await expect(registrarBaixaManual(dados, autor)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(tx.movimentoEstoque.groupBy).not.toHaveBeenCalled();
  });

  it("rejeita centro de custo inativo e embalagem divergente antes de alterar o estoque", async () => {
    tx.centroCusto.findFirst.mockResolvedValueOnce(null);
    await expect(registrarBaixaManual(dados, autor)).rejects.toMatchObject({ campo: "centroCustoId" });
    await expect(registrarBaixaManual({
      ...dados, unidadeInformada: "EMBALAGEM", embalagemConferida: { conteudoEstoque: "100", unidadeEstoque: "ML" },
    }, autor)).rejects.toMatchObject({ code: "CONFLITO", campo: "embalagemConferida" });
    expect(tx.movimentoEstoque.create).not.toHaveBeenCalled();
  });
});

describe("estornarBaixaManual", () => {
  const movimentoId = uid(6);
  const inversoId = uid(8);
  const motivo = "Retirada registrada em duplicidade";

  it("só encaminha retiradas e baixas do escopo ao estorno", async () => {
    tx.movimentoEstoque.findFirst.mockResolvedValueOnce({ origem: "RETIRADA_CAIXA", propriedadeId, revertidoPor: null });
    mocks.estornarMovimento.mockResolvedValueOnce({ inverso: { id: inversoId } });
    await expect(estornarBaixaManual(movimentoId, motivo, propriedadeId, autor.id)).resolves.toEqual({ id: inversoId });
    expect(tx.movimentoEstoque.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: movimentoId, AND: [
        { OR: [{ baixaManual: { isNot: null } }, { retiradaCaixa: { isNot: null } }] },
        { OR: [{ estoqueUnico: true }, { estoqueUnico: false, propriedadeId }] },
      ] },
    }));
    expect(mocks.estornarMovimento).toHaveBeenCalledWith(tx, movimentoId, expect.objectContaining({
      estornoDeRetirada: true, propriedadeId, usuarioId: autor.id, observacao: motivo,
    }));
    tx.movimentoEstoque.findFirst.mockResolvedValueOnce(null);
    await expect(estornarBaixaManual(movimentoId, motivo, 9, autor.id)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
    expect(mocks.estornarMovimento).toHaveBeenCalledTimes(1);
  });

  it("reapresenta o mesmo estorno e recusa repetir com outro motivo ou autor", async () => {
    tx.movimentoEstoque.findFirst.mockResolvedValue({
      origem: "RETIRADA_CAIXA", propriedadeId, revertidoPor: { id: inversoId, criadoPorId: autor.id, observacao: motivo },
    });
    await expect(estornarBaixaManual(movimentoId, motivo, propriedadeId, autor.id)).resolves.toEqual({ id: inversoId });
    await expect(estornarBaixaManual(movimentoId, "Outra justificativa", propriedadeId, autor.id)).rejects.toMatchObject({ code: "CONFLITO" });
    await expect(estornarBaixaManual(movimentoId, motivo, propriedadeId, 9)).rejects.toMatchObject({ code: "CONFLITO" });
    expect(mocks.estornarMovimento).not.toHaveBeenCalled();
  });
});
