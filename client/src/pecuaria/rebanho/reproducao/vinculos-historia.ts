import type { DemandaAcompanhamento } from "./acompanhamento-api";
import { chaveFato, diaFato, examesCriadoresPorGestacao, tituloMarco } from "./ciclo-reprodutivo";
import type { FatoHistorico } from "./fatos-historico";

export function fatoDaDemanda(demanda: DemandaAcompanhamento, animalId: string, sitio: number): FatoHistorico {
  const nome = demanda.finalidade === "DIAGNOSTICO" ? "Diagnóstico de gestação"
    : demanda.finalidade === "RECONFIRMACAO" ? `Reconfirmação ${demanda.ocorrencia}` : "Sexagem";
  return {
    id: demanda.id, chaveHistorico: `retorno:${demanda.id}`, animalId: demanda.animalId ?? animalId,
    propriedadeId: sitio,
    grupo: "Acompanhamento", data: demanda.previstaPara ?? "", previsto: demanda.estado === "PENDENTE",
    registro: nome, tentativaId: demanda.tentativaId, gestacaoId: demanda.gestacaoId, demanda,
  };
}

export function tituloDetalheHistoria(fato: FatoHistorico) {
  if (fato.grupo === "Tentativa" && fato.numeroTentativa) {
    const procedimento = fato.tipo === "IA" ? "inseminação" : fato.tipo === "TE" ? "transferência de embrião"
      : fato.tipo === "COBERTURA" ? "cobertura" : "tentativa";
    return `${fato.numeroTentativa}ª ${procedimento}`;
  }
  return tituloMarco(fato);
}

type Vinculo = { alvo: FatoHistorico; motivo: string };
const somenteUm = <T>(candidatos: T[]) => candidatos.length === 1 ? candidatos[0] : undefined;
const valida = (f: FatoHistorico) => f.status === "VALIDO";
const exameId = (f: FatoHistorico) => f.grupo === "Avaliação" ? f.exame?.id : undefined;
const exameResolucao = (d: DemandaAcompanhamento) => d.estado === "RESOLVIDA"
  ? d.exameResolucaoId ?? d.resolucaoSnapshot?.exameId : undefined;
const exameOrigem = (d: DemandaAcompanhamento) => !d.pendencias?.includes("EXAME_ORIGEM_INVALIDO")
  ? d.exameOrigemId : undefined;
const pertence = (f: FatoHistorico, animalId: string, sitio?: number | null) =>
  f.animalId === animalId && (sitio == null || f.propriedadeId == null || sitio === f.propriedadeId);

/** A chave inclui a ocorrência, pois uma gestação ou participação pode gerar vários marcos. */
export function indexarHistoria(fatos: FatoHistorico[], animalId: string, sitio?: number | null) {
  return new Map(fatos.filter(f => pertence(f, animalId, sitio)).map(f => [chaveFato(f), f]));
}

