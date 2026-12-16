import { expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { buscarMovimentacao } from "./movimentacoes.js";
import { CATEGORIAS_PADRAO, PARTOS_DA_CATEGORIA } from "./categorias.js";
import { contextoAnimalVisitaTx } from "../reproducao/visitas.js";

const db = vi.hoisted(() => ({
  animal: { findMany: vi.fn() },
  movimentacao: { findFirst: vi.fn() },
  categoriaAnimal: { findMany: vi.fn() },
  baixaAnimal: { findMany: vi.fn().mockResolvedValue([]) },
}));
vi.mock("../../../db.js", () => ({ prisma: db }));

const regras = CATEGORIAS_PADRAO.map(r => ({ ...r, id: r.chavePadrao, ativo: true }));
const matriz = {
  id: "matriz", brinco: "A1", sexo: "F", dataNascimento: new Date("2020-01-01"),
  atualizadoEm: new Date("2026-04-01"), partosAntesDaEntrada: 0, partos: [],
  partosDeclarados: [{ referencia: "2026-03-01" }], categoriasManuais: [],
};

it("movimentação mostra a categoria atual da matriz com um parto adicional declarado", async () => {
  const data = new Date("2026-02-01");
  db.movimentacao.findFirst.mockResolvedValue({ id: "mov", data, criadoEm: data, animais: [{ animalId: matriz.id }] });
  db.animal.findMany.mockResolvedValue([matriz]);
  db.categoriaAnimal.findMany.mockResolvedValue(regras);
  const detalhe = await buscarMovimentacao("mov", 2);
  expect(detalhe.animais[0].categoria?.nome).toBe("Vaca");
  expect(db.animal.findMany).toHaveBeenCalledWith(expect.objectContaining({ select: expect.objectContaining(PARTOS_DA_CATEGORIA) }));
});

it.each([["2026-02-28", "Novilha"], ["2026-03-01", "Vaca"]])("visita usa a categoria em %s sem criar parto clínico", async (dia, nome) => {
  const cache = {
    animais: [matriz], categorias: regras, manuais: [], locais: [{ animalId: matriz.id, propriedadeId: 2 }],
    estados: new Map([[matriz.id, { partos: 0 }]]), temporais: new Map(), retornos: new Map(),
    destinos: [], ocorrencias: [], regras: [], papeis: [],
  } as unknown as Parameters<typeof contextoAnimalVisitaTx>[4];
  const contexto = await contextoAnimalVisitaTx({} as Prisma.TransactionClient, matriz.id, 2, new Date(dia), cache);
  expect(contexto).toMatchObject({ categoria: { nome }, partos: 0, diasParto: null });
});
