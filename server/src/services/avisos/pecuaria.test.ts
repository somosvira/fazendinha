import { beforeEach, describe, expect, it, vi } from "vitest";
import { avisosPecuaria } from "./pecuaria.js";
import { consultaAvisos, montarPainel, periodo } from "./painel.js";
import type { ContextoAvisos } from "./tipos.js";

const consultas = vi.hoisted(() => ({
  sql: vi.fn(), gestacoes: vi.fn(), exames: vi.fn(), demandas: vi.fn(),
  necessidades: vi.fn(), alertas: vi.fn(), tablet: vi.fn(),
}));
vi.mock("../../db.js", () => ({
  prisma: {
    $queryRaw: consultas.sql, gestacaoAnimal: { findMany: consultas.gestacoes },
    exameAnimal: { findMany: consultas.exames },
    demandaAcompanhamentoReprodutivo: { findMany: consultas.demandas },
    necessidadeReprodutiva: { findMany: consultas.necessidades },
    alerta: { findMany: consultas.alertas }, envioAplicacoesTablet: { findMany: consultas.tablet },
  },
}));

const ctx: ContextoAvisos = {
  hoje: "2026-12-24", ate: "2027-01-31", agora: new Date("2026-12-24T13:00Z"),
  propriedadeId: 1, verValores: false, verSalarios: false,
};
const animal = { brinco: "001", nome: "Lua", localizacoes: [{ propriedadeId: 1 }] };
const etapa = {
  id: "t", participacaoId: "p", propriedadeId: 1, brinco: "001", nome: "Lua", situacao: "PREVISTO",
  data: new Date("2026-12-25"), precisao: "DIA", tipo: "APLICACAO", titulo: "Dose 1",
  ordem: 1, protocolo: "Protocolo", produto: "Produto", dose: "2.5", unidade: "ml",
};
const cuidado = { ...etapa, id: "a", situacao: "PENDENTE" };
const gestacao = { id: "g", Animal: animal, previsaoParto: new Date("2026-12-31"), HistoricoPrevisaoParto: [] };
const exame = {
  id: "e", animal, animalId: "a", propriedadeId: 1, data: new Date("2026-12-17"),
  tipoExameId: "1", realizacao: "REALIZADO", finalidadePrincipal: "DIAGNOSTICO", finalidades: ["DIAGNOSTICO"],
  interpretacao: { tentativaId: "ia", gestacaoId: null, retornoEm: new Date("2026-12-26") },
};

beforeEach(() => {
  for (const consulta of Object.values(consultas)) consulta.mockReset().mockResolvedValue([]);
});

