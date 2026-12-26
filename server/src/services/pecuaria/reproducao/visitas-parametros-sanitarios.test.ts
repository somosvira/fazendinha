import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { uid } from "../../../lib/uid.fixture.js";

const mocks = vi.hoisted(() => {
  const lista = () => ({ findMany: vi.fn().mockResolvedValue([]) });
  const tx = {
    $executeRaw: vi.fn(),
    visitaVeterinaria: { findFirst: vi.fn(), update: vi.fn() },
    atividadeVisita: { ...lista(), aggregate: vi.fn(), create: vi.fn(), findFirst: vi.fn() },
    participanteVisita: { ...lista(), createMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn() },
    tarefaProtocolo: { ...lista(), findFirst: vi.fn() },
    etapaProtocolo: { groupBy: vi.fn().mockResolvedValue([]) },
    animal: lista(), localizacaoAnimal: lista(), categoriaAnimal: lista(), categoriaManualAnimal: lista(), finalidadeAnimal: lista(),
    ocorrenciaSanitaria: lista(), regraSanitariaReprodutiva: lista(), periodoReprodutivoAnimal: lista(), tarefaIatf: lista(),
    programacaoIatf: lista(), protocolo: lista(), protocoloIatf: lista(), participanteIatf: lista(),
    avaliacaoReprodutiva: lista(), interpretacaoReprodutiva: lista(), demandaAcompanhamentoReprodutivo: lista(), gestacaoAnimal: lista(), tentativaReprodutiva: lista(), auditoriaPecuaria: { create: vi.fn() },
  };
  return { tx, estados: vi.fn(), contextos: vi.fn(), retornos: vi.fn(), aptidoes: vi.fn() };
});
vi.mock("../../../db.js", () => ({ prisma: { ...mocks.tx, $transaction: (f: (tx: typeof mocks.tx) => unknown) => f(mocks.tx) } }));
vi.mock("./elegibilidade.js", async original => ({ ...await original<typeof import("./elegibilidade.js")>(), obterElegibilidadesNaDataTx: mocks.aptidoes }));
vi.mock("./registros.js", async original => ({ ...await original<typeof import("./registros.js")>(), obterEstadosReprodutivosTx: mocks.estados }));
vi.mock("./contexto-animal.js", async original => ({ ...await original<typeof import("./contexto-animal.js")>(), obterContextosAnimaisNaDataTx: mocks.contextos }));
vi.mock("./contexto-retorno.js", async original => ({ ...await original<typeof import("./contexto-retorno.js")>(), carregarRetornosNaDataTx: mocks.retornos }));
import { adicionarAtividadeTx, sugestoesVisita, tarefaParticipanteVisita } from "./visitas.js";
import { atividadeSchema } from "./schemas.js";