export function vinculosHistoria(fato: FatoHistorico, indice: Map<string, FatoHistorico>): Vinculo[] {
  const registros = [...indice.values()];
  const vinculos = new Map<string, Vinculo>();
  const adicionar = (alvo: FatoHistorico | undefined, motivo: string) => {
    if (!alvo) return;
    const chave = chaveFato(alvo);
    if (chave !== chaveFato(fato) && !vinculos.has(chave)) vinculos.set(chave, { alvo, motivo });
  };
  if (fato.reversao) {
    adicionar(indice.get(`Avaliação:${fato.reversao.avaliacaoId}`), "Diagnóstico anulado");
    if (fato.reversao.novaAvaliacaoId)
      adicionar(indice.get(`Avaliação:${fato.reversao.novaAvaliacaoId}`), "Avaliação após a correção");
    return [...vinculos.values()];
  }
  const avaliacoes = registros.filter(f => f.grupo === "Avaliação" && valida(f));
  const partos = registros.filter(f => f.grupo === "Parto" && !f.declarado && valida(f));
  const gestacoes = registros.filter(f => f.grupo === "Gestação" && valida(f));
  const confirmacoes = gestacoes.filter(f => f.tipo === "GESTANTE");
  const etapas = registros.filter(f => f.grupo === "Protocolo" && f.etapa);
  const demandas = registros.filter(f => f.demanda);
  const gestacaoId = fato.grupo === "Gestação" ? fato.id : fato.gestacaoId;
  const confirmacao = confirmacoes.find(g => g.id === gestacaoId);
  const encerramento = gestacoes.find(g => g.id === gestacaoId && g.tipo !== "GESTANTE");
  const criadora = examesCriadoresPorGestacao(registros).get(gestacaoId ?? "");
  const tentativaId = fato.tentativaConfirmadaId ?? fato.tentativaId ?? confirmacao?.tentativaId;
  const tentativa = tentativaId ? indice.get(`Tentativa:${tentativaId}`) : undefined;
  if (tentativa && valida(tentativa) && !fato.declarado) {
    adicionar(tentativa, fato.grupo === "Parto" && fato.tentativaConfirmadaId ? "Tentativa confirmada"
      : fato.grupo === "Acompanhamento" ? "Tentativa de origem" : "Tentativa vinculada");
  }

  switch (fato.grupo) {
    case "Tentativa":
      for (const g of confirmacoes.filter(g => g.tentativaId === fato.id)) adicionar(g, "Gestação vinculada");
      for (const avaliacao of avaliacoes.filter(a => a.tentativaId === fato.id)) adicionar(avaliacao, "Avaliação da tentativa");
      for (const parto of partos.filter(p => p.tentativaConfirmadaId === fato.id)) adicionar(parto, "Parto vinculado à tentativa");
      break;
    case "Avaliação":
      adicionar(confirmacao, criadora === fato ? "Confirmada por este exame" : "Gestação vinculada");
      break;
    case "Gestação":
      adicionar(criadora, "Exame que confirmou a gestação");
      adicionar(confirmacao, "Confirmação da gestação");
      adicionar(encerramento, "Encerramento da gestação");
      if (encerramento?.tipo === "PARTO") {
        adicionar(somenteUm(partos.filter(p => p.gestacaoId === fato.id && diaFato(p.data) === diaFato(encerramento.data))), "Parto que encerrou a gestação");
      }
      break;
    case "Parto":
      if (fato.declarado) break;
      adicionar(confirmacao, "Gestação vinculada");
      if (valida(fato) && (!tentativaId || !criadora?.tentativaId || tentativaId === criadora.tentativaId)) {
        adicionar(criadora, "Diagnóstico que confirmou a gestação");
      }
      if (valida(fato) && encerramento?.tipo === "PARTO" && diaFato(fato.data) === diaFato(encerramento.data)) {
        adicionar(encerramento, "Encerramento pelo parto");
      }
      break;
    case "Acompanhamento": {
      adicionar(confirmacao, "Gestação de origem");
      const d = fato.demanda;
      if (!d) break;
      const resolucao = exameResolucao(d);
      const origem = exameOrigem(d);
      if (resolucao) adicionar(somenteUm(avaliacoes.filter(a => exameId(a) === resolucao)), "Exame que resolveu o retorno");
      if (origem) adicionar(somenteUm(avaliacoes.filter(a => exameId(a) === origem)), "Exame de origem");
      if (d.tarefaId) {
        const marcos = etapas.filter(e => e.etapa?.tarefaId === d.tarefaId);
        adicionar(somenteUm(marcos.filter(e => e.previsto === true)) ?? somenteUm(marcos.filter(e => !e.previsto)), "Etapa do acompanhamento");
      }
      break;
    }
  }

  for (const alvo of demandas) {
    const d = alvo.demanda!;
    if (fato.grupo === "Tentativa" && d.tentativaId === fato.id
      || fato.grupo === "Gestação" && fato.tipo === "GESTANTE" && d.gestacaoId === fato.id) {
      adicionar(alvo, alvo.previsto && alvo.data ? "Retorno agendado" : "Acompanhamento vinculado");
    }
    const exame = exameId(fato);
    if (exame && exame === exameResolucao(d)) adicionar(alvo, "Retorno resolvido por este exame");
    if (exame && exame === exameOrigem(d)) adicionar(alvo, "Acompanhamento originado neste exame");
    if (fato.grupo === "Protocolo" && fato.etapa?.tarefaId && fato.etapa.tarefaId === d.tarefaId) {
      adicionar(alvo, alvo.previsto && alvo.data ? "Retorno agendado" : "Acompanhamento da etapa");
    }
  }

  // Um parto pertence à tentativa confirmada, mesmo que já exista outro protocolo ativo.
  const origem = tentativa && valida(tentativa) && !fato.declarado && valida(fato) ? tentativa : undefined;
  const participacaoOrigem = origem?.vinculoProtocolo?.participacaoId ?? origem?.participacao?.id;
  const participacaoId = fato.vinculoProtocolo?.participacaoId ?? fato.participacao?.id
    ?? (["Parto", "Avaliação", "Gestação"].includes(fato.grupo) ? participacaoOrigem : undefined);
  const tarefaId = fato.vinculoProtocolo?.tarefaId ?? fato.etapa?.tarefaId;
  const marcosDoProtocolo = participacaoId
    ? registros.filter(f => f.grupo === "Protocolo" && f.participacao?.id === participacaoId) : [];
  if (fato.grupo === "Tentativa" || fato.grupo === "Avaliação") {
    const tipo = fato.grupo === "Tentativa" ? "TENTATIVA" : "EXAME";
    const id = tipo === "TENTATIVA" ? fato.id : exameId(fato);
    const candidatas = etapas.filter(f => !f.previsto && (!tarefaId || f.etapa?.tarefaId === tarefaId)
      && (!participacaoId || f.participacao?.id === participacaoId));
    const execucaoExata = id ? somenteUm(candidatas.filter(f => f.etapa?.vinculo?.tipo === tipo && f.etapa.vinculo.id === id)) : undefined;
    const tarefaComprovada = tarefaId && participacaoId ? somenteUm(candidatas.filter(f => !f.etapa?.vinculo)) : undefined;
    adicionar(execucaoExata ?? tarefaComprovada, "Executada na etapa");
  }
  if (["Tentativa", "Avaliação", "Parto", "Gestação"].includes(fato.grupo)) {
    adicionar(somenteUm(marcosDoProtocolo.filter(f => f.tipo === "PROTOCOLO_INICIADO" || f.tipo === "PROTOCOLO_PROGRAMADO")), "Protocolo de origem");
  }
  if (fato.grupo === "Protocolo") {
    const fonte = fato.etapa?.vinculo;
    if (fonte?.tipo === "TENTATIVA") {
      const tentativaExecutada = indice.get(`Tentativa:${fonte.id}`);
      if (tentativaExecutada && valida(tentativaExecutada)) adicionar(tentativaExecutada, "Tentativa executada nesta etapa");
    }
    if (fonte?.tipo === "EXAME") adicionar(somenteUm(avaliacoes.filter(a => exameId(a) === fonte.id)), "Exame executado nesta etapa");
    if (!fonte && !fato.previsto && tarefaId && participacaoId) {
      const vinculados = registros.filter(f => valida(f) && f.vinculoProtocolo?.participacaoId === participacaoId
        && f.vinculoProtocolo.tarefaId === tarefaId);
      adicionar(somenteUm(vinculados.filter(f => f.grupo === "Tentativa")), "Tentativa executada nesta etapa");
      adicionar(somenteUm(vinculados.filter(f => f.grupo === "Avaliação")), "Exame executado nesta etapa");
    }
    for (const marco of marcosDoProtocolo) {
      if (marco.etapa && fato.etapa) continue;
      const motivo = marco.etapa ? "Etapa da participação"
        : marco.tipo === "PROTOCOLO_ENCERRADO" ? "Encerramento da participação" : "Início da participação";
      adicionar(marco, motivo);
    }
  }
  return [...vinculos.values()];
}
