import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
const m = vi.hoisted(() => ({ tx: { controleHistoricoLeite: { findMany: vi.fn() }, configuracaoOrdenha: { findFirst: vi.fn() }, medicaoLeite: { findMany: vi.fn() }, lactacaoAnimal: { findFirst: vi.fn() }, propriedade: { findUnique: vi.fn() }, animal: { findFirst: vi.fn() }, participanteProducaoLeite: { findMany: vi.fn() }, localizacaoAnimal: { findFirst: vi.fn() } }, carencia: vi.fn() }));
vi.mock("../../../db.js", () => ({ prisma: { ...m.tx, $transaction: async (f: (tx: typeof m.tx) => unknown) => f(m.tx) } }));
vi.mock("../sanidade/aplicacoes.js", () => ({ carenciaAnimalTx: m.carencia }));
vi.mock("../rebanho/regras.js", async original => ({ ...await original<typeof import("../rebanho/regras.js")>(), hojeFazendaDate: () => new Date("2026-10-19") }));
import { consultarHistoricoProdutivo } from "./historico.js";
const dia = (data: string) => new Date(data);
function amostra(litros: number, data: string, natureza?: string) {
  return {
    origensEstoque: natureza ? [{ entrada: { classificacoes: [{ natureza }] } }] : [],
    litros: new Prisma.Decimal(litros), sessao: { posicaoId: "p1", nome: "Manhã", dia: { dataOperacional: dia(data) } },
    lactacaoId: null, participante: { lactacaoId: "lactacao", finalidadeId: "f", finalidadeSnapshot: { finalidadeId: "f", regra: "FINALIDADE_LEITE_V1", aptidao: "LEITE",
      dataOperacional: data, desde: "2025-01-01", ate: null } },
  };
}
function participante(id: string, data = "2026-10-01", litros: number | null = 12) {
  return { id, animalId: "animal", lactacao: { id: "lactacao", animalId: "animal", inicio: dia("2026-10-01"), encerradaEm: null },
    dia: { propriedadeId: 1, dataOperacional: dia(data), sessoes: [{ id: "manha", posicaoId: "pos-manha", nome: "Manhã" }, { id: "noite", posicaoId: "pos-noite", nome: "Noite" }] },
    medicoes: [{ id: "medicao", sessaoId: "manha", estado: litros === null ? "PENDENTE" : "MEDIDO", litros: litros === null ? null : new Prisma.Decimal(litros), motivo: null }], excluidoEm: null, motivoExclusao: null };
}
const filtro = { inicio: "2026-10-01", fim: "2026-10-03", pagina: 1, tamanho: 20 };
beforeEach(() => { vi.resetAllMocks(); m.tx.lactacaoAnimal.findFirst.mockResolvedValue({id:"lactacao", inicio:dia("2026-08-01")}); m.tx.controleHistoricoLeite.findMany.mockResolvedValue([]); m.tx.configuracaoOrdenha.findFirst.mockResolvedValue(null); m.tx.medicaoLeite.findMany.mockResolvedValue([]); m.tx.propriedade.findUnique.mockResolvedValue({ id: 1, ativo: true }); m.tx.animal.findFirst.mockResolvedValue({ id: "animal", brinco: "123", nome: "Aurora" }); m.tx.participanteProducaoLeite.findMany.mockResolvedValue([participante("p")]); m.tx.localizacaoAnimal.findFirst.mockResolvedValue({ propriedadeId: 1 }); m.carencia.mockResolvedValue({ leite: { estado: "NAO_INFORMADO" }, revisaoLeitePendente: true, revisaoAdministracaoPendente: true }); });
it("controle documental não vira série diária nem altera os litros operacionais", async()=>{
 m.tx.controleHistoricoLeite.findMany.mockResolvedValue([{id:"documento",tipo:"CONTROLE_PERIODICO",inicio:dia("2026-10-01"),fim:dia("2026-10-01"),total:new Prisma.Decimal(25),unidade:"KG",referenciaUnidade:"Peso informado no arquivo",parcelas:[],lactacaoId:null,versao:1,contextoHistorico:"INTERNO"}]);
 const r=await consultarHistoricoProdutivo(1,"animal",filtro);
 expect(r.controlesDocumentais).toMatchObject([{id:"documento",total:"25",unidade:"KG",semEfeitoEstoqueFinanceiro:true}]);
 expect(r.seriePeriodo).toHaveLength(1);expect(r.seriePeriodo[0].litros).toBe(12);
});
describe("histórico individual e contexto sanitário a partir dos fatos existentes", () => {
  it("calcula a próxima referência mensal a partir da última medição, mesmo fora do filtro", async () => {
    m.tx.medicaoLeite.findMany.mockResolvedValue([amostra(9, "2026-09-01")]);
    const r = await consultarHistoricoProdutivo(1, "animal", filtro);
    expect(r.controleIndividual).toMatchObject({ quantidade: 1, unidade: "MESES", ultimaAfericao: "2026-09-01", proximaAfericao: "2026-10-01", referencia: { litros: 9, exigidas: 1, aferidas: 1, ordenha: "Manhã" } });
    expect(m.tx.medicaoLeite.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ estado: "MEDIDO", participante: expect.objectContaining({ animalId: "animal", excluidoEm: null }), OR: [{ lactacaoId: "lactacao" }, { lactacaoId: null, participante: { lactacaoId: "lactacao" } }] }) }));
  });
  it("usa sessões históricas com pendência, preserva zero e DEL D0", async () => {
    m.tx.participanteProducaoLeite.findMany.mockResolvedValue([participante("p", "2026-10-01", 0)]);
    const r = await consultarHistoricoProdutivo(1, "animal", filtro);
    expect(r.itens[0]).toMatchObject({ del: 0, convencaoDel: "D0", totais: { litros: 0, completa: false, pendentes: 1 }, medicoes: [{ nomeOrdenha: "Manhã", estado: "MEDIDO", litros: 0 }, { nomeOrdenha: "Noite", estado: "PENDENTE", litros: null }] });
    expect(r.coberturaPeriodo).toEqual({ diasCalendario: 3, diasComRegistro: 1, diasSemRegistro: 2 });
  });
  it("não infere lactação ausente nem DEL após encerramento", async () => {
    const sem = { ...participante("sem"), lactacao: null };
    const encerrada = { ...participante("encerrada", "2026-10-02"), lactacao: { id: "l", animalId: "animal", inicio: dia("2026-10-01"), encerradaEm: dia("2026-10-02") } };
    m.tx.participanteProducaoLeite.findMany.mockResolvedValue([sem, encerrada]);
    const r = await consultarHistoricoProdutivo(1, "animal", filtro);
    expect(r.itens.map(d => d.del)).toEqual([null, null]);
    expect(r.itens[0].lactacao).toBeNull();
  });
  it("soma todo período antes de paginar e mantém exclusões visíveis fora dos totais", async () => {
    const excluido = { ...participante("excluido", "2026-10-03", 900), excluidoEm: dia("2026-10-19"), motivoExclusao: "Registro indevido" };
    m.tx.participanteProducaoLeite.findMany.mockResolvedValue([participante("um", "2026-10-01", 12), participante("dois", "2026-10-02", 10), excluido]);
    const r = await consultarHistoricoProdutivo(1, "animal", { ...filtro, pagina: 3, tamanho: 1 });
    expect(r).toMatchObject({ seriePeriodo: [{ participanteId: "um", litros: 12, completa: false }, { participanteId: "dois", litros: 10 }, { participanteId: "excluido", excluido: true }], total: 3, totaisPeriodo: { litros: 22 }, coberturaPeriodo: { diasComRegistro: 2, diasSemRegistro: 1 }, itens: [{ participanteId: "excluido", motivoExclusao: "Registro indevido" }] });
  });
  it("ausência de registros permanece null, com todos os dias explicitamente sem registro", async () => {
    m.tx.participanteProducaoLeite.findMany.mockResolvedValue([]);
    expect(await consultarHistoricoProdutivo(1, "animal", filtro)).toMatchObject({ itens: [], total: 0, totaisPeriodo: { litros: null }, coberturaPeriodo: { diasSemRegistro: 3 } });
  });
  it("consulta carência na data escolhida pelo sítio atual sem converter desconhecido/revisão", async () => {
    const r = await consultarHistoricoProdutivo(1, "animal", filtro);
    expect(m.carencia).toHaveBeenCalledWith(m.tx, "animal", "2026-10-03");
    expect(r.carenciaLeite).toEqual({ disponibilidade: "DISPONIVEL", dataReferencia: "2026-10-03", leite: { estado: "NAO_INFORMADO" }, revisaoLeitePendente: true, revisaoAdministracaoPendente: true });
  });
  it("histórico antigo não revela carência integral quando o animal está em outro sítio", async () => {
    m.tx.localizacaoAnimal.findFirst.mockResolvedValue({ propriedadeId: 2 });
    expect((await consultarHistoricoProdutivo(1, "animal", filtro)).carenciaLeite).toEqual({ disponibilidade: "FORA_DO_ESCOPO_ATUAL", dataReferencia: "2026-10-03" });
    expect(m.carencia).not.toHaveBeenCalled();
  });
  it("nega animal sem localização comprovada no sítio antes de ler seus fatos", async () => {
    m.tx.animal.findFirst.mockResolvedValue(null);
    await expect(consultarHistoricoProdutivo(1, "animal", filtro)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
    expect(m.tx.participanteProducaoLeite.findMany).not.toHaveBeenCalled();
    expect(m.carencia).not.toHaveBeenCalled();
  });
  it("limita recorte a 366 dias e datas até hoje", async () => {
    await expect(consultarHistoricoProdutivo(1, "animal", { ...filtro, inicio: "2025-01-01" })).rejects.toThrow();
    await expect(consultarHistoricoProdutivo(1, "animal", { ...filtro, fim: "2026-10-20" })).rejects.toMatchObject({ campo: "fim" });
    expect(m.tx.participanteProducaoLeite.findMany).not.toHaveBeenCalled();
  });
});

