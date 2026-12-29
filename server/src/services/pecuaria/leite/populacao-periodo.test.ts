import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { aplicarLactacaoPartoTx } from "../reproducao/lactacao-parto.js";
import type { AnimalContextoLeite, LactacaoContextoLeite } from "./populacao.calc.js";
import { consultarPopulacaoPeriodoLeiteTx } from "./populacao-periodo.js";
const d = (s: string) => new Date(s);
function banco(aptidao: string | null) {
 const animal: AnimalContextoLeite = { id: "vaca", sexo: "F", brinco: "1", nome: null, dataNascimento: d("2020-01-01"), dataEntrada: d("2020-01-01"), baixas: [],
 localizacoes: [{ id: "local", propriedadeId: 1, desde: d("2020-01-01"), ate: null }], destinos: aptidao ? [{ id: "f", aptidao, desde: d("2020-01-01"), ate: null }] : [] };
 const db = { configuracaoOrdenha: { findMany: vi.fn().mockResolvedValue([]) }, animal: { findMany: vi.fn(async () => [animal]) }, lactacaoAnimal: { findMany: vi.fn(async () => [{ id: "l", animalId: "vaca", inicio: d("2026-01-01"), encerradaEm: null }]) } };
 return { db, tx: db as unknown as Prisma.TransactionClient, animal };
}
describe("prova de calendário leiteiro", () => {
 it("distingue Reprodução comprovada, lacuna de cadastro e Leite sem folha", async () => {
  for (const [aptidao, estado] of [["REPRODUCAO", "SEM_ANIMAIS_ELEGIVEIS"], [null, "FINALIDADE_PENDENTE"], ["LEITE", "ELEGIVEIS"]]) {
   const { tx } = banco(aptidao);
   expect((await consultarPopulacaoPeriodoLeiteTx(tx, 1, "2026-10-01", "2026-10-01"))[0].estado).toBe(estado);
  }
 });
 it("respeita o limite exato e não usa a finalidade atual para dias anteriores", async () => {
  const b = banco("LEITE"); b.animal.destinos[0].ate = d("2026-10-15");
  b.animal.destinos.push({ id: "r", aptidao: "REPRODUCAO", desde: d("2026-10-15"), ate: null });
  expect((await consultarPopulacaoPeriodoLeiteTx(b.tx, 1, "2026-10-14", "2026-10-15")).map(d => d.estado)).toEqual(["ELEGIVEIS", "SEM_ANIMAIS_ELEGIVEIS"]);
 });
});

it("lactação desconhecida permanece possível para cobertura sem promover o animal a produtor efetivo", async () => {
  const b = banco("LEITE"); b.db.lactacaoAnimal.findMany.mockResolvedValue([]);
  const r = (await consultarPopulacaoPeriodoLeiteTx(b.tx, 1, "2026-10-01", "2026-10-01"))[0];
  expect(r).toMatchObject({ estado: "ELEGIVEIS", elegiveis: [], potenciais: ["vaca"] });
});

it("o calendário conserva a produtora e seus custos possíveis no próprio dia da baixa", async () => {
  const b = banco("LEITE"), data = d("2026-10-15");
  b.animal.destinos[0].ate = data;
  b.animal.localizacoes[0].ate = data;
  b.animal.baixas.push({ id: "baixa", data, localizacaoFechadaId: "local", destinoFechadoId: "f" });
  const r = await consultarPopulacaoPeriodoLeiteTx(b.tx, 1, "2026-10-15", "2026-10-16");
  expect(r.map(d => [d.estado,d.elegiveis])).toEqual([["ELEGIVEIS",["vaca"]],["SEM_ANIMAIS_ELEGIVEIS",[]]]);
});

