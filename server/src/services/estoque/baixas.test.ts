import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../lib/uid.fixture.js";
import { baixaManualSchema } from "./baixas.schemas.js";

const mocks = vi.hoisted(() => ({ transacao: vi.fn(), modo: vi.fn() }));
vi.mock("./transacao.js", () => ({ transacaoEstoque: mocks.transacao }));
vi.mock("./configuracao.js", async original => ({ ...await original<typeof import("./configuracao.js")>(), modoEstoque: mocks.modo }));
import { registrarBaixaManual } from "./baixas.js";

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
  movimentoEstoque: { groupBy: vi.fn().mockResolvedValue([{ tipo: "ENTRADA", _sum: { quantidade: new Prisma.Decimal(1000) } }]), create: vi.fn() },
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
