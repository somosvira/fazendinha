import { expect, it } from "vitest";
import { chaveFato, montarHistoriaCiclo } from "./ciclo-reprodutivo";
import type { FatoHistorico } from "./fatos-historico";
import { fatoDaDemanda, indexarHistoria, vinculosHistoria } from "./vinculos-historia";

function fato(grupo: string, id: string, campos: Partial<FatoHistorico> = {}): FatoHistorico {
  return { grupo, id, animalId: "a", propriedadeId: 7, data: "2026-03-01", status: "VALIDO", ...campos };
}

function alvos(f: FatoHistorico, registros: FatoHistorico[]) {
  const dados = indexarHistoria(registros, "a", 7);
  return Object.fromEntries(vinculosHistoria(f, dados).map(v => [chaveFato(v.alvo), v.motivo]));
}

it("distingue a confirmação e o encerramento mesmo sob o mesmo ID e exige exame criador inequívoco", () => {
  const g = fato("Gestação", "g", { chaveHistorico: "gestacao:confirmacao:g", tipo: "GESTANTE", tentativaId: "ia" });
  const perda = fato("Gestação", "g", { chaveHistorico: "gestacao:encerramento:g", tipo: "PERDA", data: "2026-05-04" });
  const criador = fato("Avaliação", "criador", {
    resultado: "POSITIVO", tentativaId: "ia", gestacaoId: "g", gestacaoCriada: true,
    exame: { id: "e", finalidades: [], finalidadePrincipal: null, realizacao: "REALIZADO", formatoSnapshot: {}, responsavel: null, resultados: [] },
  });
  const reconfirmacao = fato("Avaliação", "reconfirmacao", { ...criador, id: "reconfirmacao", gestacaoCriada: false });
  const registros = [g, perda, criador, reconfirmacao];
  expect(montarHistoriaCiclo(registros, null, "2026-06-01").marcos.map(m => m.chave)).not.toContain(chaveFato(g));
  expect(alvos(criador, registros)[chaveFato(g)]).toBe("Confirmada por este exame");
  expect(alvos(reconfirmacao, registros)[chaveFato(g)]).toBe("Gestação vinculada");
  expect(alvos(g, registros)).toEqual({ [chaveFato(criador)]: "Exame que confirmou a gestação", [chaveFato(perda)]: "Encerramento da gestação" });
  expect(alvos(perda, registros)[chaveFato(g)]).toBe("Confirmação da gestação");

  const outroCriador = { ...criador, id: "ambiguo" };
  expect(alvos(g, [...registros, outroCriador])[chaveFato(criador)]).toBeUndefined();
  expect(alvos(criador, [...registros, outroCriador])[chaveFato(g)]).toBe("Gestação vinculada");
  const naoRealizado = { ...criador, exame: { ...criador.exame!, realizacao: "NAO_REALIZADO" } };
  expect(alvos(g, [g, naoRealizado])).toEqual({});
  expect(alvos(g, [g, { ...criador, tentativaId: "outra" }])).toEqual({});
});

it("vincula a etapa pelo tipo e ID do registro, mantendo a etapa que foi fundida e a entrada da mesma participação", () => {
  const ia = fato("Tentativa", "ia");
  const participacao = { id: "p", programacao: null };
  const etapa = (id: string, tipo: string, destino: string) => fato("Protocolo", id, {
    participacao, etapa: { id: "etapa", tarefaId: id, nome: "Inseminar", vinculo: { tipo, id: destino } },
    tipo: "ETAPA_REALIZADA",
  });
  const inicio = fato("Protocolo", "p", { tipo: "PROTOCOLO_INICIADO", participacao, chaveHistorico: "protocolo:inicio:p" });
  const correta = etapa("correta", "TENTATIVA", "ia");
  const errada = etapa("errada", "EXAME", "ia");
  const registros = [ia, correta, errada, inicio];
  const marcos = montarHistoriaCiclo(registros, null, "2026-06-01").marcos;
  expect(marcos.find(m => m.chave === chaveFato(correta))).toBeUndefined();
  expect(alvos(ia, registros)).toEqual({ [chaveFato(correta)]: "Executada na etapa" });
  expect(alvos(marcos.find(m => m.fato.id === "ia")!.fato, [...registros, ...marcos.map(m => m.fato)]))
    .toEqual({ [chaveFato(correta)]: "Executada na etapa", [chaveFato(inicio)]: "Protocolo de origem" });
  expect(alvos(correta, registros)).toEqual({ [chaveFato(ia)]: "Tentativa executada nesta etapa", [chaveFato(inicio)]: "Início da participação" });
  expect(alvos(errada, registros)[chaveFato(ia)]).toBeUndefined();
});

