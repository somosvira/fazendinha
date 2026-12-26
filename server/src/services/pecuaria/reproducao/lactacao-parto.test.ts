import { randomUUID } from "node:crypto";
import type { Animal, LactacaoAnimal, PartoAnimal, Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  aplicarLactacaoPartoTx, conferirHorasLactacao, conferirIntervaloLactacaoTx, horarioDaFazenda,
  lactacaoNoEscopo, revisarLactacaoPartoTx, validarAberturaManualTx,
} from "./lactacao-parto.js";
import { normalizarDetalhesParto } from "./partos.js";
import { reverterAberturaTx, reversaoAberturaSchema } from "./lactacoes.js";
import { encerramentoLactacaoSchema } from "./peso-secagem.schemas.js";
import { conferirAnimalNoFato } from "../fatos.js";
import { conferirLactacaoComProducaoTx } from "../leite/guardas.js";

vi.mock("./alertas/produtor.js", () => ({ reconciliarAvisoSecagemAnimalTx: vi.fn() }));
vi.mock("../fatos.js", () => ({ conferirAnimalNoFato: vi.fn() }));
vi.mock("../leite/guardas.js", () => ({ conferirLactacaoComProducaoTx: vi.fn() }));

const data = new Date("2026-04-11");
const matriz = { id: "a", sexo: "F", dataNascimento: new Date("2020-03-01"), dataEntrada: new Date("2025-07-01"), origem: "COMPRADO" };
const parto = { id: "p", animalId: matriz.id, data, ocorridoEm: new Date("2026-04-12T02:50Z"), tipo: "NORMAL" };
const anterior = { id: "l1", animalId: matriz.id, propriedadeId: 1, inicio: new Date("2025-07-01"),
  inicioHorario: null, encerradaEm: null, versao: 1, partoId: "p1", criadoPorId: 5, referenciaExterna: "externa" };
