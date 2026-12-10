import { origemTentativaVazia, validarMaterialTentativa } from "../reproducao/origem-tentativa";
import { RESPONSAVEL_VAZIO, comoResponsavel, responsavelParaPayload } from "../components/CampoResponsavel";
import { dataHoraISO } from "../reproducao/CampoDataIatf";
import type { TarefaOperacional } from "./api";
import type { DadosClinicos, ItemClinico, EntradaClinica } from "./clinica-api";
export function dadosClinicosIniciais(tarefa: TarefaOperacional): DadosClinicos {
  const p = tarefa.tarefaOrigem.planejadoSnapshot?.etapa;
  const tipoTentativa = p?.tentativaTipo ?? p?.planoTentativa?.tipo ?? "IA";
  return { ...origemTentativaVazia, momento: "", responsavel: RESPONSAVEL_VAZIO, tipoExameId: p?.planoExame?.tipoExameId ?? p?.planoAvaliacao?.tipoExameId ?? tarefa.tarefaOrigem.parametros?.tipoExameId ?? "",
    informarResultado: false, resultado: "", resultados: [], valorResultado: "", observacao: "", motivoDesvio: "", tipoTentativa, origem: tipoTentativa === "COBERTURA" ? "DOCUMENTADA" : "ESTOQUE", materialId: p?.planoTentativa?.materialId ?? "", operacaoServicoId: "", quantidade: p?.planoTentativa?.quantidade ? String(p.planoTentativa.quantidade) : "", touroId: "", touroExternoId: "", tentativaId: "", gestacaoId: "", sexoFetal: "", finalidade: p?.planoAvaliacao?.tipo ?? "DIAGNOSTICO", motivoVinculoDesconhecido: "", retornoEm: "", previsaoParto: "", cienciaSanitaria: false, cienciaRecalendarioLegado: false, reprodutorExterno: true };
}
export function montarItemClinico(tarefa: TarefaOperacional, d: DadosClinicos): ItemClinico {
  const tipo = tarefa.tarefaOrigem.tipo;
  if (tipo !== "EXAME" && tipo !== "TENTATIVA" && tipo !== "AVALIACAO") throw new Error("Esta ação não possui formulário clínico compatível.");
  const item: ItemClinico = { tipo, tarefaId: tarefa.id, animalId: tarefa.animal.id, propriedadeId: tarefa.propriedadeId, data: d.momento.slice(0, 10), realizadaEm: dataHoraISO(d.momento),
    ...responsavelParaPayload(comoResponsavel(d.responsavel)), ...(d.motivoDesvio.trim() ? { desvio: { motivo: d.motivoDesvio.trim() } } : {}),
    cienciaRecalendarioLegado: d.cienciaRecalendarioLegado };
  if (tipo === "EXAME") {
    if (!d.tipoExameId || !d.formato?.formatoExameHash) throw new Error(`Selecione o tipo e confira o formato do exame de ${tarefa.animal.brinco}.`);
    Object.assign(item, { tipoExameId: d.tipoExameId, formatoExameHash: d.formato.formatoExameHash, ...(d.observacao.trim() ? { observacao: d.observacao.trim() } : {}), ...(d.operacaoServicoId ? { operacaoServicoId: d.operacaoServicoId } : {}) });
    if (d.informarResultado) {
      if (d.formato.tipoResultado === "MULTIPLO") { if (!d.resultados.length) throw new Error(`Informe o resultado de ${tarefa.animal.brinco} ou registre somente a coleta.`); item.resultados = d.resultados; }
      else {
        if (!d.valorResultado.trim()) throw new Error(`Informe o resultado de ${tarefa.animal.brinco} ou registre somente a coleta.`);
        if (d.formato.tipoResultado === "NUMERO") { const v = Number(d.valorResultado.replace(",", ".")); if (!Number.isFinite(v)) throw new Error("Informe um resultado numérico válido."); item.resultadoNumero = v; }
        else item[d.formato.tipoResultado === "OPCAO" ? "resultadoOpcao" : "resultadoTexto"] = d.valorResultado;
      }
    }
  } else if (tipo === "TENTATIVA") {
    const erroMaterial = validarMaterialTentativa(d.tipoTentativa, d.origem, d);
    if (erroMaterial) throw new Error(`${tarefa.animal.brinco} · ${erroMaterial}`);
    if (d.tipoTentativa === "COBERTURA" && !d.touroId && !d.touroExternoId) throw new Error(`Selecione o touro da cobertura de ${tarefa.animal.brinco}.`);
    if (d.origem === "SERVICO" && !d.operacaoServicoId) throw new Error(`Selecione o serviço que forneceu o material de ${tarefa.animal.brinco}.`);
    const usaEstoque = d.tipoTentativa !== "COBERTURA" && d.origem === "ESTOQUE";
    Object.assign(item, {
      tipoTentativa: d.tipoTentativa, origem: d.origem, cienciaSanitaria: d.cienciaSanitaria,
      ...(d.tipoTentativa === "TE" && d.idadeEmbriaoDias ? { idadeEmbriaoDias: Number(d.idadeEmbriaoDias) } : {}),
      ...(d.revisaoSanitaria ? { revisaoSanitaria: d.revisaoSanitaria } : {}),
      ...(d.tipoTentativa !== "COBERTURA" && d.materialId ? { materialId: d.materialId } : {}),
      ...(d.tipoTentativa === "COBERTURA" ? { touroId: d.touroId || undefined, touroExternoId: d.touroExternoId || undefined } : {}),
      ...(usaEstoque ? {
        produtoId: d.produtoId, quantidade: d.quantidade || "1", partidaId: d.partidaId || undefined,
        motivoQuantidadeExcepcional: d.motivoQuantidadeExcepcional.trim() || undefined,
        cienciaValidadeDesconhecida: d.cienciaValidadeDesconhecida,
        documentacaoExcepcional: d.documentacaoExcepcional,
        motivoDocumentacaoExcepcional: d.motivoDocumentacaoExcepcional.trim() || undefined,
      } : {}),
      ...(d.operacaoServicoId ? { operacaoServicoId: d.operacaoServicoId } : {}),
      ...(d.origem === "DOCUMENTADA" ? { justificativaSemOrigem: d.justificativaSemOrigem.trim() } : {}),
      ...(d.observacao.trim() ? { observacao: d.observacao.trim() } : {}),
    });
  } else if (tipo === "AVALIACAO") {
    if (!d.resultado || d.resultado === "NAO_AVALIADO" && !(d.realizadoSemDG && d.avaliacaoContextual?.itens.some(i=>i.estado!=="NAO_AVALIADO"))) throw new Error(`Informe o resultado da avaliação de ${tarefa.animal.brinco}. Não atendimento exige justificativa própria na tarefa.`);
    if (!d.tipoExameId || !d.formato?.formatoExameHash) throw new Error(`Selecione o tipo e confira o formato da avaliação de ${tarefa.animal.brinco}.`);
    if (d.resultado !== "NAO_AVALIADO" && ["SEXAGEM", "RECONFIRMACAO"].includes(d.finalidade) && !d.gestacaoId) throw new Error(`Vincule a gestação conhecida de ${tarefa.animal.brinco}.`);
    if (d.resultado === "SEXAGEM" && !d.sexoFetal) throw new Error(`Informe o sexo fetal observado de ${tarefa.animal.brinco}.`);
    Object.assign(item, { ...(d.avaliacaoContextual?{avaliacaoContextual:d.avaliacaoContextual,vinculosConclusao:d.vinculosConclusao,realizadoSemDG:d.realizadoSemDG}:{}), resultadoAptidao: d.resultadoAptidao, retornoAptidaoEm: d.retornoAptidaoEm, resultado: d.resultado, ...(d.resultado === "NEGATIVO" && d.decisaoIatf ? { decisaoIatf: d.decisaoIatf } : {}), finalidade: d.finalidade, tipoExameId: d.tipoExameId, formatoExameHash: d.formato.formatoExameHash, cienciaSanitaria: d.cienciaSanitaria,
      ...(d.resultados.length ? { resultados: d.resultados } : {}), ...(d.tentativaId ? { tentativaId: d.tentativaId } : {}), ...(d.gestacaoId ? { gestacaoId: d.gestacaoId } : {}), ...(d.resultado !== "NEGATIVO" && d.sexoFetal ? { sexoFetal: d.sexoFetal } : {}),
      ...(d.motivoVinculoDesconhecido.trim() ? { motivoVinculoDesconhecido: d.motivoVinculoDesconhecido.trim() } : {}), ...(d.retornoEm ? { retornoEm: d.retornoEm } : {}), ...(d.previsaoParto ? { previsaoParto: d.previsaoParto } : {}), ...(d.observacao.trim() ? { observacao: d.observacao.trim() } : {}),
      ...(d.demandaAcompanhamentoId ? { demandaAcompanhamentoId: d.demandaAcompanhamentoId, reavaliacao: true } : {}) });
  } else throw new Error("Esta ação não possui formulário clínico compatível.");
  return item;
}

/** A entrada confirmada contém todas as páginas; o recibo é paginado. */
export function animaisIndicadosParaIatf(entrada: EntradaClinica | null): string[] {
  return entrada?.itens.filter(i => i.tipo === "AVALIACAO" && i.resultado === "NEGATIVO" && i.decisaoIatf === "INDICAR").map(i => i.animalId) ?? [];
}
