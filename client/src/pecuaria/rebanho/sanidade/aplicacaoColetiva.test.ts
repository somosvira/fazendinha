// @vitest-environment jsdom
import { expect, it } from "vitest";
import {
  editarAplicacoes, entradaAplicacao, errosAplicacao, invalidarCiencias, trocarProdutoComum, valoresEfetivos,
  type AjustesAplicacao, type CadastrosAplicacao, type ValoresAplicacao,
} from "./aplicacaoColetiva";

const comum: ValoresAplicacao = {
  data: "2026-09-03", hora: "12:00", origem: "BAIXA_ESTOQUE", tipoId: "tratamento",
  medicamento: "inicial", nome: "", dose: "3", unidade: "ML", via: "SC", servicoId: "", justificativa: "",
  responsavel: "3", externo: "", partidaId: "", partida: "", validade: "", ciencia: "", motivoVencida: "",
  estadoLeite: "INFORMADO", leite: "0", estadoCarne: "INFORMADO", carne: "12", motivoCarne: "",
};
const cad: CadastrosAplicacao = {
  produtos: new Map([
    ["inicial", { id: "inicial", nome: "Primeiro", unidade: "ML" }],
    ["outro", { id: "outro", nome: "Segundo", unidade: "G", rastrearPartidas: true }],
  ]),
  compras: new Map([["item", { id: "item", produtoId: "outro", produto: { nome: "Segundo" },
    unidade: "kg", disponivel: "5", operacao: { numero: 1, data: "2026-09-01" } }]]),
  lotes: { outro: [
    { id: "a", codigo: "A", validade: "2026-09-01", saldo: "5", origemRastreio: "COMPRA" },
    { id: "b", codigo: "B", validade: null, saldo: "4", origemRastreio: "COMPRA" },
  ] },
  tipos: [{ id: "tratamento", nome: "Tratamento", ativo: true }], servicos: [], pessoas: [{ id: 3, nome: "Ana" }],
};
function editar(campos: Record<string, string>, iniciais: AjustesAplicacao = {}) {
  return editarAplicacoes(iniciais, Object.entries(campos).map(([campo, valor]) => ({ campo, valor, id: "vaca" })), comum, cad);
}
const entrada = (v: ValoresAplicacao) => entradaAplicacao("vaca", 1, v, cad);
const erros = (v: ValoresAplicacao) => errosAplicacao(v, cad, "2026-09-05");

it("volta a herdar a dose e a unidade juntas sem apagar outra exceção da matriz", () => {
  const antes = editar({ dose: "2", via: "IM" });
  const depois = editar({ dose: "3" }, antes);
  expect(depois.vaca).toEqual({ via: "IM" });
  const grupo = { ...comum, dose: "0.003", unidade: "L" };
  for (const ajuste of [depois.vaca, undefined]) {
    const linha = valoresEfetivos(grupo, ajuste);
    expect(erros(linha)).toEqual({});
    expect(entrada(linha)).toMatchObject({ dose: "0.003", unidadeDose: "L" });
  }
  expect(entrada(valoresEfetivos(grupo, antes.vaca))).toMatchObject({ dose: "2", unidadeDose: "ML" });
});

it("preserva o par colado nas duas ordens mesmo se só a unidade ou a dose diferir do grupo", () => {
  for (const excecao of [editar({ dose: "3", unidade: "L" }), editar({ unidade: "L", dose: "3" })]) {
    expect(excecao.vaca).toEqual({ unidade: "L", dose: "3" });
    expect(editar({ dose: "3", unidade: "ML" }, excecao)).toEqual({});
    expect(editar({ unidade: "ML", dose: "3" }, excecao)).toEqual({});
  }
  const ajuste = editar({ dose: "2", unidade: "ML" });
  expect(ajuste.vaca).toEqual({ unidade: "ML", dose: "2" });
  expect(editar({ unidade: "L" }, ajuste).vaca.dose).toBe("");
});

it("restaura a herança das carências do grupo sem converter zero em prazo desconhecido", () => {
  const antes = editar({ leite: "72", carne: "0" });
  const depois = editar({ leite: "0", carne: "12" }, antes);
  expect(depois).toEqual({});
  expect(entrada(valoresEfetivos(comum, depois.vaca))).toMatchObject({ carenciaLeiteHoras: 0, carenciaCarneHoras: 12 });
  const grupo: ValoresAplicacao = { ...comum, estadoLeite: "NAO_INFORMADO", estadoCarne: "NAO_APLICAVEL", motivoCarne: "Conferido" };
  expect(entrada(valoresEfetivos(grupo, depois.vaca))).toMatchObject({
    estadoCarenciaLeite: "NAO_INFORMADO", carenciaLeiteHoras: null,
    estadoCarenciaCarne: "NAO_APLICAVEL", carenciaCarneHoras: null, justificativaCarenciaCarne: "Conferido",
  });
  const editarMotivo = (valor: string, ajustes: AjustesAplicacao) =>
    editarAplicacoes(ajustes, [{ id: "vaca", campo: "motivoCarne", valor }], grupo, cad);
  const outroMotivo = editarMotivo("Outro motivo", {});
  expect(entrada(valoresEfetivos(comum, outroMotivo.vaca))).toMatchObject({
    estadoCarenciaCarne: "NAO_APLICAVEL", justificativaCarenciaCarne: "Outro motivo",
  });
  expect(editarMotivo("Conferido", outroMotivo)).toEqual({});
});