const finalidade = { id: "d", desde: matriz.dataEntrada, ate: null, aptidao: "LEITE" };
function banco() {
  const db = {
    animal: { findUnique: vi.fn().mockResolvedValue(matriz) },
    finalidadeAnimal: { findMany: vi.fn().mockResolvedValue([finalidade]) },
    baixaAnimal: { findMany: vi.fn().mockResolvedValue([]) },
    partoAnimal: { findFirst: vi.fn().mockResolvedValue(parto) },
    lactacaoAnimal: {
      findFirst: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockImplementation(({ data }) => ({ id: "nova", ...data })),
      update: vi.fn().mockImplementation(({ data }) => ({ ...anterior, ...data })),
    },
    afericaoReferenciaLeite: { findFirst: vi.fn().mockResolvedValue(null) },
    auditoriaPecuaria: { create: vi.fn() },
  };
  return { ...db, tx: db as unknown as Prisma.TransactionClient };
}
beforeEach(() => { vi.resetAllMocks(); });
describe("produção vinculada ao parto da matriz", () => {
  it.each(["NORMAL", "DISTOCICO", "NASCIMENTO", "NATIMORTO"])("abre automaticamente apesar do false legado em %s", async tipo => {
    const { tx, lactacaoAnimal } = banco();
    await aplicarLactacaoPartoTx(tx, { ...parto, tipo }, 2, false, 4);
    expect(lactacaoAnimal.create).toHaveBeenCalledTimes(1);
    expect(lactacaoAnimal.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      animalId: matriz.id, partoId: parto.id, inicio: data, inicioHorario: "23:50", propriedadeId: 2, origem: "PARTO_AUTOMATICO",
    }) });
  });
  it("mantém a lactação existente após aborto e impede sobreposição até na escolha manual", async () => {
    const { tx, lactacaoAnimal } = banco();
    lactacaoAnimal.findFirst.mockResolvedValue(anterior);
    const aborto = { ...parto, tipo: "ABORTO" };
    await aplicarLactacaoPartoTx(tx, aborto, 2, false, 4);
    await expect(aplicarLactacaoPartoTx(tx, aborto, 2, true, 4)).rejects.toThrow(/sobrepõe/);
    expect(lactacaoAnimal.update).not.toHaveBeenCalled();
    expect(lactacaoAnimal.create).not.toHaveBeenCalled();
    lactacaoAnimal.findFirst.mockResolvedValue(null);
    await aplicarLactacaoPartoTx(tx, aborto, 2, true, 4);
    expect(lactacaoAnimal.create).toHaveBeenCalledWith({ data: expect.objectContaining({ origem: "ABORTO_INFORMADO" }) });
  });
  it("fecha antes de abrir, no mesmo instante, e não declara secagem pelo parto", async () => {
    const { tx, lactacaoAnimal, auditoriaPecuaria } = banco();
    lactacaoAnimal.findFirst.mockResolvedValue(anterior);
    await aplicarLactacaoPartoTx(tx, parto, 2, false, 4);
    expect(lactacaoAnimal.update.mock.invocationCallOrder[0]).toBeLessThan(lactacaoAnimal.create.mock.invocationCallOrder[0]);
    expect(lactacaoAnimal.update).toHaveBeenCalledWith({
      where: { id: "l1", versao: 1, encerradaEm: null },
      data: expect.objectContaining({ encerramentoPorPartoId: "p", encerradaEm: data, encerramentoHorario: "23:50", encerramentoPropriedadeId: 2 }),
    });
    expect(auditoriaPecuaria.create).toHaveBeenCalledTimes(2);
    expect(auditoriaPecuaria.create.mock.calls[0][0].data.antes).toMatchObject({ propriedadeId: null, partoId: null });
  });
  it("confirma ausência de período seco no encerramento da virada e não registra uma secagem", async () => {
    const { tx, lactacaoAnimal, auditoriaPecuaria } = banco();
    lactacaoAnimal.findFirst.mockResolvedValue(anterior);
    const motivo = "Matriz continuou em produção";
    await aplicarLactacaoPartoTx(tx, parto, 2, false, 4, motivo);
    expect(lactacaoAnimal.update).toHaveBeenCalledWith({ where: { id: "l1", versao: 1, encerradaEm: null },
      data: expect.objectContaining({ encerramentoPorPartoId: null, encerradaEm: data, motivoEncerramento: motivo }) });
    expect(auditoriaPecuaria.create.mock.calls[0][0].data.acao).toBe("CONFIRMACAO_SEM_PERIODO_SECO");
  });
  it("não descarta a decisão informada de ausência de período seco sem abertura de lactação", async () => {
    const { tx, lactacaoAnimal, finalidadeAnimal } = banco();
    await expect(aplicarLactacaoPartoTx(tx, { ...parto, tipo: "ABORTO" }, 2, false, 4, "Sem secagem")).rejects.toMatchObject({ campo: "lactacaoAnterior" });
    finalidadeAnimal.findMany.mockResolvedValue([{ ...finalidade, aptidao: "CORTE" }]);
    await expect(aplicarLactacaoPartoTx(tx, parto, 2, false, 4, "Sem secagem")).rejects.toMatchObject({ code: "VALIDACAO" });
    expect(lactacaoAnimal.update).not.toHaveBeenCalled();
    expect(lactacaoAnimal.create).not.toHaveBeenCalled();
  });
  it("não grava a virada sobre leite já medido ou início posterior", async () => {
    const { tx, lactacaoAnimal } = banco();
    lactacaoAnimal.findFirst.mockResolvedValueOnce(anterior).mockResolvedValueOnce({ ...anterior, inicio: data });
    vi.mocked(conferirLactacaoComProducaoTx).mockRejectedValueOnce(new Error("litros a conferir"));
    await expect(aplicarLactacaoPartoTx(tx, parto, 2, false, 4)).rejects.toThrow(/litros/);
    await expect(aplicarLactacaoPartoTx(tx, parto, 2, false, 4)).rejects.toThrow(/sobrepõe/);
    expect(lactacaoAnimal.update).not.toHaveBeenCalled();
    expect(lactacaoAnimal.create).not.toHaveBeenCalled();
  });
  it.each(["CORTE", "REPRODUCAO"])("preserva a finalidade %s e rejeita tentativa de forçar produção", async aptidao => {
    const { tx, finalidadeAnimal, lactacaoAnimal } = banco();
    finalidadeAnimal.findMany.mockResolvedValue([{ ...finalidade, aptidao }]);
    await aplicarLactacaoPartoTx(tx, parto, 2, false, 4);
    await expect(aplicarLactacaoPartoTx(tx, parto, 2, true, 4)).rejects.toThrow(/finalidade/);
    expect(lactacaoAnimal.create).not.toHaveBeenCalled();
  });
  it("revisar observação ou hora após reversão não recria a lactação", async () => {
    const { tx, lactacaoAnimal } = banco();
    await revisarLactacaoPartoTx(tx, parto, parto, 2, 4);
    await revisarLactacaoPartoTx(tx, parto, { ...parto, ocorridoEm: null }, 2, 4);
    expect(lactacaoAnimal.create).not.toHaveBeenCalled();
  });
  it("ao alterar a hora, ajusta a abertura e a virada pendente", async () => {
    const { tx, lactacaoAnimal } = banco();
    lactacaoAnimal.findFirst.mockResolvedValueOnce({ ...anterior, id: "nova", inicio: data })
      .mockResolvedValueOnce({ ...anterior, encerradaEm: data, encerramentoPorPartoId: parto.id });
    await revisarLactacaoPartoTx(tx, parto, { ...parto, ocorridoEm: new Date("2026-04-11T15:04Z") }, 2, 4);
    expect(lactacaoAnimal.update.mock.calls.map(c => c[0].data)).toMatchObject([{ encerramentoHorario: "12:04" }, { inicioHorario: "12:04" }]);
  });
  it("requer reversão explícita antes de transformar nascimento com lactação em aborto", async () => {
    const { tx, lactacaoAnimal } = banco();
    lactacaoAnimal.findFirst.mockResolvedValue(anterior);
    await expect(revisarLactacaoPartoTx(tx, parto, { ...parto, tipo: "ABORTO" }, 2, 4)).rejects.toThrow(/reverta/);
    expect(normalizarDetalhesParto({ desfecho: "NASCIMENTO" }, "2026-04-11",
      { ...parto, desfecho: "ABORTO", tipo: "ABORTO" } as PartoAnimal)).toMatchObject({ tipo: "NASCIMENTO" });
  });
});
describe("limites da lactação e registro histórico", () => {
  it("aceita a compra em lactação, sem simular um parto ou localização antes da chegada", async () => {
    const { tx, partoAnimal } = banco();
    const inicio = new Date("2025-05-01");
    await expect(validarAberturaManualTx(tx, "a", 2, inicio, null)).resolves.toMatchObject({ naCompra: true });
    expect(conferirAnimalNoFato).toHaveBeenCalledWith(tx, "a", 2, matriz.dataEntrada);
    expect(partoAnimal.findFirst).not.toHaveBeenCalled();
    await expect(validarAberturaManualTx(tx, "a", 2, inicio, new Date("2025-06-01"))).rejects.toThrow(/entrada/);
  });
  it("exige um parto próprio e válido na abertura fora da compra", async () => {
    const { tx, animal, partoAnimal } = banco();
    await expect(validarAberturaManualTx(tx, "a", 2, data, null)).rejects.toThrow(/parto/);
    animal.findUnique.mockResolvedValue({ ...matriz, origem: "NASCIDO" });
    await expect(validarAberturaManualTx(tx, "a", 2, data, null)).rejects.toThrow(/parto/);
    await expect(validarAberturaManualTx(tx, "a", 2, data, null, "p")).resolves.toMatchObject({ horarioParto: "23:50" });
    expect(partoAnimal.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "p", animalId: "a", status: "VALIDO", data: { lte: data } } }));
    partoAnimal.findFirst.mockResolvedValue(null);
    await expect(validarAberturaManualTx(tx, "a", 2, data, null, "outra")).rejects.toThrow(/parto/);
  });
  it("não permite que a secagem ultrapasse a hora da próxima abertura", async () => {
    const { tx, lactacaoAnimal } = banco();
    lactacaoAnimal.findMany.mockResolvedValue([{ ...anterior, inicio: data, inicioHorario: "12:00" }]);
    await expect(conferirIntervaloLactacaoTx(tx, "a", anterior.inicio, data, "l1", null, "12:01")).rejects.toThrow(/sobrepõe/);
    await expect(conferirIntervaloLactacaoTx(tx, "a", anterior.inicio, data, "l1", null, "12:00")).resolves.toBeUndefined();
    expect(() => conferirHorasLactacao(data, "12:00", data, "11:59")).toThrow(/posterior/);
    expect(() => conferirHorasLactacao(data, null, null, "11:59")).toThrow(/data/);
    expect(horarioDaFazenda(new Date("2026-02-13T03:00Z"))).toBe("00:00");
  });
  it("exige motivo para reversão e recusa horário impossível", () => {
    const input = { propriedadeId: 3, chave: randomUUID(), animalId: randomUUID(), motivo: "   " };
    expect(reversaoAberturaSchema.safeParse(input).success).toBe(false);
    expect(encerramentoLactacaoSchema.safeParse({ propriedadeId: 1, motivo: "Secagem manual", data: "2025-01-01", horario: "24:00" }).success).toBe(false);
  });
  it("o sítio de origem vê as datas sem os dados internos do destino", () => {
    const item = { ...anterior, encerradaEm: data, encerramentoPropriedadeId: 2, partoDeclaradoId: "documento", motivoEncerramento: "Informação local" } as LactacaoAnimal;
    expect(lactacaoNoEscopo(item, 1)).toMatchObject({ encerradaEm: data, motivoEncerramento: null, encerramentoPropriedadeId: null });
    expect(lactacaoNoEscopo(item, 2)).toMatchObject({ encerradaEm: data, referenciaExterna: null, criadoPorId: null, partoId: null, partoDeclaradoId: null });
  });
});