describe("agenda gerencial de Sanidade", () => {
  it("preserva duas doses no mesmo dia, sem somar o alerta vinculado nem inventar hora", async () => {
    consultas.sql.mockResolvedValueOnce([etapa, { ...etapa, id: "t2", data: new Date("2026-12-26T01:30Z"), precisao: "HORA" }])
      .mockResolvedValueOnce([cuidado]);
    const avisos = await avisosPecuaria(ctx);
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toMatchObject({ data: "2026-12-25", situacao: "Previsto" });
    expect(avisos[0]).not.toHaveProperty("hora");
    expect(avisos[0].detalhes).toContainEqual(["Dose prevista", "2,5 ml"]);
    expect(avisos[1]).toMatchObject({ data: "2026-12-25", hora: "22:30" });
    expect(avisos[1].chave).not.toBe(avisos[0].chave);
  });

  it.each(["ATENDIDO", "DISPENSADO", "RETIRADO", "ENCERRADO"])("uma etapa %s não oculta o alerta aberto", async situacao => {
    consultas.sql.mockResolvedValueOnce([{ ...etapa, situacao }]).mockResolvedValueOnce([cuidado]);
    const avisos = await avisosPecuaria(ctx);
    expect(avisos.map(a => a.chave)).toEqual(["cuidado-sanitario:a"]);
  });

  it("adia a mesma etapa, mantém pendências antigas e respeita o limite da consulta", async () => {
    consultas.sql.mockResolvedValueOnce([
      { ...etapa, situacao: "ADIADO", data: new Date(ctx.ate) },
      { ...etapa, id: "antiga", situacao: "SEM_REGISTRO", data: new Date("2025-09-03") },
      { ...etapa, id: "futura", data: new Date("2027-02-01") },
    ]);
    const avisos = await avisosPecuaria(ctx);
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toMatchObject({ chave: "tarefa-sanitaria:t", data: ctx.ate, situacao: "Reagendado" });
    expect(avisos[1]).toMatchObject({ atencao: "critica", situacao: "Sem registro" });
    const [tarefas, alertas] = consultas.sql.mock.calls.map(([s]) => s.sql);
    expect(tarefas).toContain('p."propriedadeId" = l."propriedadeId"');
    expect(tarefas).toContain('NOT t."previsaoPendente"');
    expect(alertas).toContain("a.ciclo = 'ABERTO'");
    expect(alertas).toContain('a."visivelDesde" <=');
    expect(alertas).toContain("a.resumo->>'precisao'");
    expect(alertas).toContain('a."propriedadeId" = l."propriedadeId"');
  });

  it("reserva a conferência do tablet ao revisor no sítio e não baixa a tarefa pela coincidência de data", async () => {
    await avisosPecuaria(ctx);
    await avisosPecuaria({ ...ctx, revisarAplicacoesTablet: true, propriedadeId: null });
    expect(consultas.tablet).not.toHaveBeenCalled();
    consultas.tablet.mockResolvedValue([{ id: "env", propriedadeId: 1, data: etapa.data, aplicadaEm: new Date("2026-12-25T12:30Z"), animalIds: ["a"] }]);
    consultas.sql.mockResolvedValueOnce([etapa]);
    const avisos = await avisosPecuaria({ ...ctx, revisarAplicacoesTablet: true });
    expect(consultas.tablet.mock.calls[0][0].where).toMatchObject({ propriedadeId: 1, revisadoEm: null });
    expect(avisos.map(a => a.situacao)).toEqual(["Previsto", "Aguardando conferência"]);
  });
});