const animalId = uid(1), visitaId = uid(2), atividadeId = uid(3), participanteId = uid(4), tarefaId = uid(5);
const parametros = { produtoId: uid(6), dose: "2.500", unidade: "ML", via: "SC", tipoAplicacaoId: uid(7), tipoExameId: uid(8) };
const tarefa = () => ({ id: tarefaId, previstaPara: new Date("2026-02-01"), parametros: { ...parametros, id: "intruso", animalId: "intruso", custoUnitario: "900" },
  etapa: { tipo: "APLICACAO", ordem: 1, produtoId: "atual", dose: "9", unidade: "L", via: "IM", tipoExameId: "atual" },
  execucao: { animalId, propriedadeId: 2, protocolo: { tipo: "SANITARIO" }, rodada: null } });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tx.visitaVeterinaria.findFirst.mockResolvedValue({ id: visitaId, data: new Date("2026-01-01"), propriedadeId: 2, status: "ABERTA", encerradaEm: null });
  mocks.tx.atividadeVisita.aggregate.mockResolvedValue({ _max: { ordem: 0 } });
  mocks.tx.atividadeVisita.create.mockResolvedValue({ id: atividadeId });
  mocks.tx.atividadeVisita.findFirst.mockResolvedValue({ id: atividadeId, tipo: "APLICACAO_SANITARIA" });
  mocks.tx.participanteVisita.findFirst.mockResolvedValue(null);
  mocks.tx.participanteVisita.findUnique.mockResolvedValue({ id: participanteId, atividadeId, animalId, tarefaId });
  mocks.tx.tarefaProtocolo.findFirst.mockResolvedValue(tarefa());
  mocks.tx.tarefaProtocolo.findMany.mockResolvedValue([tarefa()]);
  mocks.tx.animal.findMany.mockResolvedValue([{ id: animalId, sexo: "F", dataNascimento: new Date("2020-01-01"), atualizadoEm: new Date("2026-01-01") }]);
  mocks.tx.localizacaoAnimal.findMany.mockResolvedValue([{ animalId, propriedadeId: 2, lote: null }]);
  mocks.estados.mockResolvedValue(new Map([[animalId, { situacao: "VAZIA", partos: 1, tentativasCiclo: 0, restricoes: [] }]]));
  mocks.contextos.mockResolvedValue(new Map()); mocks.retornos.mockResolvedValue(new Map());
});

describe("parâmetros sanitários nos três retornos de visita", () => {
  it("congela os parâmetros diretos no snapshot da atividade, incluindo tarefa futura", async () => {
    await adicionarAtividadeTx(mocks.tx as unknown as Prisma.TransactionClient, visitaId, atividadeSchema.parse({
      propriedadeId: 2, tipo: "APLICACAO_SANITARIA", nome: "Aplicação", participantes: [{ animalId, tarefaSanitariaId: tarefaId }],
    }), 7);
    const criado = mocks.tx.participanteVisita.createMany.mock.calls[0][0].data[0];
    expect(criado.snapshot.tarefaPlanejada).toMatchObject({ origem: "SANITARIA", tarefa: { ...parametros, id: tarefaId, animalId } });
    expect(criado.snapshot.tarefaPlanejada.tarefa.custoUnitario).toBeUndefined();
  });
  it("expõe os mesmos parâmetros congelados nas sugestões", async () => {
    const r = await sugestoesVisita(2, "2026-02-01");
    expect(r.tarefasSanitarias[0]).toMatchObject({ ...parametros, id: tarefaId, animalId });
    expect(r.tarefasSanitarias[0]).not.toHaveProperty("custoUnitario");
  });
  it("consulta tarefa futura específica com os parâmetros e o escopo preservados", async () => {
    const r = await tarefaParticipanteVisita(visitaId, participanteId, 2);
    expect(r).toMatchObject({ origem: "SANITARIA", tarefa: { ...parametros, id: tarefaId, animalId } });
    expect(r.tarefa).not.toHaveProperty("custoUnitario");
    expect(mocks.tx.tarefaProtocolo.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: tarefaId, execucao: { animalId, propriedadeId: 2, protocolo: { tipo: "SANITARIO" } } },
    }));
    mocks.tx.tarefaProtocolo.findFirst.mockResolvedValue(null);
    await expect(tarefaParticipanteVisita(visitaId, participanteId, 2)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
  });
});