it("suspende a referência individual sem lactação vigente, mesmo com medições anteriores", async () => {
  m.tx.lactacaoAnimal.findFirst.mockResolvedValue(null);
  const r = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(r.controleIndividual).toBeUndefined();
  expect(m.tx.medicaoLeite.findMany).not.toHaveBeenCalled();
  expect(r.itens).toHaveLength(1);
});

it("aferição mensal é uma ordenha e a média só usa as N comparáveis da lactação", async () => {
  m.tx.configuracaoOrdenha.findFirst.mockResolvedValue({
    vigenteDesde: dia("2026-01-01"), ordenhas: [], intervaloIndividualUnidade: "MESES",
    intervaloIndividualQuantidade: 1, referenciaIndividualQuantidade: 3,
  });
  m.tx.medicaoLeite.findMany.mockResolvedValue([amostra(9, filtro.inicio), amostra(12, "2026-09-01"), amostra(15, "2026-08-01")]);
  const r = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(r.controleIndividual?.referencia).toMatchObject({ exigidas: 3, aferidas: 3, litros: 12, ordenha: "Manhã" });
  expect(m.tx.medicaoLeite.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({
      participante: expect.objectContaining({ excluidoEm: null }),
      OR: [{ lactacaoId: "lactacao" }, { lactacaoId: null, participante: { lactacaoId: "lactacao" } }],
      sessao: expect.objectContaining({ dia: expect.objectContaining({ propriedadeId: 1 }) }),
    }),
    select: expect.objectContaining({ origensEstoque: {
      where: { ativo: true, entrada: { status: "CONFIRMADA" } },
      select: { entrada: { select: { classificacoes: { orderBy: { versao: "desc" }, take: 1, select: { natureza: true } } } } },
    } }),
  }));
  m.tx.medicaoLeite.findMany.mockResolvedValue([amostra(9, filtro.inicio)]);
  const incompleto = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(incompleto.controleIndividual?.referencia).toMatchObject({ exigidas: 3, aferidas: 1, litros: null });
});