it("bloqueia a correção do parto para 11h sobre encerramento já confirmado às 14h", async () => {
  const { tx, lactacaoAnimal } = banco();
  lactacaoAnimal.findFirst.mockResolvedValueOnce({ ...anterior, id: "nova", inicio: data, inicioHorario: "14:00" });
  lactacaoAnimal.findMany.mockResolvedValue([{ ...anterior, encerradaEm: data, encerramentoHorario: "14:00" }]);
  const antes = { ...parto, ocorridoEm: new Date("2026-04-11T17:00Z") };
  await expect(revisarLactacaoPartoTx(tx, antes, { ...antes, ocorridoEm: new Date("2026-04-11T14:00Z") }, 2, 4))
    .rejects.toThrow(/sobrepõe/);
  expect(lactacaoAnimal.update).not.toHaveBeenCalled();
});

it.each([
  { caso: "participante de outro sítio", sitio: 2, estado: "PENDENTE", confirmada: false },
  { caso: "aferição medida e depois excluída", sitio: 1, estado: "MEDIDO", confirmada: false },
  { caso: "ordenha confirmada", sitio: 1, estado: "PENDENTE", confirmada: true },
])("reversão não desfaz $caso", async ({ sitio, estado, confirmada }) => {
  vi.mocked(conferirAnimalNoFato).mockResolvedValue(matriz as Animal);
  const db = banco();
  db.lactacaoAnimal.findFirst.mockResolvedValue({ ...anterior,
    _count: { participacoesProducaoLeite: 1, controlesHistoricosLeite: 0, vinculosPesagemSecagem: 0 } });
  const vinculo = { animalId: "a", excluidoEm: data, dia: { propriedadeId: sitio, sessoes: [{ id: "s" }] },
    medicoes: [{ estado, litros: estado === "MEDIDO" ? 11 : null, _count: { origensEstoque: 0 } }] };
  const tx = {
    ...db, $executeRaw: vi.fn(), $queryRaw: vi.fn().mockResolvedValue([]),
    requisicaoPecuaria: { findUnique: vi.fn().mockResolvedValue(null) },
    medicaoLeite: { findFirst: vi.fn().mockResolvedValue(null) },
    participanteProducaoLeite: { findMany: vi.fn().mockResolvedValue([vinculo]), updateMany: vi.fn() },
    entradaProducaoLeite: { findFirst: vi.fn().mockResolvedValue(confirmada ? { id: "entrada" } : null) },
    lactacaoAnimal: { ...db.lactacaoAnimal, delete: vi.fn() },
  };
  const input = { animalId: "a", propriedadeId: 1, chave: randomUUID(), motivo: "Solicitação de revisão da abertura" };
  await expect(reverterAberturaTx(tx as unknown as Prisma.TransactionClient, "l1", input, 7)).rejects.toMatchObject({ code: "CONFLITO" });
  expect(tx.participanteProducaoLeite.updateMany).not.toHaveBeenCalled();
  expect(tx.lactacaoAnimal.delete).not.toHaveBeenCalled();
});

