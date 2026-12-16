import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { conferirAlertasSanitarios, resolverAlertasSanitariosTx } from "./alertas-sanitarios.js";
import { prepararTentativaTx } from "./registros.js";
import { consultarSituacaoSanitariaTentativaTx } from "./situacao-sanitaria.js";

const consultarElegibilidade = vi.hoisted(() => vi.fn(async () => new Map([["matriz", { aptidao: { estado: "PENDENTE" } }]])));
vi.mock("./elegibilidade.js", async original => ({
  ...await original<typeof import("./elegibilidade.js")>(),
  obterElegibilidadesNaDataTx: consultarElegibilidade,
}));

const data = new Date("2026-10-10T00:00:00Z");
const entrada = { animalId: "matriz", data: "2026-10-10", tipo: "IA" as const };
const regra = {
  id: "regra", doencaId: "doenca", efeito: "ALERTAR", motivo: "Aviso de manejo do sítio",
  atualizadoEm: new Date("2026-09-09T12:00:00Z"),
};
const ocorrencia = {
  id: "ocorrencia", doencaId: "doenca", inicio: new Date("2026-10-09"), fim: null, atualizadoEm: data,
};
const aplicacao = {
  id: "aplicacao-no-sitio", nomeProdutoAplicado: "Produto do sítio", propriedadeId: 7, status: "VALIDO",
  data: new Date("2026-10-09"), aplicadaEm: new Date("2026-10-09T10:00:00Z"),
  precisaoTemporal: "HORA", carenciaLeiteHoras: 24, carenciaCarneHoras: 1,
};

function banco() {
  const mocks = {
    animal: { findUnique: vi.fn().mockResolvedValue({
      sexo: "F", dataEntrada: new Date("2024-01-01"), dataNascimento: new Date("2024-01-01"), destinos: [],
    }) },
    baixaAnimal: { findFirst: vi.fn().mockResolvedValue(null) },
    localizacaoAnimal: { findMany: vi.fn().mockResolvedValue([{ propriedadeId: 7 }]) },
    propriedade: { findUniqueOrThrow: vi.fn().mockResolvedValue({ nome: "Sítio histórico" }) },
    gestacaoAnimal: { findFirst: vi.fn().mockResolvedValue(null) },
    participacaoProtocolo: { findMany: vi.fn().mockResolvedValue([]) },
    regraSanitariaReprodutiva: { findMany: vi.fn().mockResolvedValue([regra]) },
    ocorrenciaSanitaria: { findMany: vi.fn().mockResolvedValueOnce([ocorrencia])
      .mockResolvedValueOnce([{ ...ocorrencia, doencaNomeSnapshot: "Doença do sítio", fim: new Date("2026-10-12") }])
      .mockResolvedValueOnce([{ ...ocorrencia, id: "encerrada", doenca: { nome: "Doença anterior" }, fim: new Date("2026-10-09") }])
      .mockResolvedValue([ocorrencia]) },
    aplicacaoProduto: { findMany: vi.fn().mockResolvedValue([aplicacao, {
      ...aplicacao, id: "aplicacao-sitio-anterior", propriedadeId: 2, nomeProdutoAplicado: "Produto de outro sítio",
      data: new Date("2026-10-08"), aplicadaEm: null, precisaoTemporal: "DIA", carenciaCarneHoras: 96,
    }]) },
  };
  return { mocks, tx: mocks as unknown as Prisma.TransactionClient };
}