it("não atribui referência mensal a uma medição sem evidência da finalidade na data", async () => {
  const pendente = amostra(9, filtro.inicio);
  m.tx.medicaoLeite.findMany.mockResolvedValue([{ ...pendente, participante: { lactacaoId: "lactacao", finalidadeId: "f", finalidadeSnapshot: null } }]);
  const r = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(r.controleIndividual).toMatchObject({ proximaAfericao: null, referencia: { aferidas: 0, litros: null } });
});

it("preserva o DEL da ordenha anterior à secagem na própria data do procedimento", async () => {
  const p = participante("um", "2026-10-02");
  Object.assign(p.dia.sessoes[0], { horario: "06:00" });
  Object.assign(p.lactacao, { encerradaEm: dia("2026-10-02"), encerramentoHorario: "09:00" });
  m.tx.participanteProducaoLeite.findMany.mockResolvedValue([p]);
  const r = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(r.itens[0].del).toBe(1);
  Object.assign(p.dia.sessoes[0], { horario: "09:00" });
  expect((await consultarHistoricoProdutivo(1, "animal", filtro)).itens[0].del).toBeNull();
});

it("controle diário mantém a medição de uma ordenha e agenda o próximo dia", async () => {
  m.tx.configuracaoOrdenha.findFirst.mockResolvedValue({
    vigenteDesde: dia("2026-01-01"), ordenhas: [], intervaloIndividualUnidade: "DIAS",
    intervaloIndividualQuantidade: 1, referenciaIndividualQuantidade: 1,
  });
  m.tx.medicaoLeite.findMany.mockResolvedValue([amostra(4, "2026-10-01", "COLOSTRO"), amostra(0, "2026-09-30")]);
  const r = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(r.controleIndividual).toMatchObject({ unidade: "DIAS", proximaAfericao: "2026-10-01",
    referencia: { exigidas: 1, aferidas: 1, litros: 0 } });
});

