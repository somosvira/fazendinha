import { beforeEach, describe, expect, it, vi } from "vitest";
import { uid } from "../../lib/uid.fixture.js";

const mocks = vi.hoisted(() => ({
  transacao: vi.fn(),
  consultarItens: vi.fn(),
  criarOperacao: vi.fn(),
}));
vi.mock("../../db.js", () => ({ prisma: { $transaction: mocks.transacao } }));

import { pagarFolha, previaPagamentoFolha } from "./folha-pagamento.js";
import { dinheiro } from "./regras.js";

const folha = { id: uid(1), propriedadeId: 3, competencia: new Date("2024-10-01") };
const itemId = uid(2);
const compromissoId = uid(3);
const nome = "Pessoa de teste";

function vinculo(admissao: string, saida: string | null) {
  mocks.consultarItens.mockResolvedValue([{
    id: itemId,
    vinculoId: uid(4),
    nome,
    vinculo: { admissao: new Date(admissao), saida: saida ? new Date(saida) : null },
    compromisso: { id: compromissoId, status: "PENDENTE", valorOriginal: dinheiro(100), liquidacoes: [] },
  }]);
}

beforeEach(() => {
  vi.clearAllMocks();
  const tx = {
    folhaSalarial: { findFirst: vi.fn().mockResolvedValue(folha) },
    itemFolhaSalarial: { findMany: mocks.consultarItens },
    auditoriaFinanceira: { findFirst: vi.fn().mockResolvedValue(null) },
    operacao: { create: mocks.criarOperacao },
    $queryRaw: vi.fn().mockResolvedValue([{ id: compromissoId }]),
    $executeRaw: vi.fn(),
  };
  mocks.transacao.mockImplementation((callback: (tx: unknown) => unknown) => callback(tx));
});

describe("vigência dos itens na folha", () => {
  it.each([
    { admissao: "2024-01-01", saida: "2024-09-30" },
    { admissao: "2024-11-01", saida: null },
  ])("recusa a prévia sem vínculo vigente no mês ($admissao, $saida)", async ({ admissao, saida }) => {
    vinculo(admissao, saida);
    await expect(previaPagamentoFolha(folha.propriedadeId, folha.id, { itens: [] })).rejects.toMatchObject({
      code: "CONFLITO",
      message: expect.stringContaining("Corrija as datas na ficha da pessoa ou retire o item da folha."),
    });
  });

  it.each([
    { admissao: "2024-01-01", saida: "2024-10-01" },
    { admissao: "2024-10-31", saida: null },
  ])("permite a prévia quando o vínculo alcança a competência ($admissao, $saida)", async ({ admissao, saida }) => {
    vinculo(admissao, saida);
    await expect(previaPagamentoFolha(folha.propriedadeId, folha.id, { itens: [{ itemId }] })).resolves.toMatchObject({
      total: "100.00", itens: [{ itemId, valor: "100.00" }],
    });
  });

  it.each([true, false])("confere novamente a vigência antes da baixa, com folhaInteira=%s", async folhaInteira => {
    vinculo("2024-01-01", "2024-09-30");
    const item = { itemId, valor: 100 };
    await expect(pagarFolha({ propriedadeId: folha.propriedadeId, usuarioId: 7 }, folha.id, {
      chave: uid(5), folhaInteira, itens: [{ ...item, saldoEsperado: 100 }],
      debitos: [{ data: "2024-11-01", contaId: uid(6), formaPagamento: "PIX", alocacoes: [item] }],
    })).rejects.toMatchObject({
      code: "CONFLITO", message: expect.stringContaining(`O vínculo de ${nome} está fora da competência 2024-10.`),
    });
    expect(mocks.criarOperacao).not.toHaveBeenCalled();
  });
});