it("preserva a unidade e o estado das carências ajustadas ao mudar os padrões do grupo", () => {
  const a = editar({ dose: "2,5", leite: "72", carne: "0" });
  const v = valoresEfetivos({ ...comum, unidade: "L", estadoLeite: "NAO_INFORMADO", estadoCarne: "NAO_APLICAVEL" }, a.vaca);
  expect(erros(v)).toEqual({});
  expect(entrada(v)).toMatchObject({ dose: "2.5", unidadeDose: "ML", estadoCarenciaLeite: "INFORMADO",
    carenciaLeiteHoras: 72, estadoCarenciaCarne: "INFORMADO", carenciaCarneHoras: 0 });
  expect(editar({ unidade: "L" }).vaca.dose).toBe("");
  expect(editar({ dose: "1", unidade: "L" }).vaca.dose).toBe("1");
});

it("a troca do padrão do grupo mantém o produto da exceção sem vincular um novo serviço", () => {
  const a = editar({ medicamento: "outro", dose: "2" });
  const b = trocarProdutoComum(a, true, "");
  const v = valoresEfetivos({ ...comum, origem: "INCLUSO_SERVICO", servicoId: "novo" }, b.vaca);
  expect(entrada(v)).toMatchObject({ origemInsumo: "BAIXA_ESTOQUE", produtoId: "outro", unidadeDose: "G", via: undefined,
    carenciaLeiteHoras: null, carenciaCarneHoras: null, operacaoServicoId: undefined });
  expect(editar({ medicamento: "inicial" }, a)).toEqual({});
  expect(() => editar({ medicamento: "outro", origem: "INCLUSO_SERVICO" })).toThrow(/primeiro a origem/);
});

it("exige ciência do lote certo e invalida a confirmação ao mudar o horário da aplicação", () => {
  const a = editar({ medicamento: "outro", dose: "1" });
  expect(erros(valoresEfetivos(comum, a.vaca))).toHaveProperty("partidaId");
  const b = editar({ partidaId: "a" }, a);
  expect(Object.keys(erros(valoresEfetivos(comum, b.vaca)))).toEqual(["ciencia", "motivoVencida"]);
  const c = editar({ ciencia: "vencida", motivoVencida: "Fato histórico" }, b);
  expect(entrada(valoresEfetivos(comum, c.vaca))).toMatchObject({ documentacaoExcepcional: true, partidaId: "a" });
  expect(invalidarCiencias(c, "hora").vaca.ciencia).toBeUndefined();
  const d = editar({ partidaId: "b" }, c);
  expect(erros(valoresEfetivos(comum, d.vaca))).toHaveProperty("ciencia");
  const e = editar({ ciencia: "desconhecida" }, d);
  const item = entrada(valoresEfetivos(comum, e.vaca));
  expect(item.cienciaValidadeDesconhecida).toBe(true);
  expect(item.documentacaoExcepcional).toBeUndefined();
  expect(item.motivoDocumentacaoExcepcional).toBeUndefined();
});

it("recalcula a origem, a unidade da compra e o responsável sem levar vínculos antigos", () => {
  const a = editar({ origem: "COMPRA_CONSUMO_DIRETO" });
  const b = editar({ medicamento: "item", dose: "0,5", responsavel: "externo", externo: "Bianca" }, a);
  const v = valoresEfetivos(comum, b.vaca);
  expect(erros(v)).toEqual({});
  const item = entrada(v);
  expect(item).toMatchObject({ produtoId: "outro", itemCompraDiretaId: "item", origemInsumo: "COMPRA_CONSUMO_DIRETO",
    dose: "0.5", unidadeDose: "KG", responsavel: "Bianca" });
  expect(item.responsavelUsuarioId).toBeUndefined();
  expect(item.partidaId).toBeUndefined();
  expect(entrada(comum).responsavelUsuarioId).toBe(3);
});

it("aceita preenchimento exclusivo na linha, exige justificativa para carne e preserva o zero no leite", () => {
  const a = editar({ origem: "SEM_ORIGEM_JUSTIFICADA" });
  const b = editar({ nome: "Identificado", dose: "1", estadoCarne: "NAO_APLICAVEL", estadoLeite: "INFORMADO", leite: "0" }, a);
  expect(Object.keys(erros(valoresEfetivos(comum, b.vaca)))).toEqual(["justificativa", "motivoCarne"]);
  const c = editar({ justificativa: "Sem registro anterior", motivoCarne: "Justificativa registrada" }, b);
  const v = valoresEfetivos(comum, c.vaca);
  expect(erros(v)).toEqual({});
  expect(entrada(v)).toMatchObject({ produtoId: undefined, nomeProdutoAplicado: "Identificado",
    carenciaLeiteHoras: 0, carenciaCarneHoras: null, justificativaCarenciaCarne: "Justificativa registrada" });
});
