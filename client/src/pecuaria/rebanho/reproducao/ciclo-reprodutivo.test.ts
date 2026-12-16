import { describe, expect, it } from "vitest";
import { fatosDoAnimal, intervaloDoParto, montarHistoriaCiclo } from "./ciclo-reprodutivo";
import type { FatoHistorico } from "./fatos-historico";

const hoje = "2026-10-10";
function fato(grupo: string, id: string, data: string, campos?: Partial<FatoHistorico>): FatoHistorico {
  return { id, grupo, data, status: "VALIDO", animalId: "animal", ...campos };
}
type Historia = ReturnType<typeof montarHistoriaCiclo>;
const idsNoCiclo = (h: Historia, ciclo = h.atual.id) => h.marcos.filter(m => m.ciclos.includes(ciclo)).map(m => m.fato.id);

describe("ciclos do histórico reprodutivo", () => {
  it("usa partos válidos de abertura e encerramento, inclusive aborto e natimorto", () => {
    const fatos = [
      fato("Parto", "parto", "2026-01-02"),
      fato("Tentativa", "ia-1", "2026-02-05"),
      fato("Gestação", "perda", "2026-03-05", { tipo: "PERDA" }),
      fato("Tentativa", "ia-2", "2026-04-05"),
      fato("Parto", "aborto", "2026-05-05", { desfecho: "ABORTO" }),
      fato("Tentativa", "ia-3", "2026-05-05"),
      fato("Tentativa", "ia-4", "2026-05-06"),
      fato("Parto", "anulado", "2026-05-10", { status: "ANULADO" }),
      fato("Parto", "natimorto", "2026-06-05", { tipo: "NATIMORTO" }),
      fato("Tentativa", "ia-5", "2026-07-05"),
    ];
    const historia = montarHistoriaCiclo(fatos, { tipo: "PARTO", data: "2026-06-05" }, hoje);
    expect(idsNoCiclo(historia, "parto")).toEqual(["parto", "ia-1", "perda", "ia-2", "aborto", "ia-3"]);
    expect(idsNoCiclo(historia, "aborto")).toEqual(["aborto", "ia-4", "anulado", "natimorto"]);
    expect(idsNoCiclo(historia)).toEqual(["natimorto", "ia-5"]);
  });

  it("isola o período anterior à situação inicial e inclui as tentativas do próprio dia", () => {
    const antes = fato("Tentativa", "antes", "2026-01-01");
    const inicial = fato("Situação inicial", "inicial", "2026-01-02", { tipo: "VAZIA", classeReprodutiva: "NOVILHA" });
    const tentativa = fato("Tentativa", "tentativa", "2026-01-02");
    const referencia = { tipo: "SITUACAO_INICIAL", data: inicial.data } as const;
    const historia = montarHistoriaCiclo([antes, inicial, tentativa], referencia, hoje);
    expect(historia.atual.inicio).toBe("2026-01-02");
    expect(new Set(idsNoCiclo(historia))).toEqual(new Set(["inicial", "tentativa"]));
    expect(idsNoCiclo(historia, "antes-situacao")).toEqual(["antes"]);
    const transversal = montarHistoriaCiclo([antes, tentativa], referencia, hoje);
    expect(transversal.atual.parcial).toBe(true);
    expect(idsNoCiclo(transversal)).toEqual(["tentativa"]);
  });

  it("preserva relato e saldo sem transformar a referência declarada em parto", () => {
    const fatos = [
      fato("Parto", "existente", "2026-02-01"),
      fato("Parto", "relato", "2026-03", { declarado: true, dataEstimada: true }),
      fato("Tentativa", "ia", "2026-04-01"),
      fato("Tentativa", "mais-recente", "2026-05-21"),
    ];
    const local = montarHistoriaCiclo(fatos, null, hoje, false, true);
    expect(local.atual.parcial).toBe(false);
    expect(idsNoCiclo(local)).toEqual(["existente", "ia", "mais-recente"]);
    const historia = montarHistoriaCiclo(fatos, { tipo: "ABORTO", data: "2026-05-01" }, hoje);
    expect(historia.atual.parcial).toBe(true);
    expect(idsNoCiclo(historia)).toEqual(["mais-recente"]);
    expect(idsNoCiclo(historia, "existente")).toEqual(["existente", "ia"]);
    expect(idsNoCiclo(historia, "sem-data")).toEqual(["relato"]);
  });

  it("reúne provas pelo vínculo exato, preservando as ocorrências coincidentes independentes", () => {
    const participacao = { id: "part", programacao: null };
    const protocolo = (id: string, vinculo?: { tipo: string; id: string }) => fato("Protocolo", id, "2026-04-01", {
      tipo: "ETAPA_REALIZADA", participacao, etapa: { id: "etapa", tarefaId: id, nome: "Ultrassom", vinculo },
    });
    const gestacao = fato("Gestação", "gestacao", "2026-04-01", { tipo: "GESTANTE", tentativaId: "ia" });
    const exame = fato("Avaliação", "dg", "2026-04-01", {
      resultado: "POSITIVO", gestacaoId: gestacao.id, tentativaId: "ia", gestacaoCriada: true,
      exame: { id: "exame", finalidades: ["DIAGNOSTICO"], finalidadePrincipal: "DIAGNOSTICO", realizacao: "REALIZADO", responsavel: null, formatoSnapshot: {}, resultados: [] },
    });
    const ia = fato("Tentativa", "ia", "2026-03-01");
    const reconfirmacao = fato("Avaliação", "reconfirmacao", exame.data, { resultado: "RECONFIRMACAO", gestacaoId: gestacao.id });
    const historia = montarHistoriaCiclo([ia, gestacao, exame, reconfirmacao, protocolo("com-vinculo", { tipo: "EXAME", id: "exame" }), protocolo("sem-vinculo")], null, hoje);
    expect(new Set(idsNoCiclo(historia))).toEqual(new Set(["ia", "dg", "reconfirmacao", "sem-vinculo"]));
    expect(historia.marcos.find(m => m.fato.id === "dg")).toMatchObject({ fato: { participacao, etapa: { tarefaId: "com-vinculo" } }, gestacao, tentativa: ia });
    const semProvaDeOrigem = montarHistoriaCiclo([gestacao, { ...exame, gestacaoCriada: undefined }], null, hoje);
    expect(idsNoCiclo(semProvaDeOrigem)).toContain(gestacao.id);
  });
});

