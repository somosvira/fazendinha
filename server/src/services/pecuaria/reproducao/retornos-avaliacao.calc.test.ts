import { describe, expect, it } from "vitest";
import { projetarRetornos } from "./retornos-avaliacao.calc.js";

const hoje = new Date("2026-12-15");
const agendado = new Date("2026-12-22");
const origem = { id: "dg", propriedadeId: 2, animalId: "matriz", data: hoje, tentativaId: "ia", gestacaoId: "g", retornoEm: agendado };
function exame(id: string, finalidadePrincipal: string, encerradaEm: Date | null = null) {
  return {
    id,
    exame: { finalidadePrincipal, tipoExameId: "ultrassom", demandaAcompanhamentoId: null, formatoSnapshot: { versao: 1 }, realizacao: "REALIZADO" },
    GestacaoAnimal: { status: "VALIDO", encerradaEm },
  };
}
const dg = exame("dg", "DIAGNOSTICO");

describe("retornos por finalidade e vínculo", () => {
  it("reconfirmação com sexagem não substitui o retorno de diagnóstico da mesma gestação", () => {
    const reconfirmacao = { ...origem, id: "rec", retornoEm: null };
    const agenda = projetarRetornos([reconfirmacao, origem], [exame("rec", "RECONFIRMACAO"), dg], [], hoje);
    expect(agenda.avulsos.map(a => a.id)).toEqual(["dg"]);
    expect(agenda.proximos.get("matriz")).toEqual(agendado);
  });

  it("um diagnóstico avulso posterior da mesma finalidade e método resolve o retorno avulso anterior", () => {
    const antigo = { ...origem, data: new Date("2026-12-10"), retornoEm: hoje, tentativaId: null, gestacaoId: null };
    const atual = { ...antigo, id: "novo", data: hoje, retornoEm: null, propriedadeId: 8 };
    const agenda = projetarRetornos([atual, antigo], [exame("novo", "DIAGNOSTICO"), dg], [], hoje);
    expect(agenda.avulsos).toEqual([]);
    expect(agenda.proximos.get("matriz")).toBeNull();
  });

  it("retira o retorno após perda ou parto sem alterar a consulta anterior ao encerramento", () => {
    const fim = exame("dg", "DIAGNOSTICO", hoje);
    const antes = new Date("2026-12-14");
    const anterior = { ...origem, data: antes };
    expect(projetarRetornos([anterior], [fim], [], antes).avulsos).toHaveLength(1);
    expect(projetarRetornos([anterior], [fim], [], hoje).avulsos).toHaveLength(0);
  });

  it("um atendimento não realizado sem nova data não cancela um compromisso pendente", () => {
    const falta = exame("falta", "DIAGNOSTICO");
    falta.exame.realizacao = "NAO_REALIZADO";
    const agenda = projetarRetornos([{ ...origem, id: "falta", retornoEm: null }, origem], [falta, dg], [], hoje);
    expect(agenda.avulsos.map(a => a.id)).toEqual(["dg"]);
  });

  it("consolida o DG de protocolo sem tentativa ou gestação somente pelo vínculo explícito", () => {
    const d = { id: "d", animalId: "matriz", finalidade: "DIAGNOSTICO", tentativaId: null, gestacaoId: null,
      previstaPara: null, regraSnapshot: {}, decisaoOperacional: null };
    const semAncora = { ...origem, tentativaId: null, gestacaoId: null };
    const vinculado = { ...dg, exame: { ...dg.exame, demandaAcompanhamentoId: d.id } };
    const agenda = projetarRetornos([semAncora], [vinculado], [d], hoje);
    expect(agenda.avulsos).toHaveLength(0);
    expect(agenda.dataDemanda(d)).toEqual(agendado);
    const avulso = projetarRetornos([semAncora], [dg], [d], hoje);
    expect(avulso.avulsos).toHaveLength(1);
    expect(avulso.dataDemanda(d)).toBeNull();
  });

  it("um exame avulso que resolveu a demanda substitui o retorno explícito da mesma ocorrência", () => {
    const anterior = { ...dg, exame: { ...dg.exame, demandaAcompanhamentoId: "d" } };
    const novo = { ...origem, id: "novo", retornoEm: null };
    const conclusao = { ...dg, id: novo.id, exame: { ...dg.exame, demandaResolvida: { id: "d" } } };
    const agenda = projetarRetornos([novo, origem], [conclusao, anterior], [], hoje);
    expect(agenda.avulsos).toEqual([]);
    const outra = { ...dg, exame: { ...dg.exame, demandaAcompanhamentoId: "outra" } };
    expect(projetarRetornos([novo, origem], [conclusao, outra], [], hoje).avulsos).toHaveLength(1);
  });

  it("consolida a demanda compatível uma vez e respeita reagendamento e dispensa", () => {
    const d = { id: "d", animalId: "matriz", finalidade: "DIAGNOSTICO", tentativaId: "ia", gestacaoId: null,
      previstaPara: hoje, regraSnapshot: {}, decisaoOperacional: null };
    const decisao = { id: "o", tipo: "REAGENDAR", motivo: "nova data", data: new Date("2026-12-24"), destino: null };
    const agenda = projetarRetornos([origem], [dg], [d], hoje);
    expect(agenda.avulsos).toHaveLength(0);
    expect(agenda.dataDemanda(d)).toEqual(agendado);
    expect(agenda.dataDemanda({ ...d, decisaoOperacional: decisao })).toEqual(decisao.data);
    const dispensada = projetarRetornos([origem], [dg], [{ ...d, decisaoOperacional: { ...decisao, tipo: "DISPENSAR", data: null } }], hoje);
    expect(dispensada.proximos.get("matriz")).toBeNull();
    expect(dispensada.avulsos).toHaveLength(0);
  });
});
