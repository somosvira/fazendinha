import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { exigirBancoIntegracaoPecuaria } from "../../../lib/banco-pecuaria-integration.fixture.js";
import { transacaoValidada } from "../../../lib/transacao-validada.js";
import { listarReprodutoresInternos } from "./reprodutores-internos.js";

const suite = describe.runIf(
  process.env.PECUARIA_DB_INTEGRATION === "1" && process.env.CI === "true" && process.env.GITHUB_ACTIONS === "true",
);

suite("reprodutores internos por sítio e data no PostgreSQL", () => {
  it("consulta o touro transferido antes e no dia da transferência e respeita a data de entrada", async () => {
    exigirBancoIntegracaoPecuaria();
    const chave = randomUUID();
    const diaTransferencia = "2025-07-10";
    const diaEntradaPosterior = "2025-07-11";
    const transferencia = new Date(diaTransferencia);
    const entradaPosterior = new Date(diaEntradaPosterior);
    const entrada = new Date("2025-01-01");
    const { origem, destino, matriz, touro, permaneceuNaOrigem, entrouDepois } = await transacaoValidada(async tx => {
      const origem = await tx.propriedade.create({ data: { nome: `Origem touros ${chave}` } });
      const destino = await tx.propriedade.create({ data: { nome: `Destino touros ${chave}` } });
      const locaisTransferidos = [
        { propriedadeId: origem.id, desde: entrada, ate: transferencia },
        { propriedadeId: destino.id, desde: transferencia },
      ];
      function animal(
        rotulo: string, sexo: "F" | "M", dataEntrada: Date,
        locais: { propriedadeId: number; desde: Date; ate?: Date }[],
      ) {
        return tx.animal.create({
          data: {
            brinco: `${rotulo}-${chave}`, sexo, origem: "COMPRADO", dataNascimento: new Date("2020-01-01"), dataEntrada,
            localizacoes: { create: locais },
          },
          select: { id: true, brinco: true },
        });
      }
      const matriz = await animal("Matriz", "F", entrada, locaisTransferidos);
      const touro = await animal("1-Transferido", "M", entrada, locaisTransferidos);
      const permaneceuNaOrigem = await animal("2-Origem", "M", entrada, [{ propriedadeId: origem.id, desde: entrada }]);
      const entrouDepois = await animal("3-Posterior", "M", entradaPosterior, [{ propriedadeId: destino.id, desde: entradaPosterior }]);
      return { origem, destino, matriz, touro, permaneceuNaOrigem, entrouDepois };
    });

    try {
      const animalId = matriz.id;
      expect(await listarReprodutoresInternos({ animalId, data: "2025-07-09", propriedadeId: origem.id }))
        .toEqual([touro, permaneceuNaOrigem]);
      await expect(listarReprodutoresInternos({ animalId, data: diaTransferencia, propriedadeId: origem.id }))
        .rejects.toMatchObject({ code: "VALIDACAO", campo: "propriedadeId" });
      expect(await listarReprodutoresInternos({ animalId, data: diaTransferencia, propriedadeId: destino.id }))
        .toEqual([touro]);
      expect(await listarReprodutoresInternos({ animalId, data: diaEntradaPosterior, propriedadeId: destino.id }))
        .toEqual([touro, entrouDepois]);
    } finally {
      const ids = [matriz.id, touro.id, permaneceuNaOrigem.id, entrouDepois.id];
      await transacaoValidada(async tx => {
        await tx.localizacaoAnimal.deleteMany({ where: { animalId: { in: ids } } });
        await tx.animal.deleteMany({ where: { id: { in: ids } } });
        await tx.propriedade.deleteMany({ where: { id: { in: [origem.id, destino.id] } } });
      });
    }
  });
});
