import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import XLSX from "xlsx";
import { correspondeNome } from "./importacao.js";
import { lerPlanilhaPessoas } from "./planilha.js";

function xlsx(abas: Record<string, unknown[][]>, calendario1904 = false) {
  const pasta = XLSX.utils.book_new();
  pasta.Workbook = { WBProps: { date1904: calendario1904 } };
  for (const [aba, linhas] of Object.entries(abas)) {
    XLSX.utils.book_append_sheet(pasta, XLSX.utils.aoa_to_sheet(linhas), aba);
  }
  return new Uint8Array(XLSX.write(pasta, { type: "array", bookType: "xlsx", bookSST: true }));
}

describe("leitura do Excel de Pessoas", () => {
  it("reconhece o cabeçalho mesclado em duas linhas e descarta a soma sem nome", () => {
    const aba = XLSX.utils.aoa_to_sheet([
      ["FUNcionários", "Data \nde\n Admissão", "Referência"],
      [null, null, "Salário Base"],
      ["Pessoa Exemplo", "2026-01-02", 1000],
    ]);
    aba["!merges"] = ["A1:A2", "B1:B2"].map(ref => XLSX.utils.decode_range(ref));
    aba.C4 = { t: "n", f: "SUM(C3:C3)", v: 1000 };
    aba["!ref"] = "A1:C4";
    const pasta = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(pasta, aba, "Folha");
    const previa = lerPlanilhaPessoas(new Uint8Array(XLSX.write(pasta, { type: "array", bookType: "xlsx" })));
    expect(previa.linhas).toHaveLength(1);
    expect(previa.linhas[0]).toMatchObject({ linha: 3, nome: "Pessoa Exemplo", valor: "1000.00", erros: [] });
    expect(previa.ignoradas).toBe(1);
  });

  it("localiza colunas por cabeçalho em mais de uma aba e conserva a origem", () => {
    const planilha = xlsx({
      Demais: [["Capa do documento"]],
      "Sítio fictício": [
        ["Folha de dezembro"],
        ["Código", "NOME DO FUNCIONÁRIO", "Salário-base", "Data de admissão"],
        [1, "Ana Exemplo", "R$ 2.850,50", "3/2/2024"],
        [],
        [2, "Beto Exemplo", 1750, 45325],
        [null, "TOTAL GERAL", 4600.50],
      ],
      "Outra aba": [
        ["Admissão", "Colaborador", "Salário base"],
        ["2025-11-17", "Clara Exemplo", "1.450"],
        ["31/02/2026", "Dora Exemplo", "1900,001"],
      ],
    });
    const resultado = lerPlanilhaPessoas(planilha);
    expect(resultado.ignoradas).toBe(1);
    expect(resultado.linhas).toEqual([
      { id: "2:3", aba: "Sítio fictício", linha: 3, nome: "Ana Exemplo", admissao: "2024-02-03", valor: "2850.50", erros: [] },
      { id: "2:5", aba: "Sítio fictício", linha: 5, nome: "Beto Exemplo", admissao: "2024-02-03", valor: "1750.00", erros: [] },
      { id: "3:2", aba: "Outra aba", linha: 2, nome: "Clara Exemplo", admissao: "2025-11-17", valor: "1450.00", erros: [] },
      { id: "3:3", aba: "Outra aba", linha: 3, nome: "Dora Exemplo", admissao: null, valor: null, erros: expect.arrayContaining([
        "Informe uma data de admissão válida", "Informe um salário-base positivo com até dois centavos",
      ]) },
    ]);
  });

  it("usa o calendário indicado pelo arquivo e rejeita o dia inexistente do Excel de 1900", () => {
    const linhas = { Exemplo: [["Nome", "Admissão", "Salário-base"], ["Pessoa Fictícia", 60, 80]] };
    expect(lerPlanilhaPessoas(xlsx(linhas, true)).linhas[0].admissao).toBe("1904-03-01");
    expect(lerPlanilhaPessoas(xlsx(linhas)).linhas[0].admissao).toBeNull();
  });

  it("lê somente o salário-base, mesmo quando a folha traz líquido, adicional e adiantamento", () => {
    const planilha = xlsx({ Pessoas: [
      ["Funcionário", "Admissão", "Salário-base", "Adicional", "Adiantamento", "Líquido a pagar"],
      ["Pessoa Exemplo", "2026-01-02", 2500, 200, 400, 2300],
    ] });
    expect(lerPlanilhaPessoas(planilha).linhas).toEqual([
      { id: "1:2", aba: "Pessoas", linha: 2, nome: "Pessoa Exemplo", admissao: "2026-01-02", valor: "2500.00", erros: [] },
    ]);
    const semSalarioBase = xlsx({ Pessoas: [
      ["Funcionário", "Admissão", "Líquido a pagar"], ["Pessoa Exemplo", "2026-01-02", 2300],
    ] });
    expect(() => lerPlanilhaPessoas(semSalarioBase)).toThrow(/Salário-base/);
  });

  it("exige um XLSX e todos os cabeçalhos, limita expansão e linhas", () => {
    expect(() => lerPlanilhaPessoas(Uint8Array.from([1, 2, 3]))).toThrow(/ler o XLSX/);
    expect(() => lerPlanilhaPessoas(xlsx({ Incompleta: [["Nome", "Admissão"]] }))).toThrow(/cabeçalhos/);
    expect(() => lerPlanilhaPessoas(zipSync({ "xl/workbook.xml": strToU8("A".repeat(2 * 1024 * 1024 + 1)) }))).toThrow(/conteúdo interno/);
    const muitas = Array.from({ length: 151 }, () => ["Pessoa Fictícia", "2025-01-01", 80]);
    expect(() => lerPlanilhaPessoas(xlsx({ Pessoas: [["Nome", "Admissão", "Salário-base"], ...muitas] }))).toThrow(/150 pessoas/);
  });
});

describe("sugestões de identidade", () => {
  it("considera caixa, acentos, omissão de nome intermediário e abreviações", () => {
    expect(correspondeNome("Amália Silva Santos", "AMALIA SILVA SANTOS")).toBe(true);
    expect(correspondeNome("Amália da Silva Santos", "A. Santos")).toBe(true);
    expect(correspondeNome("A. Santos", "Amália da Silva Santos")).toBe(true);
    expect(correspondeNome("Amália Silva Santos", "Amália Santos")).toBe(true);
    expect(correspondeNome("Amália Silva Santos", "J. Santos")).toBe(false);
    expect(correspondeNome("Amália Silva Santos", "Santos")).toBe(false);
  });
});
