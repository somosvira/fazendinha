import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { prisma } from "../../../db.js";
import { exigirBancoIntegracaoPecuaria } from "../../../lib/banco-pecuaria-integration.fixture.js";
import { reverterAberturaTx } from "../reproducao/lactacoes.js";
import { criarPartoTx } from "../reproducao/registros.js";
import { conferirLactacaoComProducaoTx } from "./guardas.js";
import { consultarHistoricoProdutivoTx } from "./historico.js";
import { salvarFolhaTx } from "./producao.js";
import { gravarTotalDiarioTx, lerTotalDiarioTx } from "./total-diario.js";
import { alterarAfericaoAnimalTx, consultarAfericoesAnimalTx, registrarAfericaoAnimal, registrarAfericaoAnimalTx } from "./afericoes.js";

const suite = describe.runIf(process.env.PECUARIA_DB_INTEGRATION === "1");
const dia = (data: string) => new Date(data);

async function fixture(tx: Prisma.TransactionClient) {
  const id = randomUUID();
  const sitio = await tx.propriedade.create({ data: { nome: `Integração de aferições ${id}` } });
  const desde = dia("2024-01-01");
  const animal = await tx.animal.create({ data: { id, brinco: id, sexo: "F", origem: "COMPRADO",
    dataNascimento: dia("2020-01-01"), dataEntrada: desde,
    localizacoes: { create: { propriedadeId: sitio.id, desde } },
    destinos: { create: { aptidao: "LEITE", desde } },
  } });
  const lactacao = await tx.lactacaoAnimal.create({ data: { animalId: id, propriedadeId: sitio.id, inicio: dia("2024-01-02") } });
  return { animal, lactacao, escopo: { animalId: id, propriedadeId: sitio.id, usuarioId: null } };
}

async function comRollback(executar: (tx: Prisma.TransactionClient) => Promise<void>) {
  exigirBancoIntegracaoPecuaria();
  const rollback = new Error("ROLLBACK_AFERICAO_REFERENCIA");
  try {
    await prisma.$transaction(async tx => {
      await executar(tx);
      await tx.$executeRaw`SET CONSTRAINTS ALL IMMEDIATE`;
      throw rollback;
    }, { timeout: 30000 });
  } catch (erro) {
    if (erro !== rollback) throw erro;
  }
}

