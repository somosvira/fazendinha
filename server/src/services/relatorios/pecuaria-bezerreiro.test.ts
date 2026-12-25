import { Prisma } from "@prisma/client";
import { expect, it, vi } from "vitest";
import { fontesBezerreiro } from "./pecuaria-bezerreiro.js";
import { provedorPecuaria } from "./pecuaria.js";
import type { Contexto } from "./tipos.js";

const banco = vi.hoisted(() => ({
  grupoOfertaBezerreiro: { findMany: vi.fn() },
  participacaoBezerreiro: { findMany: vi.fn() },
  fornecimentoColostro: { findMany: vi.fn() },
}));
vi.mock("../../db.js", () => ({ prisma: banco }));
const c: Contexto = {
  usuario: {
    id: 5,
    nome: "Teste",
    status: "ATIVO",
    email: "",
    dono: false,
    papel: "consulta",
    areas: ["pecuaria"],
    abas: [],
    flags: [],
  },
  propriedadeId: 4,
  inicio: "2026-01-01",
  fim: "2026-01-31",
  limite: 100,
};
const p = provedorPecuaria(c.usuario);

it("restringe a permanência ao sítio e às vigências da data de corte", async () => {
  banco.participacaoBezerreiro.findMany.mockResolvedValue([]);
  await p.consultar("bez-participacoes", { ...c, animalId: "A" }, ["animal"]);
  expect(banco.participacaoBezerreiro.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        perfil: { propriedadeId: 4 },
        animalId: "A",
        desde: { lte: new Date(c.fim) },
        OR: [{ ate: null }, { ate: { gt: new Date(c.inicio) } }],
      },
    }),
  );
});
it("preserva a quantidade do grupo e não atribui o volume a uma cria", async () => {
  banco.grupoOfertaBezerreiro.findMany.mockResolvedValue([
    {
      oferta: { perfil: { lote: { nome: "L1" } }, status: "CONFIRMADO", data: new Date(c.fim) },
      quantidadeLitros: new Prisma.Decimal("8.1"),
      quantidadePrevistaLitros: new Prisma.Decimal("8.3"),
      coleira: null,
    },
  ]);
  const res = await p.consultar("bez-ofertas", c, ["litros", "diferenca"]);
  expect(res.linhas).toEqual([{ litros: 8.1, diferenca: -0.2 }]);
  await expect(p.consultar("bez-ofertas", { ...c, animalId: "A" }, ["litros"])).rejects.toThrow(/animal/);
});
it("mantém crias sem identificação e omite políticas internas", async () => {
  banco.fornecimentoColostro.findMany.mockResolvedValue([
    {
      cria: { animalId: null, Animal: null },
      data: new Date(c.fim),
      quantidadeLitros: null,
      qualidadeBrix: 0,
      acompanhamento: { politicaSnapshot: {} },
    },
  ]);
  const res = await p.consultar("bez-fornecimentos", c, ["litros", "brix", "animal"]);
  expect(res.linhas).toEqual([{ litros: null, brix: 0, animal: null, animalId: null, data: c.fim }]);
  for (const f of fontesBezerreiro) {
    await expect(p.consultar(f.id, c, ["politicaSnapshot"])).rejects.toMatchObject({ status: 403 });
    await expect(
      p.consultar(f.id, { ...c, usuario: { ...c.usuario, areas: [] } }, f.padrao),
    ).rejects.toMatchObject({ status: 403 });
  }
});
