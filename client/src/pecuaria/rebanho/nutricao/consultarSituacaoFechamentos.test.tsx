import { beforeEach, describe, expect, it, vi } from "vitest";
import { consultarSituacaoFechamentos } from "./situacaoFechamento";

const mocks = vi.hoisted(() => ({ visao: vi.fn(), dietas: vi.fn(), ultimo: vi.fn(), status: vi.fn(), configs: vi.fn(), meses: vi.fn() }));
vi.mock("./api", () => ({ consultarVisaoNutricional: mocks.visao, ultimoFechamentoConfirmado: mocks.ultimo, listarDietas: mocks.dietas, ultimosFechamentos: async () => Object.fromEntries(await Promise.all((await mocks.visao()).lotes.map(async (r: { lote: { id: string } }) => [r.lote.id, (await mocks.ultimo(r.lote.id))?.fim ?? null]))), compartilhada: (_: string, ler: () => Promise<unknown>) => ler() }));
vi.mock("./mensal-api", () => ({ statusMensal: mocks.status, configuracoesMensais: mocks.configs, mesesNutricionais: mocks.meses, reprocessarMensal: vi.fn(), processadosMensais: async () => { const datas = (await mocks.meses()).itens.flatMap((m: { dias: Array<{ data: string }> }) => m.dias.map(d => d.data)).sort(); return datas.length ? { a: datas.at(-1) } : {}; } }));
vi.mock("../lib/diaOperacional", () => ({ hojeOperacional: () => "2026-11-04" }));
beforeEach(() => { vi.clearAllMocks(); mocks.dietas.mockResolvedValue([{ id: "d", usaLeiteProprio: false }]); mocks.status.mockResolvedValue({ habilitada: false, automacao: false }); mocks.configs.mockResolvedValue([]); mocks.meses.mockResolvedValue({ itens: [], total: 0 }); });

const lote = (id: string, nome: string) => ({ id, nome, ativo: true, propriedadeId: 1, propriedade: { id: 1, nome: "Sítio principal" } });
const resumo = (id: string, nome: string, desde: string) => ({ lote: lote(id, nome), vigente: { id: `v-${id}`, desde, ate: null, dieta: { id: "d", nome: "Dieta", versao: 1 } }, programada: null, verValores: true, custos: {} });

describe("consulta da situação dos fechamentos", () => {
  it("conta até ontem, mostra os mais atrasados primeiro e ignora lotes sem dieta", async () => {
    mocks.visao.mockResolvedValue({ verValores: true, lotes: [resumo("a", "Novilhas", "2026-10-01"), resumo("b", "Lactantes", "2026-10-20"), { ...resumo("c", "Sem dieta", "2026-10-01"), vigente: null }] });
    mocks.ultimo.mockImplementation(async (id: string) => id === "a" ? { fim: "2026-11-03" } : null);
    const situacoes = await consultarSituacaoFechamentos();
    // Lactantes nunca fechou: de 20/10 até ontem (03/11) são 15 dias. Novilhas está em dia.
    expect(situacoes.map(s => [s.resumo.lote.nome, s.dias])).toEqual([["Lactantes", 15], ["Novilhas", 0]]);
  });
  it("lote mensal fecha por período só até a véspera da adoção", async () => {
    mocks.status.mockResolvedValue({ habilitada: true, automacao: true });
    mocks.configs.mockResolvedValue([{ id: "c", propriedadeId: 1, loteId: null, modelo: "AUTOMATICO", diaConferencia: 5, autorizaValidade: false, desde: "2026-11-01" }]);
    mocks.visao.mockResolvedValue({ verValores: true, lotes: [resumo("a", "Lactantes", "2026-10-01")] });
    mocks.ultimo.mockResolvedValue({ fim: "2026-10-25" });
    const [situacao] = await consultarSituacaoFechamentos();
    expect(situacao).toMatchObject({ dias: 6, inicio: "2026-10-26", fim: "2026-10-31", adocao: "2026-11-01" });
  });
  it("depois da adoção, conta os dias ainda não processados no tipo de fechamento", async () => {
    mocks.status.mockResolvedValue({ habilitada: true, automacao: false });
    mocks.configs.mockResolvedValue([{ id: "c", propriedadeId: 1, loteId: null, modelo: "MANUAL", diaConferencia: 5, autorizaValidade: false, desde: "2026-10-29" }]);
    mocks.visao.mockResolvedValue({ verValores: true, lotes: [resumo("a", "Novilhas", "2026-10-01")] });
    mocks.ultimo.mockResolvedValue({ fim: "2026-10-28" });
    // Já processados 29 e 30/10: faltam 31/10 a 03/11.
    mocks.meses.mockResolvedValue({ total: 1, itens: [{ dias: [{ data: "2026-10-29" }, { data: "2026-10-30" }] }] });
    const [situacao] = await consultarSituacaoFechamentos();
    expect(situacao.dias).toBe(0);
    expect(situacao.diarios).toMatchObject({ dias: 4, inicio: "2026-10-31", fim: "2026-11-03" });
  });
});

describe("leituras necessárias ao fechamento diário", () => {
  beforeEach(() => {
    mocks.visao.mockResolvedValue({ verValores: true, lotes: [resumo("a", "Crias", "2026-10-01")] });
    mocks.status.mockResolvedValue({ habilitada: true, automacao: true });
    mocks.configs.mockResolvedValue([{ id: "c", propriedadeId: 1, loteId: null, modelo: "MANUAL", diaConferencia: 5, autorizaValidade: false, desde: "2026-11-01" }]);
    mocks.ultimo.mockResolvedValue({ fim: "2026-10-31" });
  });
  it("não converte falha ao consultar dias já processados em pendências desde a adoção", async () => {
    mocks.meses.mockRejectedValue(new Error("Processamento indisponível"));
    await expect(consultarSituacaoFechamentos()).rejects.toThrow("Processamento indisponível");
  });
  it("não classifica o lote como diário sem confirmar a composição da dieta", async () => {
    mocks.dietas.mockRejectedValue(new Error("Falha no catálogo"));
    await expect(consultarSituacaoFechamentos()).rejects.toThrow("Falha no catálogo");
    mocks.dietas.mockResolvedValue([]);
    await expect(consultarSituacaoFechamentos()).rejects.toThrow(/dieta vigente/);
  });
  it("dispensa consulta de dias processados quando o lote usa leite próprio", async () => {
    mocks.dietas.mockResolvedValue([{ id: "d", usaLeiteProprio: true }]);
    const [situacao] = await consultarSituacaoFechamentos();
    expect(situacao).toMatchObject({ inicio: "2026-11-01", fim: "2026-11-03", dias: 3 });
    expect(situacao.diarios).toBeUndefined();
    expect(mocks.meses).not.toHaveBeenCalled();
  });
});
