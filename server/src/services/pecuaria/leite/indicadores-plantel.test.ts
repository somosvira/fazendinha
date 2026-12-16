import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { contarPlantelLeite, calcularMediaPlantelDia, resumirMediaPlantel } from "./indicadores-plantel.calc.js";
import { consultarPlantelLeiteTx } from "./indicadores-plantel.js";

type Animal = Parameters<typeof contarPlantelLeite>[0][number];
type Lactacao = Animal["LactacaoAnimal"][number];
const d = (data: string) => new Date(data);
const dia = "2026-10-10";
const base: Lactacao = {
  inicio: d("2026-01-01"), inicioHorario: null, encerradaEm: null, encerramentoHorario: null,
  encerramentoPorPartoId: null, PartoAnimal: null,
};
const vaca = (lactacao: Partial<Lactacao> = {}): Animal => ({
  dataEntrada: d("2025-01-01"), dataNascimento: d("2021-01-01"),
  baixas: [], destinos: [{ id: "leite", desde: d("2025-01-01"), ate: null, aptidao: "LEITE" }],
  localizacoes: [{ id: "a", desde: d("2025-01-01"), ate: null, propriedadeId: 1 }],
  LactacaoAnimal: [{ ...base, ...lactacao }],
});
const contagem = (animais: Animal[], sitios = [1]) => contarPlantelLeite(animais, sitios, dia, dia).get(dia)!;
describe("Plantel na hora local da fazenda", () => {
  it.each([["11:59",1,0], ["12:00",1,0], ["12:01",0,1], ["23:59",0,1], [null,1,0]] as const)(
    "parte e seca às %s preservando a data do fato", (hora, entra, permanece) => {
      expect(contagem([vaca({ inicio: d(dia), inicioHorario: hora })])).toMatchObject({ vacasLactantes: entra, horarioEstimado: !hora });
      expect(contagem([vaca({ encerradaEm: d(dia), encerramentoHorario: hora })])).toMatchObject({ vacasLactantes: permanece, horarioEstimado: !hora });
    });
  it("usa o horário do parto histórico no fuso da fazenda quando disponível", () => {
    const a = vaca({ inicio: d(dia), PartoAnimal: {
      status: "VALIDO", data: d(dia), ocorridoEm: d("2026-10-10T14:50:00Z"), horarioEstimado: true,
    } });
    expect(contagem([a])).toMatchObject({ vacasLactantes: 1, horarioEstimado: true });
    a.LactacaoAnimal[0].PartoAnimal!.ocorridoEm = d("2026-10-10T15:01:00Z");
    expect(contagem([a]).vacasLactantes).toBe(0);
  });
  it("preserva a única vaca quando o início seguinte coincide com o encerramento", () => {
    const a = vaca({ encerradaEm: d(dia), encerramentoHorario: "16:00" });
    a.LactacaoAnimal.push({ ...base, inicio: d(dia), inicioHorario: "16:00" });
    expect(contagem([a])).toMatchObject({ vacasLactantes: 1, emRevisao: false });
  });
  it("conta uma vez por transferência e considera a finalidade e a entrada na data", () => {
    const a = vaca(), outra = vaca(), comprada = vaca();
    a.localizacoes[0].ate = d(dia);
    a.localizacoes.push({ id: "b", propriedadeId: 2, desde: d(dia), ate: null });
    outra.destinos[0].aptidao = "REPRODUCAO";
    comprada.dataEntrada = d("2026-11-01");
    expect(contagem([a, outra, comprada], [1, 2]).vacasLactantes).toBe(1);
    expect(contagem([a, outra, comprada], [1]).vacasLactantes).toBe(0);
    expect(contagem([a, outra, comprada], [2]).vacasLactantes).toBe(1);
  });
  it("respeita a baixa comprovada e não duplica intervalos sobrepostos", () => {
    const baixa = vaca(), conflito = vaca();
    baixa.baixas.push({ data: d("2026-10-09"), localizacaoFechadaId: "a" });
    conflito.LactacaoAnimal.push(base);
    const total = contagem([baixa, conflito]);
    expect(total).toMatchObject({ vacasLactantes: 1, emRevisao: true });
    expect(calcularMediaPlantelDia(total, 500).mediaPorLactante).toBeNull();
  });
});
describe("Correção de secagem retroativa e cobertura", () => {
  it("reconstrói os 55 dias pendentes após regularização, mantendo os litros e a nova lactação", async () => {
    const matriz = vaca({ encerradaEm: d("2026-12-04"), encerramentoPorPartoId: "parto-2", encerramentoHorario: "08:00" });
    matriz.LactacaoAnimal.push({ ...base, inicio: d("2026-12-04"), inicioHorario: "08:00" });
    const findMany = vi.fn(async () => [matriz, vaca()]);
    const tx = { animal: { findMany } } as unknown as Prisma.TransactionClient;
    const consultar = async () => Array.from((await consultarPlantelLeiteTx(tx, [1], dia, "2026-12-04")).values(),
      p => calcularMediaPlantelDia(p, 20));
    const antes = await consultar();
    expect(antes).toHaveLength(56);
    expect(antes.slice(0, 55).every(x => x.estado === "EM_REVISAO" && x.mediaPorLactante === null)).toBe(true);
    expect(antes[55].mediaPorLactante).toBe(10);
    Object.assign(matriz.LactacaoAnimal[0], { encerradaEm: d(dia), encerramentoPorPartoId: null });
    const depois = await consultar();
    expect(depois.map(x => x.litrosPlantel)).toEqual(antes.map(x => x.litrosPlantel));
    expect(depois.slice(0,55).every(x => x.mediaPorLactante === 20)).toBe(true);
    expect(depois[55].mediaPorLactante).toBe(10);
    expect(findMany).toHaveBeenCalledTimes(2);
  });
  it("soma litros e vacas-dia das mesmas datas com zero medido, sem dias vazios ou pendentes", () => {
    const p = contagem([vaca(), vaca()]);
    const dias = [
      calcularMediaPlantelDia(p, 42), calcularMediaPlantelDia({ ...p, vacasLactantes: 1 }, 0),
      calcularMediaPlantelDia(p, null), calcularMediaPlantelDia(p, 200, false),
      calcularMediaPlantelDia({ ...p, emRevisao: true }, 200),
      calcularMediaPlantelDia({ ...p, vacasLactantes: 0 }, 100),
    ];
    expect(resumirMediaPlantel(dias)).toEqual({
      diasConsultados: 6, diasValidos: 2, vacasDia: 3, litrosPlantel: 42,
      mediaPorLactante: 14, emRevisao: true, horarioEstimado: false,
    });
    expect(resumirMediaPlantel(dias.slice(2)).mediaPorLactante).toBeNull();
  });
});