it("colostro posterior ou intercalado não define o turno, nem entra em N, nem adia a referência mensal", async () => {
  m.tx.configuracaoOrdenha.findFirst.mockResolvedValue({
    vigenteDesde: dia("2026-01-01"), ordenhas: [], intervaloIndividualUnidade: "MESES",
    intervaloIndividualQuantidade: 1, referenciaIndividualQuantidade: 2,
  });
  const colostro = amostra(4, "2026-10-03", "COLOSTRO");
  Object.assign(colostro.sessao, { posicaoId: "p2", nome: "Noite" });
  const noite = amostra(90, "2026-09-24", "COMERCIAL");
  Object.assign(noite.sessao, { posicaoId: "p2", nome: "Noite" });
  m.tx.medicaoLeite.findMany.mockResolvedValue([
    colostro, amostra(12, "2026-09-25", "COMERCIAL"), noite,
    amostra(4, "2026-09-15", "COLOSTRO"), amostra(6, "2026-08-25", "NAO_COMERCIAL"),
    amostra(120, "2026-08-10"),
  ]);
  const r = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(r.controleIndividual).toMatchObject({ ultimaAfericao: "2026-09-25", proximaAfericao: "2026-10-25",
    referencia: { exigidas: 2, aferidas: 2, litros: 9, ordenha: "Manhã" } });
  m.tx.medicaoLeite.findMany.mockResolvedValue([colostro]);
  const semControle = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(semControle.controleIndividual).toMatchObject({ ultimaAfericao: null, proximaAfericao: null,
    referencia: { aferidas: 0, litros: null, ordenha: null } });
});

