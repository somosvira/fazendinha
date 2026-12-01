import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { prepararMaterialTentativaTx, produtosEstoqueTentativasTx } from "./material-tentativa.js";
import type { TentativaInput } from "./schemas.js";

const base: TentativaInput = {
  animalId: "matriz", propriedadeId: 1, data: "2026-10-01", chave: "chave", tipo: "IA", origem: "ESTOQUE",
};

const semen = { id: "semen", nome: "Genética identificada", tipo: "SEMEN", ativo: true, produtoId: "legado", produto: { unidade: "DOSE" } };
const embriao = { id: "embriao", nome: "Embrião documentado", tipo: "EMBRIAO", ativo: true, produtoId: null, produto: null };

function banco() {
  const material = { findUnique: vi.fn().mockResolvedValue(semen), findMany: vi.fn().mockResolvedValue([{ produtoId: "legado" }]) };
  const produto = vi.fn(({ where }) => Promise.resolve({
    id: where.id, ativo: true, usoGenetico: true, unidade: "DOSE", materialGeneticoId: where.id === "legado" ? null : "semen",
  }));
  const tx = { materialGenetico: material, produto: { findUnique: produto }, $executeRaw: vi.fn(), $queryRaw: vi.fn() } as unknown as Prisma.TransactionClient;
  return { tx, material, produto };
}

describe("origem e quantidade de material da tentativa", () => {
  it("distingue o produto escolhido do material compartilhado e exige motivo por quantidade excepcional", async () => {
    const { tx } = banco();
    const input = { ...base, produtoId: "outro-produto", quantidade: 2 };
    await expect(prepararMaterialTentativaTx(tx, input)).rejects.toMatchObject({ campo: "motivoQuantidadeExcepcional" });
    const preparada = await prepararMaterialTentativaTx(tx, { ...input, motivoQuantidadeExcepcional: "Foram aplicadas duas doses" });
    expect(preparada.produto?.id).toBe("outro-produto");
    expect(preparada.material?.id).toBe("semen");
    expect(preparada.quantidade?.toString()).toBe("2");
    await expect(prepararMaterialTentativaTx(tx, { ...base, produtoId: "outro-produto", materialId: "outro" })).rejects.toMatchObject({ campo: "produtoId" });
  });

  it("conserva a seleção de estoque legada sem escolher arbitrariamente um novo produto", async () => {
    const { tx, material } = banco();
    await expect(prepararMaterialTentativaTx(tx, { ...base, materialId: "semen" })).resolves.toMatchObject({ produto: { id: "legado" } });
    material.findMany.mockResolvedValueOnce([{ produtoId: null }]);
    await expect(prepararMaterialTentativaTx(tx, { ...base, materialId: "semen" })).rejects.toMatchObject({ campo: "produtoId" });
    await expect(produtosEstoqueTentativasTx(tx, [
      { origem: "ESTOQUE", materialId: "semen" },
      { origem: "ESTOQUE", produtoId: "alternativo" },
      { origem: "DOCUMENTADA", materialId: "documental" },
    ])).resolves.toEqual(["alternativo", "legado"]);
  });

  it("separa TE documental, serviço com material e estoque", async () => {
    const { tx, material, produto } = banco();
    material.findUnique.mockResolvedValue(embriao);
    const entrada = { ...base, tipo: "TE" as const, materialId: embriao.id };
    await expect(prepararMaterialTentativaTx(tx, { ...entrada, origem: "DOCUMENTADA" })).rejects.toMatchObject({ campo: "justificativaSemOrigem" });
    const documental = { ...entrada, origem: "DOCUMENTADA" as const, justificativaSemOrigem: "Identificado pela documentação da central" };
    await expect(prepararMaterialTentativaTx(tx, documental)).resolves.toMatchObject({ produto: null, quantidade: null, material: embriao });
    await expect(prepararMaterialTentativaTx(tx, { ...documental, partidaId: "lote" })).rejects.toMatchObject({ campo: "partidaId" });
    await expect(prepararMaterialTentativaTx(tx, { ...documental, quantidade: 2 })).rejects.toMatchObject({ campo: "quantidade" });
    await expect(prepararMaterialTentativaTx(tx, { ...entrada, origem: "SERVICO" })).rejects.toMatchObject({ campo: "operacaoServicoId" });
    await expect(prepararMaterialTentativaTx(tx, { ...entrada, origem: "SERVICO", operacaoServicoId: "servico" })).resolves.toMatchObject({ produto: null, material: embriao });
    expect(produto).not.toHaveBeenCalled();
  });

  it("não aceita produto/lote/quantidade na cobertura nem filiação afirmada fora do material na IA", async () => {
    const { tx } = banco();
    const cobertura = { ...base, tipo: "COBERTURA" as const, origem: "DOCUMENTADA" as const, touroExternoId: "touro", justificativaSemOrigem: "Cobertura observada no pasto" };
    await expect(prepararMaterialTentativaTx(tx, cobertura)).resolves.toEqual({ produto: null, material: null, quantidade: null });
    await expect(prepararMaterialTentativaTx(tx, { ...cobertura, quantidade: 1 })).rejects.toMatchObject({ campo: "quantidade" });
    await expect(prepararMaterialTentativaTx(tx, { ...base, touroExternoId: "touro" })).rejects.toMatchObject({ campo: "touroId" });
  });
});
