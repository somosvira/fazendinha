import { describe, expect, it, vi } from "vitest";
import { consultaProtocolosAnimalSchema, faseProtocoloAnimal, filtroPeriodoProtocolosAnimal, listarProtocolosAnimal } from "./ficha-animal.js";

const banco = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  participacaoProtocolo: { count: vi.fn(), findMany: vi.fn() },
  tarefaProtocolo: { findMany: vi.fn() },
}));
vi.mock("../../../db.js", () => ({ prisma: { $transaction: (leitura: (tx: typeof banco) => unknown) => leitura(banco) } }));
const etapa=(id:string,ordem:number,situacao:string)=>({id,etapaId:`etapa-${id}`,nome:id,ordem,situacao});
describe("protocolos na ficha",()=>{
 it("identifica a primeira etapa realmente pendente sem confundir quantidade atendida e ordem",()=>{
   expect(faseProtocoloAnimal([etapa("primeira",1,"ADIADO"),etapa("segunda",2,"ATENDIDO")],false)).toMatchObject({atendidas:1,atual:{nome:"primeira",numero:1},situacao:"EM_ANDAMENTO"});
 });
 it("não afirma conclusão para dispensas, participação cancelada ou ausência de etapas",()=>{
   expect(faseProtocoloAnimal([etapa("a",1,"DISPENSADO")],false).situacao).toBe("ETAPAS_ENCERRADAS");
   expect(faseProtocoloAnimal([etapa("a",1,"ATENDIDO")],false).situacao).toBe("CONCLUIDO");
   expect(faseProtocoloAnimal([etapa("a",1,"SEM_REGISTRO")],true)).toMatchObject({situacao:"ENCERRADO",atual:null});
   expect(faseProtocoloAnimal([],false).situacao).toBe("SEM_ETAPAS");
 });
 it("valida datas e limita cada resposta a dez participações",()=>{
   const animalId="11111111-1111-4111-8111-111111111111";
   expect(consultaProtocolosAnimalSchema.safeParse({animalId,porPagina:11}).success).toBe(false);
   expect(consultaProtocolosAnimalSchema.safeParse({animalId,inicio:"2026-10-31",fim:"2026-10-01"}).success).toBe(false);
 });
 it("não infere conclusão ou fase global com tarefas de um único sítio histórico",()=>{
   expect(faseProtocoloAnimal([etapa("a",1,"ATENDIDO")],false,false)).toMatchObject({situacao:"ESCOPO_PARCIAL",escopoCompleto:false});
 });
 it("mantém acompanhamento clínico pendente na fase, mesmo com tarefa atendida",()=>{
   expect(faseProtocoloAnimal([{...etapa("a",1,"ATENDIDO"),acompanhamentoPendente:true}],false)).toMatchObject({situacao:"EM_ANDAMENTO",atual:{nome:"a",situacao:"ACOMPANHAMENTO_PENDENTE"}});
 });
 it("filtra pelo início efetivo quando conhecido e respeita dia civil em cada precisão",()=>{
   const filtro=filtroPeriodoProtocolosAnimal("2026-10-01","2026-10-31");
   expect(filtro.OR).toEqual(expect.arrayContaining([
     expect.objectContaining({precisaoInicioEfetivo:"DIA",inicioEfetivo:{gte:new Date("2026-10-01T00:00:00Z"),lt:new Date("2026-11-01T00:00:00Z")}}),
     expect.objectContaining({inicioEfetivo:null,precisaoTemporal:"HORA",inicio:{gte:new Date("2026-10-01T03:00:00Z"),lt:new Date("2026-11-01T03:00:00Z")}}),
   ]));
 });
});

