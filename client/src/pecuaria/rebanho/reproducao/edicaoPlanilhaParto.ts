import { interpretarDataDigitada } from "../../../components/DatePicker";
import { getHojeISO } from "../../../lib/hoje";
import { escoreNumericoValido, type DadosParto } from "./PartoCampos";
import { ajustarCrias, criaComDados, type CriaLinha } from "./criasPartoManejo";
import type { DecisaoSecagem, Rascunho } from "./rascunhoPartoManejo";

import type { Edicao } from "../manejo/celulasPlanilha";
export type { Edicao };

export function pesoInvalido(texto?: string) {
  if (!texto?.trim()) return false;
  const n = Number(texto.replace(",", "."));
  return !escoreNumericoValido(texto) || n <= 0 || n > 99999;
}

export function trocarDesfecho(r: Rascunho, indice: number, valor: string): Partial<Rascunho> {
  const aborto = r.dados.desfecho === "ABORTO";
  const abortou = valor === "ABORTO";
  const trocaTipo = aborto !== abortou;
  const crias = r.crias.map((c, i): CriaLinha => i !== indice ? c : {
    ...c, pendente: !valor || abortou, sexo: valor.startsWith("M_") ? "M" : "F", viva: !valor.includes("NATIMORT"),
  });
  if (indice > 0) return { crias };
  return {
    crias,
    dados: { ...r.dados, desfecho: abortou ? "ABORTO" : "NASCIMENTO", desfechoEscolhido: !!valor,
      observacao: trocaTipo ? (abortou ? r.explicacaoAborto : r.observacaoNascimento) ?? "" : r.dados.observacao },
    ...(trocaTipo ? { lactacao: undefined, secagem: undefined,
      ...(abortou ? { observacaoNascimento: r.dados.observacao } : { explicacaoAborto: r.dados.observacao }) } : {}),
  };
}

export function alterarDados(r: Rascunho, campos: Partial<DadosParto>): Partial<Rascunho> {
  const dados = { ...r.dados, ...campos };
  const rever = dados.retencaoAcao !== r.dados.retencaoAcao || dados.doencaId !== r.dados.doencaId || dados.retencaoData !== r.dados.retencaoData;
  return { dados, ...(rever ? { previa: undefined, cienciaImpacto: false, motivoImpacto: undefined } : {}) };
}

export function definirPeso(pesoKg: string): Partial<DadosParto> {
  return { pesoKg, pesoAcao: pesoKg.trim() ? "REGISTRAR" : "", pesagemId: "", pesagemRotulo: undefined, ...(!pesoKg.trim() && { pesoData: "" }) };
}
export function definirRetencao(retencaoPlacenta: string): Partial<DadosParto> {
  return { retencaoPlacenta, ...(retencaoPlacenta !== "SIM" && {
    grauRetencaoPlacenta: "", retencaoAcao: "", doencaId: "", ocorrenciaId: "", retencaoData: "", doencaRotulo: undefined, ocorrenciaRotulo: undefined,
  }) };
}
export function definirOcorrencia(retencaoAcao: string): Partial<DadosParto> {
  return { retencaoAcao, doencaId: "", ocorrenciaId: "", retencaoData: "", doencaRotulo: undefined, ocorrenciaRotulo: undefined };
}

function dataValida(texto: string, minimo?: string, maximo = getHojeISO()) {
  const data = interpretarDataDigitada(texto);
  if (!data || minimo && data < minimo || data > maximo) throw new Error("Confira a data e o período permitido.");
  return data;
}

