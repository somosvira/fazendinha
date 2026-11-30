import { describe, expect, it, vi } from "vitest";
import { lastroFatoAnimalTx, origemDoFato } from "./lastro-fato-animal.js";

const em = (iso: string) => new Date(iso);

describe("origem do fato", () => {
  it("fato gravado até o evento de cadastro nasceu no cadastro; depois dele é posterior", () => {
    expect(origemDoFato(em("2026-11-01T10:00:00.001Z"), em("2026-11-01T10:00:00.007Z"))).toBe("CADASTRO");
    expect(origemDoFato(em("2026-11-01T10:00:00.007Z"), em("2026-11-01T10:00:00.007Z"))).toBe("CADASTRO");
    expect(origemDoFato(em("2026-11-05T09:00:00Z"), em("2026-11-01T10:00:00.007Z"))).toBe("POSTERIOR");
  });
  it("sem evento de cadastro ou sem data de registro, não afirma origem", () => {
    expect(origemDoFato(em("2026-11-01T10:00:00Z"), null)).toBe("NAO_COMPROVADA");
    expect(origemDoFato(null, em("2026-11-01T10:00:00Z"))).toBe("NAO_COMPROVADA");
  });
});

function tx(opcoes: { fato: unknown; cadastroEm?: Date | null; item?: unknown }) {
  const itemFindFirst = vi.fn().mockResolvedValue(opcoes.item ?? null);
  return {
    cliente: {
      localizacaoAnimal: { findFirst: vi.fn().mockResolvedValue(opcoes.fato) },
      finalidadeAnimal: { findFirst: vi.fn().mockResolvedValue(opcoes.fato) },
      pesagem: { findFirst: vi.fn().mockResolvedValue(opcoes.fato) },
      periodoReprodutivoAnimal: { findFirst: vi.fn().mockResolvedValue(opcoes.fato) },
      auditoriaPecuaria: { findFirst: vi.fn().mockResolvedValue(opcoes.cadastroEm ? { em: opcoes.cadastroEm } : null) },
      itemOperacao: { findFirst: itemFindFirst },
      usuario: { findUnique: vi.fn().mockResolvedValue({ nome: "Maria" }) },
    } as never,
    itemFindFirst,
  };
}
const compra = { operacao: { id: "op-2", numero: 2, data: em("2026-11-01T00:00:00Z"), status: "CONFIRMADA", criadoPor: { nome: "João" } } };

describe("lastro do fato do animal", () => {
  it("localização inicial de animal comprado aponta a operação exata e a autoria da compra", async () => {
    const t = tx({ fato: { criadoEm: em("2026-11-01T10:00:00.001Z"), criadoPorId: 3, desde: em("2026-11-01T00:00:00Z") }, cadastroEm: em("2026-11-01T10:00:00.007Z"), item: compra });
    await expect(lastroFatoAnimalTx(t.cliente, "a1", "LocalizacaoAnimal", "l1")).resolves.toEqual({
      autorNome: "Maria", dataFato: "2026-11-01", registradoEm: "2026-11-01T10:00:00.001Z", origem: "CADASTRO",
      compra: { operacaoId: "op-2", numero: 2, data: "2026-11-01", status: "CONFIRMADA", autorNome: "João" },
    });
  });
  it("movimentação posterior conserva a própria autoria e não é atribuída à compra", async () => {
    const t = tx({ fato: { criadoEm: em("2026-11-20T08:00:00Z"), criadoPorId: 3, desde: em("2026-11-20T00:00:00Z") }, cadastroEm: em("2026-11-01T10:00:00.007Z"), item: compra });
    const lastro = await lastroFatoAnimalTx(t.cliente, "a1", "LocalizacaoAnimal", "l2");
    expect(lastro).toMatchObject({ origem: "POSTERIOR", compra: null, autorNome: "Maria" });
    expect(t.itemFindFirst).not.toHaveBeenCalled();
  });
  it("peso de entrada de animal sem compra vinculada fica como cadastro, sem operação", async () => {
    const t = tx({ fato: { criadoEm: em("2026-11-01T10:00:00.002Z"), criadoPorId: null, data: em("2026-11-01T00:00:00Z") }, cadastroEm: em("2026-11-01T10:00:00.007Z") });
    await expect(lastroFatoAnimalTx(t.cliente, "a1", "Pesagem", "p1")).resolves.toMatchObject({ origem: "CADASTRO", compra: null, autorNome: null, dataFato: "2026-11-01" });
  });
  it("sem evento de cadastro, a origem fica não comprovada", async () => {
    const t = tx({ fato: { criadoEm: em("2026-11-01T10:00:00Z"), criadoPorId: 3, inicio: em("2026-11-01T00:00:00Z") }, cadastroEm: null, item: compra });
    await expect(lastroFatoAnimalTx(t.cliente, "a1", "PeriodoReprodutivoAnimal", "pr1")).resolves.toMatchObject({ origem: "NAO_COMPROVADA", compra: null });
  });
  it("fato de outro animal ou entidade sem lastro próprio não devolve nada", async () => {
    await expect(lastroFatoAnimalTx(tx({ fato: null }).cliente, "a1", "FinalidadeAnimal", "f9")).resolves.toBeNull();
    await expect(lastroFatoAnimalTx(tx({ fato: { criadoEm: em("2026-11-01T10:00:00Z") } }).cliente, "a1", "ExameAnimal", "e1")).resolves.toBeNull();
  });
});
