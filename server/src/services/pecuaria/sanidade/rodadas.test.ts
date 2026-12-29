import { expect, it, vi } from "vitest";
import { uid } from "../../../lib/uid.fixture.js";
import { criarRodada, listarRodadas, obterRodada } from "./rodadas.js";

const db = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  requisicaoPecuaria: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
  propriedade: { findFirst: vi.fn().mockResolvedValue({ id: 2 }) },
  protocolo: { findFirst: vi.fn().mockResolvedValue({ etapas: [{ tipo: "EXAME", diaRelativo: 0 }] }) },
  programacaoProtocolo: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn() },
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

it("lista 100 rodadas sem reler cada uma e conta a rodada inteira visível no sítio", async () => {
  vi.clearAllMocks();
  const protocolo = { id: uid(1), nome: "Protocolo", versao: 1 };
  const rodadas = Array.from({ length: 100 }, (_, i) => ({ id: uid(i + 10), protocolo, execucoes: [] }));
  const passada = new Date("2000-01-01");
  const tarefa = { previstaPara: passada, dispensadaEm: null };
  const execucoes = [
    { canceladaEm: null, tarefas: [
      tarefa, { ...tarefa, previstaPara: new Date("2099-12-31") },
      { ...tarefa, aplicacoes: [{ status: "VALIDO" }] },
      { ...tarefa, vinculos: [{ estado: "ATUAL", exame: { status: "VALIDO" } }] },
      { ...tarefa, dispensadaEm: passada }, { ...tarefa, regularizacaoPendente: true },
      { ...tarefa, historicoRegularizacao: [{ acao: "ENCERRAR_SEM_SUBSTITUICAO" }] },
    ] },
    { canceladaEm: passada, tarefas: [tarefa] },
    { canceladaEm: null, tarefas: [] },
  ];
  db.programacaoProtocolo.findMany.mockResolvedValue([{ ...rodadas[0], execucoes }, ...rodadas.slice(1)]);
  db.programacaoProtocolo.count.mockResolvedValue(220);
  const resposta = await listarRodadas(7, {
    pagina: 2, porPagina: 100, animalId: uid(2), de: "2026-10-01", ate: "2026-10-31", situacao: "PENDENTE",
  });

  expect(db.programacaoProtocolo.findMany).toHaveBeenCalledTimes(1);
  expect(db.programacaoProtocolo.count).toHaveBeenCalledTimes(1);
  expect(db.programacaoProtocolo.findFirst).not.toHaveBeenCalled();
  expect(db.tarefaProtocolo.findMany).not.toHaveBeenCalled();
  expect(db.participacaoProtocolo.count).not.toHaveBeenCalled();
  const consulta = db.programacaoProtocolo.findMany.mock.calls[0][0];
  expect(consulta).toMatchObject({
    skip: 100, take: 100, orderBy: [{ inicioReferencia: "desc" }, { id: "asc" }],
    where: { execucoes: { some: { animalId: uid(2), tarefas: { some: { previstaPara: {
      gte: new Date("2026-10-01"), lte: new Date("2026-10-31"),
    } } } } } },
  });
  expect(db.programacaoProtocolo.count).toHaveBeenCalledWith({ where: consulta.where });
  expect(consulta.include.execucoes.where).toEqual({
    protocolo: { tipo: "SANITARIO" }, animal: { AND: [{}, { OR: [
      { localizacoes: { some: { ate: null, propriedadeId: 7 } } },
      { baixas: { some: { estornadaEm: null, localizacaoFechada: { is: { propriedadeId: 7 } } } } },
    ] }] },
  });
  expect(resposta).toMatchObject({ pagina: 2, porPagina: 100, total: 220 });
  expect(resposta.itens.map(r => r.id)).toEqual(rodadas.map(r => r.id));
  expect(resposta.itens[0]).toEqual({
    id: rodadas[0].id, protocolo, participantes: 3, contagens: {
      total: 8, regularizacoes: 1, encerradasSemSubstituicao: 1, pendentes: 2, atrasadas: 1,
      realizadas: 2, dispensadas: 1, canceladas: 1,
    },
  });
  expect(resposta.itens[1]).toMatchObject({ participantes: 0, contagens: { total: 0 } });
});

it("conserva o escopo sanitário de todos os sítios no consolidado", async () => {
  vi.clearAllMocks();
  db.programacaoProtocolo.findMany.mockResolvedValue([]);
  db.programacaoProtocolo.count.mockResolvedValue(0);
  const resposta = await listarRodadas(null, { pagina: 1, porPagina: 10 });
  expect(resposta).toEqual({ itens: [], total: 0, pagina: 1, porPagina: 10 });
  const { where, include } = db.programacaoProtocolo.findMany.mock.calls[0][0];
  expect(where).toEqual({ protocolo: { tipo: "SANITARIO" } });
  expect(include.execucoes.where).toEqual(where);
});

it.each(["direto", "vínculo atual"])("exame válido não realizado por %s permanece pendente na lista e no detalhe", async origem => {
  vi.clearAllMocks();
  const id = uid(51), data = new Date("2025-01-01");
  const exame = { status: "VALIDO", realizacao: "NAO_REALIZADO" };
  const tarefa = {
    previstaPara: data, realizadaEm: data, dispensadaEm: null,
    exames: origem === "direto" ? [exame] : [],
    vinculos: origem === "direto" ? [] : [{ estado: "ATUAL", exame }],
  };
  db.programacaoProtocolo.findMany.mockResolvedValueOnce([{ id, execucoes: [{ canceladaEm: null, tarefas: [tarefa] }] }]);
  db.programacaoProtocolo.count.mockResolvedValueOnce(1);
  db.programacaoProtocolo.findFirst.mockResolvedValueOnce({ id });
  db.tarefaProtocolo.findMany.mockResolvedValueOnce([{ ...tarefa, execucao: { canceladaEm: null } }]);

  const lista = await listarRodadas(7, { pagina: 1, porPagina: 10, situacao: "PENDENTE" });
  const detalhe = await obterRodada(id, 7);

  const selecao = origem === "direto"
    ? { exames: { select: { status: true, realizacao: true } } }
    : { vinculos: { select: { exame: { select: { status: true, realizacao: true } } } } };
  expect(db.programacaoProtocolo.findMany.mock.calls[0][0].include.execucoes.select.tarefas.select).toMatchObject(selecao);
  expect(db.tarefaProtocolo.findMany.mock.calls[0][0].include).toMatchObject(selecao);
  expect(lista.itens[0].contagens).toMatchObject({ total: 1, pendentes: 1, realizadas: 0 });
  expect(detalhe.contagens).toEqual(lista.itens[0].contagens);
});
