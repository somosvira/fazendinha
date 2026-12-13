import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ painel: vi.fn(), listar: vi.fn(), ficha: vi.fn(), leite: vi.fn(), alertas: vi.fn(), medicoes: vi.fn() }));
vi.mock("../../db.js", () => ({ prisma: { medicaoLeite: { findMany: mocks.medicoes } } }));
vi.mock("../pecuaria/rebanho/painel.js", () => ({ buscarPainelGeral: mocks.painel }));
vi.mock("../pecuaria/rebanho/animais.js", () => ({ listar: mocks.listar, buscarFicha: mocks.ficha }));
vi.mock("../pecuaria/leite/consultas-producao.js", () => ({ consultarProducaoLeite: mocks.leite }));
vi.mock("../pecuaria/sanidade/alertas/consulta-alertas.js", () => ({ consultarAlertas: mocks.alertas, consultaAlertasSchema: { parse: (v: unknown) => v } }));
import { ferramentaPecuaria } from "./pecuaria.js";
import { RebanhoError } from "../pecuaria/rebanho/regras.js";
import type { ContextoAssistente } from "./tipos.js";

const usuario = (areas: string[]) => ({ id: 2, nome: "Fixture", email: "fixture@example.test", papel: "membro", status: "ATIVO", dono: false, flags: [], areas, abas: [] }) as ContextoAssistente["usuario"];
const ctx: ContextoAssistente = { canal: "app", usuario: usuario(["pecuaria"]), propriedadeId: 3, nomeEscopo: "Sítio Boa Vista", agora: new Date("2026-12-08T15:00:00Z") };
const vazio = { animal: null, situacaoReprodutiva: null, situacaoProdutiva: null, inicio: null, fim: null };
const vaca = { id: "a1", brinco: "123", nome: "Mimosa", sexo: "F", idadeMeses: 50, categoria: { id: "c", nome: "Vaca" }, lote: { id: "l", nome: "Lote 1" }, propriedade: { id: 3, nome: "Sítio Boa Vista" }, ultimoPeso: { kg: 520, data: "2026-11-30" }, gmdRecente: 0.4, situacao: "ATIVO", baixa: null,
  contextoCartao: { situacaoReprodutiva: "GESTANTE", produtivo: { situacaoProdutiva: "LACTANTE", del: 120, idadeGestacionalDias: 45 }, ocorrencias: [{ id: "o", nome: "Mastite", inicio: "2026-12-01" }] } };

beforeEach(() => vi.clearAllMocks());

