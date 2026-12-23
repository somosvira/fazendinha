import { exigirBancoIntegracaoPecuaria } from "../../../lib/banco-pecuaria-integration.fixture.js";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";
import { lactacaoNoEscopo } from "./lactacao-parto.js";
import { reverterAberturaTx } from "./lactacoes.js";
import { salvarFolhaTx } from "../leite/producao.js";
import { corrigirLactacaoTx, encerrarLactacaoTx, adicionarEscorePartoTx, criarPartoTx, corrigirPartoTx, consultarVinculoPartoTx, criarAvaliacaoTx } from "./registros.js";
import { cadastrarAnimalComEventosTx, cadastrarTx, editarPesagemTx } from "../rebanho/animais.js";
import { cadastrarAnimalSchema } from "../rebanho/schemas.js";
import { partoAmpliadoSchema } from "./partos.schemas.js";
import { lerPartoTx } from "./partos.js";
import { registrarColostroTx, corrigirColostroTx } from "./colostro.js";
import { conferirFatosNaBaixa, conferirHistoricoDosFatos } from "../fatos.js";
import { consultarNascimentosDaMaeTx, contarSaldoIdentificadoTx, gravarPartoDeclaradoTx, vincularCriaAoPartoTx, vincularCriaAoRelatoTx } from "./maternidade.js";
const suite = process.env.PECUARIA_DB_INTEGRATION === "1" ? describe : describe.skip;
const rollback = new Error("ROLLBACK_FIXTURES_PARTO");
async function emRollback(executar: (tx: Prisma.TransactionClient) => Promise<void>, timeout = 5000) {
  exigirBancoIntegracaoPecuaria();
  try {
    await prisma.$transaction(async tx => {
      await executar(tx);
      await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
      throw rollback;
    }, { timeout });
  } catch (erro) { if (erro !== rollback) throw erro; }
}
async function fixtures(tx: Prisma.TransactionClient) {
  const sitio = await tx.propriedade.create({ data: { nome: `Parto rollback ${randomUUID()}` } });
  const matriz = await tx.animal.create({ data: { brinco: `P-${randomUUID()}`, sexo: "F", origem: "COMPRADO", dataNascimento: new Date("2020-01-01"), dataEntrada: new Date("2024-01-01"),
    localizacoes: { create: { propriedadeId: sitio.id, desde: new Date("2024-01-01") } },
    destinos: { create: { aptidao: "LEITE", desde: new Date("2024-01-01") } },
    papeisReprodutivos: { create: { tipo: "NENHUM", inicio: new Date("2024-01-01"), origem: "MANUAL" } },
  } });
  return { sitio, matriz };
}
async function reverterAntesDeAnular(tx: Prisma.TransactionClient, partoId: string) {
  const lactacao = await tx.lactacaoAnimal.findUniqueOrThrow({ where: { partoId } });
  expect(lactacao.origem).toBe("PARTO_AUTOMATICO");
  const input = { chave: randomUUID(), propriedadeId: lactacao.propriedadeId!, animalId: lactacao.animalId, motivo: "Matriz sem abertura confirmada" };
  const resultado = await reverterAberturaTx(tx, lactacao.id, input, null);
  expect(await reverterAberturaTx(tx, lactacao.id, input, null)).toEqual(resultado);
  expect(await tx.auditoriaPecuaria.count({ where: { entidadeId: lactacao.id, acao: "REVERSAO_ABERTURA" } })).toBe(1);
  expect(await tx.partoAnimal.findUniqueOrThrow({ where: { id: partoId } })).toMatchObject({ status: "VALIDO" });
  expect(await tx.lactacaoAnimal.findUnique({ where: { partoId } })).toBeNull();
}