it("o parto às 14h separa as duas ordenhas sem duplicar o dia nem perder os litros", async () => {
  const data = "2026-10-02";
  const p = participante("uma", data, 7);
  const anterior = { ...p.lactacao, id: "anterior", encerradaEm: dia(data), encerramentoHorario: "14:00" };
  const nova = { ...p.lactacao, id: "nova", inicio: dia(data), inicioHorario: "14:00" };
  const manha = { ...p.medicoes[0], lactacaoId: null, lactacao: null };
  const tarde = { ...p.medicoes[0], id: "tarde", sessaoId: "noite", lactacaoId: nova.id, lactacao: nova, litros: new Prisma.Decimal(4) };
  const entrada = {
    ...p, lactacao: anterior,
    dia: { ...p.dia, sessoes: p.dia.sessoes.map((s, i) => ({ ...s, horario: i === 0 ? "07:00" : "17:00" })) },
    medicoes: [manha, tarde],
  };
  m.tx.participanteProducaoLeite.findMany.mockResolvedValue([entrada]);
  const r = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(r.itens[0]).toMatchObject({ del: null, lactacao: null, lactacoesDistintas: true, totais: { litros: 11 },
    medicoes: [{ lactacaoId: anterior.id, del: 1, litros: 7 }, { lactacaoId: nova.id, del: 0, litros: 4 }] });
  expect(r.coberturaPeriodo.diasComRegistro).toBe(1);
  expect(r.totaisPeriodo.litros).toBe(11);
  expect(r.seriePeriodo).toMatchObject([
    { lactacaoId: anterior.id, completa: false, litros: 7 },
    { lactacaoId: nova.id, completa: false, litros: 4 },
  ]);
  m.tx.participanteProducaoLeite.findMany.mockResolvedValue([{ ...entrada, medicoes: [tarde] }]);
  const somenteTarde = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(somenteTarde.itens[0]).toMatchObject({ del: 0, lactacao: { id: nova.id }, lactacoesDistintas: false });
});

it.each([1, 2])("a referência diária com N=%i exige o vínculo e a hora da lactação do turno", async exigidas => {
  const data = "2026-10-02";
  m.tx.lactacaoAnimal.findFirst.mockResolvedValue({
    id: "nova", animalId: "animal", inicio: dia(data), inicioHorario: "14:00", encerradaEm: null,
  });
  m.tx.configuracaoOrdenha.findFirst.mockResolvedValue({
    vigenteDesde: dia("2026-01-01"), ordenhas: [], intervaloIndividualUnidade: "DIAS",
    intervaloIndividualQuantidade: 1, referenciaIndividualQuantidade: exigidas,
  });
  const medir = (litros: number, horario: string, lactacaoId: string | null, origem: string, quando = data) => {
    const a = amostra(litros, quando);
    return { ...a, lactacaoId, participante: { ...a.participante, lactacaoId: origem }, sessao: { ...a.sessao, horario } };
  };
  const tarde = medir(4, "17:00", "nova", "anterior");
  const manha = medir(7, "07:00", "anterior", "nova");
  const horaErrada = medir(9, "07:00", null, "nova");
  const vinculoErrado = medir(15, "17:00", "anterior", "nova");
  m.tx.medicaoLeite.findMany.mockResolvedValue([tarde, manha, horaErrada, vinculoErrado]);
  const r = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(r.controleIndividual).toMatchObject({
    ultimaAfericao: data, proximaAfericao: "2026-10-03",
    referencia: { lactacaoId: "nova", aferidas: 1, exigidas, litros: exigidas === 1 ? 4 : null },
  });
  m.tx.medicaoLeite.findMany.mockResolvedValue([manha, horaErrada, vinculoErrado]);
  const sem = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(sem.controleIndividual).toMatchObject({ ultimaAfericao: null, proximaAfericao: null, referencia: { aferidas: 0, litros: null } });
  m.tx.medicaoLeite.findMany.mockResolvedValue([medir(8, "17:00", null, "nova", "2026-10-03"), tarde, manha]);
  const nova = await consultarHistoricoProdutivo(1, "animal", filtro);
  expect(nova.controleIndividual?.referencia).toMatchObject({ aferidas: exigidas, litros: exigidas === 1 ? 8 : 6 });
});