describe("cria de parto comprovado na população potencial", () => {
  function plantel() {
    const b = banco("LEITE");
    const nascimento = d("2026-04-15");
    const cria = { ...b.animal, id: "F01", dataNascimento: nascimento, dataEntrada: nascimento,
      nascimentoEstimado: false, partosAntesDaEntrada: 0 };
    const crescimento = { id: "cria", chavePadrao: "F_EM_CRESCIMENTO", nome: "Nome editado", sexo: "F",
      automatica: true, ativo: true, ordem: 20, idadeMinMeses: null, idadeMaxMeses: 6, partos: "SEM" };
    const vinculo = { animalId: cria.id, nascimento, primeiroParto: null, primeiraDeclaracao: null, categoriaId: null, desde: null, ate: null };
    const db = {
      ...b.db,
      $queryRaw: vi.fn().mockResolvedValue([vinculo]),
      categoriaAnimal: { findMany: vi.fn().mockResolvedValue([crescimento]) },
    };
    db.animal.findMany.mockResolvedValue([cria]);
    db.lactacaoAnimal.findMany.mockResolvedValue([]);
    return { db, cria, vinculo, crescimento, tx: db as unknown as Prisma.TransactionClient };
  }
  it("respeita a fronteira configurada em meses completos sem consultar por animal ou dia", async () => {
    const { db, tx, cria } = plantel();
    db.animal.findMany.mockResolvedValue([cria, { ...cria, id: "M02", dataNascimento: d("2021-01-01") }]);
    const dias = await consultarPopulacaoPeriodoLeiteTx(tx, 1, "2026-10-14", "2026-10-16");
    expect(dias.map(dia => dia.potenciais)).toEqual([["M02"], ["F01", "M02"], ["F01", "M02"]]);
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    const consulta = db.$queryRaw.mock.calls[0][0];
    expect(consulta.values).toContainEqual(["F01", "M02"]);
    expect(consulta.sql).toContain('c.viva AND c.sexo = \'F\' AND c."statusParto" = \'VALIDO\'');
    expect(db.categoriaAnimal.findMany).toHaveBeenCalledTimes(1);
  });
  it("considera a categoria manual no intervalo histórico e a ordem das automáticas", async () => {
    const { tx, db, vinculo, crescimento } = plantel();
    db.$queryRaw.mockResolvedValue([{ ...vinculo, categoriaId: "novilha", desde: d("2026-10-10"), ate: d("2026-10-11") }]);
    const dias = await consultarPopulacaoPeriodoLeiteTx(tx, 1, "2026-10-09", "2026-10-11");
    expect(dias.map(dia => dia.estado)).toEqual(["SEM_ANIMAIS_ELEGIVEIS", "ELEGIVEIS", "SEM_ANIMAIS_ELEGIVEIS"]);
    db.categoriaAnimal.findMany.mockResolvedValue([crescimento, { ...crescimento, id: "outra", chavePadrao: null, ordem: 1 }]);
    expect((await consultarPopulacaoPeriodoLeiteTx(tx, 1, "2026-10-09", "2026-10-09"))[0].potenciais).toEqual(["F01"]);
  });
  it("parto e lactação futuros não retroagem ao nascimento, nem a categoria esconde a lactação própria", async () => {
    const { tx, db, vinculo } = plantel();
    db.$queryRaw.mockResolvedValue([{ ...vinculo, primeiroParto: d("2026-10-10") }]);
    db.lactacaoAnimal.findMany.mockResolvedValue([{ id: "l", animalId: "F01", inicio: d("2026-10-11"), encerradaEm: null }]);
    const dias = await consultarPopulacaoPeriodoLeiteTx(tx, 1, "2026-10-09", "2026-10-11");
    expect(dias).toMatchObject([
      { estado: "SEM_ANIMAIS_ELEGIVEIS", potenciais: [], elegiveis: [] },
      { potenciais: ["F01"], elegiveis: [] },
      { potenciais: [], elegiveis: ["F01"] },
    ]);
    db.$queryRaw.mockResolvedValue([{ ...vinculo, primeiraDeclaracao: "2026-10-10" }]);
    expect((await consultarPopulacaoPeriodoLeiteTx(tx, 1, "2026-10-09", "2026-10-10")).map(d => d.potenciais)).toEqual([[], ["F01"]]);
  });
  it("não presume histórico com nascimento estimado, data incompatível, parto anterior ou categoria desativada", async () => {
    const { tx, db, cria, vinculo, crescimento } = plantel();
    const animais = [{ ...cria, nascimentoEstimado: true }, { ...cria, id: "saldo", partosAntesDaEntrada: 1 }];
    db.animal.findMany.mockResolvedValue(animais);
    const potenciais = async () => (await consultarPopulacaoPeriodoLeiteTx(tx, 1, "2026-10-01", "2026-10-01"))[0].potenciais;
    expect(await potenciais()).toEqual(["F01", "saldo"]);
    expect(db.$queryRaw).not.toHaveBeenCalled();
    db.animal.findMany.mockResolvedValue([cria]);
    db.$queryRaw.mockResolvedValueOnce([{ ...vinculo, nascimento: d("2026-04-16") }]);
    expect(await potenciais()).toEqual(["F01"]);
    db.categoriaAnimal.findMany.mockResolvedValue([{ ...crescimento, ativo: false }]);
    expect(await potenciais()).toEqual(["F01"]);
  });
});

