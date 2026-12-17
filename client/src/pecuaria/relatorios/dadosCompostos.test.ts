import { expect, it } from "vitest";
import { descreverColunasCompostas } from "./dadosCompostos";

it("mantém os vínculos e evidências do relatório com rótulos legíveis", () => {
  const linha = { vinculos: '[{"estado":"SUBSTITUIDO","exameId":"x"}]', causaClinica: '{"estado":"SUSPEITA","evidencias":["Exame 1"]}' };
  expect(descreverColunasCompostas(linha)).toEqual({
    vinculos: "Situação: Substituído · Exame: x",
    causaClinica: "Situação: Suspeita · Evidências: Exame 1",
  });
  expect(linha.vinculos).toContain("exameId");
});
