import { describe, expect, it, vi } from "vitest";
import { uid } from "../../../lib/uid.fixture.js";
import { previaReversao, reverterGestacao, schemaPreviaReversao, schemaReversao } from "./reversao-gestacao.js";
import { previaTx } from "./correcoes.js";
import type { Prisma } from "@prisma/client";

const banco = vi.hoisted(() => ({ tx: {} as Prisma.TransactionClient }));
vi.mock("../../../db.js", () => ({ prisma: {
  $transaction: (executar: (tx: Prisma.TransactionClient) => Promise<unknown>) => executar(banco.tx),
} }));

const animalId = uid(1), gestacaoId = uid(2), avaliacaoId = uid(3), propriedadeId = 9;
const restaurar = { propriedadeId, destino: "RESTAURAR" } as const;
const vazia = { propriedadeId, destino: "VAZIA", dataAvaliacao: "2026-04-11" } as const;
const motivo = { chave: uid(7), motivo: "Erro de lançamento", justificativa: "Animal incorreto" } as const;

function cenario() {
  const gestacao = { id: gestacaoId, propriedadeId, animalId, status: "VALIDO",
    confirmadaEm: new Date("2026-04-10"), previsaoParto: new Date("2026-10-10") };
  const origem = { id: avaliacaoId, propriedadeId, animalId, gestacaoId, gestacaoCriada: true,
    status: "VALIDO", resultado: "POSITIVO", data: gestacao.confirmadaEm, retornoEm: new Date("2026-04-30") };
  const lista = () => ({ findMany: vi.fn().mockResolvedValue([]) });
  const tx = {
    $executeRaw: vi.fn(),
    gestacaoAnimal: { ...lista(), findFirst: vi.fn().mockResolvedValue(gestacao), update: vi.fn() },
    animal: {
      findMany: vi.fn().mockResolvedValue([{ id: animalId, partosAntesDaEntrada: 0 }]),
      findUnique: vi.fn().mockResolvedValue({ id: animalId, sexo: "F", dataNascimento: new Date("2022-01-01"), dataEntrada: new Date("2022-01-01") }),
    },
    baixaAnimal: { findFirst: vi.fn().mockResolvedValue(null) },
    localizacaoAnimal: { findFirst: vi.fn().mockResolvedValue({ id: uid(8) }) },
    avaliacaoReprodutiva: {
      findFirst: vi.fn(async ({ where }) => typeof where.id === "object" ? null : origem),
      findUniqueOrThrow: vi.fn().mockResolvedValue(origem),
      findMany: vi.fn().mockImplementation(async ({ where }) => where.OR ? [] : [origem]),
    },
    partoAnimal: { ...lista(), findFirst: vi.fn().mockResolvedValue(null) },
    tentativaReprodutiva: lista(), restricaoReprodutiva: lista(), situacaoInicialReprodutiva: lista(),
    tarefaIatf: lista(), participanteVisita: lista(),
    interpretacaoReprodutiva: { ...lista(), findUniqueOrThrow: vi.fn().mockResolvedValue({ exame: { resultados: [] } }) },
    demandaAcompanhamentoReprodutivo: lista(),
    requisicaoPecuaria: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
    exameAnimal: { update: vi.fn() },
  };
  banco.tx = tx as unknown as Prisma.TransactionClient;
  return { tx, gestacao, origem };
}

