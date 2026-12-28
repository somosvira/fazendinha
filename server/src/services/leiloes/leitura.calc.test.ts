import { describe, expect, it } from "vitest";
import { chaveDedupe, consolidarProposta, extracaoSchema, type CampoEvidencia, type ExtracaoDocumento } from "./leitura.calc.js";

const ev = (campo: CampoEvidencia, confianca: "alta" | "media" | "baixa" = "alta", trecho = "…") => ({ campo, confianca, trecho });

const nota = (extra: Partial<ExtracaoDocumento> = {}): ExtracaoDocumento => extracaoSchema.parse({
  tipoDocumento: "NOTA_LEILAO",
  leilao: { nome: "Leilão Elite Genética Vale do Cedro", data: "2026-11-28", lote: "12", leiloeiraNome: "Leilões Vale do Cedro Ltda", leiloeiraDocumento: "11.222.333/0001-44", vendedor: "Fazenda Vale do Cedro", numeroNota: "004812" },
  animal: { nome: "Aurora FIV do Cedro", registro: "VCED 1287", sexo: "F", nascimento: null },
  valores: { lanceParcela: 18000, parcelas: 30, comissaoPct: 8, total: 583200 },
  plano: [
    { quantidade: 2, diasAposLeilao: 0, mensal: false }, { quantidade: 2, diasAposLeilao: 30, mensal: false }, { quantidade: 2, diasAposLeilao: 60, mensal: false },
    { quantidade: 2, diasAposLeilao: 90, mensal: false }, { quantidade: 2, diasAposLeilao: 120, mensal: false }, { quantidade: 20, diasAposLeilao: 150, mensal: true },
  ],
  compradores: [
    { nome: "Fazenda Boa Vista", documento: "123.456.789-09", percentual: 50 },
    { nome: "João Batista Ferreira", documento: "111.222.333-96", percentual: 25 },
    { nome: "Agropecuária Serra Azul Ltda", documento: "22.333.444/0001-55", percentual: 25 },
  ],
  evidencias: [ev("leilao.nome"), ev("leilao.data"), ev("leilao.lote"), ev("animal.registro"), ev("valores.lanceParcela")],
  ...extra,
});

const ctx = {
  documentosNos: ["12345678909"],
  parceiros: [
    { id: "p-leil", nome: "Leilões Vale do Cedro", documento: "11222333000144", papeis: ["FORNECEDOR"] },
    { id: "p-joao", nome: "João Batista Ferreira", documento: "11122233396", papeis: ["SOCIO_CONDOMINIO"] },
    { id: "p-vend", nome: "Fazenda Vale do Cedro", documento: null, papeis: ["FORNECEDOR"] },
  ],
};

describe("extracaoSchema", () => {
  it("recusa saída fora do formato (data inválida, sexo desconhecido)", () => {
    expect(extracaoSchema.safeParse({ ...nota(), animal: { nome: "x", registro: null, sexo: "X", nascimento: null } }).success).toBe(false);
    expect(extracaoSchema.safeParse({ ...nota(), leilao: { ...nota().leilao, data: "28/11/2026" } }).success).toBe(false);
  });
});

describe("consolidarProposta", () => {
  it("nota completa: liga nós pelo CPF, sócio pelo documento, leiloeira pelo CNPJ e monta o plano em grupos", () => {
    const c = consolidarProposta([nota()], ctx);
    expect(c.leilao).toMatchObject({ nome: "Leilão Elite Genética Vale do Cedro", data: "2026-11-28", lote: "12", leiloeiraId: "p-leil", vendedorId: "p-vend" });
    expect(c.compradores.map((x) => [x.papel, x.parceiroId ?? null, x.percentual])).toEqual([["NOS", null, 50], ["SOCIO", "p-joao", 25], ["NOVO", null, 25]]);
    expect(c.plano?.[0]).toEqual({ quantidade: 2, vencimento: "2026-11-28", mensal: false });
    expect(c.plano?.at(-1)).toEqual({ quantidade: 20, vencimento: "2027-04-27", mensal: true });
    expect(c.origens["leilao.nome"]).toBe("lido");
    expect(c.origens["animal.nascimento"]).toBe("faltando");
    expect(c.chaveDedupe).toBe("leiloes vale do cedro|2026-11-28|12");
    expect(c.avisos).toEqual([]);
  });

  it("não vincula homônimos nem seleciona leiloeira sem papel de fornecedor", () => {
    const [leiloeira, socio, vendedor] = ctx.parceiros;
    const c = consolidarProposta([nota()], {
      ...ctx,
      parceiros: [
        { ...leiloeira, papeis: ["CLIENTE"] },
        { ...socio, documento: "98765432100" },
        vendedor, { ...vendedor, id: "outro" },
      ],
    });
    expect(c.leilao.leiloeiraId).toBeUndefined();
    expect(c.leilao.vendedorId).toBeUndefined();
    expect(c.compradores[1].papel).toBe("NOVO");
  });

  it("documentos que divergem marcam o campo para conferir e explicam", () => {
    const confirmacao = nota({ tipoDocumento: "CONFIRMACAO", valores: { lanceParcela: 19000, parcelas: 30, comissaoPct: 8, total: null } });
    const c = consolidarProposta([nota(), confirmacao], ctx);
    expect(c.origens["valores.lanceParcela"]).toBe("conferir");
    expect(c.avisos).toContain("Os documentos divergem em lance por parcela: R$ 18.000,00 × R$ 19.000,00");
  });

  it("leitura com confiança baixa vira 'conferir'", () => {
    const c = consolidarProposta([nota({ evidencias: [ev("animal.registro", "baixa", "RGD IMS 229O")] })], ctx);
    expect(c.origens["animal.registro"]).toBe("conferir");
  });

  it("nenhum arrematante bate com 'nós': avisa em vez de adivinhar", () => {
    const c = consolidarProposta([nota()], { ...ctx, documentosNos: ["99999999999"] });
    expect(c.origens.compradores).toBe("conferir");
    expect(c.avisos).toContain("Nenhum arrematante bate com os CPF/CNPJ cadastrados como nossos. Confira quem é \"nós\".");
  });

  it("sem arrematantes no documento, considera compra só nossa e avisa", () => {
    const c = consolidarProposta([nota({ compradores: [] })], ctx);
    expect(c.compradores).toEqual([]);
    expect(c.avisos).toContain("O documento não lista arrematantes; considerado compra só nossa.");
  });
});

describe("chaveDedupe", () => {
  it("normaliza acento, caixa e sufixos societários", () => {
    expect(chaveDedupe("LEILÕES VALE DO CEDRO LTDA.", "2026-11-28", " 12 ")).toBe("leiloes vale do cedro|2026-11-28|12");
    expect(chaveDedupe(null, "2026-11-28", "12")).toBeNull();
  });
});