describe("consultar_pecuaria", () => {
  it("sem a área Pecuária nega sem consultar", async () => {
    const r = await ferramentaPecuaria.executar({ visao: "rebanho", ...vazio }, { ...ctx, usuario: usuario(["financeiro"]) });
    expect(r.modo).toBe("acesso_negado");
    expect(mocks.painel).not.toHaveBeenCalled();
  });

  it("rebanho resume o painel do sítio escolhido, sem atalho de tela", async () => {
    mocks.painel.mockResolvedValue({ ativos: 40, femeasAtivas: 30, porCategoria: [{ categoria: "Vaca", qtd: 25 }, { categoria: "Bezerra", qtd: 0 }], porSitio: [{ nome: "Sítio Boa Vista", qtd: 40 }], baixas30d: 1, baixasPorTipo: [{ tipo: "VENDA", qtd: 1 }], ultimosEventos: [] });
    const r = await ferramentaPecuaria.executar({ visao: "rebanho", ...vazio }, ctx);
    expect(mocks.painel).toHaveBeenCalledWith(3, 30);
    expect(r.resposta).toContain("40 animais ativos");
    expect(r.resposta).toContain("Vaca: 25");
    expect(r.resposta).not.toContain("Bezerra");
    expect(r.fontes).toEqual([]);
  });

  it("femeas conta cada situação com a regra da lista de animais", async () => {
    mocks.listar.mockImplementation(async (f: { situacoesReprodutivas?: string[] }) => ({ total: f.situacoesReprodutivas?.[0] === "GESTANTE" ? 12 : 1, itens: [] }));
    const r = await ferramentaPecuaria.executar({ visao: "femeas", ...vazio }, ctx);
    expect(mocks.listar).toHaveBeenCalledWith(expect.objectContaining({ sexo: "F", situacao: "ATIVO", situacoesReprodutivas: ["GESTANTE"] }), 3);
    expect(r.resposta).toContain("prenhes: 12");
  });

  it("animais lista com reprodução, produção e tratamento em curso", async () => {
    mocks.listar.mockResolvedValue({ total: 1, itens: [vaca] });
    const r = await ferramentaPecuaria.executar({ visao: "animais", ...vazio, situacaoReprodutiva: "GESTANTE" }, ctx);
    expect(mocks.listar).toHaveBeenCalledWith(expect.objectContaining({ comContexto: true, sexo: "F", situacoesReprodutivas: ["GESTANTE"] }), 3);
    expect(r.resposta).toContain("123 (Mimosa)");
    expect(r.resposta).toContain("45 dias de gestação");
    expect(r.resposta).toContain("em tratamento: Mastite");
  });

  it("animal com vários parecidos pede para escolher", async () => {
    mocks.listar.mockResolvedValue({ total: 2, itens: [{ ...vaca, brinco: "1230" }, { ...vaca, brinco: "1231" }] });
    const r = await ferramentaPecuaria.executar({ visao: "animal", ...vazio, animal: "123" }, ctx);
    expect(r.resposta).toMatch(/Mais de um animal/);
    expect(mocks.ficha).not.toHaveBeenCalled();
  });

  it("animal acha o brinco escrito com espaço, como na plaqueta da foto", async () => {
    mocks.listar.mockImplementation(async (f: { busca: string }) => f.busca === "021" ? { total: 2, itens: [{ ...vaca, brinco: "DEV-021" }, { ...vaca, brinco: "X-1021" }] } : { total: 0, itens: [] });
    mocks.ficha.mockResolvedValue({ ...vaca, brinco: "DEV-021", dataNascimento: "2021-06-13", dataEntrada: "2025-01-03", origem: "COMPRADO", composicaoRotulo: "HO", aptidao: "LEITE", filiacao: { mae: null, pai: null }, filhosCount: 0, contextoProdutivo: null, peso: { ultimo: null }, historicoPesagens: [], nascimentoEstimado: false, observacao: null });
    const r = await ferramentaPecuaria.executar({ visao: "animal", ...vazio, animal: "DEV 021" }, ctx);
    expect(mocks.ficha).toHaveBeenCalledWith("a1", 3, 365);
    expect(r.resposta).toMatch(/^DEV-021 \(Mimosa\)/);
  });

  it("leite usa o mês do fim e agrupa por dia em períodos curtos", async () => {
    mocks.leite.mockResolvedValue({ totais: { litros: 1500 }, coberturaCompleta: true, agrupamento: "DIA", grupos: [{ periodo: "2026-12-01", litros: 500, vacasOrdenhadas: 20, mediaPorVaca: 25, completa: true }] });
    const r = await ferramentaPecuaria.executar({ visao: "leite", ...vazio }, ctx);
    expect(mocks.leite).toHaveBeenCalledWith(3, expect.objectContaining({ inicio: "2026-12-01", fim: "2026-12-08", agrupamento: "DIA" }));
    expect(r.resposta).toContain("1.500 L");
    expect(r.resposta).toContain("25 L/vaca");
  });

  it("leite_por_vaca soma as ordenhas do dia e ordena da menor média para a maior", async () => {
    const m = (animalId: string, brinco: string, data: string, litros: number | null, estado = "MEDIDO") => ({ estado, litros, participante: { animalId, brinco, nome: null, dia: { dataOperacional: new Date(`${data}T00:00:00Z`) } } });
    mocks.medicoes.mockResolvedValue([
      m("a", "10", "2026-12-07", 12), m("a", "10", "2026-12-07", 10), m("a", "10", "2026-12-08", 18),
      m("b", "20", "2026-12-08", 9), m("b", "20", "2026-12-08", 8), m("b", "20", "2026-12-08", null, "PENDENTE"),
    ]);
    const r = await ferramentaPecuaria.executar({ visao: "leite_por_vaca", ...vazio }, ctx);
    expect(mocks.medicoes.mock.calls[0][0].where.participante.dia).toEqual({ dataOperacional: { gte: new Date("2026-12-02"), lte: new Date("2026-12-08") }, propriedadeId: 3 });
    const linhas = r.resposta.split("\n").filter((x) => x.startsWith("- "));
    expect(linhas[0]).toBe("- 20: média 17 L/dia em 1 dia(s); último 08/12/2026 17 L");
    expect(linhas[1]).toBe("- 10: média 20 L/dia em 2 dia(s); último 08/12/2026 18 L; no 1º dia 22 L");
    expect(r.resposta).toContain("medição pendente");
  });

  it("recusa do serviço volta como validação para a IA corrigir", async () => {
    mocks.leite.mockRejectedValue(new RebanhoError("VALIDACAO", "Consulte até 366 dias"));
    await expect(ferramentaPecuaria.executar({ visao: "leite", ...vazio, inicio: "2024-01-01", fim: "2026-01-01" }, ctx)).rejects.toMatchObject({ code: "VALIDACAO", message: "Consulte até 366 dias" });
  });
});