it("limita destinos ao animal e ao sítio e conserva o vínculo comprovado entre parto e encerramento", () => {
  const ia = fato("Tentativa", "ia", { propriedadeId: 8 });
  const confirmacao = fato("Gestação", "g", { chaveHistorico: "gestacao:confirmacao:g", tipo: "GESTANTE", tentativaId: "ia" });
  const encerramento = fato("Gestação", "g", { chaveHistorico: "gestacao:encerramento:g", tipo: "PARTO", data: "2026-05-05" });
  const parto = fato("Parto", "parto", { gestacaoId: "g", tentativaConfirmadaId: "ia", data: "2026-05-05" });
  const ocorridoNoMesmoDia = fato("Parto", "coincidente", { gestacaoId: "outro", data: "2026-05-05" });
  const outraMatriz = fato("Avaliação", "outra", { animalId: "b", gestacaoId: "g", gestacaoCriada: true, resultado: "POSITIVO" });
  const registros = [ia, confirmacao, encerramento, parto, ocorridoNoMesmoDia, outraMatriz];
  expect(alvos(parto, registros)).toEqual({ [chaveFato(confirmacao)]: "Gestação vinculada", [chaveFato(encerramento)]: "Encerramento pelo parto" });
  expect(alvos(encerramento, registros)).toEqual({ [chaveFato(confirmacao)]: "Confirmação da gestação", [chaveFato(parto)]: "Parto que encerrou a gestação" });
  expect(alvos(confirmacao, registros)[chaveFato(outraMatriz)]).toBeUndefined();
});

it("relaciona a demanda pendente à tentativa da origem sem vincular uma resolução obsoleta", () => {
  const ia = fato("Tentativa", "ia");
  const d = fatoDaDemanda({
    id: "d", tentativaId: "ia", gestacaoId: null, finalidade: "DIAGNOSTICO", ocorrencia: 1,
    previstaPara: "2026-03-30", estado: "PENDENTE", motivoEncerramento: null, regraSnapshot: {},
    exameResolucaoId: "e", exameOrigemId: "e", pendencias: ["EXAME_ORIGEM_INVALIDO"],
  }, "a", 7);
  const e = fato("Avaliação", "dg", {
    exame: { id: "e", realizacao: "REALIZADO", finalidades: [], finalidadePrincipal: null, formatoSnapshot: {}, responsavel: null, resultados: [] },
  });
  expect(alvos(ia, [ia, d, e])).toEqual({ [chaveFato(d)]: "Retorno agendado" });
  expect(alvos(d, [ia, d, e])).toEqual({ [chaveFato(ia)]: "Tentativa de origem" });
  expect(alvos(e, [ia, d, e])).toEqual({});
});

it("usa a tarefa explícita da tentativa quando a etapa compatível não repete o ID do fato", () => {
  const participacao = { id: "p", programacao: null };
  const etapa = fato("Protocolo", "tarefa", {
    tipo: "ETAPA_REALIZADA", participacao, etapa: { tarefaId: "tarefa", nome: "Inseminação" },
  });
  const outra = fato("Protocolo", "outra", { ...etapa, id: "outra", participacao: { ...participacao, id: "outra" } });
  const tentativa = fato("Tentativa", "ia", { vinculoProtocolo: { tarefaId: "tarefa", participacaoId: "p",
    propriedadeId: 7, protocolo: { id: "modelo", nome: "IATF" }, programacao: null } });
  const registros = [etapa, outra, tentativa];
  expect(alvos(tentativa, registros)).toEqual({ [chaveFato(etapa)]: "Executada na etapa" });
  expect(alvos(etapa, registros)).toEqual({ [chaveFato(tentativa)]: "Tentativa executada nesta etapa" });
  expect(alvos(outra, registros)).toEqual({});
});

it("identifica o parto vinculado à tentativa mesmo quando o parto não tem gestação registrada", () => {
  const tentativa = fato("Tentativa", "ia");
  const parto = fato("Parto", "nasc", { tentativaConfirmadaId: "ia", data: "2026-12-01" });
  expect(alvos(tentativa, [tentativa, parto])).toEqual({ [chaveFato(parto)]: "Parto vinculado à tentativa" });
});

it("o parto leva ao exame criador e ao protocolo da tentativa confirmada, sem usar o protocolo seguinte", () => {
  const inicio = (id: string) => fato("Protocolo", id, {
    tipo: "PROTOCOLO_INICIADO", participacao: { id, programacao: null }, chaveHistorico: "protocolo:inicio:" + id,
  });
  const origem = inicio("transferencia"), seguinte = inicio("atual");
  const te = fato("Tentativa", "te", { tipo: "TE", participacao: origem.participacao });
  const dg = fato("Avaliação", "dg", {
    gestacaoId: "g", tentativaId: te.id, gestacaoCriada: true, resultado: "POSITIVO",
    exame: { id: "exame", finalidades: [], finalidadePrincipal: "DIAGNOSTICO", realizacao: "REALIZADO", formatoSnapshot: {}, responsavel: null, resultados: [] },
  });
  const gestacao = fato("Gestação", "g", { tentativaId: te.id, tipo: "GESTANTE" });
  const parto = fato("Parto", "p", { gestacaoId: "g", tentativaConfirmadaId: te.id });
  const registros = [seguinte, parto, gestacao, dg, te, origem];
  expect(alvos(parto, registros)).toEqual({
    [chaveFato(te)]: "Tentativa confirmada", [chaveFato(gestacao)]: "Gestação vinculada",
    [chaveFato(dg)]: "Diagnóstico que confirmou a gestação", [chaveFato(origem)]: "Protocolo de origem",
  });
  expect(alvos({ ...parto, declarado: true }, registros)).toEqual({});
  expect(alvos(dg, registros)[chaveFato(origem)]).toBe("Protocolo de origem");
  expect(alvos(parto, registros.filter(r => r !== te))[chaveFato(origem)]).toBeUndefined();
});
