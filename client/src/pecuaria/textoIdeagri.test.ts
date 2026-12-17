import { expect, it } from "vitest";
import { textoIdeagri } from "./textoIdeagri";

const exame = { CDREPRODUCAO: "4100", CDANIMAL: "657", DIAGNOSTICO: "P", DTPARTOPROVAVEL: "2027-03-16" };

it.each([
  [exame, "Previsão de parto em 16/03/2027"],
  [{ origem: "IDEAGRI", arquivoSha256: "hash", registro: { ...exame, OBSERVACAO: "Gêmeos" } }, "Previsão de parto em 16/03/2027 · Gêmeos"],
  [{ CDREPRODUCAO: "1", DTPARTOPROVAVEL: "2026-02-31", OBSERVACAO: "Retorno" }, "Retorno"],
  [{ CDEXAMEANIMAL: "8", VALOR: "Negativo" }, "Valor registrado: Negativo"],
  [{ origem: "IDEAGRI", registro: { CDMEDIDA: "4", CDLACTACAO: null, CDREPRODUCAO: null, VALOR: "3.5" } }, "Valor registrado: 3,5"],
  [{ origem: "IDEAGRI", registro: { CDMEDIDA: "4", VALOR: 0 } }, "Valor registrado: 0"],
  [{ bancoOrigem: "IDEAGRI:FAZENDA:77", evidencia: "FDB SHA256" }, "Registro importado do IDEAGRI"],
  [{ origem: "IDEAGRI", criasSemReferencia: false, original: { NUMCRIA: "2", OBSERVACAO: "Sem auxílio" } }, "2 crias informadas · Sem auxílio"],
  [{ criaNaoIdentificada: true, original: { NUMCRIA: "1" } }, "1 cria informada · Sem identificação das crias na origem"],
  [{ CDLACTACAO: "1", CDMOTIVOSECAGEM: "7" }, "Encerramento importado do IDEAGRI sem motivo descrito"],
  [{ origem: "IDEAGRI", registro: { CDLACTACAO: "2", OBSFIM: "Secagem programada" } }, "Secagem programada"],
  [{ payload: { snapshotOrigem: { registro: { CDMAMITE: "1", OBSERVACAO: "Reavaliar" }, tratamentoBase: { NOME: "1" } } }, tratamentoHistoricoSemConsumo: true }, "Tratamento histórico sem baixa de estoque · Reavaliar"],
  [["IDEAGRI:FAZENDA:77", "PESO:11"], "IDEAGRI · Fazenda 77 · Pesagem nº 11"],
  [["IDEAGRI:FAZENDA:77", "LEITE:22"], "IDEAGRI · Fazenda 77 · Controle de leite nº 22"],
  [["IDEAGRI:FAZENDA:77", "ANIMAL:BAIXA:33"], "IDEAGRI · Fazenda 77 · Baixa nº 33"],
] as const)("resume o registro %j sem expor códigos técnicos", (dado, esperado) => {
  expect(textoIdeagri(JSON.stringify(dado))).toBe(esperado);
});

it("preserva texto livre, dados de outras fontes e ausência de valor", () => {
  for (const valor of ["  Nota manual  ", "Reavaliar {amanhã}", '{"outra":"origem"}', "[1,2]", "", null, undefined])
    expect(textoIdeagri(valor)).toBe(valor);
});

it("trata evidência incompleta e duplamente serializada", () => {
  expect(textoIdeagri('  {"APLICPROSTAGLANDINA":"0","CDANIMAL":')).toBe("Registro importado do IDEAGRI");
  expect(textoIdeagri(JSON.stringify(JSON.stringify(exame)))).toBe("Previsão de parto em 16/03/2027");
});

it("substitui referências internas e conserva as ressalvas úteis", () => {
  expect(textoIdeagri("IDEAGRI fazenda 77, PRODUTO 123; FDB SHA256 abcd.")).toBe("IDEAGRI · Fazenda 77 · Produto nº 123");
  expect(textoIdeagri("IDEAGRI:FAZENDA:77:GESTACAO:DIAGNOSTICO:123")).toBe("IDEAGRI · Fazenda 77 · Diagnóstico nº 123");
  expect(textoIdeagri("Marco inicial de acompanhamento regularizado a partir de ANIMAL.DTAPTIDAO=2026-01-01 do IDEAGRI (CDANIMAL=99).")).toContain("sem confirmação clínica");
  expect(textoIdeagri("IDEAGRI: Normal. Quantidade de crias informada: 1. 1 cria(s) vinculada(s) pela referência explícita ANIMAL.CDREPRODUCAO; ordem de nascimento não informada.")).toBe("Normal · 1 cria informada. 1 cria vinculada. Ordem de nascimento não informada.");
});