describe("agenda gerencial de Reprodução", () => {
  it("D−7 entra no quadro, D−8 só na agenda. Gestação sem previsão não ganha prazo", async () => {
    consultas.gestacoes.mockResolvedValue([gestacao, { ...gestacao, id: "g2", previsaoParto: new Date("2027-01-01") },
      { ...gestacao, id: "g3", previsaoParto: null }]);
    const avisos = await avisosPecuaria(ctx);
    const q = consultaAvisos.parse({ visao: "agenda", data: "2027-01-01" });
    const painel = montarPainel(avisos, q, periodo(q, ctx.agora), new Map(), "").resposta;
    expect(avisos).toHaveLength(2);
    expect(painel.totais).toMatchObject({ dia: 1, proximos: 1 });
    expect(painel.contagens.pecuaria).toBe(1);
    expect(consultas.gestacoes.mock.calls[0][0].where).toMatchObject({
      status: "VALIDO", partos: { none: { status: "VALIDO" } },
      Animal: { localizacoes: { some: { propriedadeId: 1 } } },
      OR: [{ encerradaEm: null }, { encerradaEm: { gt: new Date(ctx.hoje) } }],
    });
  });

  it("revisão move o mesmo parto e o atraso pede conferência", async () => {
    consultas.gestacoes.mockResolvedValueOnce([{ ...gestacao, previsaoParto: new Date(ctx.hoje) }])
      .mockResolvedValueOnce([{ ...gestacao, previsaoParto: new Date("2026-12-23") }]);
    const [hoje] = await avisosPecuaria(ctx);
    const [ontem] = await avisosPecuaria(ctx);
    expect(hoje.situacao).toBe("Previsto hoje");
    expect(ontem.chave).toBe(hoje.chave);
    expect(ontem.resumo).toMatch(/sem parto registrado/);
    expect(await avisosPecuaria(ctx)).toEqual([]);
  });

  it("substitui o retorno apenas por exame compatível e respeita o encerramento da gestação", async () => {
    const posterior = { ...exame, id: "novo", data: new Date("2026-12-23"), interpretacao: { tentativaId: "ia", retornoEm: null } };
    consultas.exames.mockResolvedValueOnce([posterior, exame])
      .mockResolvedValueOnce([{ ...posterior, tipoExameId: "2" }, exame])
      .mockResolvedValueOnce([{ ...exame, interpretacao: { ...exame.interpretacao, GestacaoAnimal: { status: "VALIDO", encerradaEm: new Date(ctx.hoje) } } }]);
    expect(await avisosPecuaria(ctx)).toEqual([]);
    expect((await avisosPecuaria(ctx))[0]).toMatchObject({ resumo: "Diagnóstico de gestação", data: "2026-12-26" });
    expect(await avisosPecuaria(ctx)).toEqual([]);
  });

  it("retorno de aptidão respeita novo exame na data indicada", async () => {
    const anterior = { ...exame, interpretacao: { retornoAptidaoEm: new Date(ctx.hoje) } };
    consultas.exames.mockResolvedValueOnce([anterior]).mockResolvedValueOnce([
      { ...exame, id: "novo", data: new Date(ctx.hoje), finalidades: ["APTIDAO_REPRODUTIVA"], interpretacao: {} }, anterior,
    ]);
    expect((await avisosPecuaria(ctx))[0].resumo).toBe("Avaliação de aptidão");
    expect(await avisosPecuaria(ctx)).toEqual([]);
  });

  it("mantém uma ocorrência por demanda vinculada e usa a revisão explícita, nunca um dia intermediário", async () => {
    const d = { id: "d", animalId: "a", estado: "PENDENTE", tarefaId: "t", finalidade: "DIAGNOSTICO", tentativaId: "ia", regraSnapshot: {} };
    consultas.exames.mockResolvedValue([{ ...exame, demandaAcompanhamentoId: "d" }]);
    consultas.demandas.mockResolvedValueOnce([{ ...d, decisaoOperacional: { tipo: "REAGENDAR", data: new Date("2026-12-30") } }])
      .mockResolvedValueOnce([{ ...d, decisaoOperacional: { tipo: "SUSPENDER", data: new Date("2026-12-28") } }])
      .mockResolvedValueOnce([{ ...d, decisaoOperacional: { tipo: "DISPENSAR" } }])
      .mockResolvedValueOnce([{ ...d, estado: "RESOLVIDA" }]);
    const primeira = await avisosPecuaria(ctx);
    expect(primeira).toHaveLength(1);
    expect(primeira[0]).toMatchObject({ data: "2026-12-30", situacao: "Reagendado" });
    expect(await avisosPecuaria(ctx)).toMatchObject([{ chave: primeira[0].chave, data: "2026-12-28", situacao: "Revisão da suspensão" }]);
    expect(await avisosPecuaria(ctx)).toEqual([]);
    expect(await avisosPecuaria(ctx)).toEqual([]);
  });

  it("não contorna a visibilidade, o sítio ou o encerramento de uma necessidade publicada", async () => {
    const n = { origemId: "e", tipo: "RETORNO_VENCIDO", alertaId: "a1", propriedadeId: 1, situacao: "PROXIMO" };
    consultas.exames.mockResolvedValue([exame]);
    consultas.necessidades.mockResolvedValue([n]);
    expect(await avisosPecuaria(ctx)).toEqual([]);
    expect(consultas.alertas.mock.calls[0][0].where).toMatchObject({
      propriedadeId: 1, ciclo: "ABERTO", OR: [{ visivelDesde: null }, { visivelDesde: { lte: new Date(ctx.hoje) } }],
    });
    consultas.alertas.mockResolvedValue([{ id: "a1", sujeitoId: "a", propriedadeId: 1, visivelDesde: new Date(ctx.hoje) }]);
    expect((await avisosPecuaria(ctx))[0].antecedencia).toBe(2);
    consultas.necessidades.mockResolvedValueOnce([{ ...n, propriedadeId: 2 }]).mockResolvedValueOnce([{ ...n, situacao: "ENCERRADO" }]);
    expect(await avisosPecuaria(ctx)).toEqual([]);
    expect(await avisosPecuaria(ctx)).toEqual([]);
  });
});