describe("admissão de avaliação de aptidão na visita", () => {
  const necessidadeId = `APTIDAO:${animalId}:INICIAL`;
  const atividade = () => atividadeSchema.parse({ propriedadeId: 2, tipo: "EXAME_SANITARIO", nome: "Avaliação de aptidão", participantes: [{ animalId }],
    contexto: { finalidade: "APTIDAO_REPRODUTIVA", tipoExameId: uid(8), necessidadesPorAnimal: { [animalId]: necessidadeId } } });
  it("permite fêmea em PEV ainda sem liberação e conserva a identidade da necessidade", async () => {
    mocks.aptidoes.mockResolvedValue(new Map([[animalId, { animalId, elegivel: false, motivos: ["EM_ESPERA_PARA_LIBERACAO"], necessidadeAptidao: { necessidadeId }, aptidaoClinica: { estado: "NAO_DETERMINADA" } }]]));
    await adicionarAtividadeTx(mocks.tx as unknown as Prisma.TransactionClient, visitaId, atividade(), 7);
    expect(mocks.tx.participanteVisita.createMany).toHaveBeenCalledWith(expect.objectContaining({ data: [expect.objectContaining({ snapshot: expect.objectContaining({ necessidadeAptidaoId: necessidadeId }) })] }));
  });
  it.each(["ANIMAL_NAO_FEMEA", "ANIMAL_BAIXADO", "FORA_DO_SITIO", "LOCALIZACOES_CONFLITANTES"])("usa a mesma exclusão da fila para %s", async motivo => {
    mocks.aptidoes.mockResolvedValue(new Map([[animalId, { animalId, motivos: [motivo], necessidadeAptidao: { necessidadeId } }]]));
    await expect(adicionarAtividadeTx(mocks.tx as unknown as Prisma.TransactionClient, visitaId, atividade(), 7)).rejects.toMatchObject({ code: "VALIDACAO", campo: "contexto" });
    expect(mocks.tx.participanteVisita.createMany).not.toHaveBeenCalled();
  });
});

it("agenda expõe identidade explícita da etapa e programação sem inferir agrupamento pela data", async () => {
  const programacaoId=uid(30),participacaoId=uid(31),etapaId=uid(32),momentoId=uid(33);
  mocks.tx.programacaoIatf.findMany.mockResolvedValueOnce([{id:programacaoId,protocoloId:uid(34),propriedadeId:2,nome:"Turma novembro"}]);
  mocks.tx.participanteIatf.findMany.mockResolvedValueOnce([{id:participacaoId,programacaoId,animalId}]);
  mocks.tx.tarefaIatf.findMany.mockResolvedValueOnce([{id:tarefaId,participanteId:participacaoId,previstaEm:new Date("2026-02-01"),precisaoTemporal:"DIA",previsaoPendente:false}]);
  mocks.tx.tarefaProtocolo.findMany.mockResolvedValueOnce([tarefa()]).mockResolvedValueOnce([{id:tarefaId,etapaId,execucaoId:participacaoId,etapa:{nome:"Aplicação",ordem:1,protocoloId:uid(34),protocolo:{nome:"J-Synch"},diaRelativo:0,unidadeIntervalo:"DIAS",momento:{id:momentoId,nome:"D0"}}}]);
  mocks.tx.etapaProtocolo.groupBy.mockResolvedValueOnce([{protocoloId:uid(34),_min:{ordem:1},_max:{ordem:3}}]);
  const r=await sugestoesVisita(2,"2026-02-01");
  expect(r.retornos.find(r=>r.origem==="TAREFA_IATF")).toMatchObject({origemId:tarefaId,animalId,programacaoId,programacaoNome:"Turma novembro",etapaId,etapaNome:"Aplicação",protocoloNome:"J-Synch",diaRelativo:0,unidadeIntervalo:"DIAS",etapaPosicao:"INICIO",momentoId,momentoNome:"D0",participacaoId});
  expect(mocks.tx.tarefaProtocolo.findMany).toHaveBeenLastCalledWith(expect.objectContaining({where:{id:{in:[tarefaId]}}}));
});