// Somente valores da célula são transferidos. Identidades e vínculos individuais ficam na matriz de origem.
function editar(r: Rascunho, { cria: indice, campo, valor, rotuloOpcao }: Edicao, comum: string): Partial<Rascunho> {
  const c = r.crias[indice];
  const d = r.dados;
  const data = r.data ?? comum;
  const aborto = d.desfecho === "ABORTO";
  const cria = (patch: Partial<CriaLinha>) => ({ crias: r.crias.map((atual, i) => i === indice ? { ...atual, ...patch } : atual) });
  if (r.enviado || r.salvo || !c) throw new Error("Linha indisponível para edição.");
  if (campo.startsWith("secagem") && r.dataContexto !== data) {
    throw new Error("Cole primeiro a data do parto e confira a lactação antes de informar a secagem.");
  }
  if ((campo === "pesoTexto" || campo === "pesoKg") && pesoInvalido(valor)) throw new Error("Peso inválido.");
  if (campo === "secagemHora" || campo === "hora") {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(valor)) throw new Error("Use o formato hh:mm.");
  }
  switch (campo) {
    case "quantidadeCrias": {
      if (aborto || indice !== 0) break;
      const crias = ajustarCrias(r.crias, Number(valor));
      if (r.crias.slice(crias.length).some(criaComDados)) {
        throw new Error("Use o seletor Crias para confirmar a remoção dos dados preenchidos.");
      }
      return { crias };
    }
    case "desfecho":
      if (c.animalExistenteId || valor === "ABORTO" && r.crias.length > 1) break;
      return trocarDesfecho(r, indice, valor);
    case "brinco": case "nome": case "pesoTexto":
      if (aborto || c.animalExistenteId && campo !== "pesoTexto") break;
      return cria({ [campo]: valor });
    case "aptidao":
      if (!c.viva || aborto || c.animalExistenteId) break;
      return cria({ aptidao: valor as CriaLinha["aptidao"] });
    case "loteId":
      if (!c.viva || aborto || c.animalExistenteId) break;
      return cria({ destinoManual: true, loteId: valor === "sem-lote" ? undefined : valor });
    case "explicacao":
      if (!aborto) break;
      return alterarDados(r, { observacao: valor });
    case "lactacao":
      if (!aborto) break;
      if (r.lactacao === (valor === "SIM")) return {};
      return { lactacao: valor === "SIM", secagem: undefined };
    case "data": {
      const nova = dataValida(valor);
      return { data: nova === comum ? undefined : nova };
    }
    case "secagem": return { secagem: valor as DecisaoSecagem };
    case "secagemData": return { secagemData: dataValida(valor, r.contexto?.lactacaoAnterior?.inicio.slice(0, 10), data), secagemSitio: undefined };
    case "secagemHora": case "secagemMotivo": return { [campo]: valor };
    case "secagemSitio": return { secagemSitio: Number(valor) };
    case "hora": return alterarDados(r, { hora: valor });
    case "horarioEstimado":
      if (!d.hora) break;
      return alterarDados(r, { horarioEstimado: valor === "SIM" });
    case "observacao":
      if (aborto) break;
      return alterarDados(r, { observacao: valor });
    case "assistenciaDescricao": case "induzido": case "dificuldade": return alterarDados(r, { [campo]: valor });
    case "escoreValor":
      if (!escoreNumericoValido(valor)) throw new Error("Informe um escore numérico.");
      return alterarDados(r, { escoreValor: valor, escoreAtivo: true });
    case "pesoKg": return alterarDados(r, definirPeso(valor));
    case "pesoData":
      if (d.pesoAcao !== "REGISTRAR") break;
      return alterarDados(r, { pesoData: dataValida(valor, data) });
    case "retencaoPlacenta": return alterarDados(r, definirRetencao(valor));
    case "grauRetencaoPlacenta":
      if (d.retencaoPlacenta !== "SIM" || !/^[123]$/.test(valor)) break;
      return alterarDados(r, { grauRetencaoPlacenta: valor });
    case "retencaoAcao":
      if (d.retencaoPlacenta !== "SIM") break;
      return d.retencaoAcao === valor ? {} : alterarDados(r, definirOcorrencia(valor));
    case "doencaId":
      if (d.retencaoAcao !== "CRIAR") break;
      return alterarDados(r, { doencaId: valor, doencaRotulo: rotuloOpcao });
    case "retencaoData":
      if (d.retencaoAcao !== "CRIAR") break;
      return alterarDados(r, { retencaoData: dataValida(valor, data) });
  }
  throw new Error("O valor não se aplica a esta célula. Confira as colunas relacionadas.");
}

export type Rascunhos = Record<string, Rascunho>;

// Monta a transação fora do estado do React. Em caso de erro, nenhuma linha é alterada.
export function prepararEdicoes(antes: Rascunhos, edicoes: Edicao[], data: string) {
  const alterados: Rascunhos = {};
  for (const edicao of edicoes) {
    const r = alterados[edicao.id] ?? antes[edicao.id];
    try {
      alterados[edicao.id] = { ...r, ...editar(r, edicao, data), erro: undefined };
    } catch (erro) {
      throw new Error(edicao.referencia + " · " + (erro instanceof Error ? erro.message : "Valor inválido."));
    }
  }
  return alterados;
}
