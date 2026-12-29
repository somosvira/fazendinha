import { randomInt, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { prisma } from "../../../db.js";
import { exigirBancoIntegracaoPecuaria } from "../../../lib/banco-pecuaria-integration.fixture.js";
import { consumosComprasDiretasTx } from "./consumos-compra-direta.js";
import { listarComprasDiretas } from "./origem-financeira.js";

const suite = process.env.PECUARIA_DB_INTEGRATION === "1" ? describe : describe.skip;

suite("compras diretas disponíveis para sanidade", () => {
  it("aplica o limite depois de excluir itens esgotados e preserva o consumo mantido", async () => {
    exigirBancoIntegracaoPecuaria();
    const rollback = new Error("Reverter compras diretas de teste");
    try {
      await prisma.$transaction(async tx => {
        const data = new Date("2026-10-18"), propriedadeId = -randomInt(10, 2_000_000_000);
        const prefixo = randomUUID().slice(0, 24);
        const itemId = (n: number) => prefixo + String(n).padStart(12, "0");
        await tx.propriedade.createMany({ data: [propriedadeId, propriedadeId - 1].map(id => ({ id, nome: randomUUID() })) });
        const produto = await tx.produto.create({ data: { nome: randomUUID(), unidade: "ML", usoSanitario: true } });
        const animal = await tx.animal.create({ data: {
          brinco: randomUUID(), sexo: "F", origem: "COMPRADO", dataNascimento: data, dataEntrada: data,
        } });
        await tx.localizacaoAnimal.create({ data: { animalId: animal.id, propriedadeId, desde: data } });
        const operacaoId = randomUUID(), outra = randomUUID(), cancelada = randomUUID(), estoque = randomUUID();
        const base = { propriedadeId, data, valorTotal: "1", tipo: "COMPRA_CONSUMO_DIRETO", status: "CONFIRMADA" } as const;
        await tx.operacao.createMany({ data: [
          { ...base, id: operacaoId, numero: propriedadeId, valorTotal: "203" },
          { ...base, id: outra, numero: propriedadeId - 1, propriedadeId: propriedadeId - 1 },
          { ...base, id: cancelada, numero: propriedadeId - 2, status: "CANCELADA" },
          { ...base, id: estoque, numero: propriedadeId - 3, tipo: "COMPRA_ESTOQUE" },
        ] });
        const item = (n: number) => ({
          id: itemId(n), produtoId: produto.id, operacaoId, ordem: n, descricao: produto.nome,
          quantidade: "1", unidade: "ML", valorUnitario: "1", valorTotal: "1", estocavel: false,
        });
        await tx.itemOperacao.createMany({ data: [
          { ...item(1), operacaoId: outra }, { ...item(2), operacaoId: cancelada },
          { ...item(3), operacaoId: estoque }, { ...item(4), estocavel: true }, { ...item(5), produtoId: null },
          ...Array.from({ length: 201 }, (_, i) => item(i + 6)),
        ] });
        const aplicacao = (n: number, quantidadeCompraDireta: string) => ({
          animalId: animal.id, propriedadeId, data, produtoId: produto.id, nomeProdutoAplicado: produto.nome,
          origemInsumo: "COMPRA_CONSUMO_DIRETO" as const, itemCompraDiretaId: itemId(n), quantidadeCompraDireta,
        });
        await tx.aplicacaoProduto.createMany({ data: [
          ...Array.from({ length: 100 }, (_, i) => aplicacao(i + 6, "1")),
          aplicacao(106, "0.775"), aplicacao(106, "0.220"),
          { ...aplicacao(107, "0.275"), status: "ANULADO", consumoMantido: true, motivoAnulacao: "Consumo mantido", anuladoEm: data },
          { ...aplicacao(106, "0.005"), status: "ANULADO", motivoAnulacao: "Origem corrigida", anuladoEm: data },
        ] });

        const compras = await listarComprasDiretas(propriedadeId, tx);
        expect(compras.map(c => c.id)).toEqual(Array.from({ length: 100 }, (_, i) => itemId(i + 106)));
        expect(compras[0]).toMatchObject({
          produto: { nome: produto.nome }, unidade: "ML", operacao: { numero: propriedadeId, data }, disponivel: "0.005",
        });
        expect(compras[1].disponivel).toBe("0.725");
        const consumos = await consumosComprasDiretasTx(tx, [itemId(106), itemId(107)]);
        expect(consumos.get(itemId(106))?.toString()).toBe("0.995");
        expect(consumos.get(itemId(107))?.toString()).toBe("0.275");
        expect((await listarComprasDiretas(propriedadeId - 1, tx)).map(c => c.id)).toEqual([itemId(1)]);
        throw rollback;
      }, { timeout: 30_000 });
    } catch (e) {
      if (e !== rollback) throw e;
    }
  }, 35_000);
});