suite("parto/pós-parto com fixtures inteiramente revertidas", () => {
  it("confere a lactação aberta por identidade/versão e compõe a secagem real com o parto", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const outra = await fixtures(tx);
      const base = { propriedadeId: sitio.id, animalId: matriz.id, semTentativa: true as const,
        tipo: "NATIMORTO" as const, iniciarLactacao: false, crias: [] };
      const anterior = await criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2025-12-01" }, null);
      const partoOutra = await criarPartoTx(tx, { ...base, propriedadeId: outra.sitio.id, animalId: outra.matriz.id, chave: randomUUID(), data: "2025-12-01" }, null);
      const lactacao = await tx.lactacaoAnimal.findUniqueOrThrow({ where: { partoId: anterior.id } });
      const lactacaoOutra = await tx.lactacaoAnimal.findUniqueOrThrow({ where: { partoId: partoOutra.id } });
      const contexto = await consultarVinculoPartoTx(tx, matriz.id, sitio.id, "2026-10-01");
      expect(contexto.lactacaoAnterior).toEqual({ id: lactacao.id, versao: lactacao.versao, inicio: "2025-12-01", inicioHorario: null });
      const seguinte = { ...base, chave: randomUUID(), data: "2026-10-01", ocorridoEm: "2026-10-01T08:00:00-03:00" };
      const decisao = { id: lactacao.id, versaoEsperada: lactacao.versao, decisao: "SECAGEM_REAL" as const,
        data: "2026-08-01", motivo: "Secagem feita e conferida" };
      for (const lactacaoAnterior of [null, { ...decisao, id: lactacaoOutra.id }, { ...decisao, versaoEsperada: lactacao.versao + 1 }]) {
        await expect(criarPartoTx(tx, { ...seguinte, lactacaoAnterior }, null)).rejects.toMatchObject({ code: "CONFLITO", campo: "lactacaoAnterior" });
      }
      await expect(criarPartoTx(tx, { ...seguinte, lactacaoAnterior: { ...decisao, data: seguinte.data, horario: "09:00" } }, null)).rejects.toMatchObject({ campo: "lactacaoAnterior.data" });
      expect(await tx.lactacaoAnimal.findUniqueOrThrow({ where: { id: lactacao.id } })).toMatchObject({ encerradaEm: null, versao: lactacao.versao });
      expect(await tx.lactacaoAnimal.findUniqueOrThrow({ where: { id: lactacaoOutra.id } })).toMatchObject({ encerradaEm: null });
      const destino = await tx.propriedade.create({ data: { nome: randomUUID() } });
      const transferencia = new Date("2026-09-01");
      await tx.localizacaoAnimal.updateMany({ where: { animalId: matriz.id }, data: { ate: transferencia } });
      await tx.localizacaoAnimal.create({ data: { animalId: matriz.id, propriedadeId: destino.id, desde: transferencia } });
      const partoNoDestino = { ...seguinte, propriedadeId: destino.id };
      await expect(criarPartoTx(tx, { ...partoNoDestino, lactacaoAnterior: decisao }, null)).rejects.toThrow(/não estava neste sítio/);
      const salvo = await criarPartoTx(tx, { ...partoNoDestino, lactacaoAnterior: { ...decisao, propriedadeId: sitio.id } }, null);
      expect(salvo.lactacaoAberta).toMatchObject({ inicio: seguinte.data });
      expect(await tx.lactacaoAnimal.findUniqueOrThrow({ where: { id: lactacao.id } })).toMatchObject({
        encerradaEm: new Date(decisao.data), encerramentoPropriedadeId: sitio.id, encerramentoPorPartoId: null,
        motivoEncerramento: decisao.motivo, versao: lactacao.versao + 1 });
      expect(await tx.lactacaoAnimal.count({ where: { animalId: matriz.id, encerradaEm: null } })).toBe(1);
    }, 30000);
  }, 35000);

  it("mantém decisão de ausência de período seco sem criar evento falso e exige virada efetiva", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const base = { propriedadeId: sitio.id, animalId: matriz.id, semTentativa: true as const,
        tipo: "NATIMORTO" as const, iniciarLactacao: false, crias: [] };
      const anterior = await criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2025-12-01" }, null);
      const lactacao = await tx.lactacaoAnimal.findUniqueOrThrow({ where: { partoId: anterior.id } });
      const decisao = { id: lactacao.id, versaoEsperada: lactacao.versao, decisao: "SEM_PERIODO_SECO" as const,
        motivo: "Não houve interrupção da lactação" };
      // A validação pode ocorrer depois da criação do parto na transação; reverter antes de testar os estados seguintes.
      await tx.$executeRawUnsafe("SAVEPOINT aborto_sem_virada");
      await expect(criarPartoTx(tx, { ...base, tipo: "ABORTO", observacao: "Aborto confirmado", chave: randomUUID(), data: "2026-10-01", lactacaoAnterior: decisao }, null)).rejects.toMatchObject({ campo: "lactacaoAnterior" });
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT aborto_sem_virada");
      const salvo = await criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2026-10-01", lactacaoAnterior: decisao }, null);
      expect(salvo.lactacaoAberta).toMatchObject({ inicio: "2026-10-01" });
      expect(await tx.lactacaoAnimal.findUniqueOrThrow({ where: { id: lactacao.id } })).toMatchObject({
        encerradaEm: new Date("2026-10-01"), encerramentoPorPartoId: null, motivoEncerramento: decisao.motivo });
      const auditorias = await tx.auditoriaPecuaria.findMany({ where: { entidadeId: lactacao.id } });
      expect(auditorias.map(a => a.acao)).toContain("CONFIRMACAO_SEM_PERIODO_SECO");
      expect(auditorias.map(a => a.acao)).not.toContain("ENCERRAMENTO");
    }, 30000);
  }, 35000);

  it("valida a secagem contra medições e reverte todos os efeitos quando o parto falha depois dela", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const base = { propriedadeId: sitio.id, animalId: matriz.id, semTentativa: true as const,
        tipo: "NATIMORTO" as const, iniciarLactacao: false, crias: [] };
      const anterior = await criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2025-12-01" }, null);
      const lactacao = await tx.lactacaoAnimal.findUniqueOrThrow({ where: { partoId: anterior.id } });
      const posicaoId = randomUUID();
      await tx.configuracaoOrdenha.create({ data: { propriedadeId: sitio.id, vigenteDesde: new Date("2025-01-01"),
        ordenhas: { create: { posicaoId, nome: "Manhã", horario: "07:00", ordem: 1 } } } });
      await salvarFolhaTx(tx, { chave: randomUUID(), propriedadeId: sitio.id, versaoEsperada: 0, dataOperacional: "2026-10-01",
        animaisAdicionar: [], animaisExcluir: [], medicoes: [{ posicaoId, animalId: matriz.id, estado: "MEDIDO", litros: 11 }] }, null);
      const decisao = { id: lactacao.id, versaoEsperada: lactacao.versao, decisao: "SECAGEM_REAL" as const,
        data: "2026-10-01", motivo: "Secagem feita e conferida" };
      const seguinte = { ...base, chave: randomUUID(), data: "2026-10-01", ocorridoEm: "2026-10-01T12:00:00-03:00" };
      await expect(criarPartoTx(tx, { ...seguinte, lactacaoAnterior: { ...decisao, horario: "06:00" } }, null)).rejects.toMatchObject({ code: "CONFLITO" });
      // A ocorrência incompatível é validada apenas depois da secagem, do parto e da abertura.
      await tx.$executeRawUnsafe("SAVEPOINT falha_apos_secagem");
      const lancamento = { ...seguinte, lactacaoAnterior: { ...decisao, horario: "09:00" }, ocorrenciaRetencao: { acao: "VINCULAR" as const, ocorrenciaId: randomUUID() } };
      await expect(criarPartoTx(tx, lancamento, null)).rejects.toThrow(/retenção de placenta Sim/);
      expect(await tx.lactacaoAnimal.findUniqueOrThrow({ where: { id: lactacao.id } })).toMatchObject({ encerradaEm: new Date(decisao.data) });
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT falha_apos_secagem");
      expect(await tx.lactacaoAnimal.findUniqueOrThrow({ where: { id: lactacao.id } })).toMatchObject({ encerradaEm: null, versao: lactacao.versao });
      expect(await tx.lactacaoAnimal.count({ where: { animalId: matriz.id } })).toBe(1);
      expect(await tx.partoAnimal.count({ where: { animalId: matriz.id } })).toBe(1);
      expect(await tx.auditoriaPecuaria.count({ where: { entidadeId: lactacao.id, acao: "ENCERRAMENTO" } })).toBe(0);
      const salvo = await criarPartoTx(tx, { ...seguinte, lactacaoAnterior: { ...decisao, horario: "09:00" } }, null);
      expect(salvo.lactacaoAberta).toMatchObject({ inicio: seguinte.data });
      expect(await tx.lactacaoAnimal.findUniqueOrThrow({ where: { id: lactacao.id } })).toMatchObject({ encerramentoHorario: "09:00" });
    }, 30000);
  }, 35000);

  it("vira uma única lactação no parto e revisa a secagem tardia sem retirar litros medidos", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const base = { propriedadeId: sitio.id, animalId: matriz.id, semTentativa: true as const,
        tipo: "NATIMORTO" as const, iniciarLactacao: false, crias: [] };
      const inicial = await criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2025-12-04" }, null);
      const primeira = await tx.lactacaoAnimal.findUniqueOrThrow({ where: { partoId: inicial.id } });
      const posicaoId = randomUUID();
      await tx.configuracaoOrdenha.create({ data: { propriedadeId: sitio.id, vigenteDesde: new Date("2025-01-01"),
        ordenhas: { create: { posicaoId, nome: "Manhã", horario: "07:00", ordem: 1 } } } });
      await salvarFolhaTx(tx, { chave: randomUUID(), propriedadeId: sitio.id, versaoEsperada: 0, dataOperacional: "2026-10-10",
        animaisAdicionar: [], animaisExcluir: [], medicoes: [{ posicaoId, animalId: matriz.id, estado: "MEDIDO", litros: 11 }] }, null);
      await expect(reverterAberturaTx(tx, primeira.id, { chave: randomUUID(), animalId: matriz.id, propriedadeId: sitio.id,
        motivo: "Não deve perder os vínculos" }, null)).rejects.toMatchObject({ code: "CONFLITO" });
      const seguinte = await criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2026-12-04", ocorridoEm: "2026-12-05T02:50:00Z",
        lactacaoAnterior: { id: primeira.id, versaoEsperada: primeira.versao, decisao: "DATA_DESCONHECIDA" } }, null);
      const lactacoes = await tx.lactacaoAnimal.findMany({ where: { animalId: matriz.id }, orderBy: { inicio: "asc" } });
      expect(lactacoes).toHaveLength(2);
      expect(lactacoes[0]).toMatchObject({ id: primeira.id, encerradaEm: new Date("2026-12-04"),
        encerramentoHorario: "23:50", encerramentoPorPartoId: seguinte.id, versao: 2 });
      expect(lactacoes[1]).toMatchObject({ partoId: seguinte.id, inicio: new Date("2026-12-04"), inicioHorario: "23:50", encerradaEm: null });
      const correcao = { propriedadeId: sitio.id, versaoEsperada: 2, encerradaEm: "2026-10-10", motivo: "Secagem anotada posteriormente" };
      await expect(corrigirLactacaoTx(tx, primeira.id, { ...correcao, encerramentoHorario: "06:00" }, null)).rejects.toMatchObject({ code: "CONFLITO" });
      await corrigirLactacaoTx(tx, primeira.id, { ...correcao, encerramentoHorario: "14:00" }, null);
      expect(await tx.lactacaoAnimal.findUniqueOrThrow({ where: { id: primeira.id } })).toMatchObject({
        encerradaEm: new Date("2026-10-10"), encerramentoHorario: "14:00", encerramentoPorPartoId: null, versao: 3 });
      expect(await tx.lactacaoAnimal.count({ where: { animalId: matriz.id, encerradaEm: null } })).toBe(1);
      const medida = await tx.medicaoLeite.findFirstOrThrow({ where: { participante: { lactacaoId: primeira.id } } });
      expect(medida.litros?.toNumber()).toBe(11);
    }, 30000);
  }, 35000);

  it("não abre no aborto sem escolha e permite opção manual, seguida de secagem no destino", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const base = { propriedadeId: sitio.id, animalId: matriz.id, semTentativa: true as const,
        tipo: "ABORTO" as const, observacao: "Relato confirmado pela fazenda", crias: [] };
      await criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2025-01-01", iniciarLactacao: false }, null);
      expect(await tx.lactacaoAnimal.count({ where: { animalId: matriz.id } })).toBe(0);
      const aborto = await criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2025-12-01", iniciarLactacao: true }, null);
      const lactacao = await tx.lactacaoAnimal.findUniqueOrThrow({ where: { partoId: aborto.id } });
      const destino = await tx.propriedade.create({ data: { nome: randomUUID() } });
      const transferencia = new Date("2026-06-01");
      await tx.localizacaoAnimal.updateMany({ where: { animalId: matriz.id }, data: { ate: transferencia } });
      await tx.localizacaoAnimal.create({ data: { animalId: matriz.id, propriedadeId: destino.id, desde: transferencia } });
      await expect(encerrarLactacaoTx(tx, lactacao.id, sitio.id, "2026-10-10", "Secagem transferida", null)).rejects.toThrow(/não estava neste sítio/);
      const salva = await encerrarLactacaoTx(tx, lactacao.id, destino.id, "2026-10-10", "Secagem transferida", null, { horario: "15:00" });
      expect(salva).toMatchObject({ id: lactacao.id, propriedadeId: null, partoId: null, encerramentoPropriedadeId: destino.id });
      expect(await tx.lactacaoAnimal.findUniqueOrThrow({ where: { id: lactacao.id } })).toMatchObject({
        propriedadeId: sitio.id, partoId: aborto.id, encerramentoPropriedadeId: destino.id, encerramentoHorario: "15:00" });
      await conferirHistoricoDosFatos(tx, [matriz.id]);
    }, 30000);
  }, 35000);

  it.each(["origem", "destino"])("revisa a virada A→B no sítio da secagem real (%s), sem transferir o parto", async sitioReal => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const destino = await tx.propriedade.create({ data: { nome: randomUUID() } });
      const base = { animalId: matriz.id, semTentativa: true as const, tipo: "NATIMORTO" as const, iniciarLactacao: false, crias: [] };
      const primeiro = await criarPartoTx(tx, { ...base, propriedadeId: sitio.id, chave: randomUUID(), data: "2025-04-12" }, null);
      const transferencia = new Date("2026-06-01");
      await tx.localizacaoAnimal.updateMany({ where: { animalId: matriz.id }, data: { ate: transferencia } });
      await tx.localizacaoAnimal.create({ data: { animalId: matriz.id, propriedadeId: destino.id, desde: transferencia } });
      const segundo = await criarPartoTx(tx, { ...base, propriedadeId: destino.id, chave: randomUUID(), data: "2026-08-02" }, null);
      const anterior = await tx.lactacaoAnimal.findUniqueOrThrow({ where: { partoId: primeiro.id } });
      expect(lactacaoNoEscopo(anterior, destino.id)).toMatchObject({ partoId: null,
        propriedadeId: null, encerramentoPorPartoId: segundo.id, revisaoSecagemPendente: true });
      expect(lactacaoNoEscopo(anterior, sitio.id)).toMatchObject({ partoId: primeiro.id,
        encerramentoPorPartoId: null, revisaoSecagemPendente: true });
      const emA = sitioReal === "origem";
      const dados = { propriedadeId: emA ? sitio.id : destino.id, encerradaEm: emA ? "2026-05-29" : "2026-06-03",
        encerramentoHorario: "14:00", versaoEsperada: anterior.versao, motivo: "Secagem confirmada no caderno de manejo" };
      await expect(corrigirLactacaoTx(tx, anterior.id, { ...dados, propriedadeId: emA ? destino.id : sitio.id }, null))
        .rejects.toThrow(/não estava neste sítio/);
      if (!emA) await expect(corrigirLactacaoTx(tx, anterior.id, { ...dados, partoId: null }, null))
        .rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
      const revista = await corrigirLactacaoTx(tx, anterior.id, dados, null);
      expect(revista).toMatchObject({ revisaoSecagemPendente: false, encerramentoPropriedadeId: dados.propriedadeId,
        encerradaEm: new Date(dados.encerradaEm), encerramentoHorario: "14:00", partoId: emA ? primeiro.id : null });
      expect(await tx.lactacaoAnimal.findUniqueOrThrow({ where: { id: anterior.id } })).toMatchObject({
        propriedadeId: sitio.id, partoId: primeiro.id, encerramentoPorPartoId: null });
      const abertas = await tx.lactacaoAnimal.findMany({ where: { animalId: matriz.id, encerradaEm: null } });
      expect(abertas).toMatchObject([{ propriedadeId: destino.id, partoId: segundo.id, inicio: new Date("2026-08-02") }]);
      await conferirHistoricoDosFatos(tx, [matriz.id]);
    }, 30000);
  }, 35000);

  it("reverte a abertura com participações pendentes ou já excluídas e preserva a trilha", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const propriedadeId = sitio.id, animalId = matriz.id;
      const parto = await criarPartoTx(tx, { propriedadeId, animalId, chave: randomUUID(), semTentativa: true,
        tipo: "NATIMORTO", iniciarLactacao: false, crias: [], data: "2026-01-06" }, null);
      const lactacao = await tx.lactacaoAnimal.findUniqueOrThrow({ where: { partoId: parto.id } });
      const posicaoId = randomUUID();
      await tx.configuracaoOrdenha.create({ data: { propriedadeId, vigenteDesde: new Date("2025-01-01"),
        ordenhas: { create: { posicaoId, nome: "Manhã", horario: "07:00", ordem: 1 } } } });
      const base = { propriedadeId, versaoEsperada: 0, animaisAdicionar: [], animaisExcluir: [], medicoes: [] };
      for (const dataOperacional of ["2026-01-10", "2026-01-11"])
        await salvarFolhaTx(tx, { ...base, chave: randomUUID(), dataOperacional }, null);
      await salvarFolhaTx(tx, { ...base, chave: randomUUID(), dataOperacional: "2026-01-11", animaisExcluir: [animalId],
        versaoEsperada: 1, motivoCorrecao: "Exclusão anterior" }, null);
      const motivo = "Sem início confirmado na maternidade";
      const input = { chave: randomUUID(), animalId, propriedadeId, motivo };
      await reverterAberturaTx(tx, lactacao.id, input, null);
      await reverterAberturaTx(tx, lactacao.id, input, null);
      const linhas = await tx.participanteProducaoLeite.findMany({ where: { animalId },
        orderBy: { dia: { dataOperacional: "asc" } }, include: { dia: true, medicoes: true } });
      expect(linhas).toMatchObject([
        { lactacaoId: null, excluidoEm: expect.any(Date), motivoExclusao: motivo, dia: { versao: 2 }, medicoes: [{ estado: "PENDENTE", litros: null }] },
        { lactacaoId: null, excluidoEm: expect.any(Date), motivoExclusao: "Exclusão anterior", dia: { versao: 3 }, medicoes: [{ estado: "PENDENTE", litros: null }] },
      ]);
      expect(await tx.auditoriaPecuaria.count({ where: { animalId, acao: "DESVINCULO_REVERSAO_ABERTURA" } })).toBe(2);
      expect(await tx.lactacaoAnimal.count({ where: { animalId } })).toBe(0);
    }, 30000);
  }, 35000);

  it("ao corrigir o parto para aborto após reversão, restaura a lactação anterior encerrada só pela virada", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const base = { propriedadeId: sitio.id, animalId: matriz.id, semTentativa: true as const,
        tipo: "NATIMORTO" as const, iniciarLactacao: false, crias: [] };
      const primeiro = await criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2025-04-01" }, null);
      const segundo = await criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2026-04-03" }, null);
      await reverterAntesDeAnular(tx, segundo.id);
      await corrigirPartoTx(tx, segundo.id, { propriedadeId: sitio.id, motivo: "Desfecho corrigido",
        desfecho: "ABORTO", observacao: "Aborto confirmado" }, null);
      const lactacoes = await tx.lactacaoAnimal.findMany({ where: { animalId: matriz.id } });
      expect(lactacoes).toMatchObject([{ partoId: primeiro.id, encerradaEm: null, encerramentoPorPartoId: null,
        encerramentoHorario: null, encerramentoPropriedadeId: null, motivoEncerramento: null }]);
    }, 30000);
  }, 35000);

  it("fixa a idade documentada no DG mesmo com mudanças no sítio e recusa o parto com previsão desatualizada", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const genitor = (sexo: "M" | "F") => tx.animal.create({ data: {
        brinco: randomUUID(), sexo, origem: "COMPRADO", dataNascimento: new Date("2020-01-01"),
        dataEntrada: new Date("2024-01-01"), localizacoes: { create: { propriedadeId: sitio.id, desde: new Date("2024-01-01") } },
      } });
      const doadora = await genitor("F"), pai = await genitor("M");
      const tentativa = await tx.tentativaReprodutiva.create({ data: { animalId: matriz.id, propriedadeId: sitio.id,
        tipo: "TE", data: new Date("2026-03-08"), idadeEmbriaoDias: 8, ciclo: 1, ordem: 1, origemMaterial: "DOCUMENTADA",
        geneticaSnapshot: { mae: { id: doadora.id, externo: false, composicao: [] }, pai: { id: pai.id, externo: false, composicao: [] } } } });
      const base = { animalId: matriz.id, propriedadeId: sitio.id };
      const dg = await criarAvaliacaoTx(tx, { ...base, chave: randomUUID(), data: "2026-04-10", resultado: "POSITIVO", tentativaId: tentativa.id }, null);
      await tx.configuracaoPrevisaoParto.create({ data: { propriedadeId: sitio.id, duracaoGestacaoDias: 280, idadeEmbriaoReferenciaDias: 7 } });
      await criarAvaliacaoTx(tx, { ...base, chave: randomUUID(), data: "2026-05-10", resultado: "RECONFIRMACAO", gestacaoId: dg.gestacaoId }, null);
      expect(await tx.gestacaoAnimal.findUniqueOrThrow({ where: { id: dg.gestacaoId! } })).toMatchObject({
        previsaoParto: new Date("2026-12-08"), previsaoPartoDataBase: tentativa.data, previsaoPartoOrigem: "CALCULADA",
        previsaoPartoDuracaoDias: 283, previsaoPartoIdadeEmbriaoDias: 8, previsaoPartoFonteIdadeEmbriao: "DOCUMENTADA",
      });
      await expect(criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2026-11-25", tipo: "NATIMORTO",
        gestacaoId: dg.gestacaoId, previsaoPartoConferida: "2026-12-09", iniciarLactacao: false, crias: [] }, null))
        .rejects.toMatchObject({ code: "CONFLITO", campo: "previsaoPartoConferida" });
      const parto = await criarPartoTx(tx, { ...base, chave: randomUUID(), data: "2026-11-25", desfecho: "NASCIMENTO",
        gestacaoId: dg.gestacaoId, tentativaConfirmadaId: tentativa.id, previsaoPartoConferida: "2026-12-08",
        iniciarLactacao: false, crias: [{ viva: true, sexo: "F", aptidao: "LEITE" }] }, null);
      expect(parto.crias[0].filiacaoSnapshot).toMatchObject({ receptoraId: matriz.id, maeId: doadora.id, paiId: pai.id });
      expect(await tx.animal.findUniqueOrThrow({ where: { id: parto.crias[0].animalId! } })).toMatchObject({ maeId: doadora.id, paiId: pai.id });
      expect(await tx.gestacaoAnimal.findUniqueOrThrow({ where: { id: dg.gestacaoId! } })).toMatchObject({
        encerradaEm: new Date("2026-11-25"), tipoEncerramento: "PARTO",
      });
    }, 30000);
  }, 35000);

  it("completa o relato mensal com a referência estimada da cria e conserva o saldo", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      await tx.animal.update({ where: { id: matriz.id }, data: { partosAntesDaEntrada: 1 } });
      const relato = await gravarPartoDeclaradoTx(tx, matriz.id, sitio.id, {
        id: randomUUID(), saldoAnterior: "INCLUIDO", crias: [], referencia: "2023-04",
      }, null);
      const cria = await tx.animal.create({ data: {
        brinco: randomUUID(), sexo: "M", origem: "COMPRADO", maeId: matriz.id,
        dataNascimento: new Date("2023-04-22"), nascimentoEstimado: true, dataEntrada: new Date("2025-01-01"),
        localizacoes: { create: { propriedadeId: sitio.id, desde: new Date("2025-01-01") } },
      } });
      await vincularCriaAoRelatoTx(tx, cria.id, matriz.id, sitio.id, relato.id, null);
      expect(await tx.partoDeclarado.findUniqueOrThrow({ where: { id: relato.id } })).toMatchObject({
        referencia: "2023-04-22", fonteData: "NASCIMENTO_CRIAS", nascimentoEstimado: true, versao: 2,
      });
      expect(await contarSaldoIdentificadoTx(tx, matriz.id)).toBe(1);
      expect(await tx.partoAnimal.count({ where: { animalId: matriz.id } })).toBe(0);
      const auditoria = await tx.auditoriaPecuaria.findFirstOrThrow({ where: { entidadeId: relato.id, acao: "VINCULO_CRIA" } });
      expect(auditoria.antes).toMatchObject({ referencia: "2023-04", fonteData: "RELATO" });
    });
  });

  it("identifica um dos dois partos anteriores no próprio cadastro da matriz", async () => {
    await emRollback(async tx => {
      const { sitio } = await fixtures(tx);
      const { animal: cria } = await cadastrarTx(tx, cadastrarAnimalSchema.parse({ brinco: randomUUID(), sexo: "F",
        origem: "COMPRADO", aptidao: "LEITE", propriedadeId: sitio.id, dataNascimento: "2023-04-22", dataEntrada: "2025-01-01" }), null);
      const id = randomUUID();
      const cadastro = cadastrarAnimalSchema.parse({ chaveCadastro: randomUUID(), brinco: randomUUID(), sexo: "F",
        origem: "COMPRADO", aptidao: "LEITE", propriedadeId: sitio.id, dataNascimento: "2019-04-01", dataEntrada: "2025-01-01",
        partosAntesDaEntrada: 2, partosDeclarados: [{ id, saldoAnterior: "INCLUIDO", crias: [{ animalId: cria.id, maeGeneticaDeclarada: true }] }],
      });
      const { animal: mae } = await cadastrarAnimalComEventosTx(tx, cadastro, null);
      expect((await cadastrarAnimalComEventosTx(tx, cadastro, null)).animal.id).toBe(mae.id);
      await expect(cadastrarAnimalComEventosTx(tx, { ...cadastro, partosAntesDaEntrada: 3 }, null)).rejects.toThrow(/Chave de reenvio/);
      expect(await tx.animal.findUniqueOrThrow({ where: { id: cria.id } })).toMatchObject({ maeId: mae.id });
      expect(await tx.animal.findUniqueOrThrow({ where: { id: mae.id } })).toMatchObject({ partosAntesDaEntrada: 2 });
      expect(await tx.partoDeclarado.findUniqueOrThrow({ where: { id } })).toMatchObject({ referencia: "2023-04-22", animalId: mae.id });
      expect(await contarSaldoIdentificadoTx(tx, mae.id)).toBe(1);
      expect(await tx.partoAnimal.count({ where: { animalId: mae.id } })).toBe(0);
      expect(await tx.lactacaoAnimal.count({ where: { animalId: mae.id } })).toBe(0);
    });
  });

  it("concilia uma cria comprada com finalidade conhecida e preserva as regras de movimentação", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const data = new Date("2025-01-01");
      const cria = await tx.animal.create({ data: {
        brinco: randomUUID(), sexo: "M", origem: "COMPRADO", dataNascimento: data, dataEntrada: data,
        localizacoes: { create: { propriedadeId: sitio.id, desde: data } },
        destinos: { create: { desde: data, aptidao: "CORTE" } },
      } });
      const relato = await gravarPartoDeclaradoTx(tx, matriz.id, sitio.id, {
        id: randomUUID(), crias: [{ animalId: cria.id }], saldoAnterior: "ADICIONAL",
      }, null);
      const parcial = await gravarPartoDeclaradoTx(tx, matriz.id, sitio.id, {
        id: randomUUID(), crias: [], referencia: "2025", saldoAnterior: "A_CONFERIR",
      }, null);
      const dados = { chave: randomUUID(), animalId: matriz.id, propriedadeId: sitio.id, data: "2025-01-01",
        semTentativa: true as const, tipo: "NORMAL" as const, iniciarLactacao: false,
        crias: [{ animalExistenteId: cria.id, viva: true, sexo: "M" as const, aptidao: "LEITE" as const }] };
      await expect(criarPartoTx(tx, { ...dados, declaracaoId: parcial.id, crias: [], tipo: "NATIMORTO" }, null)).rejects.toMatchObject({ campo: "declaracaoId" });
      await expect(criarPartoTx(tx, { ...dados, declaracaoId: relato.id, declaracaoVersao: 8 }, null)).rejects.toMatchObject({ campo: "declaracaoId" });
      const parto = await criarPartoTx(tx, { ...dados, declaracaoId: relato.id, declaracaoVersao: relato.versao }, null);
      expect(parto.crias[0]).toMatchObject({ animalId: cria.id, fichaPreexistente: true, aptidao: "CORTE", filiacaoSnapshot: { receptoraId: null, maeId: null } });
      expect(await tx.animal.findUniqueOrThrow({ where: { id: cria.id } })).toMatchObject({ origem: "COMPRADO", dataEntrada: data });
      await expect(conferirHistoricoDosFatos(tx, [cria.id])).resolves.toBeUndefined();
      await reverterAntesDeAnular(tx, parto.id);
      await tx.partoAnimal.update({ where: { id: parto.id }, data: { status: "ANULADO", motivoAnulacao: "Relato revisto", anuladoEm: new Date() } });
      const versaoAtual = await tx.partoDeclarado.findUniqueOrThrow({ where: { id: relato.id } });
      await tx.criaPartoDeclarado.update({ where: { animalId: cria.id }, data: { maeGeneticaDeclarada: true } });
      await expect(criarPartoTx(tx, { ...dados, chave: randomUUID(), declaracaoId: relato.id, declaracaoVersao: versaoAtual.versao }, null))
        .rejects.toThrow(/mãe genética da ficha mudou/);
      await tx.criaPartoDeclarado.update({ where: { animalId: cria.id }, data: { maeGeneticaDeclarada: false } });
      const vigente = await criarPartoTx(tx, { ...dados, chave: randomUUID(), declaracaoId: relato.id, declaracaoVersao: relato.versao + 1 }, null);
      expect(vigente.crias[0].animalId).toBe(cria.id);
      const historico = await tx.criaParto.findMany({ where: { animalId: cria.id } });
      expect(historico).toHaveLength(2);
      expect(historico).toEqual(expect.arrayContaining([expect.objectContaining({ partoId: parto.id, statusParto: "ANULADO" }),
        expect.objectContaining({ partoId: vigente.id, statusParto: "VALIDO" })]));

    });
  });

  it("permite outro parto após o aviso sem duplicar a lactação ou reutilizar a gestação", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const base = { animalId: matriz.id, propriedadeId: sitio.id };
      const tentativa = await tx.tentativaReprodutiva.create({ data: { ...base,
        tipo: "COBERTURA", data: new Date("2025-02-01"), ciclo: 1, ordem: 1, origemMaterial: "DOCUMENTADA", geneticaSnapshot: {} } });
      const gestacao = await tx.gestacaoAnimal.create({ data: { ...base, tentativaId: tentativa.id, confirmadaEm: new Date("2025-04-01") } });
      const data = "2025-10-12";
      const primeiro = await criarPartoTx(tx, { ...base, chave: randomUUID(), data, tipo: "NATIMORTO",
        gestacaoId: gestacao.id, tentativaConfirmadaId: tentativa.id, iniciarLactacao: false, crias: [] }, null);
      const contexto = await consultarVinculoPartoTx(tx, matriz.id, sitio.id, data);
      expect(contexto).toMatchObject({ gestacao: null, tentativas: [], lactacaoAnterior: null, ultimoPartoEm: data,
        partosNaData: [{ id: primeiro.id, versao: 1, comLactacao: true }] });
      const novo = partoAmpliadoSchema.parse({ ...base, chave: randomUUID(), data, desfecho: "NASCIMENTO",
        crias: [{ viva: true, sexo: "F", aptidao: "LEITE" }], semTentativa: true, lactacaoAnterior: null,
        partosConferidosNaData: contexto.partosNaData });
      const conflito = { code: "CONFLITO", campo: "partosConferidosNaData" };
      await expect(criarPartoTx(tx, { ...novo, partosConferidosNaData: undefined }, null)).rejects.toMatchObject(conflito);
      await expect(criarPartoTx(tx, { ...novo, partosConferidosNaData: [{ ...contexto.partosNaData[0], versao: 4 }] }, null)).rejects.toMatchObject(conflito);
      const outro = await criarPartoTx(tx, novo, null);
      expect(outro).toMatchObject({ lactacaoAberta: null, tentativaConfirmadaId: null, gestacaoId: null });
      expect(outro.crias).toHaveLength(1);
      await expect(criarPartoTx(tx, { ...novo, chave: randomUUID() }, null)).rejects.toMatchObject(conflito);
      expect(await tx.partoAnimal.count({ where: base })).toBe(2);
      expect(await tx.lactacaoAnimal.findMany({ where: base })).toMatchObject([{ partoId: primeiro.id, encerradaEm: null, versao: 1 }]);
      expect(await consultarVinculoPartoTx(tx, matriz.id, sitio.id, "2025-10-13")).toMatchObject({
        partosNaData: [], ultimoPartoEm: data, lactacaoAnterior: { id: primeiro.lactacaoAberta?.id },
      });
    }, 15000);
  }, 20000);

  it("mantém o vínculo do parto anulado e permite registrar o parto válido da gestação reaberta", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const tentativa = await tx.tentativaReprodutiva.create({ data: { animalId: matriz.id, propriedadeId: sitio.id,
        tipo: "COBERTURA", data: new Date("2025-02-01"), ciclo: 1, ordem: 1, origemMaterial: "DOCUMENTADA", geneticaSnapshot: {} } });
      const gestacao = await tx.gestacaoAnimal.create({ data: { animalId: matriz.id, propriedadeId: sitio.id,
        tentativaId: tentativa.id, confirmadaEm: new Date("2025-04-01") } });
      const dados = { chave: randomUUID(), animalId: matriz.id, propriedadeId: sitio.id, data: "2025-10-12", tipo: "NATIMORTO" as const,
        gestacaoId: gestacao.id, tentativaConfirmadaId: tentativa.id, iniciarLactacao: false, crias: [] };
      const anterior = await criarPartoTx(tx, dados, null);
      await reverterAntesDeAnular(tx, anterior.id);
      await tx.partoAnimal.update({ where: { id: anterior.id }, data: { status: "ANULADO", motivoAnulacao: "Registro revisto", anuladoEm: new Date() } });
      await tx.gestacaoAnimal.update({ where: { id: gestacao.id }, data: { encerradaEm: null, tipoEncerramento: null, motivoEncerramento: null } });
      const vigente = await criarPartoTx(tx, { ...dados, chave: randomUUID() }, null);
      expect(vigente.id).not.toBe(anterior.id);
      expect(await tx.partoAnimal.count({ where: { gestacaoId: gestacao.id } })).toBe(2);
      expect(await tx.partoAnimal.count({ where: { tentativaConfirmadaId: tentativa.id, status: "VALIDO" } })).toBe(1);
    });
  });

  it("confere a tentativa da gestação após transferência e mostra a previsão disponível na data escolhida", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const destino = await tx.propriedade.create({ data: { nome: randomUUID() } });
      const transferencia = new Date("2025-06-01");
      await tx.localizacaoAnimal.updateMany({ where: { animalId: matriz.id }, data: { ate: transferencia } });
      await tx.localizacaoAnimal.create({ data: { animalId: matriz.id, propriedadeId: destino.id, desde: transferencia } });
      const tentativa = await tx.tentativaReprodutiva.create({ data: { animalId: matriz.id, propriedadeId: sitio.id,
        tipo: "IA", data: new Date("2025-02-01"), ciclo: 1, ordem: 1, origemMaterial: "DOCUMENTADA", geneticaSnapshot: {} } });
      const gestacao = await tx.gestacaoAnimal.create({ data: { animalId: matriz.id, propriedadeId: sitio.id,
        tentativaId: tentativa.id, confirmadaEm: new Date("2025-04-01"), previsaoParto: new Date("2025-11-20") } });
      await tx.historicoPrevisaoParto.create({ data: { gestacaoId: gestacao.id, previsaoAnterior: null, previsaoNova: gestacao.previsaoParto,
        criadoEm: new Date("2025-09-02T01:00:00Z"), motivo: "Previsão informada", origem: "MANUAL" } });
      expect(await consultarVinculoPartoTx(tx, matriz.id, destino.id, "2025-08-31")).toMatchObject({
        tentativas: [], tentativaVinculadaForaDoSitio: true, gestacao: { tentativaId: tentativa.id, previsaoParto: null },
      });
      expect((await consultarVinculoPartoTx(tx, matriz.id, destino.id, "2025-09-01")).gestacao?.previsaoParto).toEqual(gestacao.previsaoParto);
    });
  });

  it("vincula pelo pedigree da doadora de TE e recusa um pai incompatível", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const local = { propriedadeId: sitio.id, desde: new Date("2024-01-01") };
      const genitor = (sexo: "M" | "F") => tx.animal.create({ data: { brinco: randomUUID(), sexo, origem: "COMPRADO",
        dataNascimento: new Date("2020-01-01"), dataEntrada: local.desde, localizacoes: { create: local } } });
      const doadora = await genitor("F"), pai = await genitor("M"), outro = await genitor("M");
      const data = new Date("2025-02-01");
      const tentativa = await tx.tentativaReprodutiva.create({ data: { animalId: matriz.id, propriedadeId: sitio.id,
        tipo: "TE", data: new Date("2024-05-01"), ciclo: 1, ordem: 1, origemMaterial: "DOCUMENTADA",
        geneticaSnapshot: { mae: { id: doadora.id, externo: false }, pai: { id: pai.id, externo: false } } } });
      const parto = await tx.partoAnimal.create({ data: { animalId: matriz.id, propriedadeId: sitio.id, data, tipo: "NORMAL", tentativaConfirmadaId: tentativa.id } });
      const consultar = (mae: string) => consultarNascimentosDaMaeTx(tx, mae, sitio.id, "2025-02-01");
      expect((await consultar(doadora.id)).partosSemCria).toMatchObject([{ id: parto.id, matriz: { id: matriz.id } }]);
      expect((await consultar(matriz.id)).partosSemCria).toEqual([]);
      const criaComOutroPai = await tx.animal.create({ data: { brinco: randomUUID(), sexo: "F", origem: "COMPRADO",
        dataNascimento: data, dataEntrada: data, maeId: doadora.id, paiId: outro.id, localizacoes: { create: { propriedadeId: sitio.id, desde: data } } } });
      await expect(vincularCriaAoPartoTx(tx, criaComOutroPai.id, doadora.id, sitio.id, parto.id, null)).rejects.toThrow(/pai informado diverge/);
      const { animal: cria } = await cadastrarTx(tx, cadastrarAnimalSchema.parse({
        brinco: randomUUID(), sexo: "F", origem: "COMPRADO", aptidao: "LEITE", propriedadeId: sitio.id,
        dataNascimento: "2025-02-01", dataEntrada: "2025-02-04", maeId: doadora.id, partoOrigemId: parto.id,
      }), null);
      expect(await tx.animal.findUniqueOrThrow({ where: { id: cria.id } })).toMatchObject({ maeId: doadora.id, paiId: pai.id });
      expect(await tx.criaParto.findFirstOrThrow({ where: { partoId: parto.id } })).toMatchObject({ animalId: cria.id, fichaPreexistente: true, filiacaoSnapshot: { receptoraId: matriz.id, maeId: doadora.id } });
      expect(await consultar(doadora.id)).toMatchObject({ partosSemCria: [], criasCadastradas: [{ id: cria.id }] });
      await expect(vincularCriaAoPartoTx(tx, cria.id, doadora.id, sitio.id, parto.id, null)).rejects.toThrow(/já tem uma cria/);
      await expect(conferirHistoricoDosFatos(tx, [cria.id])).resolves.toBeUndefined();
    });
  });
  it("ECC numérico no parto usa data persistida e inclusão posterior é idempotente e isolada por sítio", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const base = { chave: randomUUID(), animalId: matriz.id, propriedadeId: sitio.id, data: "2026-01-01", tipo: "ABORTO" as const, observacao: "Aborto observado na fixture", iniciarLactacao: false, crias: [] };
      const comEscore = await criarPartoTx(tx, { ...base, escoreMatriz: { acao: "REGISTRAR", data: "2026-01-04", valor: 0 } }, null);
      const exame = comEscore.examesPosParto[0];
      expect(exame.data.toISOString().slice(0, 10)).toBe("2026-01-01");
      expect(exame.resultados.map(r => [r.campo, Number(r.valor)])).toEqual([["ESCORE", 0]]);
      expect(exame.formatoSnapshot).not.toHaveProperty("escala");
      const outra = await fixtures(tx);
      const sem = await criarPartoTx(tx, { ...base, chave: randomUUID(), animalId: outra.matriz.id, propriedadeId: outra.sitio.id }, null);
      expect(sem.examesPosParto).toHaveLength(0);
      const dados = { chave: randomUUID(), propriedadeId: outra.sitio.id, data: "2026-01-03", valor: 3.5 };
      await expect(adicionarEscorePartoTx(tx, sem.id, { ...dados, data: "2025-12-31" }, null)).rejects.toThrow(/anteceder/);
      expect((await lerPartoTx(tx, sem.id)).examesPosParto).toHaveLength(0);
      const adicionado = await adicionarEscorePartoTx(tx, sem.id, dados, null);
      expect(adicionado.examesPosParto).toHaveLength(1);
      expect(adicionado.examesPosParto[0].data.toISOString().slice(0, 10)).toBe("2026-01-03");
      expect((await adicionarEscorePartoTx(tx, sem.id, dados, null)).id).toBe(sem.id);
      await expect(adicionarEscorePartoTx(tx, sem.id, { ...dados, chave: randomUUID() }, null)).rejects.toThrow(/Já há escore/);
      await expect(adicionarEscorePartoTx(tx, sem.id, { ...dados, propriedadeId: sitio.id, chave: randomUUID() }, null)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
      expect((await lerPartoTx(tx, sem.id)).examesPosParto.filter(e => e.status === "VALIDO")).toHaveLength(1);
    });
  });
  it("cria RP e peso matriz na mesma transação e conserva RP após encerramento", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const doenca = await tx.doenca.create({ data: { nome: `RP ${randomUUID()}` } });
      const p = await criarPartoTx(tx, { chave: randomUUID(), animalId: matriz.id, propriedadeId: sitio.id, data: "2026-01-01", tipo: "ABORTO", observacao: "Aborto observado no cenário fictício desta validação", iniciarLactacao: false, crias: [], retencaoPlacenta: true,
        ocorrenciaRetencao: { acao: "CRIAR", doencaId: doenca.id, inicio: "2026-01-02" }, pesoMatriz: { acao: "REGISTRAR", data: "2026-01-03", pesoKg: 520 } }, null);
      expect(p.vinculosPesagem).toHaveLength(1);
      expect(p.vinculosPesagem[0].pesagem.data.toISOString().slice(0, 10)).toBe("2026-01-03");
      const o = p.ocorrenciasRetencaoPlacenta[0];
      await tx.ocorrenciaSanitaria.update({ where: { id: o.id }, data: { fim: new Date("2026-01-04"), desfecho: "Tratamento encerrado" } });
      expect((await lerPartoTx(tx, p.id)).retencaoPlacenta).toBe(true);
      await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
      await tx.$executeRawUnsafe("SET CONSTRAINTS ALL DEFERRED");
      const correcao = { chave: randomUUID(), propriedadeId: sitio.id, versaoEsperada: 1, motivo: "Revisão da identificação clínica", retencaoPlacenta: false,
        ocorrenciaRetencao: { acao: "DESVINCULAR" as const, ocorrenciaId: o.id, motivo: "Revisão da identificação clínica" } };
      const corrigido = await corrigirPartoTx(tx, p.id, correcao, null);
      expect(corrigido.versao).toBe(2);
      expect((await corrigirPartoTx(tx, p.id, correcao, null)).versao).toBe(2);
      await expect(corrigirPartoTx(tx, p.id, { ...correcao, chave: randomUUID() }, null)).rejects.toMatchObject({ code: "CONFLITO" });
      expect((await lerPartoTx(tx, p.id)).ocorrenciasRetencaoPlacenta).toHaveLength(0);
    });
  });
  it("gêmeos conservam pesos em fontes próprias e fornecimentos múltiplos pertencem à cria viva", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const p = await criarPartoTx(tx, { chave: randomUUID(), animalId: matriz.id, propriedadeId: sitio.id, data: "2026-01-01", desfecho: "NASCIMENTO", iniciarLactacao: false,
        crias: [{ viva: true, sexo: "F", aptidao: "LEITE", pesoKg: 32 }, { viva: false, sexo: "M", aptidao: "CORTE", pesoKg: 29 }] }, null);
      expect(p.crias[0].animalId).not.toBeNull();
      expect(p.crias[1].animalId).toBeNull();
      expect(p.vinculosPesagem).toHaveLength(1);
      expect(p.vinculosPesagem[0].criaId).toBe(p.crias[0].id);
      expect(p.crias[1].filiacaoSnapshot).toMatchObject({ pesoKg: 29 });
      for (const quantidade of [2000, 1000]) await registrarColostroTx(tx, { chave: randomUUID(), propriedadeId: sitio.id, criaId: p.crias[0].id, data: "2026-01-01", quantidade, unidade: "ML", metodoQualidade: "REFRATOMETRO_BRIX", qualidadeBrix: 23 }, null);
      const eventos = await tx.fornecimentoColostro.findMany({ where: { criaId: p.crias[0].id } });
      expect(eventos).toHaveLength(2);
      expect(eventos.reduce((s, e) => s + Number(e.quantidadeLitros), 0)).toBe(3);
      const correcao = { chave: randomUUID(), propriedadeId: sitio.id, versaoEsperada: 1, motivo: "Conferência do fornecimento", quantidade: 1500, unidade: "ML" as const };
      expect((await corrigirColostroTx(tx, eventos[0].id, correcao, null)).versao).toBe(2);
      expect((await corrigirColostroTx(tx, eventos[0].id, correcao, null)).versao).toBe(2);
      await expect(corrigirColostroTx(tx, eventos[0].id, { ...correcao, chave: randomUUID() }, null)).rejects.toMatchObject({ code: "CONFLITO" });
      await expect(registrarColostroTx(tx, { chave: randomUUID(), propriedadeId: sitio.id, criaId: p.crias[1].id, data: "2026-01-01" }, null)).rejects.toThrow(/cria viva/);
    });
  });
  it("escore usa exame com escala explícita e substitui preservando o anterior", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const p = await criarPartoTx(tx, { chave: randomUUID(), animalId: matriz.id, propriedadeId: sitio.id, data: "2026-01-01", tipo: "ABORTO", observacao: "Aborto observado no cenário fictício desta validação", iniciarLactacao: false, crias: [],
        escoreMatriz: { acao: "REGISTRAR", data: "2026-01-02", valor: 3, escalaMin: 1, escalaMax: 5, escalaDescricao: "Escala declarada na coleta", responsavel: "Responsável pela avaliação" } }, null);
      expect(p.examesPosParto).toHaveLength(1);
      expect(p.examesPosParto[0].finalidadePrincipal).toBe("ESCORE_CORPORAL");
      expect(p.examesPosParto[0].formatoSnapshot).toMatchObject({ escala: { minimo: 1, maximo: 5 } });
      const corrigido = await corrigirPartoTx(tx, p.id, { chave: randomUUID(), propriedadeId: sitio.id, motivo: "Corrigir leitura do escore", versaoEsperada: 1,
        escoreMatriz: { acao: "SUBSTITUIR", exameId: p.examesPosParto[0].id, motivo: "Leitura original corrigida", data: "2026-01-02", valor: 3.5, escalaMin: 1, escalaMax: 5 } }, null);
      expect(corrigido.examesPosParto).toHaveLength(2);
      expect(corrigido.examesPosParto.filter(e => e.status === "VALIDO")).toHaveLength(1);
      expect(corrigido.examesPosParto.find(e => e.id === p.examesPosParto[0].id)?.status).toBe("ANULADO");
      expect(await tx.resultadoExame.count({ where: { exameId: p.examesPosParto[0].id } })).toBe(4);
    });
  });
  it("corrige o peso vivo na fonte comum e invalida a versão do parto quando editado por fora", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const p = await criarPartoTx(tx, { chave: randomUUID(), animalId: matriz.id, propriedadeId: sitio.id,
        data: "2026-01-01", desfecho: "NASCIMENTO", iniciarLactacao: false,
        crias: [{ viva: true, sexo: "F", aptidao: "LEITE", pesoKg: 32 }] }, null);
      const vinculo = p.vinculosPesagem[0];
      const corrigido = await corrigirPartoTx(tx, p.id, { chave: randomUUID(), propriedadeId: sitio.id,
        motivo: "Conferência do peso de nascimento", versaoEsperada: p.versao,
        pesosCrias: [{ criaId: p.crias[0].id, peso: { acao: "CORRIGIR", vinculoId: vinculo.id, data: "2026-01-01", pesoKg: 34 } }] }, null);
      expect(corrigido.vinculosPesagem[0].pesagemId).toBe(vinculo.pesagemId);
      expect(Number(corrigido.vinculosPesagem[0].pesagem.pesoKg)).toBe(34);
      expect(await tx.pesagem.count({ where: { animalId: p.crias[0].animalId! } })).toBe(1);
      await expect(editarPesagemTx(tx, vinculo.pesagemId, { data: "2026-01-02" }, null)).rejects.toMatchObject({ code: "VALIDACAO" });
      await expect(editarPesagemTx(tx, vinculo.pesagemId, { tipo: "ROTINA" }, null)).rejects.toMatchObject({ code: "VALIDACAO" });
      await editarPesagemTx(tx, vinculo.pesagemId, { pesoKg: 35 }, null);
      expect((await lerPartoTx(tx, p.id)).versao).toBeGreaterThan(corrigido.versao);
      await expect(corrigirPartoTx(tx, p.id, { chave: randomUUID(), propriedadeId: sitio.id,
        motivo: "Versão anterior à pesagem", versaoEsperada: corrigido.versao }, null)).rejects.toMatchObject({ code: "CONFLITO" });
      // O SQL protege também um cliente que não passou pelo serviço.
      await tx.$executeRawUnsafe("SAVEPOINT peso_invalido");
      await tx.pesagem.update({ where: { id: vinculo.pesagemId }, data: { tipo: "ROTINA" } });
      await expect(tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE")).rejects.toThrow();
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT peso_invalido");
    });
  });

  it("editar peso pela fonte comum preserva o sítio histórico do pós-parto", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const outro = await tx.propriedade.create({ data: { nome: `Destino peso ${randomUUID()}` } });
      const p = await criarPartoTx(tx, { chave: randomUUID(), animalId: matriz.id, propriedadeId: sitio.id,
        data: "2026-01-01", tipo: "ABORTO", observacao: "Aborto observado no cenário fictício desta validação", iniciarLactacao: false, crias: [],
        pesoMatriz: { acao: "REGISTRAR", data: "2026-01-03", pesoKg: 520 } }, null);
      await tx.localizacaoAnimal.updateMany({ where: { animalId: matriz.id, ate: null }, data: { ate: new Date("2026-01-05") } });
      await tx.localizacaoAnimal.create({ data: { animalId: matriz.id, propriedadeId: outro.id, desde: new Date("2026-01-05") } });
      await expect(editarPesagemTx(tx, p.vinculosPesagem[0].pesagemId, { data: "2026-01-06" }, null)).rejects.toThrow(/não estava neste sítio/);
      expect((await lerPartoTx(tx, p.id)).vinculosPesagem[0].pesagem.data.toISOString().slice(0, 10)).toBe("2026-01-03");
    });
  });

  it("colostro de cria macho impede baixa anterior e desfazer o sítio do fornecimento", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const destino = await tx.propriedade.create({ data: { nome: `Destino colostro ${randomUUID()}` } });
      const p = await criarPartoTx(tx, { chave: randomUUID(), animalId: matriz.id, propriedadeId: sitio.id,
        data: "2026-01-01", desfecho: "NASCIMENTO", iniciarLactacao: false,
        crias: [{ viva: true, sexo: "M", aptidao: "CORTE" }] }, null);
      const cria = p.crias[0], animalId = cria.animalId!;
      const origem = await tx.localizacaoAnimal.findFirstOrThrow({ where: { animalId, ate: null } });
      await tx.localizacaoAnimal.update({ where: { id: origem.id }, data: { ate: new Date("2026-01-02") } });
      const nova = await tx.localizacaoAnimal.create({ data: { animalId, propriedadeId: destino.id, desde: new Date("2026-01-02") } });
      const fornecimento = await registrarColostroTx(tx, { chave: randomUUID(), propriedadeId: destino.id, criaId: cria.id,
        data: "2026-01-03", quantidade: 2, unidade: "L" }, null);
      await expect(conferirHistoricoDosFatos(tx, [animalId])).resolves.toBeUndefined();
      await expect(conferirFatosNaBaixa(tx, animalId, new Date("2026-01-02"))).rejects.toMatchObject({ code: "CONFLITO" });
      await expect(conferirFatosNaBaixa(tx, animalId, new Date("2026-01-03"))).resolves.toBeUndefined();
      // Mesma proposta de histórico do desfazer: remove o destino e reabre a origem.
      await tx.$executeRawUnsafe("SAVEPOINT desfazer_colostro");
      await tx.localizacaoAnimal.delete({ where: { id: nova.id } });
      await tx.localizacaoAnimal.update({ where: { id: origem.id }, data: { ate: null } });
      await expect(conferirHistoricoDosFatos(tx, [animalId])).rejects.toThrow(/sítio de fatos/);
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT desfazer_colostro");
      expect(await tx.localizacaoAnimal.count({ where: { id: nova.id } })).toBe(1);
      await corrigirColostroTx(tx, fornecimento.id, { chave: randomUUID(), propriedadeId: destino.id,
        versaoEsperada: 1, motivo: "Fornecimento lançado por engano", anular: true }, null);
      await expect(conferirFatosNaBaixa(tx, animalId, new Date("2026-01-02"))).resolves.toBeUndefined();
    });
  });

  it("desfazer retorno preserva o sítio factual do peso pós-parto mesmo após desvinculá-lo", async () => {
    await emRollback(async tx => {
      const { sitio, matriz } = await fixtures(tx);
      const destino = await tx.propriedade.create({ data: { nome: `Destino peso histórico ${randomUUID()}` } });
      const origem = await tx.localizacaoAnimal.findFirstOrThrow({ where: { animalId: matriz.id, ate: null } });
      await tx.localizacaoAnimal.update({ where: { id: origem.id }, data: { ate: new Date("2026-01-02") } });
      const intermediaria = await tx.localizacaoAnimal.create({ data: { animalId: matriz.id, propriedadeId: destino.id,
        desde: new Date("2026-01-02"), ate: new Date("2026-01-04") } });
      const retorno = await tx.localizacaoAnimal.create({ data: { animalId: matriz.id, propriedadeId: sitio.id, desde: new Date("2026-01-04") } });
      const p = await criarPartoTx(tx, { chave: randomUUID(), animalId: matriz.id, propriedadeId: sitio.id,
        data: "2026-01-01", tipo: "ABORTO", observacao: "Aborto observado no cenário fictício desta validação", iniciarLactacao: false, crias: [],
        pesoMatriz: { acao: "REGISTRAR", data: "2026-01-05", pesoKg: 520 } }, null);
      const pesagemId = p.vinculosPesagem[0].pesagemId;
      const pesoOriginal = await tx.pesagem.findUniqueOrThrow({ where: { id: pesagemId } });
      await expect(conferirHistoricoDosFatos(tx, [matriz.id])).resolves.toBeUndefined();
      await tx.$executeRawUnsafe("SAVEPOINT desfazer_peso");
      await tx.localizacaoAnimal.delete({ where: { id: retorno.id } });
      await tx.localizacaoAnimal.update({ where: { id: intermediaria.id }, data: { ate: null } });
      await expect(conferirHistoricoDosFatos(tx, [matriz.id])).rejects.toThrow(/sítio de fatos/);
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT desfazer_peso");
      await corrigirPartoTx(tx, p.id, { propriedadeId: sitio.id, motivo: "Revisar contexto da pesagem", versaoEsperada: p.versao,
        pesoMatriz: { acao: "DESVINCULAR", vinculoId: p.vinculosPesagem[0].id, motivo: "Revisar contexto da pesagem" } }, null);
      expect(await tx.vinculoPesagemParto.count({ where: { pesagemId, revogadoEm: null } })).toBe(0);
      expect(await tx.pesagem.findUniqueOrThrow({ where: { id: pesagemId } })).toEqual(pesoOriginal);
      // Revogar a associação não muda o sítio comprovado da pesagem comum.
      await tx.$executeRawUnsafe("SAVEPOINT desfazer_peso_desvinculado");
      await tx.localizacaoAnimal.delete({ where: { id: retorno.id } });
      await tx.localizacaoAnimal.update({ where: { id: intermediaria.id }, data: { ate: null } });
      await expect(conferirHistoricoDosFatos(tx, [matriz.id])).rejects.toMatchObject({
        code: "CONFLITO", campo: "propriedadeId", message: expect.stringContaining(pesagemId),
      });
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT desfazer_peso_desvinculado");
      expect(await tx.localizacaoAnimal.findUniqueOrThrow({ where: { id: retorno.id } })).toEqual(retorno);
      expect(await tx.localizacaoAnimal.findUniqueOrThrow({ where: { id: intermediaria.id } })).toEqual(intermediaria);
      expect(await tx.pesagem.findUniqueOrThrow({ where: { id: pesagemId } })).toEqual(pesoOriginal);
      await expect(conferirHistoricoDosFatos(tx, [matriz.id])).resolves.toBeUndefined();
    });
  });

});