it("agenda marca a última etapa do protocolo como fim e as do meio como meio", async () => {
  const programacaoId=uid(40),participacaoId=uid(41),protocoloId=uid(44),outraTarefa=uid(45);
  mocks.tx.programacaoIatf.findMany.mockResolvedValueOnce([{id:programacaoId,protocoloId,propriedadeId:2,nome:"Turma dezembro"}]);
  mocks.tx.participanteIatf.findMany.mockResolvedValueOnce([{id:participacaoId,programacaoId,animalId}]);
  mocks.tx.tarefaIatf.findMany.mockResolvedValueOnce([{id:tarefaId,participanteId:participacaoId,previstaEm:new Date("2026-02-05"),precisaoTemporal:"DIA",previsaoPendente:false},{id:outraTarefa,participanteId:participacaoId,previstaEm:new Date("2026-02-09"),precisaoTemporal:"DIA",previsaoPendente:false}]);
  mocks.tx.tarefaProtocolo.findMany.mockResolvedValueOnce([tarefa()]).mockResolvedValueOnce([
    {id:tarefaId,etapaId:uid(42),execucaoId:participacaoId,etapa:{nome:"D7 · Prostaglandina",ordem:2,protocoloId,protocolo:{nome:"J-Synch"},diaRelativo:7,unidadeIntervalo:"DIAS",momento:null}},
    {id:outraTarefa,etapaId:uid(43),execucaoId:participacaoId,etapa:{nome:"D9 · IATF",ordem:3,protocoloId,protocolo:{nome:"J-Synch"},diaRelativo:9,unidadeIntervalo:"DIAS",momento:null}},
  ]);
  mocks.tx.etapaProtocolo.groupBy.mockResolvedValueOnce([{protocoloId,_min:{ordem:1},_max:{ordem:3}}]);
  const r=await sugestoesVisita(2,"2026-02-01");
  const posicoes=Object.fromEntries(r.retornos.filter(r=>r.origem==="TAREFA_IATF").map(r=>[r.origemId,(r as {etapaPosicao?:string}).etapaPosicao]));
  expect(posicoes).toEqual({[tarefaId]:"MEIO",[outraTarefa]:"FIM"});
  expect(mocks.tx.etapaProtocolo.groupBy).toHaveBeenCalledWith(expect.objectContaining({by:["protocoloId"],where:{protocoloId:{in:[protocoloId]}}}));
});

describe("origem dos retornos da agenda", () => {
  const dg = {
    id: uid(11), animalId, propriedadeId: 1, data: new Date("2026-01-20"), retornoEm: new Date("2026-02-02"),
    tentativaId: uid(12), gestacaoId: null,
  };
  const exame = { finalidadePrincipal: "DIAGNOSTICO", tipoExameId: uid(13), realizacao: "REALIZADO" };

  it("mantém a data mas omite o identificador de uma avaliação de outro sítio", async () => {
    mocks.tx.avaliacaoReprodutiva.findMany.mockResolvedValueOnce([dg]);
    mocks.tx.interpretacaoReprodutiva.findMany.mockResolvedValueOnce([{ id: dg.id, exame }]);
    const r = await sugestoesVisita(2, "2026-02-01");
    expect(r.retornos).toEqual([expect.objectContaining({
      origem: "AVALIACAO", origemId: null, origemConsultavel: false, data: dg.retornoEm, propriedadeId: 2,
    })]);
  });

  it("preserva a demanda formal e substitui sua previsão sem duplicar o retorno", async () => {
    mocks.tx.avaliacaoReprodutiva.findMany.mockResolvedValueOnce([{ ...dg, propriedadeId: 2 }]);
    mocks.tx.interpretacaoReprodutiva.findMany.mockResolvedValueOnce([{ id: dg.id, exame }]);
    mocks.tx.demandaAcompanhamentoReprodutivo.findMany.mockResolvedValueOnce([{
      id: uid(14), animalId, finalidade: "DIAGNOSTICO", tentativaId: dg.tentativaId,
      propriedadeOrigemId: 2, previstaPara: new Date("2026-01-25"), regraSnapshot: {},
    }]);
    const r = await sugestoesVisita(2, "2026-02-01");
    expect(r.retornos).toEqual([expect.objectContaining({
      origem: "DIAGNOSTICO", demandaId: uid(14), origemConsultavel: true, data: dg.retornoEm, status: "PENDENTE",
    })]);
  });
});
