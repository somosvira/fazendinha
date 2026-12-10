import { describe, expect, it } from "vitest";
import { uid } from "../../lib/uid.fixture.js";
import { conferirAlocacoes, mesFolha } from "./folha.regras.js";
import { pagarFolhaSchema } from "./folha.schemas.js";
import { valoresCompromisso, dinheiro } from "./regras.js";

describe("composição do pagamento de folha", () => {
  const id = uid(1);
  const input = (linhas: { itemId: string; valor: string }[]) => pagarFolhaSchema.parse({
    chave: uid(3), itens: [{ itemId: id, valor: "0.30", saldoEsperado: "1.00" }],
    debitos: linhas.map(item => ({ data: "2026-11-01", alocacoes: [item] })),
  });

  it("soma exatamente as parcelas confirmadas em dois débitos", () => {
    const plano = conferirAlocacoes(input([{ itemId: id, valor: "0.10" }, { itemId: id, valor: "0.20" }]));
    expect(plano.total.toFixed(2)).toBe("0.30");
    expect(plano.debitos.map(d => d.total.toFixed(2))).toEqual(["0.10", "0.20"]);
  });

  it("rejeita alocações fora da seleção e valores que não fecham", () => {
    expect(() => conferirAlocacoes(input([{ itemId: uid(2), valor: "0.30" }]))).toThrow("fora da seleção");
    expect(() => conferirAlocacoes(input([{ itemId: id, valor: "0.31" }]))).toThrow("fechar cada valor");
  });

  it("mantém valor já pago ao desfazer somente a conciliação", () => {
    const confirmado = { status: "CONFIRMADA" };
    const resultado = valoresCompromisso({ status: "PARCIAL", valorOriginal: dinheiro(1000), liquidacoes: [
      { valor: dinheiro(400), transacao: confirmado },
      { valor: dinheiro(600), transacao: confirmado, revogadoEm: new Date("2026-11-02") },
    ] });
    expect(resultado.valorLiquidado.toFixed(2)).toBe("400.00");
    expect(resultado.saldoExigivel.toFixed(2)).toBe("600.00");
  });

  it("consulta a competência até o início do mês seguinte, em UTC", () => {
    expect(mesFolha("2026-12")).toEqual({ inicio: new Date("2026-12-01"), fim: new Date("2027-01-01") });
  });
});