it('no parto e na secagem entre ordenhas, inclui a vaca só no turno dentro da lactação', async () => {
  const entrada = d('2026-10-10'), saida = d('2026-10-11');
  const { db, tx } = banco("LEITE");
  const lactacao = { id: "l", animalId: "vaca", inicio: entrada, encerradaEm: saida, inicioHorario: "14:00", encerramentoHorario: "14:00" };
  db.lactacaoAnimal.findMany.mockImplementation(vi.fn().mockResolvedValue([lactacao]));
  const sessoes = [{ id: "manha", horario: "07:00" }, { id: "tarde", horario: "14:00" }];
  const turnos = new Map([[+entrada, sessoes], [+saida, sessoes]]);
  const dias = await consultarPopulacaoPeriodoLeiteTx(tx, 1, "2026-10-10", "2026-10-11", undefined, turnos);
  expect(dias.map(d => d.elegiveis)).toEqual([["vaca"], ["vaca"]]);
  expect(dias.map(d => [d.porSessao?.get("manha"), d.porSessao?.get("tarde")])).toEqual([[[], ["vaca"]], [["vaca"], []]]);
  expect(db.lactacaoAnimal.findMany).toHaveBeenCalledTimes(1);
  expect(db.configuracaoOrdenha.findMany).not.toHaveBeenCalled();
});

