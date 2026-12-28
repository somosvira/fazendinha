import { afterEach, describe, expect, it, vi } from "vitest";
import type { UsuarioContexto } from "./auth/sessao.js";
import { consultarStatus } from "./configuracao-inicial.js";

const banco = vi.hoisted(() => {
  const grupos = vi.fn().mockResolvedValue([]);
  return {
    propriedade: { findMany: vi.fn().mockResolvedValue([{ id: 1, nome: "Sede" }]) },
    conferenciaConfiguracaoInicial: { findMany: vi.fn().mockResolvedValue([]) },
    usuario: {
      count: vi.fn().mockResolvedValue(1),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue({ configuracaoInicialDispensadaEm: null }),
    },
    raca: { count: vi.fn().mockResolvedValue(0) },
    genitorExterno: { count: vi.fn().mockResolvedValue(0) },
    materialGenetico: { count: vi.fn().mockResolvedValue(0) },
    configuracaoOrdenha: { findMany: vi.fn().mockResolvedValue([]) },
    tanqueLeite: { groupBy: grupos },
    configuracaoBezerreiro: { groupBy: grupos },
    faseBezerreiroVersao: { groupBy: grupos },
    programacaoRetiradaLeite: { groupBy: grupos },
    politicaElegibilidadeReprodutiva: { groupBy: grupos },
    politicaAcompanhamentoReprodutivo: { groupBy: grupos },
    configuracaoNutricao: { groupBy: grupos },
  };
});
vi.mock("../db.js", () => ({ prisma: banco }));

const usuario: UsuarioContexto = {
  id: 12, nome: "Teste", email: "", papel: "operador", abas: ["cadastros"],
  areas: ["financeiro"], flags: ["lancar"], status: "ATIVO", dono: false,
};
const chamadas = () => [...new Set(Object.values(banco).flatMap(b => Object.values(b)))]
  .reduce((total, fn) => total + fn.mock.calls.length, 0);

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("Configuração inicial por perfil e vigência", () => {
  it("consulta só a conferência e a dispensa para um perfil financeiro sem marcações", async () => {
    const s = await consultarStatus(usuario);
    expect(s.eixos.map(e => e.id)).toEqual(["financeiro"]);
    expect(s.pendente).toBe(true);
    expect(banco.conferenciaConfiguracaoInicial.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { item: { in: ["financeiro.categorias"] } },
    }));
    expect(banco.usuario.findUnique).toHaveBeenCalledOnce();
    expect(chamadas()).toBe(2);
  });

  it("busca a autoria apenas quando há uma conferência e preserva o progresso", async () => {
    banco.conferenciaConfiguracaoInicial.findMany.mockResolvedValueOnce([{
      item: "financeiro.categorias", escopo: "geral", tipo: "CONFERIDO", criadoEm: new Date(), usuarioId: 9,
    }]);
    banco.usuario.findMany.mockResolvedValueOnce([{ id: 9, nome: "Maria" }]);
    const s = await consultarStatus(usuario);
    expect(s.pendente).toBe(false);
    expect(s.eixos[0].escopos[0].itens[0]).toMatchObject({ situacao: "conferido", conferidoPor: "Maria" });
    expect(chamadas()).toBe(3);
  });

  it("não acessa dados de outros eixos sem permissão", async () => {
    const s = await consultarStatus({ ...usuario, areas: [], abas: [] });
    expect(s).toMatchObject({ eixos: [], pendente: false, total: 0 });
    expect(chamadas()).toBe(1);
  });

  it("aplica a produção individual só na virada do dia da fazenda", async () => {
    vi.useFakeTimers();
    const virada = new Date("2026-12-26T00:00:00Z");
    banco.configuracaoOrdenha.findMany.mockImplementation(({ where }) => {
      const inicial = where.vigenteDesde.lte < virada;
      return [{ propriedadeId: 1, inicial, fonteProducao: inicial ? "GERAL" : "INDIVIDUAL" }];
    });
    const situacoes = async (hora: string) => {
      vi.setSystemTime(new Date(hora));
      const s = await consultarStatus({ ...usuario, dono: true });
      const leite = s.eixos.find(e => e.id === "leite")!;
      return leite.escopos[0].itens.slice(0, 2).map(i => i.situacao);
    };
    expect(await situacoes("2026-12-25T23:59:59-03:00")).toEqual(["conferir", "pendente"]);
    expect(await situacoes("2026-12-26T00:00:00-03:00")).toEqual(["configurado", "nao_se_aplica"]);
  });
});