it("só informa o intervalo entre dois partos comprovados sem lacunas", () => {
  const primeiro = fato("Parto", "p1", "2025-09-01");
  const atual = fato("Parto", "p2", "2026-09-01");
  const intervalo = (outros: FatoHistorico[], parcial = false) => {
    const partos = [primeiro, ...outros, atual];
    return intervaloDoParto(partos, atual, montarHistoriaCiclo(partos, null, hoje, parcial).ciclos);
  };
  expect(intervalo([])).toBe(365);
  expect(intervalo([], true)).toBeUndefined();
  expect(intervalo([fato("Parto", "ab", "2026-01-01", { tipo: "ABORTO" })])).toBeUndefined();
});

it("exibe a reversão no dia da correção e mantém o diagnóstico anulado sem repetir a confirmação", () => {
  const fatos = fatosDoAnimal({
    animais: [], avaliacoes: [fato("Avaliação", "dg", "2026-02-01", { status: "ANULADO", gestacaoId: "g" })],
    partos: [], tentativas: [], restricoes: [],
    gestacoes: [{ id: "g", animalId: "animal", status: "ANULADO", confirmadaEm: "2026-02-01" }],
    reversoes: [{ gestacaoId: "g", data: hoje, criadoEm: hoje, criadoPorId: 3, situacaoDepois: "VAZIA",
      motivo: "Erro de lançamento", justificativa: "Dados incorretos", avaliacaoId: "dg", novaAvaliacaoId: null }],
  }, "animal");
  const { marcos } = montarHistoriaCiclo(fatos, null, hoje);
  expect(marcos).toHaveLength(2);
  expect(marcos.find(m => m.fato.id === "g")).toMatchObject({ titulo: "Gestação revertida", fato: { data: hoje } });
  expect(marcos.find(m => m.fato.id === "dg")?.fato.status).toBe("ANULADO");
});