it("lê as tarefas da página em lote e exige execução comprovada no animal e sítio", async () => {
  const animalId = "11111111-1111-4111-8111-111111111111";
  const participacao = { animalId, inicio: new Date("2026-10-10"), precisaoTemporal: "DIA", inicioEfetivo: null,
    protocolo: { id: "modelo", nome: "IATF", versao: 1 }, rodada: null, canceladaEm: null, motivoCancelamento: null };
  const fato = { id: "tentativa-vigente", animalId, propriedadeId: 7, data: new Date("2026-10-20"), status: "VALIDO" };
  const tarefa = { previstaPara: new Date("2026-10-19T02:30:00Z"), previsaoPendente: false, precisaoTemporal: "HORA",
    realizadaEm: new Date("2026-10-19"), precisaoRealizacao: "DIA", momentoSnapshot: { fusoHorario: "America/Sao_Paulo" },
    etapa: { momento: null }, demandaAcompanhamento: null, aplicacoes: [], tentativas: [], exames: [], manejos: [],
    vinculos: [], _count: { vinculos: 0 } };
  banco.participacaoProtocolo.count.mockResolvedValue(2);
  banco.participacaoProtocolo.findMany.mockResolvedValue([
    { ...participacao, id: "local", propriedadeId: 7 }, { ...participacao, id: "historica", propriedadeId: 9 },
  ]);
  banco.$queryRaw.mockResolvedValue([
    { ...etapa("t1", 1, "ATENDIDO"), participacaoId: "local" },
    { ...etapa("t2", 2, "PREVISTO"), participacaoId: "local" },
    { ...etapa("t3", 1, "ATENDIDO"), participacaoId: "historica" },
    { ...etapa("t4", 2, "ATENDIDO"), participacaoId: "historica" },
  ]);
  banco.tarefaProtocolo.findMany.mockResolvedValue([
    { ...tarefa, id: "t1", tentativas: [{ ...fato, id: "substituida" }],
      vinculos: [{ tentativa: fato }], _count: { vinculos: 2 } },
    { ...tarefa, id: "t2" },
    { ...tarefa, id: "t3", tentativas: [{ ...fato, id: "do-outro-sitio", propriedadeId: 9 }] },
    { ...tarefa, id: "t4", tentativas: [{ ...fato, id: "de-outro-animal", animalId: "outro-animal" }] },
  ]);
  const resultado = await listarProtocolosAnimal(7, consultaProtocolosAnimalSchema.parse({ animalId }));
  expect(banco.$queryRaw).toHaveBeenCalledTimes(1);
  expect(banco.tarefaProtocolo.findMany).toHaveBeenCalledTimes(1);
  expect(banco.tarefaProtocolo.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: { in: ["t1", "t2", "t3", "t4"] } },
  }));
  expect(resultado.itens[0]).toMatchObject({ fase: { atual: { tarefaId: "t2", previstaPara: "2026-10-18" } },
    etapasRealizadas: [{ tarefaId: "t1", dataRealizacao: "2026-10-20", propriedadeId: 7,
      vinculo: { tipo: "TENTATIVA", id: "tentativa-vigente" } }] });
  expect(resultado.itens[1]).toMatchObject({ fase: { escopoCompleto: false }, etapasRealizadas: [] });
});

it.each([
  ["diagnóstico sem data própria", "PREVISTO", {}, false, "2026-12-15"],
  ["tarefa vencida", "SEM_REGISTRO", {}, false, "2026-12-15"],
  ["adiamento da tarefa", "ADIADO", { previstaPara: new Date("2026-12-10") }, false, "2026-12-15"],
  ["regra com data", "PREVISTO", { previstaPara: new Date("2026-12-16") }, false, "2026-12-16"],
  ["decisão de reagendar", "PREVISTO", { decisaoOperacional: { tipo: "REAGENDAR", data: new Date("2026-12-17") } }, false, "2026-12-17"],
  ["dispensa", "PREVISTO", { decisaoOperacional: { tipo: "DISPENSAR" } }, false, null],
  ["demanda de outro sítio", "PREVISTO", { propriedadeOrigemId: 8 }, false, null],
  ["prazo incerto", "PREVISTO", {}, true, null],
  ["pendência de regularização", "REGULARIZACAO_PENDENTE", {}, false, null],
  ["coleta já executada", "ATENDIDO", {}, false, null],
  ["outra finalidade", "PREVISTO", { finalidade: "RECONFIRMACAO" }, false, null],
] as const)("respeita o prazo do acompanhamento na ficha · %s", async (_, situacao, ajuste, previsaoPendente, esperada) => {
  const animalId = "11111111-1111-4111-8111-111111111111";
  banco.participacaoProtocolo.count.mockResolvedValue(1);
  banco.participacaoProtocolo.findMany.mockResolvedValue([{
    id: "p", animalId, propriedadeId: 7, inicio: new Date("2026-11-01"), precisaoTemporal: "DIA",
    inicioEfetivo: new Date("2026-11-01"), protocolo: { id: "modelo", nome: "IATF", versao: 1 }, rodada: null,
  }]);
  banco.$queryRaw.mockResolvedValue([{ ...etapa("dg", 1, situacao), participacaoId: "p", acompanhamentoPendente: true }]);
  banco.tarefaProtocolo.findMany.mockResolvedValue([{
    id: "dg", previstaPara: new Date("2026-12-15"), previsaoPendente, precisaoTemporal: "DIA", etapa: { momento: null },
    demandaAcompanhamento: { propriedadeOrigemId: 7, finalidade: "DIAGNOSTICO", estado: "PENDENTE",
      previstaPara: null, decisaoOperacional: null, ...ajuste },
    aplicacoes: [], tentativas: [], exames: [], manejos: [], vinculos: [], _count: { vinculos: 0 },
  }]);
  const resultado = await listarProtocolosAnimal(7, consultaProtocolosAnimalSchema.parse({ animalId }));
  expect(resultado.itens[0].fase.atual?.previstaPara).toBe(esperada);
});
