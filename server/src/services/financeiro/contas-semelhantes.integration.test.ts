import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { prisma } from "../../db.js";
import { exigirBancoIntegracaoPecuaria } from "../../lib/banco-pecuaria-integration.fixture.js";
import { ContasSemelhantesError } from "./contas-semelhantes.js";
import { criarConta } from "./contas.js";
import { contaSchema } from "./schemas.js";

const describeComBanco = process.env.FINANCE_DB_INTEGRATION === "1" ? describe : describe.skip;

describeComBanco("cadastro concorrente de contas semelhantes no PostgreSQL", () => {
  it("serializa os cadastros, apresenta o conflito e audita a confirmação", async () => {
    exigirBancoIntegracaoPecuaria();
    const sitio = await prisma.propriedade.create({ data: { nome: `Contas semelhantes ${randomUUID()}` } });
    const entradas = ["Conta operacional A", "Conta operacional B"].map((nome) => ({
      ...contaSchema.parse({
        nome, tipo: "BANCO", instituicao: "Instituição de teste", agencia: "0001",
        numeroConta: "0012345", digito: "0", titular: "Titular de teste",
        saldoAbertura: 0, dataSaldoAbertura: "2026-10-01",
      }),
      propriedadeId: sitio.id,
    }));
    try {
      const resultados = await Promise.allSettled(entradas.map((entrada) => criarConta(entrada)));
      const pendente = resultados.findIndex((resultado) => resultado.status === "rejected");
      const aviso = resultados[pendente];
      const concluida = resultados.find((resultado) => resultado.status === "fulfilled");
      if (aviso?.status !== "rejected" || !(aviso.reason instanceof ContasSemelhantesError) || !concluida) {
        throw new Error("Uma criação deve ser gravada e a outra deve exigir confirmação");
      }
      expect(aviso.reason.contasSemelhantes.contas).toMatchObject([{ id: concluida.value.id, agencia: "0001", numeroConta: "0012345", digito: "0" }]);
      expect(await prisma.contaFinanceira.count({ where: { propriedadeId: sitio.id } })).toBe(1);

      const confirmada = await criarConta({ ...entradas[pendente], confirmacaoContaSemelhante: aviso.reason.contasSemelhantes.token });
      expect(await prisma.contaFinanceira.count({ where: { propriedadeId: sitio.id } })).toBe(2);
      expect(await prisma.auditoriaFinanceira.findFirst({
        where: { entidadeId: confirmada.id, acao: "CONFIRMADA_CONTA_SEMELHANTE" },
        select: { estadoPosterior: true },
      })).toEqual({ estadoPosterior: { propriedadeId: sitio.id, correspondencias: [{ id: concluida.value.id, correspondencia: "MESMA_IDENTIDADE" }] } });
    } finally {
      const contas = await prisma.contaFinanceira.findMany({ where: { propriedadeId: sitio.id }, select: { id: true } });
      await prisma.auditoriaFinanceira.deleteMany({ where: { entidade: "ContaFinanceira", entidadeId: { in: contas.map((conta) => conta.id) } } });
      await prisma.contaFinanceira.deleteMany({ where: { propriedadeId: sitio.id } });
      await prisma.propriedade.delete({ where: { id: sitio.id } });
    }
  });
});
