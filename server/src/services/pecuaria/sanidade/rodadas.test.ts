import { expect, it, vi } from "vitest";
import { uid } from "../../../lib/uid.fixture.js";
import { criarRodada } from "./rodadas.js";

const db = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  requisicaoPecuaria: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
  propriedade: { findFirst: vi.fn().mockResolvedValue({ id: 2 }) },
  protocolo: { findFirst: vi.fn().mockResolvedValue({ etapas: [{ tipo: "EXAME", diaRelativo: 0 }] }) },
  programacaoProtocolo: { create: vi.fn(), findFirst: vi.fn() },
  participacaoProtocolo: { findMany: vi.fn().mockResolvedValue([]), update: vi.fn(), count: vi.fn().mockResolvedValue(1) },
  tarefaProtocolo: { findMany: vi.fn().mockResolvedValue([]) },
  auditoriaPecuaria: { create: vi.fn() },
}));
vi.mock("../../../db.js", () => ({ prisma: { ...db, $transaction: (executar: (tx: typeof db) => unknown) => executar(db) } }));
vi.mock("../fatos.js", () => ({ conferirAnimalNoFato: vi.fn() }));
vi.mock("./protocolos.js", () => ({ iniciarExecucaoTx: vi.fn().mockResolvedValue({ id: "participacao" }) }));

it.each([
  { usuarioId: 7, autor: 7 },
  { usuarioId: null, autor: null },
  { usuarioId: 0, autor: null },
])("grava na nova rodada sanitária a mesma autoria da auditoria (usuário $usuarioId)", async ({ usuarioId, autor }) => {
  vi.clearAllMocks();
  const entrada = {
    chave: uid(1), propriedadeId: 2, nome: "Ciclo de teste", protocoloId: uid(2),
    inicioReferencia: "2025-01-01", itens: [{ animalId: uid(3) }],
  };
  const id = uid(4);
  db.programacaoProtocolo.create.mockImplementation(({ data }) => ({ id, ...data }));
  db.programacaoProtocolo.findFirst.mockResolvedValue({ id });

  await criarRodada(entrada, usuarioId);

  expect(db.programacaoProtocolo.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ criadoPorId: autor }),
  });
  expect(db.auditoriaPecuaria.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ entidade: "RodadaProtocoloSanitario", entidadeId: id, acao: "CRIACAO", usuarioId: autor }),
  });
});
