import { beforeEach, expect, it, vi } from "vitest";
import { buscarGenitor, listarGenitores } from "./genitores.js";

const genitorExterno = vi.hoisted(() => ({ findMany: vi.fn(), findUnique: vi.fn() }));
vi.mock("../../../db.js", () => ({ prisma: { genitorExterno } }));

const base = {
  id: "g1", sexo: "M", nome: "Atlas", codigo: null, observacao: null, ativo: true,
  fornecedor: "Anterior", fornecedorId: "p", fornecedorParceiro: { nome: "Atual" },
  composicao: [
    { racaId: "gir", raca: { sigla: "GO", nome: "Gir" }, fracao64: 16 },
    { racaId: "hol", raca: { sigla: "HO", nome: "Holandês" }, fracao64: 48 },
  ],
  _count: { filhosComoMae: 0, filhosComoPai: 5 },
};
beforeEach(() => { vi.resetAllMocks(); });

it("lista a composição e os filhos de 150 genitores sem consultar cada registro separadamente", async () => {
  genitorExterno.findMany.mockResolvedValue(Array.from({ length: 150 }, (_, i) => ({ ...base, id: "g" + (i + 1) })));
  const itens = await listarGenitores({ q: "atl", sexo: "M" });
  expect(genitorExterno.findMany).toHaveBeenCalledTimes(1);
  expect(genitorExterno.findMany).toHaveBeenCalledWith({
    where: { ativo: true, sexo: "M", nome: { contains: "atl", mode: "insensitive" } },
    orderBy: { nome: "asc" },
    include: expect.objectContaining({
      composicao: expect.any(Object), fornecedorParceiro: expect.any(Object),
      _count: { select: { filhosComoMae: true, filhosComoPai: true } },
    }),
  });
  expect(genitorExterno.findUnique).not.toHaveBeenCalled();
  expect(itens).toHaveLength(150);
  expect(itens[149]).toEqual({
    id: "g150", nome: "Atlas", sexo: "M", codigo: null, observacao: null, ativo: true,
    fornecedorId: "p", fornecedor: "Atual", filhos: 5, composicaoRotulo: "3/4 HO, 1/4 GO",
    composicao: [
      { racaId: "hol", sigla: "HO", nome: "Holandês", fracao64: 48 },
      { racaId: "gir", sigla: "GO", nome: "Gir", fracao64: 16 },
    ],
  });
});

it("mantém lista e ficha equivalentes para matriz inativa sem raça ou parceiro vinculado", async () => {
  const matriz = {
    ...base, sexo: "F", ativo: false, fornecedorId: null, fornecedorParceiro: null, composicao: [],
    _count: { filhosComoMae: 3, filhosComoPai: 0 },
  };
  genitorExterno.findMany.mockResolvedValue([matriz]);
  genitorExterno.findUnique.mockResolvedValue(matriz);
  const [registro] = await listarGenitores({ incluirInativos: true });
  expect(genitorExterno.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
  expect(registro).toMatchObject({ filhos: 3, fornecedor: "Anterior", composicaoRotulo: "Desconhecida" });
  expect(await buscarGenitor(matriz.id)).toEqual(registro);
  genitorExterno.findUnique.mockResolvedValue(null);
  await expect(buscarGenitor(matriz.id)).rejects.toMatchObject({ code: "NAO_ENCONTRADO" });
});