describe("intervalos de lactação em dia sem folha", () => {
  const data = "2026-10-10", anterior = d("2026-01-01");
  const lactacao = { id: "l", animalId: "vaca", inicio: anterior, encerradaEm: d(data), encerramentoHorario: "14:00" };
  const versao = (desde: string, ...horarios: (string | null)[]) => ({
    vigenteDesde: d(desde), ordenhas: horarios.map((horario, i) => ({ posicaoId: String(i), horario })),
  });
  it.each([
    ["secagem depois da ordenha", null, "14:00", "06:00", true],
    ["secagem na hora da ordenha", null, "14:00", "14:00", false],
    ["secagem antes da primeira ordenha", null, "04:00", "06:00", false],
    ["secagem sem hora segue a regra de data", null, null, "06:00", false],
    ["parto antes da ordenha", "04:00", null, "06:00", true],
    ["parto na hora da ordenha", "06:00", null, "06:00", true],
    ["parto depois da última ordenha", "20:00", null, "17:00", false],
    ["começo e fim no dia com turno dentro", "06:00", "14:00", "07:00", true],
    ["começo e fim no dia sem turno dentro", "06:00", "14:00", "17:00", false],
  ] as const)("%s", async (_, inicioHorario, encerramentoHorario, horario, elegivel) => {
    const { tx, db } = banco("LEITE");
    db.lactacaoAnimal.findMany.mockImplementation(vi.fn().mockResolvedValue([{
      ...lactacao, inicio: inicioHorario ? d(data) : anterior, inicioHorario,
      encerradaEm: inicioHorario && !encerramentoHorario ? null : d(data), encerramentoHorario,
    }]));
    db.configuracaoOrdenha.findMany.mockResolvedValue([versao(data, horario)]);
    const [dia] = await consultarPopulacaoPeriodoLeiteTx(tx, 1, data, data);
    expect(dia).toMatchObject({ estado: elegivel ? "ELEGIVEIS" : "SEM_ANIMAIS_ELEGIVEIS", elegiveis: elegivel ? ["vaca"] : [], potenciais: [] });
    expect(dia.porSessao).toBeUndefined();
  });
  it("usa a versão vigente em cada dia e consulta os horários apenas uma vez", async () => {
    const { tx, db } = banco("LEITE");
    db.lactacaoAnimal.findMany.mockImplementation(vi.fn().mockResolvedValue([{
      ...lactacao, inicio: d("2026-10-09"), inicioHorario: "14:00",
    }]));
    db.configuracaoOrdenha.findMany.mockResolvedValue([versao(data, "06:00"), versao("2026-01-01", "17:00")]);
    const dias = await consultarPopulacaoPeriodoLeiteTx(tx, 1, "2026-10-09", "2026-10-11");
    expect(dias.map(dia => dia.elegiveis)).toEqual([["vaca"], ["vaca"], []]);
    expect(db.configuracaoOrdenha.findMany).toHaveBeenCalledTimes(1);
    expect(db.configuracaoOrdenha.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { propriedadeId: 1, vigenteDesde: { lte: d(data) } }, orderBy: { vigenteDesde: "desc" },
    }));
  });
  it("o filtro exige só a ordenha escolhida, na posição que existia na data", async () => {
    const { tx, db } = banco("LEITE");
    db.lactacaoAnimal.findMany.mockImplementation(vi.fn().mockResolvedValue([lactacao]));
    db.configuracaoOrdenha.findMany.mockResolvedValue([versao(data, "06:00", "17:00")]);
    for (const posicaoId of ["0", "1", "2"]) {
      const [dia] = await consultarPopulacaoPeriodoLeiteTx(tx, 1, data, data, undefined, undefined, posicaoId);
      expect(dia.estado).toBe(posicaoId === "0" ? "ELEGIVEIS" : "SEM_ANIMAIS_ELEGIVEIS");
    }
  });
  it("horário de turno desconhecido não comprova produção nem dia vazio, salvo secagem à meia-noite", async () => {
    const { tx, db } = banco("LEITE");
    db.lactacaoAnimal.findMany.mockImplementation(vi.fn().mockResolvedValue([lactacao]));
    const conferir = async () => (await consultarPopulacaoPeriodoLeiteTx(tx, 1, data, data))[0];
    expect(await conferir()).toMatchObject({ estado: "ELEGIVEIS", elegiveis: [], potenciais: ["vaca"] });
    db.configuracaoOrdenha.findMany.mockResolvedValue([versao(data, "17:00", null)]);
    expect(await conferir()).toMatchObject({ estado: "ELEGIVEIS", elegiveis: [], potenciais: ["vaca"] });
    db.lactacaoAnimal.findMany.mockImplementation(vi.fn().mockResolvedValue([{ ...lactacao, encerramentoHorario: "00:00" }]));
    expect(await conferir()).toMatchObject({ estado: "SEM_ANIMAIS_ELEGIVEIS", elegiveis: [], potenciais: [] });
  });
  it.each([
    ["NORMAL", false, "06:00", false],
    ["NATIMORTO", false, "17:00", true],
    ["NATIMORTO", false, "06:00", false],
    ["ABORTO", false, "17:00", false],
    ["ABORTO", true, "17:00", true],
    ["ABORTO", true, "06:00", false],
  ] as const)("parte do registro de %s (abertura manual %s) até o turno de %s", async (tipo, manual, horario, elegivel) => {
    const { db, animal } = banco("LEITE");
    const lactacoes: LactacaoContextoLeite[] = [{ ...lactacao, encerradaEm: d("2026-09-01") }];
    const origem = {
      ...db, finalidadeAnimal: { findMany: async () => animal.destinos }, baixaAnimal: { findMany: async () => [] },
      auditoriaPecuaria: { create: vi.fn() },
      lactacaoAnimal: {
        findFirst: async () => null, findMany: async () => lactacoes,
        create: ({ data }: { data: Omit<LactacaoContextoLeite, "id" | "encerradaEm"> }) => {
          const nova = { ...data, id: "nova", encerradaEm: null };
          lactacoes.push(nova);
          return nova;
        },
      },
    };
    const tx = origem as unknown as Prisma.TransactionClient;
    db.configuracaoOrdenha.findMany.mockResolvedValue([versao(data, horario)]);
    await aplicarLactacaoPartoTx(tx, {
      id: "parto", animalId: animal.id, data: d(data), ocorridoEm: d(data + "T17:00:00Z"), tipo,
    }, 1, manual, null);
    expect(lactacoes).toHaveLength(tipo === "ABORTO" && !manual ? 1 : 2);
    const [dia] = await consultarPopulacaoPeriodoLeiteTx(tx, 1, data, data);
    expect(dia).toMatchObject({ estado: elegivel ? "ELEGIVEIS" : "SEM_ANIMAIS_ELEGIVEIS", elegiveis: elegivel ? ["vaca"] : [], potenciais: [] });
  });
  it("virada de lactação por parto no dia conta a mãe uma única vez", async () => {
    const { tx, db } = banco("LEITE");
    db.lactacaoAnimal.findMany.mockImplementation(vi.fn().mockResolvedValue([lactacao, {
      id: "nova", animalId: "vaca", inicio: d(data), inicioHorario: "14:00", encerradaEm: null,
    }]));
    db.configuracaoOrdenha.findMany.mockResolvedValue([versao(data, "06:00", "14:00", "17:00")]);
    const [dia] = await consultarPopulacaoPeriodoLeiteTx(tx, 1, data, data);
    expect(dia).toMatchObject({ elegiveis: ["vaca"], potenciais: [] });
  });
});