describe("situação sanitária na data da tentativa", () => {
  it("confere a aptidão pela localização histórica da matriz e pelo dia informado", async () => {
    const { tx } = banco();
    expect(await consultarSituacaoSanitariaTentativaTx(tx, entrada, true)).toMatchObject({ aptidao: "PENDENTE" });
    expect(consultarElegibilidade).toHaveBeenCalledWith(tx, [entrada.animalId], 7, data);
    consultarElegibilidade.mockResolvedValueOnce(new Map([["matriz", { aptidao: { estado: "APTA" } }]]));
    expect(await consultarSituacaoSanitariaTentativaTx(tx, entrada, false)).toMatchObject({ aptidao: "APTA" });
  });

  it("mostra a gestação comprovada e a primeira etapa em aberto do protocolo no sítio da tentativa", async () => {
    const { tx, mocks } = banco();
    mocks.gestacaoAnimal.findFirst.mockResolvedValue({ id: "gestacao" });
    mocks.participacaoProtocolo.findMany.mockResolvedValue([{
      id: "participacao", rodadaId: "programacao", inicio: new Date("2026-09-01"), precisaoTemporal: "DIA",
      inicioEfetivo: null, protocolo: { nome: "Sincronização" },
      tarefas: [{ id: "tarefa", etapaId: "etapa", nomeSnapshot: "Dia da IA", etapa: { nome: "IA" } }],
    }]);
    expect(await consultarSituacaoSanitariaTentativaTx(tx, entrada, true)).toMatchObject({
      gestacaoVigente: true,
      protocoloAtivo: { nome: "Sincronização", etapaNome: "Dia da IA", participacaoId: "participacao", programacaoId: "programacao", etapaId: "etapa", tarefaId: "tarefa" },
    });
    expect(mocks.gestacaoAnimal.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ animalId: entrada.animalId, AND: expect.arrayContaining([
        { OR: [{ inicio: { lte: data } }, { inicio: null, confirmadaEm: { lte: data } }] },
      ]) }),
    }));
    expect(mocks.participacaoProtocolo.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ animalId: entrada.animalId, propriedadeId: 7 }),
    }));
  });

  it.each(["IA", "TE", "COBERTURA"] as const)("recorta fatos pelo sítio e dia da %s e mantém a carência acumulada do animal", async (tipo) => {
    const { tx, mocks } = banco();
    const resultado = await consultarSituacaoSanitariaTentativaTx(tx, { ...entrada, tipo }, true);
    expect(mocks.localizacaoAnimal.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { animalId: entrada.animalId, desde: { lte: data }, OR: [{ ate: null }, { ate: { gt: data } }] },
    }));
    expect(mocks.regraSanitariaReprodutiva.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { propriedadeId: 7, acao: tipo, ativo: true },
    }));
    expect(mocks.ocorrenciaSanitaria.findMany.mock.calls[1][0].where).toMatchObject({ propriedadeId: 7, status: "VALIDO", inicio: { lte: data } });
    expect(mocks.aplicacaoProduto.findMany.mock.calls[0][0].where).toMatchObject({ data: { lte: data } });
    expect(resultado).toMatchObject({
      propriedadeId: 7, propriedadeNome: "Sítio histórico", cobertura: "INCOMPLETA", avaliacao: "AVISO",
      ocorrencias: [
        { nome: "Doença do sítio", inicio: "2026-10-09", situacao: "ATIVA", fim: null },
        { nome: "Doença anterior", situacao: "ENCERRADA", fim: "2026-10-09" },
      ],
      aplicacoes: [{ nome: "Produto do sítio", precisaoTemporal: "HORA" }],
      carencias: {
        leite: { estado: "CONHECIDO", situacao: "NO_DIA", precisaoAproximada: false },
        carne: { estado: "CONHECIDO", situacao: "VIGENTE", precisaoAproximada: true },
      },
    });
    expect(JSON.stringify(resultado)).not.toContain("Produto de outro sítio");
  });

  it("mantém aplicação registrada sem inferir prazo ou horário ausente", async () => {
    const { tx, mocks } = banco();
    mocks.aplicacaoProduto.findMany.mockResolvedValue([{ ...aplicacao, aplicadaEm: null, carenciaLeiteHoras: null }]);
    const resultado = await consultarSituacaoSanitariaTentativaTx(tx, entrada, true);
    expect(resultado).toMatchObject({
      aplicacoes: [{ precisaoTemporal: "DIA", aplicadaEm: null }],
      carencias: {
        leite: { estado: "NAO_INFORMADO" },
        carne: { estado: "CONHECIDO", situacao: "NO_DIA", precisaoAproximada: true },
      },
    });
  });

  it("preserva o fim da carência vencida quando uma nova aplicação tem prazo zero", async () => {
    const { tx, mocks } = banco();
    mocks.aplicacaoProduto.findMany.mockResolvedValue([
      { ...aplicacao, carenciaLeiteHoras: 1 },
      { ...aplicacao, id: "zero", data, aplicadaEm: null, precisaoTemporal: "DIA", carenciaLeiteHoras: 0 },
    ]);
    expect((await consultarSituacaoSanitariaTentativaTx(tx, entrada, true)).carencias?.leite)
      .toMatchObject({ estado: "CONHECIDO", situacao: "EXPIRADA", ate: new Date("2026-10-09T11:00:00Z") });
  });

  it("preserva a vigência no dia inteiro quando uma dose anterior cobre a data", async () => {
    const { tx, mocks } = banco();
    mocks.aplicacaoProduto.findMany.mockResolvedValue([
      { ...aplicacao, carenciaLeiteHoras: 96 },
      { ...aplicacao, id: "nova", data, aplicadaEm: null, precisaoTemporal: "DIA", carenciaLeiteHoras: 192 },
    ]);
    expect((await consultarSituacaoSanitariaTentativaTx(tx, entrada, true)).carencias?.leite)
      .toMatchObject({ estado: "CONHECIDO", situacao: "VIGENTE" });
  });

  it("declara ausência no recorte sem certificar completude", async () => {
    const { tx, mocks } = banco();
    mocks.regraSanitariaReprodutiva.findMany.mockResolvedValue([]);
    mocks.ocorrenciaSanitaria.findMany.mockReset().mockResolvedValue([]);
    mocks.aplicacaoProduto.findMany.mockResolvedValue([]);
    expect(await consultarSituacaoSanitariaTentativaTx(tx, entrada, true)).toMatchObject({
      cobertura: "INCOMPLETA", avaliacao: "SEM_ALERTAS", alertas: [], aplicacoes: [], ocorrencias: [],
      carencias: { leite: { estado: "NENHUMA" }, carne: { estado: "NENHUMA" } },
    });
  });

  it("mostra a orientação operacional sem consultar detalhe para o acesso restrito", async () => {
    const { tx, mocks } = banco();
    mocks.regraSanitariaReprodutiva.findMany.mockResolvedValue([{ ...regra, efeito: "BLOQUEAR" }]);
    const resultado = await consultarSituacaoSanitariaTentativaTx(tx, entrada, false);
    expect(resultado).toMatchObject({ cobertura: "RESTRITA", avaliacao: "BLOQUEIO",
      alertas: [{ efeito: "BLOQUEAR", origem: "REGRA_ATUAL_SITIO" }], ocorrencias: [], aplicacoes: [], carencias: null,
    });
    expect(JSON.stringify(resultado)).not.toContain(regra.motivo);
    expect(mocks.ocorrenciaSanitaria.findMany).toHaveBeenCalledTimes(1);
    expect(mocks.aplicacaoProduto.findMany).not.toHaveBeenCalled();
  });

  it("rejeita ausência e ambiguidade de localização antes de buscar fatos sanitários", async () => {
    const { tx, mocks } = banco();
    mocks.localizacaoAnimal.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ propriedadeId: 7 }, { propriedadeId: 9 }]);
    await expect(consultarSituacaoSanitariaTentativaTx(tx, entrada, true)).rejects.toThrow(/localização.*não está registrada/);
    await expect(consultarSituacaoSanitariaTentativaTx(tx, entrada, true)).rejects.toThrow(/mais de uma localização/);
    expect(mocks.regraSanitariaReprodutiva.findMany).not.toHaveBeenCalled();
  });
});

