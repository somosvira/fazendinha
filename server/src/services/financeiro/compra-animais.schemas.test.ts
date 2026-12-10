import { describe, expect, it } from "vitest";
import { operacaoSchema } from "./schemas.js";

const UUID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const animal = (brinco: string) => ({ brinco, sexo: "F", dataNascimento: "2024-03-01", aptidao: "CORTE" });
const base = (itens: unknown[], extra: Record<string, unknown> = {}) => ({
  tipo: "COMPRA_ANIMAIS", data: "2026-11-01", descricao: "Compra de novilhas", parceiroId: UUID(1),
  itens, financeiro: { condicao: "SEM_EFEITO_FINANCEIRO" }, ...extra,
});
const mensagens = (dados: unknown) => {
  const r = operacaoSchema.safeParse(dados);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("operação de compra de animais — forma dos itens", () => {
  it("aceita animais por kg com frete separado", () => {
    expect(mensagens(base([
      { descricao: "Novilha", quantidade: 312.5, unidade: "kg", valorTotal: 3750, categoriaId: UUID(9), animal: animal("A1") },
      { descricao: "Novilha", quantidade: 298, unidade: "kg", valorTotal: 3576, categoriaId: UUID(9), animal: animal("A2") },
      { descricao: "Frete", quantidade: 1, unidade: "un", valorTotal: 300 },
    ]))).toEqual([]);
  });

  it("exige ao menos um animal e o fornecedor", () => {
    expect(mensagens(base([{ descricao: "Frete", quantidade: 1, unidade: "un", valorTotal: 300 }]))).toContain("Informe ao menos um animal na compra");
    expect(mensagens(base([{ descricao: "N", quantidade: 1, unidade: "cab", valorTotal: 1, categoriaId: UUID(9), animal: animal("A1") }], { parceiroId: undefined }))).toContain("Informe o parceiro desta operação");
  });

  it("recusa brinco repetido, unidades misturadas e cabeça com quantidade diferente de 1", () => {
    const erros = mensagens(base([
      { descricao: "N", quantidade: 2, unidade: "cab", valorTotal: 1, categoriaId: UUID(9), animal: animal("a1") },
      { descricao: "N", quantidade: 300, unidade: "kg", valorTotal: 1, categoriaId: UUID(9), animal: animal(" A1 ") },
    ]));
    expect(erros).toEqual(expect.arrayContaining([
      "Preço por cabeça usa quantidade 1", "Use a mesma unidade de preço para todos os animais", "Brinco  A1  repetido nesta compra",
    ].map((m) => m.replace("  A1  ", " A1 "))));
  });

  it("recusa produto ou estoque no item de animal e unidade fora de cab/kg/@", () => {
    const erros = mensagens(base([{ descricao: "N", quantidade: 1, unidade: "un", valorTotal: 1, estocavel: true, produtoId: UUID(2), categoriaId: UUID(9), animal: animal("A1") }]));
    expect(erros).toEqual(expect.arrayContaining(["Item de animal não movimenta estoque", "Use preço por cabeça (cab), kg ou arroba (@)"]));
  });

  it("animal existente só entra na correção da compra ou na devolução", () => {
    const existente = [{ descricao: "N", quantidade: 1, unidade: "cab", valorTotal: 1, animalId: UUID(3) }];
    expect(mensagens(base(existente))).toContain("Animal existente só entra na devolução ou na correção da compra");
    expect(mensagens(base(existente, { corrigeOperacaoId: UUID(4) }))).toEqual([]);
    expect(mensagens(base(existente, { tipo: "DEVOLUCAO" }))).toEqual([]);
    expect(mensagens(base([{ descricao: "N", quantidade: 1, unidade: "cab", valorTotal: 1, categoriaId: UUID(9), animal: animal("A1") }], { corrigeOperacaoId: UUID(4) })))
      .toContain("A correção mantém os animais da compra original");
  });

  it("devolução de animais não mistura outros itens nem repete o animal", () => {
    const erros = mensagens(base([
      { descricao: "N", quantidade: 1, unidade: "cab", valorTotal: 1, animalId: UUID(3) },
      { descricao: "N", quantidade: 1, unidade: "cab", valorTotal: 1, animalId: UUID(3) },
      { descricao: "Frete", quantidade: 1, unidade: "un", valorTotal: 1 },
    ], { tipo: "DEVOLUCAO" }));
    expect(erros).toEqual(expect.arrayContaining(["Devolva animais em uma operação própria, sem outros itens", "Animal repetido nesta operação"]));
  });

  it("limita a operação a 200 animais", () => {
    const itens = (n: number) => Array.from({ length: n }, (_, i) => ({ descricao: "N", quantidade: 1, unidade: "cab", valorTotal: 1, categoriaId: UUID(9), animal: animal(`B${i}`) }));
    expect(mensagens(base(itens(200)))).toEqual([]);
    expect(mensagens(base(itens(201)))).toContain("Uma operação aceita até 200 animais; divida a compra");
  });
});

describe("operação de compra de animais — categoria e forma de preço (#395)", () => {
  const item = (brinco: string, extra: Record<string, unknown> = {}) => ({ descricao: "N", quantidade: 1, unidade: "cab", valorTotal: 1, categoriaId: UUID(9), animal: animal(brinco), ...extra });

  it("compra nova exige uma categoria única para os animais; o frete mantém a própria", () => {
    expect(mensagens(base([item("A1", { categoriaId: null })]))).toContain("Escolha a categoria financeira dos animais");
    expect(mensagens(base([item("A1"), item("A2", { categoriaId: UUID(8) })]))).toContain("Use a mesma categoria para todos os animais da compra");
    expect(mensagens(base([item("A1"), { descricao: "Frete", quantidade: 1, unidade: "un", valorTotal: 300, categoriaId: UUID(7) }]))).toEqual([]);
  });

  it("a correção mantém as categorias que a compra já tinha", () => {
    const existentes = [UUID(3), UUID(4)].map((animalId, i) => ({ descricao: "N", quantidade: 1, unidade: "cab", valorTotal: 1, categoriaId: i ? UUID(8) : null, animalId }));
    expect(mensagens(base(existentes, { corrigeOperacaoId: UUID(5) }))).toEqual([]);
  });

  it("a forma de preço precisa bater com a unidade dos itens; o lote grava por cabeça", () => {
    expect(mensagens(base([item("A1")], { precoAnimais: "LOTE" }))).toEqual([]);
    expect(mensagens(base([item("A1")], { precoAnimais: "KG" }))).toContain("A unidade dos animais não corresponde à forma de preço informada");
    expect(mensagens(base([{ descricao: "Frete", quantidade: 1, unidade: "un", valorTotal: 1 }], { tipo: "COMPRA_CONSUMO_DIRETO", precoAnimais: "CABECA" }))).toContain("A forma de preço dos animais só vale para compra de animais");
  });
});