describe("intervalos estáveis do calendário", () => {
  it("mantém cada sessão e revalida a troca de sítio, a secagem, a finalidade e a baixa", async () => {
    const { animal, tx, db } = banco("LEITE");
    const data = (dia: number) => d(`2026-10-${dia}`);
    animal.localizacoes[0].ate = data(13);
    animal.localizacoes.push(
      { id: "fora", propriedadeId: 2, desde: data(13), ate: data(14) },
      { id: "volta", propriedadeId: 1, desde: data(14), ate: data(24) },
    );
    animal.destinos[0].ate = data(19);
    animal.destinos.push({ id: "nova", aptidao: "LEITE", desde: data(20), ate: data(24) });
    animal.baixas.push({ id: "baixa", data: data(24), localizacaoFechadaId: "volta", destinoFechadoId: "nova" });
    db.lactacaoAnimal.findMany.mockImplementation(vi.fn().mockResolvedValue([
      { id: "l", animalId: "vaca", inicio: data(10), encerradaEm: data(17), encerramentoHorario: "12:00" },
      { id: "nova", animalId: "vaca", inicio: data(18), inicioHorario: "12:00", encerradaEm: null },
    ]));
    const sessoes = [{ id: "am", horario: "06:00" }, { id: "pm", horario: "17:00" }];
    const turnos = new Map(Array.from({ length: 16 }, (_, i) => [+data(i + 10), sessoes] as const));
    const dias = await consultarPopulacaoPeriodoLeiteTx(tx, 1, "2026-10-10", "2026-10-25", undefined, turnos);
    for (const [i, dia] of dias.entries()) {
      const n = i + 10;
      const elegiveis = [13, 19, 25].includes(n) ? [] : ["vaca"];
      expect(dia.elegiveis, dia.data).toEqual(elegiveis);
      expect(dia.pendentes, dia.data).toEqual(n === 19 ? ["vaca"] : []);
      expect(dia.porSessao?.get("am"), dia.data).toEqual(n === 18 ? [] : elegiveis);
      expect(dia.porSessao?.get("pm"), dia.data).toEqual(n === 17 ? [] : elegiveis);
    }
  });
  it("não reaproveita o dia anterior se uma segunda lactação sobreposta começa", async () => {
    const { tx, db } = banco("LEITE");
    db.lactacaoAnimal.findMany.mockImplementation(vi.fn().mockResolvedValue([
      { id: "l", animalId: "vaca", inicio: d("2026-01-01"), encerradaEm: null },
      { id: "conflito", animalId: "vaca", inicio: d("2026-10-12"), encerradaEm: null },
    ]));
    const dias = await consultarPopulacaoPeriodoLeiteTx(tx, 1, "2026-10-10", "2026-10-13");
    expect(dias.map(dia => dia.potenciais)).toEqual([[], [], ["vaca"], ["vaca"]]);
  });
});
