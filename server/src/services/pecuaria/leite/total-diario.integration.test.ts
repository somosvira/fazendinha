import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Prisma } from "@prisma/client";
import { exigirBancoIntegracaoPecuaria } from "../../../lib/banco-pecuaria-integration.fixture.js";
import { prisma } from "../../../db.js";
import { criarPartoTx, corrigirLactacaoTx, encerrarLactacaoTx } from "../reproducao/registros.js";
import { gravarTotalDiarioTx, lerTotalDiarioTx, totalDiarioSchema } from "./total-diario.js";
import { consultarCustosLeiteTx } from "./custos.js";
import { salvarFolhaTx } from "./producao.js";

const suite = process.env.PECUARIA_DB_INTEGRATION === "1" ? describe : describe.skip;
async function isolado(fn: (tx: Prisma.TransactionClient) => Promise<void>) {
  exigirBancoIntegracaoPecuaria();
  const fim = new Error("ROLLBACK_TOTAL_DIARIO");
  try {
    await prisma.$transaction(async tx => {
      await fn(tx);
      await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
      throw fim;
    }, { timeout: 30000 });
  } catch (e) { if (e !== fim) throw e; }
}
async function vaca(tx: Prisma.TransactionClient, propriedadeId: number, inicio: string, inicioHorario: string) {
  const desde = new Date("2024-01-01");
  const animal = await tx.animal.create({ data: {
    brinco: randomUUID(), sexo: "F", origem: "COMPRADO", dataNascimento: new Date("2021-01-01"), dataEntrada: desde,
    localizacoes: { create: { propriedadeId, desde } }, destinos: { create: { aptidao: "LEITE", desde } },
    papeisReprodutivos: { create: { tipo: "NENHUM", inicio: desde, origem: "MANUAL" } },
  } });
  return tx.lactacaoAnimal.create({ data: { propriedadeId, animalId: animal.id, inicio: new Date(inicio), inicioHorario } });
}
const data = "2026-10-10";
suite("produção do dia com dados descartados no fim de cada cenário", () => {
  it("congela 108 participantes reais de teste em 3 turnos e mede só uma vaca", async () => isolado(async tx => {
    const { id: propriedadeId } = await tx.propriedade.create({ data: { nome: randomUUID() } });
    const ids = Array.from({ length: 108 }, () => randomUUID());
    const desde = new Date("2024-01-01");
    await tx.animal.createMany({ data: ids.map(id => ({ id, brinco: id, sexo: "F", origem: "COMPRADO",
      dataNascimento: new Date("2021-01-01"), dataEntrada: desde })) });
    await tx.localizacaoAnimal.createMany({ data: ids.map(animalId => ({ animalId, propriedadeId, desde })) });
    await tx.finalidadeAnimal.createMany({ data: ids.map(animalId => ({ animalId, aptidao: "LEITE", desde })) });
    await tx.lactacaoAnimal.createMany({ data: ids.map(animalId => ({ animalId, propriedadeId, inicio: new Date("2026-01-01") })) });
    const ordenhas = ["06:00", "13:00", "19:00"].map((horario, i) => ({ posicaoId: randomUUID(), horario, nome: "Turno " + i, ordem: i+1 }));
    await tx.configuracaoOrdenha.create({ data: { propriedadeId, vigenteDesde: desde, ordenhas: { create: ordenhas } } });
    const dia = await salvarFolhaTx(tx, { chave: randomUUID(), propriedadeId, dataOperacional: data,
      versaoEsperada: 0, animaisAdicionar: [], animaisExcluir: [],
      medicoes: [{ animalId: ids[0], posicaoId: ordenhas[0].posicaoId, estado: "MEDIDO", litros: 12 }] }, null);
    expect(dia.animais).toHaveLength(108);
    expect(dia.totais).toMatchObject({ esperadas: 324, medidas: 1, litros: 12, pendentes: 323 });
  }));
  it("preserva a ordenha das 7h no ciclo antigo e a das 17h no novo após parto às 14h", async () => isolado(async tx => {
    const { id: propriedadeId } = await tx.propriedade.create({ data: { nome: randomUUID() } });
    const anterior = await vaca(tx, propriedadeId, "2025-12-04", "07:00");
    const { animalId } = anterior;
    const am = randomUUID(), pm = randomUUID();
    await tx.configuracaoOrdenha.create({ data: { propriedadeId, vigenteDesde: new Date("2025-01-01"),
      ordenhas: { create: [{ posicaoId: am, nome: "Manhã", horario: "07:00", ordem: 1 }, { posicaoId: pm, nome: "Tarde", horario: "17:00", ordem: 2 }] } } });
    const base = { dataOperacional: data, propriedadeId, animaisAdicionar: [], animaisExcluir: [] as string[] };
    const dia = await salvarFolhaTx(tx, { ...base, chave: randomUUID(), versaoEsperada: 0,
      medicoes: [{ animalId, posicaoId: am, estado: "MEDIDO", litros: 12 }] }, null);
    const parto = await criarPartoTx(tx, { chave: randomUUID(), data, ocorridoEm: "2026-10-10T17:00:00Z",
      propriedadeId, animalId, semTentativa: true, tipo: "NATIMORTO", iniciarLactacao: false, crias: [] }, null);
    const nova = await tx.lactacaoAnimal.findUniqueOrThrow({ where: { partoId: parto.id } });
    await salvarFolhaTx(tx, { ...base, chave: randomUUID(), versaoEsperada: dia.versao,
      medicoes: [{ animalId, posicaoId: pm, estado: "MEDIDO", litros: 4 }] }, null);
    const alteracao = { propriedadeId, versaoEsperada: 2, encerradaEm: data, motivo: "Correção da troca sem período seco" };
    await expect(corrigirLactacaoTx(tx, anterior.id, { ...alteracao, encerramentoHorario: "06:00" }, null)).rejects.toMatchObject({ code: "CONFLITO" });
    await corrigirLactacaoTx(tx, anterior.id, { ...alteracao, encerramentoHorario: "14:00" }, null);
    const medidas = await tx.medicaoLeite.findMany({ where: { diaId: dia.id! }, orderBy: { sessao: { ordem: "asc" } } });
    expect(medidas.map(m => [m.lactacaoId, Number(m.litros)])).toEqual([[anterior.id, 12], [nova.id, 4]]);
  }));
  it("recalcula por secagem tardia ao meio-dia, conserva litros e trata reenvio, versão e zero", async () => isolado(async tx => {
    const { id: propriedadeId } = await tx.propriedade.create({ data: { nome: randomUUID() } });
    const { id: autor } = await tx.usuario.create({ data: { nome: "Total diário", email: `total-${randomUUID()}@example.test`, papel: "DONO", status: "ATIVO" } });
    const a = await vaca(tx, propriedadeId, "2025-12-04", "13:00");
    await vaca(tx, propriedadeId, data, "12:00");
    await vaca(tx, propriedadeId, data, "12:01");
    const entrada = { chave: randomUUID(), data, propriedadeId, versaoEsperada: 0, litros: 40, litrosBezerreiro: 5 };
    expect((await lerTotalDiarioTx(tx, propriedadeId, data)).litros).toBeNull();
    const salvo = await gravarTotalDiarioTx(tx, entrada, autor);
    expect(salvo).toMatchObject({ versao: 1, litros: 40, litrosBezerreiro: 5, plantel: { vacasLactantes: 2, mediaPorLactante: 20 } });
    await encerrarLactacaoTx(tx, a.id, propriedadeId, data, "Lançamento retroativo", autor, { horario: "12:00" });
    expect(await gravarTotalDiarioTx(tx, entrada, autor)).toMatchObject({ versao: 1, litros: 40, plantel: { vacasLactantes: 1, mediaPorLactante: 40 } });
    await expect(gravarTotalDiarioTx(tx, { ...entrada, chave: randomUUID() }, autor)).rejects.toMatchObject({ code: "CONFLITO" });
    const corrigido = await gravarTotalDiarioTx(tx, { ...entrada, chave: randomUUID(), versaoEsperada: 1, litros: 0,
      litrosBezerreiro: null, motivo: "Corrigir transcrição da planilha" }, autor);
    expect(corrigido).toMatchObject({ versao: 2, litros: 0, plantel: { mediaPorLactante: 0 } });
    expect(await tx.diaProducaoLeite.count({ where: { propriedadeId } })).toBe(0);
    expect(await tx.auditoriaPecuaria.count({ where: { propriedadeId, entidade: "TotalDiarioLeite" } })).toBe(2);
    expect(totalDiarioSchema.safeParse({ ...entrada, litrosBezerreiro: 41 }).success).toBe(false);
    expect(totalDiarioSchema.safeParse({ ...entrada, versaoEsperada: 1 }).success).toBe(false);
  }));
  it("mantém pendente a manhã sem folha até registrar os litros anteriores à secagem", async () => isolado(async tx => {
    const { id: propriedadeId } = await tx.propriedade.create({ data: { nome: randomUUID() } });
    const { id, animalId } = await vaca(tx, propriedadeId, "2026-01-01", "05:00");
    const posicaoId = randomUUID(), inicio = "2026-10-09";
    await tx.configuracaoOrdenha.create({ data: { propriedadeId, vigenteDesde: new Date("2026-01-01"),
      ordenhas: { create: [{ posicaoId, nome: "Manhã", horario: "06:00", ordem: 1 }] } } });
    const medir = (dataOperacional: string, litros: number) => salvarFolhaTx(tx, {
      chave: randomUUID(), dataOperacional, propriedadeId, versaoEsperada: 0, animaisAdicionar: [], animaisExcluir: [],
      medicoes: [{ animalId, posicaoId, estado: "MEDIDO", litros }],
    }, null);
    const apurar = (individual: boolean) => consultarCustosLeiteTx(tx, propriedadeId,
      { inicio, fim: data, ...(individual && { animalId }) }, true);
    await medir(inicio, 20);
    await encerrarLactacaoTx(tx, id, propriedadeId, data, "Procedimento de secagem", null, { horario: "14:00" });
    for (const individual of [false, true]) {
      const r = await apurar(individual);
      expect(r.coberturaPeriodo).toMatchObject({ completa: false, diasSemFolha: [data] });
      expect(r.consolidado).toMatchObject({ producao: { litros: 20 }, custoPorLitro: null });
      expect(r.consolidado.motivos).toContain("DIAS_SEM_FOLHA");
    }
    await medir(data, 8);
    const corrigido = await apurar(true);
    expect(corrigido.coberturaPeriodo).toMatchObject({ completa: true, diasSemFolha: [] });
    expect(corrigido.consolidado.producao.litros).toBe(28);
    expect(corrigido.consolidado.motivos).not.toContain("DIAS_SEM_FOLHA");
  }));
  it("aceita não ordenhado antes do parto ou após secagem e recusa litros fora da lactação", async () => isolado(async tx => {
    const { id: propriedadeId } = await tx.propriedade.create({ data: { nome: randomUUID() } });
    const a = await vaca(tx, propriedadeId, "2025-12-04", "13:00");
    const b = await vaca(tx, propriedadeId, data, "14:00");
    await encerrarLactacaoTx(tx, a.id, propriedadeId, data, "Procedimento de secagem", null, { horario: "14:00" });
    const am = randomUUID(), pm = randomUUID();
    await tx.configuracaoOrdenha.create({ data: { propriedadeId, vigenteDesde: new Date("2025-01-01"),
      ordenhas: { create: [{ posicaoId: am, nome: "Manhã", horario: "07:00", ordem: 1 }, { posicaoId: pm, nome: "Tarde", horario: "17:00", ordem: 2 }] } } });
    const base = { chave: randomUUID(), dataOperacional: data, propriedadeId, versaoEsperada: 0, animaisAdicionar: [], animaisExcluir: [] };
    const medida = (animalId: string, posicaoId: string) => ({ animalId, posicaoId, estado: "MEDIDO" as const, litros: 10 });
    const fora = (animalId: string, posicaoId: string) => ({ animalId, posicaoId, estado: "NAO_ORDENHADO" as const, motivo: "Fora da lactação" });
    await salvarFolhaTx(tx, { ...base, medicoes: [medida(a.animalId, am), fora(a.animalId, pm), fora(b.animalId, am), medida(b.animalId, pm)] }, null);
    for (const m of [medida(a.animalId, pm), medida(b.animalId, am)]) {
      await expect(salvarFolhaTx(tx, { ...base, chave: randomUUID(), versaoEsperada: 1, motivoCorrecao: "Teste de horário", medicoes: [m] }, null))
        .rejects.toThrow(/antecede|encerrada/);
    }
  }));
});