it.each([
  { caso: "origem anterior", horario: "07:00", vinculo: "antiga", medicao: false, permite: true },
  { caso: "medição individual da nova em participação anterior", horario: "07:00", vinculo: "antiga", medicao: true, permite: false },
  { caso: "origem geral da tarde", horario: "15:00", vinculo: null, medicao: false, permite: false },
  { caso: "evidência explícita da nova", horario: "07:00", vinculo: "nova", medicao: false, permite: false },
])("avalia reversão da abertura às 14h com $caso", async ({ horario, vinculo, medicao, permite }) => {
  vi.mocked(conferirAnimalNoFato).mockResolvedValue(matriz as Animal);
  const db = banco();
  db.lactacaoAnimal.findFirst.mockResolvedValue({ ...anterior, id: "nova", inicio: data, inicioHorario: "14:00",
    _count: { participacoesProducaoLeite: 0, controlesHistoricosLeite: 0, vinculosPesagemSecagem: 0 } });
  const tx = {
    ...db, $executeRaw: vi.fn(), $queryRaw: vi.fn().mockResolvedValue([{
      animalId: "a", propriedadeId: 1, data, horario, entradaId: vinculo ? "entrada" : null,
      evidencia: vinculo && { animalId: "a", finalidadeId: "f", localizacaoId: "l", lactacaoId: vinculo },
    }]),
    requisicaoPecuaria: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
    medicaoLeite: { findFirst: vi.fn().mockResolvedValue(medicao ? { id: "medida" } : null) },
    lactacaoAnimal: { ...db.lactacaoAnimal, delete: vi.fn() },
  };
  const input = { animalId: "a", propriedadeId: 1, chave: randomUUID(), motivo: "Abertura equivocada após o parto" };
  const resultado = reverterAberturaTx(tx as unknown as Prisma.TransactionClient, "nova", input, 7);
  if (permite) await expect(resultado).resolves.toMatchObject({ revertida: true });
  else await expect(resultado).rejects.toMatchObject({ code: "CONFLITO" });
  expect(tx.medicaoLeite.findFirst).toHaveBeenCalledWith({ where: { lactacaoId: "nova" }, select: { id: true } });
  expect(tx.lactacaoAnimal.delete).toHaveBeenCalledTimes(permite ? 1 : 0);
});