describe("Reversão de gestação", () => {
  it("exige data apenas para o negativo e valida a justificativa e a escolha de motivo", () => {
    const confirmar = { ...vazia, ...motivo, fingerprint: "a".repeat(64) };
    expect(schemaReversao.parse({ ...confirmar, justificativa: " a " }).justificativa).toBe("a");
    expect(schemaPreviaReversao.safeParse({ ...restaurar, dataAvaliacao: vazia.dataAvaliacao }).success).toBe(false);
    for (const invalido of [{ justificativa: " " }, { justificativa: "x".repeat(501) }, { motivo: "Perda" },
      { dataAvaliacao: undefined }, { dataAvaliacao: "2026-02-29" }, { gestacaoId }]) {
      expect(schemaReversao.safeParse({ ...confirmar, ...invalido }).success).toBe(false);
    }
  });

  it.each([
    ["sem fatos", "DESCONHECIDA"], ["parto", "VAZIA"], ["negativa", "VAZIA"],
    ["tentativa", "AGUARDANDO_DIAGNOSTICO"], ["inicial", "VAZIA"],
  ])("restaura a situação pelo histórico válido da matriz (%s)", async (caso, situacao) => {
    const { tx } = cenario();
    const fato = { animalId, status: "VALIDO", data: new Date("2026-02-01") };
    if (caso === "parto") tx.partoAnimal.findMany.mockResolvedValue([fato]);
    if (caso === "inicial") tx.situacaoInicialReprodutiva.findMany.mockResolvedValue([{ ...fato, situacao }]);
    if (caso === "negativa") tx.avaliacaoReprodutiva.findMany.mockResolvedValue([{ ...fato, resultado: "NEGATIVO" }]);
    if (caso === "tentativa") tx.tentativaReprodutiva.findMany.mockResolvedValue([fato]);
    const previa = await previaReversao(gestacaoId, restaurar, 7);
    expect(previa).toMatchObject({ impedimentos: [], situacaoAnterior: situacao, situacaoDepois: situacao });
    expect(tx.gestacaoAnimal.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: { not: gestacaoId }, status: "VALIDO" }),
    }));
    expect(tx.exameAnimal.update).not.toHaveBeenCalled();
  });

  it("vincula a prévia ao destino, à autoria e à data do negativo", async () => {
    const { tx } = cenario();
    const negativa = await previaReversao(gestacaoId, vazia, 7);
    expect(negativa).toMatchObject({ situacaoAnterior: "DESCONHECIDA", situacaoDepois: "VAZIA", impedimentos: [] });
    expect(negativa.alteracoes).toContainEqual({ registro: "Novo diagnóstico", antes: "—", depois: "Negativo em 11/04/2026" });
    const alteracoes = [
      await previaReversao(gestacaoId, vazia, 8),
      await previaReversao(gestacaoId, restaurar, 7),
      await previaReversao(gestacaoId, { ...vazia, dataAvaliacao: "2026-04-10" }, 7),
    ];
    for (const outra of alteracoes) expect(outra.fingerprint).not.toEqual(negativa.fingerprint);
    expect(tx.exameAnimal.update).not.toHaveBeenCalled();
  });

  it("expõe retorno, reconfirmação, previsão e regularização de visita na prévia", async () => {
    const { tx } = cenario();
    tx.participanteVisita.findMany.mockResolvedValue([{ id: uid(12) }]);
    tx.interpretacaoReprodutiva.findUniqueOrThrow.mockResolvedValue({
      exame: { resultados: [] }, resultadoAptidao: "NAO_APTO", retornoAptidaoEm: new Date("2026-04-25"),
    });
    tx.demandaAcompanhamentoReprodutivo.findMany.mockResolvedValue([{
      id: uid(11), animalId, gestacaoId, finalidade: "RECONFIRMACAO", previstaPara: new Date("2026-05-01"),
    }]);
    const previa = await previaReversao(gestacaoId, restaurar, 7);
    expect(previa.alteracoes).toEqual(expect.arrayContaining([
      { registro: "Retorno", antes: "30/04/2026", depois: "Cancelado" },
      { registro: "Retorno de aptidão", antes: "25/04/2026", depois: "Cancelado" },
      { registro: "Reconfirmação", antes: "01/05/2026", depois: "Cancelado" },
      { registro: "Previsão de parto", antes: "10/10/2026", depois: "Retirada" },
    ]));
    expect(previa.efeitos.join(" ")).toMatch(/regularização/);
  });

  it("bloqueia origem ausente, transferência e avaliação negativa anterior ao diagnóstico", async () => {
    const { tx } = cenario();
    const antecipada = await previaReversao(gestacaoId, { ...vazia, dataAvaliacao: "2026-04-01" }, 7);
    expect(antecipada.impedimentos.join(" ")).toMatch(/anteceder/);
    tx.avaliacaoReprodutiva.findFirst.mockResolvedValueOnce(null);
    const semOrigem = await previaReversao(gestacaoId, restaurar, 7);
    expect(semOrigem.avaliacaoId).toBeNull();
    expect(semOrigem.impedimentos.join(" ")).toMatch(/origem/);
    tx.localizacaoAnimal.findFirst.mockResolvedValueOnce(null);
    await expect(previaReversao(gestacaoId, restaurar, 7)).rejects.toThrow(/neste sítio/);
  });

  it("protege a anulação genérica e a reversão quando a gestação já terminou", async () => {
    const { gestacao } = cenario();
    Object.assign(gestacao, { encerradaEm: new Date("2026-04-17"), tipoEncerramento: "PERDA" });
    const generica = await previaTx(banco.tx, "avaliacoes", avaliacaoId, propriedadeId);
    const previa = await previaReversao(gestacaoId, restaurar, 7);
    expect(generica.impedimentos.join(" ")).toMatch(/encerramento/);
    expect(previa.impedimentos).toEqual(generica.impedimentos);
  });

  it("bloqueia parto e outra avaliação válida sem expor o id de outro sítio", async () => {
    const { tx, origem } = cenario();
    tx.partoAnimal.findFirst.mockResolvedValue({ id: uid(4) });
    tx.avaliacaoReprodutiva.findFirst.mockImplementation(async ({ where }) =>
      typeof where.id === "object" ? { ...origem, id: uid(5), propriedadeId: 20 } : origem);
    const previa = await previaReversao(gestacaoId, restaurar, 7);
    expect(previa.impedimentos.join(" ")).toMatch(/parto.*avaliação/);
    expect(previa.avaliacaoBloqueioId).toBeNull();
  });

  it("revalida a prévia e rejeita mudança de previsão antes de anular qualquer fato", async () => {
    const { tx, gestacao } = cenario();
    const { fingerprint } = await previaReversao(gestacaoId, restaurar, 7);
    gestacao.previsaoParto = new Date("2026-10-11");
    await expect(reverterGestacao(gestacaoId, { ...restaurar, ...motivo, fingerprint }, 7))
      .rejects.toMatchObject({ code: "CONFLITO" });
    expect(tx.exameAnimal.update).not.toHaveBeenCalled();
    expect(tx.gestacaoAnimal.update).not.toHaveBeenCalled();
    expect(tx.requisicaoPecuaria.create).not.toHaveBeenCalled();
  });
});
