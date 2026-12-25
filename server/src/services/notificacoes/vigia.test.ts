import { expect, it, vi } from "vitest";
import type { prisma } from "../../db.js";
import { processarNotificacoes } from "./vigia.js";

vi.mock("../../db.js", () => ({ prisma: {} }));
vi.mock("../../env.js", () => ({ env: { VAPID_PUBLIC_KEY: "publica", VAPID_PRIVATE_KEY: "privada", VAPID_SUBJECT: "teste" } }));
vi.mock("../propriedade.js", () => ({ propriedadePrincipalId: async () => 1 }));
vi.mock("../pecuaria/rebanho/regras.js", () => ({ hojeFazendaDate: () => new Date("2026-10-20") }));
vi.mock("../estoque/configuracao.js", () => ({ modoEstoque: async () => "POR_SITIO" }));
vi.mock("../estoque/estoque.js", () => ({
  listarSaldosTx: async () => [{
    produtoId: "p1", nome: "Ração", unidade: "KG", saldo: 100, saldoDisponivel: 10, minimoEstoque: 20, abaixoMinimo: true,
  }],
}));

const agora = new Date("2026-10-20T12:00:00Z");
type Linha = { usuarioId: number; corpo: string; url: string };

function cenario(falharEm: number, vencimento = false, perfil?: { abas: string[] }) {
  const chaves = new Set<string>();
  const caixas: Linha[] = [];
  const lotes = vi.fn();
  const vencidos = vi.fn(async () => vencimento ? [{ produtoId: "p1" }] : []);
  const db = {
    usuario: { findMany: async () => [2, 3].map(id => ({
      id, dono: !perfil, areas: ["financeiro"], flags: ["verValores"], abas: perfil?.abas ?? [], inscricoesPush: [{ id: String(id) }],
    })) },
    propriedade: { findMany: async () => [{ id: 1, nome: "Sede" }, { id: 2, nome: "Retiro" }] },
    movimentoEstoque: { findMany: async () => [], groupBy: async () => [{ produtoId: "p1", propriedadeId: 2 }] },
    partidaProduto: { findMany: vencidos },
    avisoNotificacao: { findMany: async () => [...chaves].map(chave => ({ chave })), deleteMany: vi.fn() },
    auditoriaFinanceira: { findMany: async () => vencimento ? [] : [
      { id: "a", entidade: "Operacao", entidadeId: "op1", acao: "CONFIRMADA", usuario: { id: 1, nome: "Teste" } },
    ] },
    operacao: { findMany: async () => [{ id: "op1", numero: 10, tipo: "COMPRA_ESTOQUE", valorTotal: 150, descricao: "Feno", propriedadeId: 2 }] },
    compromissoFinanceiro: { findMany: async () => [] },
    transacaoFinanceira: { findMany: async () => [] },
    inscricaoPush: { update: vi.fn() },
    notificacaoUsuario: { deleteMany: vi.fn() },
    async $transaction(executar: (tx: unknown) => Promise<unknown>) {
      const reserva = new Set(chaves);
      const novas: Linha[] = [];
      const resultado = await executar({
        ...db,
        $queryRaw: async (_sql: unknown, ids?: string[]) => {
          if (!ids) return [{ abaixo: true }];
          return ids.filter(id => !reserva.has(id)).map(chave => { reserva.add(chave); return { chave }; });
        },
        notificacaoUsuario: { createMany: async ({ data }: { data: Linha[] }) => {
          lotes(data.length);
          if (falharEm > 0 && falharEm <= data.length) {
            falharEm = 0;
            throw new Error("Falha de gravação");
          }
          novas.push(...data);
        } },
      });
      reserva.forEach(id => chaves.add(id));
      caixas.push(...novas);
      return resultado;
    },
  };
  const enviar = vi.fn(async () => ({ ok: true, status: 201, expirada: false }));
  return { caixas, chaves, enviar, vencidos, lotes, executar: () => processarNotificacoes(agora, { db: db as unknown as typeof prisma, enviar }) };
}

it.each([1, 2])("falha na caixa %i desfaz reservas e não envia push antes do commit", async posicao => {
  const { caixas, chaves, executar, enviar, lotes } = cenario(posicao);
  await expect(executar()).rejects.toThrow("Falha de gravação");
  expect(caixas).toHaveLength(0);
  expect(chaves.size).toBe(0);
  expect(enviar).not.toHaveBeenCalled();
  expect(await executar()).toEqual({ fatos: 1, avisos: 2, enviados: 2 });
  expect(await executar()).toEqual({ fatos: 0, avisos: 0, enviados: 0 });
  expect(lotes.mock.calls).toEqual([[2], [2]]);
  expect(caixas.map(a => a.usuarioId)).toEqual([2, 3]);
  expect(caixas[0].url).toBe("/financeiro/operacoes/op1?propriedadeId=2&foco=operacao");
  expect(enviar).toHaveBeenCalledTimes(2);
});

it("resolve o destino do push depois de agrupar, sem perder a referência original na caixa", async () => {
  const { executar, caixas, enviar } = cenario(0, false, { abas: ["dashboard", "gastos"] });
  expect(await executar()).toEqual({ fatos: 1, avisos: 2, enviados: 2 });
  expect(enviar).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ url: "/financeiro?propriedadeId=2" }), expect.anything());
  expect(caixas[0].url).toBe("/financeiro/operacoes/op1?propriedadeId=2&foco=operacao");
});

it("mantém o aviso na caixa sem enviar um link para uma aba indisponível", async () => {
  const { executar, enviar } = cenario(0, false, { abas: [] });
  expect(await executar()).toEqual({ fatos: 1, avisos: 2, enviados: 0 });
  expect(enviar).not.toHaveBeenCalled();
});

it("o vencimento sem movimento recalcula uma vez por dia e mostra apenas o disponível", async () => {
  const { caixas, executar, vencidos } = cenario(0, true);
  expect((await executar()).avisos).toBe(2);
  expect((await executar()).avisos).toBe(0);
  expect(vencidos).toHaveBeenCalledTimes(1);
  expect(vencidos).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ validade: new Date("2026-10-19") }) }));
  expect(caixas[0].corpo).toMatch(/10 kg/i);
  expect(caixas[0].corpo).not.toContain("100");
  expect(caixas[0].url).toBe("/estoque/produtos/p1?propriedadeId=2&foco=saldo");
});
