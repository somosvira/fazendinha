import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { prisma } from "../../db.js";
import { exigirBancoIntegracaoPecuaria } from "../../lib/banco-pecuaria-integration.fixture.js";
import {
  acessoHistorico,
  apresentarComProva,
  conversaSchema,
  listarConversas,
  obterConversa,
  salvarConversa,
} from "./conversas.js";
import { ferramentaFinanceiro } from "./financeiro.js";
import type { ContextoAssistente } from "./tipos.js";

describe.skipIf(process.env.AUTH_DB_INTEGRATION !== "1")("histórico privado com PostgreSQL", () => {
  it("preserva o saldo de Contas ao mudar para Gastos e salva uma conversa de despesas independente", async () => {
    const bancoEsperado = exigirBancoIntegracaoPecuaria();
    const [{ banco }] = await prisma.$queryRaw<{ banco: string }[]>`SELECT current_database()::text AS banco`;
    expect(banco).toBe(bancoEsperado);

    const sufixo = randomUUID();
    const sitio = await prisma.propriedade.create({
      data: { nome: `Histórico do assistente ${sufixo}`, modoFinanceiro: "CONTAS" },
    });
    let usuarioId: number | undefined;
    try {
      const usuario = await prisma.usuario.create({
        data: {
          nome: "Fixture do histórico",
          email: `historico-${sufixo}@example.test`,
          papel: "personalizado",
          areas: ["financeiro"],
          abas: ["caixinha", "dashboard", "gastos"],
          flags: ["verValores", "verSalarios"],
          status: "ATIVO",
        },
      });
      usuarioId = usuario.id;
      const ctx: ContextoAssistente = {
        usuario, propriedadeId: sitio.id, nomeEscopo: sitio.nome, agora: new Date(),
      };
      const original = [{
        pergunta: "Qual o saldo da conta de testes?",
        resposta: apresentarComProva({
          modo: "dados",
          resposta: "Conta de testes: R$ 1.234,56",
          fontes: [{ titulo: "Conta de testes", url: "/financeiro/contas" }],
          dados: { titulo: "Saldo atual", contexto: "Testes", numeros: [{ rotulo: "Saldo", valor: "R$ 1.234,56" }] },
          sitiosSaldoBancario: [sitio.id],
        }, ctx),
      }];
      const idSaldo = randomUUID();
      const entradaSaldo = conversaSchema.parse({
        id: idSaldo, versaoBase: 0, mensagens: original,
        contextoHistorico: (await acessoHistorico(ctx)).chave,
      });
      await expect(salvarConversa(entradaSaldo, ctx)).resolves.toEqual({ revisao: 1 });
      await expect(obterConversa(idSaldo, ctx)).resolves.toEqual({ mensagens: original, revisao: 1 });

      const usuarioSemGastos = await prisma.usuario.update({
        where: { id: usuario.id }, data: { abas: ["caixinha", "dashboard"] },
      });
      const ctxSemGastos = { ...ctx, usuario: usuarioSemGastos };
      await expect(listarConversas(ctxSemGastos)).resolves.toEqual([]);
      await expect(obterConversa(idSaldo, ctxSemGastos)).resolves.toBeNull();
      await expect(salvarConversa({ ...entradaSaldo, versaoBase: 1 }, ctxSemGastos))
        .rejects.toMatchObject({ code: "CONFLITO" });
      await prisma.usuario.update({ where: { id: usuario.id }, data: { abas: usuario.abas } });

      await prisma.propriedade.update({ where: { id: sitio.id }, data: { modoFinanceiro: "GASTOS" } });
      await expect(listarConversas(ctx)).resolves.toEqual([]);
      await expect(obterConversa(idSaldo, ctx)).resolves.toBeNull();
      await expect(salvarConversa({ ...entradaSaldo, versaoBase: 1 }, ctx)).rejects.toMatchObject({ code: "CONFLITO" });

      const idDespesa = randomUUID();
      const despesas = [{
        pergunta: "Quanto gastamos com ração?",
        resposta: apresentarComProva({
          modo: "dados", resposta: "Ração: R$ 200,00", fontes: [],
        }, ctx),
      }];
      const entradaDespesa = conversaSchema.parse({
        id: idDespesa, versaoBase: 0, mensagens: despesas,
        contextoHistorico: (await acessoHistorico(ctx)).chave,
      });
      await expect(salvarConversa(entradaDespesa, ctx)).resolves.toEqual({ revisao: 1 });
      await expect(listarConversas(ctx)).resolves.toMatchObject([{ id: idDespesa, titulo: despesas[0].pergunta }]);
      const orientacao = await ferramentaFinanceiro.executar({ visao: "saldo", inicio: null, fim: null }, ctx);
      expect(orientacao).toMatchObject({ modo: "esclarecimento", resposta: expect.stringContaining("O saldo bancário fica fora") });
      const comOrientacao = [...despesas, { pergunta: "Qual é o saldo atual?", resposta: apresentarComProva(orientacao, ctx) }];
      await expect(salvarConversa({ ...entradaDespesa, versaoBase: 1, mensagens: comOrientacao }, ctx))
        .resolves.toEqual({ revisao: 2 });
      await expect(listarConversas(ctx)).resolves.toMatchObject([{ id: idDespesa, titulo: despesas[0].pergunta }]);
      await expect(obterConversa(idDespesa, ctx)).resolves.toEqual({ mensagens: comOrientacao, revisao: 2 });

      const continuacao = [...comOrientacao, {
        pergunta: "E os gastos com energia?",
        resposta: apresentarComProva({ modo: "dados", resposta: "Energia: R$ 85,00", fontes: [] }, ctx),
      }];
      await expect(salvarConversa({ ...entradaDespesa, versaoBase: 2, mensagens: continuacao }, ctx))
        .resolves.toEqual({ revisao: 3 });
      await expect(obterConversa(idDespesa, ctx)).resolves.toEqual({ mensagens: continuacao, revisao: 3 });

      await prisma.propriedade.update({ where: { id: sitio.id }, data: { modoFinanceiro: "CONTAS" } });
      await expect(obterConversa(idSaldo, ctx)).resolves.toEqual({ mensagens: original, revisao: 1 });
    } finally {
      if (usuarioId !== undefined) {
        await prisma.conversaAssistente.deleteMany({ where: { usuarioId } });
        await prisma.usuario.delete({ where: { id: usuarioId } });
      }
      await prisma.propriedade.delete({ where: { id: sitio.id } });
    }
  });
});