describe("revisão dos alertas sanitários", () => {
  it("vincula a ciência à regra, ocorrência, animal, sítio, data e ação", async () => {
    const { tx, mocks } = banco();
    mocks.ocorrenciaSanitaria.findMany.mockReset().mockResolvedValue([ocorrencia]);
    const original = await resolverAlertasSanitariosTx(tx, entrada.animalId, 7, data, entrada.tipo);
    expect(await resolverAlertasSanitariosTx(tx, entrada.animalId, 7, data, entrada.tipo)).toEqual(original);
    for (const [animalId, propriedadeId, dataFato, acao] of [
      ["outra-matriz", 7, data, "IA"],
      [entrada.animalId, 8, data, "IA"],
      [entrada.animalId, 7, new Date("2026-10-11"), "IA"],
      [entrada.animalId, 7, data, "TE"],
    ] as const) {
      const { revisao } = await resolverAlertasSanitariosTx(tx, animalId, propriedadeId, dataFato, acao);
      expect(revisao).not.toEqual(original.revisao);
    }
    expect(conferirAlertasSanitarios(original, true, { obrigatoria: true, revisao: original.revisao })).toEqual(original.revisao);
    expect(() => conferirAlertasSanitarios(original, false, { obrigatoria: true, revisao: original.revisao })).toThrow(/Confirme ciência/);
    expect(() => conferirAlertasSanitarios(original, true, { obrigatoria: true })).toThrow(/conferência sanitária mudou/);

    mocks.regraSanitariaReprodutiva.findMany.mockResolvedValue([{ ...regra, motivo: "Aviso alterado" }]);
    const mudouRegra = await resolverAlertasSanitariosTx(tx, entrada.animalId, 7, data, entrada.tipo);
    expect(() => conferirAlertasSanitarios(mudouRegra, true, { revisao: original.revisao })).toThrow(/conferência sanitária mudou/);

    mocks.ocorrenciaSanitaria.findMany.mockResolvedValue([{ ...ocorrencia, fim: data }]);
    const mudouOcorrencia = await resolverAlertasSanitariosTx(tx, entrada.animalId, 7, data, entrada.tipo);
    expect(() => conferirAlertasSanitarios(mudouOcorrencia, true, { revisao: mudouRegra.revisao })).toThrow(/conferência sanitária mudou/);

    mocks.ocorrenciaSanitaria.findMany.mockResolvedValue([]);
    const semAviso = await resolverAlertasSanitariosTx(tx, entrada.animalId, 7, data, entrada.tipo);
    expect(() => conferirAlertasSanitarios(semAviso, true, { obrigatoria: true, revisao: mudouOcorrencia.revisao })).toThrow(/conferência sanitária mudou/);
    expect(conferirAlertasSanitarios(semAviso, false, { obrigatoria: true })).toBeNull();
  });

  it("bloqueia apesar de ciência anterior e mantém o contrato booleano legado", async () => {
    const { tx, mocks } = banco();
    const avisos = await resolverAlertasSanitariosTx(tx, entrada.animalId, 7, data, entrada.tipo);
    expect(conferirAlertasSanitarios(avisos, true, {})).toEqual(avisos.revisao);
    mocks.regraSanitariaReprodutiva.findMany.mockResolvedValue([{ ...regra, efeito: "BLOQUEAR" }]);
    mocks.ocorrenciaSanitaria.findMany.mockReset().mockResolvedValue([ocorrencia]);
    const bloqueio = await resolverAlertasSanitariosTx(tx, entrada.animalId, 7, data, entrada.tipo);
    expect(() => conferirAlertasSanitarios(bloqueio, true, { obrigatoria: true, revisao: avisos.revisao })).toThrow(/regra sanitária impede/);
  });

  it("revalida o sítio e a revisão na preparação da tentativa avulsa, antes do estoque", async () => {
    const { tx, mocks } = banco();
    mocks.ocorrenciaSanitaria.findMany.mockReset().mockResolvedValue([ocorrencia]);
    const material = vi.fn();
    Object.assign(tx, {
      $executeRaw: vi.fn(),
      restricaoReprodutiva: { findMany: vi.fn().mockResolvedValue([]) },
      avaliacaoReprodutiva: { findMany: vi.fn().mockResolvedValue([]) },
      partoAnimal: { findFirst: vi.fn().mockResolvedValue(null) },
      gestacaoAnimal: { findFirst: vi.fn().mockResolvedValue(null) },
      situacaoInicialReprodutiva: { findFirst: vi.fn().mockResolvedValue(null) },
      materialGenetico: { findUnique: material },
    });
    const revisaoAntiga = (await resolverAlertasSanitariosTx(tx, entrada.animalId, 7, data, entrada.tipo)).revisao;
    const tentativa = {
      ...entrada, chave: "tentativa", propriedadeId: 7, origem: "ESTOQUE" as const,
      materialId: "semen", cienciaSanitaria: true, revisaoSanitaria: revisaoAntiga,
    };

    mocks.localizacaoAnimal.findMany.mockResolvedValueOnce([{ propriedadeId: 9 }]);
    await expect(prepararTentativaTx(tx, tentativa, 7)).rejects.toMatchObject({
      codigoSanitario: "REVISAO_SANITARIA_ALTERADA", campo: "propriedadeId",
    });
    mocks.regraSanitariaReprodutiva.findMany.mockResolvedValue([{ ...regra, motivo: "Revisão de manejo" }]);
    await expect(prepararTentativaTx(tx, tentativa, 7)).rejects.toMatchObject({
      codigoSanitario: "REVISAO_SANITARIA_ALTERADA", campo: "cienciaSanitaria",
    });
    expect(material).not.toHaveBeenCalled();
  });
});