suite("aferições individuais da ficha", () => {
  it("pagina uma lactação longa e reúne duas ordenhas sem mudar o total diário ou a referência por turno", () => comRollback(async tx => {
    const { animal, lactacao, escopo } = await fixture(tx);
    const { animalId, propriedadeId } = escopo;
    const am = randomUUID(), pm = randomUUID();
    await tx.configuracaoOrdenha.create({ data: { propriedadeId, vigenteDesde: dia("2024-01-01"), intervaloIndividualQuantidade: 14,
      intervaloIndividualUnidade: "DIAS", ordenhas: { create: [
        { posicaoId: am, nome: "Manhã", ordem: 1, horario: "07:00" },
        { posicaoId: pm, nome: "Tarde", ordem: 2, horario: "17:00" },
      ] } } });
    const inicio = await registrarAfericaoAnimalTx(tx, escopo, { data: "2024-01-02", litros: 0, chaveIdempotencia: randomUUID() });
    expect(inicio).toMatchObject({ estado: "MEDIDO", litros: 0, del: 0, origem: "FICHA", nomeOrdenha: null });
    expect(await tx.diaProducaoLeite.count({ where: { propriedadeId } })).toBe(0);

    const data = "2025-04-10";
    const { id: autor } = await tx.usuario.create({ data: { nome: animal.brinco, email: `${animal.id}@example.test`, papel: "DONO", status: "ATIVO" } });
    await gravarTotalDiarioTx(tx, { chave: randomUUID(), data, propriedadeId, versaoEsperada: 0, litros: 72 }, autor);
    const folha = await salvarFolhaTx(tx, { chave: randomUUID(), propriedadeId, dataOperacional: data, versaoEsperada: 0,
      animaisAdicionar: [], animaisExcluir: [], medicoes: [
        { animalId, posicaoId: am, estado: "MEDIDO", litros: 13 },
        { animalId, posicaoId: pm, estado: "MEDIDO", litros: 9 },
      ] }, autor);
    const antes = await lerTotalDiarioTx(tx, propriedadeId, data);
    const estoqueAntes = await tx.movimentoEstoque.count({ where: { propriedadeId } });
    const entrada = { data, litros: 9, chaveIdempotencia: randomUUID() };
    await expect(registrarAfericaoAnimalTx(tx, escopo, entrada)).rejects.toMatchObject({ code: "AFERICAO_DUPLICADA" });
    const ficha = await registrarAfericaoAnimalTx(tx, escopo, { ...entrada, confirmarDuplicidade: true });
    expect(await registrarAfericaoAnimalTx(tx, escopo, entrada)).toEqual(ficha);
    expect(await lerTotalDiarioTx(tx, propriedadeId, data)).toEqual(antes);
    expect(await tx.movimentoEstoque.count({ where: { propriedadeId } })).toBe(estoqueAntes);
    expect(await tx.diaProducaoLeite.findUniqueOrThrow({ where: { id: folha.id! }, select: { versao: true } })).toEqual({ versao: folha.versao });

    const filtro = { lactacaoId: lactacao.id, pagina: 1, tamanho: 2 };
    const primeira = await consultarAfericoesAnimalTx(tx, escopo, filtro, true);
    const segunda = await consultarAfericoesAnimalTx(tx, escopo, { ...filtro, pagina: 2 }, true);
    expect(primeira).toMatchObject({ total: 4, controleIndividual: { ultimaAfericao: data, proximaAfericao: "2025-04-24" } });
    expect(primeira.itens.map(i => [i.origem, i.nomeOrdenha, i.litros])).toEqual([["FICHA", null, 9], ["ORDENHA", "Tarde", 9]]);
    expect(segunda.itens.map(i => [i.origem, i.nomeOrdenha, i.litros])).toEqual([["ORDENHA", "Manhã", 13], ["FICHA", null, 0]]);
    expect(new Set([...primeira.itens, ...segunda.itens].map(i => i.id)).size).toBe(4);
    expect(await consultarHistoricoProdutivoTx(tx, propriedadeId, animalId, { inicio: data, fim: data, pagina: 1, tamanho: 20 }))
      .toMatchObject({ controleIndividual: { referencia: { litros: 9, ordenha: "Tarde" } }, totaisPeriodo: { litros: 22 } });
  }));

  it("valida transição, mantém escopo após transferência e conserva correções e anulações", () => comRollback(async tx => {
    const { animal, lactacao, escopo } = await fixture(tx);
    const antigo = await registrarAfericaoAnimalTx(tx, escopo, { data: "2024-09-01", litros: 8.5, chaveIdempotencia: randomUUID() });
    const destino = await tx.propriedade.create({ data: { nome: `Aferições destino ${animal.id}` } });
    const virada = dia("2025-04-10");
    await tx.localizacaoAnimal.updateMany({ where: { animalId: animal.id }, data: { ate: dia("2025-01-01") } });
    await tx.localizacaoAnimal.create({ data: { animalId: animal.id, propriedadeId: destino.id, desde: dia("2025-01-01") } });
    await tx.lactacaoAnimal.update({ where: { id: lactacao.id }, data: { encerradaEm: virada, encerramentoHorario: "14:00" } });
    await tx.lactacaoAnimal.create({ data: { animalId: animal.id, propriedadeId: destino.id, inicio: virada, inicioHorario: "14:00" } });
    const outroSitio = { ...escopo, propriedadeId: destino.id };
    await expect(registrarAfericaoAnimalTx(tx, outroSitio, { data: "2025-04-10", litros: 9, chaveIdempotencia: randomUUID() }))
      .rejects.toMatchObject({ code: "LACTACAO_AMBIGUA" });
    await expect(registrarAfericaoAnimalTx(tx, outroSitio, { data: "2024-09-01", litros: 9, chaveIdempotencia: randomUUID() }))
      .rejects.toMatchObject({ code: "CONFLITO" });
    const atual = await registrarAfericaoAnimalTx(tx, outroSitio, { data: "2025-04-11", litros: 9, chaveIdempotencia: randomUUID() });
    const filtro = { pagina: 1, tamanho: 10 };
    expect((await consultarAfericoesAnimalTx(tx, escopo, filtro, true)).itens.map(i => i.id)).toEqual([antigo.id]);
    expect((await consultarAfericoesAnimalTx(tx, outroSitio, filtro, false)).itens).toMatchObject([{ id: atual.id, podeAlterar: false }]);
    expect((await consultarAfericoesAnimalTx(tx, { ...escopo, propriedadeId: null }, filtro, true)).itens.map(i => i.id))
      .toEqual([atual.id, antigo.id]);

    const motivo = "Conferência feita no registro original";
    await expect(conferirLactacaoComProducaoTx(tx, animal.id, atual.lactacaoId!, virada, dia("2025-04-11")))
      .rejects.toMatchObject({ code: "CONFLITO" });
    await expect(alterarAfericaoAnimalTx(tx, escopo, atual.id, { versaoEsperada: 1, motivo }, "ANULACAO"))
      .rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
    expect(await alterarAfericaoAnimalTx(tx, outroSitio, atual.id, { versaoEsperada: 1, motivo, litros: 9.2 }, "CORRECAO"))
      .toMatchObject({ versao: 2, litros: 9.2 });
    expect(await alterarAfericaoAnimalTx(tx, outroSitio, atual.id, { versaoEsperada: 2, motivo }, "ANULACAO"))
      .toMatchObject({ versao: 3, estado: "EXCLUIDO", podeAlterar: false });
    await expect(conferirLactacaoComProducaoTx(tx, animal.id, atual.lactacaoId!, virada, dia("2025-04-11"))).resolves.toBeUndefined();
    expect(await tx.auditoriaPecuaria.count({ where: { entidadeId: atual.id, entidade: "AfericaoReferenciaLeite" } })).toBe(3);
  }));

  it("bloqueia a reversão de abertura com aferição ativa e preserva a aferição anulada após a reversão", () => comRollback(async tx => {
    const { escopo } = await fixture(tx);
    const parto = await criarPartoTx(tx, { chave: randomUUID(), data: "2025-04-10", ocorridoEm: "2025-04-10T17:00:00Z",
      animalId: escopo.animalId, propriedadeId: escopo.propriedadeId, tipo: "NATIMORTO", iniciarLactacao: false, crias: [], semTentativa: true }, null);
    const lactacao = await tx.lactacaoAnimal.findUniqueOrThrow({ where: { partoId: parto.id } });
    const afericao = await registrarAfericaoAnimalTx(tx, escopo, { data: "2025-04-11", litros: 9, chaveIdempotencia: randomUUID() });
    const dados = { ...escopo, chave: randomUUID(), motivo: "Reverter abertura equivocada", versaoEsperada: lactacao.versao };
    await expect(reverterAberturaTx(tx, lactacao.id, dados, null))
      .rejects.toMatchObject({ code: "CONFLITO", message: expect.stringContaining("aferição da ficha") });
    await alterarAfericaoAnimalTx(tx, escopo, afericao.id, { versaoEsperada: 1, motivo: "Aferição feita no animal errado" }, "ANULACAO");
    await expect(reverterAberturaTx(tx, lactacao.id, dados, null)).resolves.toMatchObject({ revertida: true });
    expect(await consultarAfericoesAnimalTx(tx, escopo, { pagina: 1, tamanho: 10 }, false)).toMatchObject({ total: 1,
      itens: [{ id: afericao.id, lactacaoId: null, estado: "EXCLUIDO", litros: 9, versao: 2 }],
    });
  }));

  it("serializa reenvios e impede uma segunda gravação simultânea sem confirmação", async () => {
    exigirBancoIntegracaoPecuaria();
    const { escopo } = await prisma.$transaction(fixture);
    const { animalId, propriedadeId } = escopo;
    try {
      const entrada = { data: "2024-10-01", litros: 8, chaveIdempotencia: randomUUID() };
      const reenvios = await Promise.all([registrarAfericaoAnimal(escopo, entrada), registrarAfericaoAnimal(escopo, entrada)]);
      expect(reenvios[0].id).toBe(reenvios[1].id);
      const outroDia = { ...entrada, data: "2024-10-02" };
      const concorrentes = [randomUUID(), randomUUID()].map(chaveIdempotencia =>
        registrarAfericaoAnimal(escopo, { ...outroDia, chaveIdempotencia }));
      const respostas = await Promise.allSettled(concorrentes);
      expect(respostas.filter(r => r.status === "fulfilled")).toHaveLength(1);
      expect(respostas).toContainEqual(expect.objectContaining({ status: "rejected", reason: expect.objectContaining({ code: "AFERICAO_DUPLICADA" }) }));
      expect(await prisma.afericaoReferenciaLeite.count({ where: { animalId } })).toBe(2);
    } finally {
      // Este cenário usa conexões concorrentes; limpa apenas o animal e o sítio criados no caso.
      await prisma.$transaction(async tx => {
        await tx.auditoriaPecuaria.deleteMany({ where: { animalId, propriedadeId } });
        await tx.afericaoReferenciaLeite.deleteMany({ where: { animalId, propriedadeId } });
        await tx.requisicaoPecuaria.deleteMany({ where: { propriedadeId, operacao: "REGISTRAR_AFERICAO_REFERENCIA" } });
        await tx.lactacaoAnimal.deleteMany({ where: { animalId, propriedadeId } });
        await tx.finalidadeAnimal.deleteMany({ where: { animalId } });
        await tx.localizacaoAnimal.deleteMany({ where: { animalId, propriedadeId } });
        await tx.animal.delete({ where: { id: animalId } });
        await tx.propriedade.delete({ where: { id: propriedadeId } });
      });
    }
  });
});
