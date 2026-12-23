import { formatBRDateISO } from "../../../lib/hoje";
import { nomeExame } from "../sanidade/nomeExame";
import { rotulosReprodutivos, tituloFato, type FatoHistorico } from "./fatos-historico";
import type { AnimalReprodutivo, PainelReprodutivo } from "./api";
import { dataValida } from "./periodo-consulta";

type Referencia = NonNullable<AnimalReprodutivo["resumoAcompanhamento"]>["referencia"];
export type CicloHistoria = { id: string; nome: string; inicio?: string; fim?: string; parcial?: boolean };
export type MarcoHistoria = {
  chave: string;
  fato: FatoHistorico;
  titulo: string;
  ciclos: string[];
  tentativa?: FatoHistorico;
  gestacao?: FatoHistorico;
  confirmadaPorExame?: boolean;
};

export const TODOS_CICLOS = "todos";
const CICLO_ATUAL = "atual";
const ANTES_DO_PARTO = "anterior";
const ANTES_DA_SITUACAO = "antes-situacao";
const SEM_DATA = "sem-data";
export const diaFato = (data: string) => data.slice(0, 10);
const dataComprovada = (f: FatoHistorico) => !f.dataEstimada && dataValida(diaFato(f.data));
const valido = (f: FatoHistorico) => f.status === "VALIDO";
const partoValido = (f: FatoHistorico) => f.grupo === "Parto" && valido(f) && !f.declarado && dataComprovada(f);
const foiAborto = (f: FatoHistorico) => f.desfecho === "ABORTO" || f.tipo === "ABORTO";
export const chaveFato = (f: FatoHistorico) => f.chaveHistorico ?? `${f.grupo}:${f.id}`;

function marcoReversao(g: NonNullable<PainelReprodutivo["gestacoes"]>[number], reversao: FatoHistorico["reversao"]): FatoHistorico[] {
  if (!reversao || !g.animalId || g.status !== "ANULADO") return [];
  return [{
    id: g.id, animalId: g.animalId, propriedadeId: g.propriedadeId, grupo: "Gestação", tipo: "REVERSAO",
    chaveHistorico: `gestacao:reversao:${g.id}`, confirmadaEm: g.confirmadaEm, data: reversao.data,
    criadoEm: reversao.criadoEm, criadoPorId: reversao.criadoPorId, motivo: reversao.motivo,
    observacao: reversao.justificativa, reversao,
  }];
}

export function fatosDoAnimal(painel: PainelReprodutivo, animalId: string): FatoHistorico[] {
  return fatosDoPainel(painel).filter(f => f.animalId === animalId);
}

export function fatosDoPainel(painel: PainelReprodutivo): FatoHistorico[] {
  const reversoes = new Map(painel.reversoes?.map(r => [r.gestacaoId, r]));
  return [
    ...painel.tentativas.map(f => ({ ...f, grupo: "Tentativa" })),
    ...painel.avaliacoes.map(f => ({ ...f, grupo: "Avaliação" })),
    ...painel.partos.map(f => ({ ...f, grupo: "Parto" })),
    ...(painel.situacoesIniciais ?? []).map(f => ({ ...f, tipo: f.situacao, grupo: "Situação inicial" })),
    ...painel.restricoes.map(f => ({ ...f, data: f.data ?? "", grupo: "Restrição" })),
    ...(painel.gestacoes ?? []).flatMap(g => g.animalId ? [
      ...marcoReversao(g, reversoes.get(g.id)),
      ...(g.confirmadaEm ? [{ ...g, animalId: g.animalId, data: g.confirmadaEm, tipo: "GESTANTE", grupo: "Gestação", chaveHistorico: `gestacao:confirmacao:${g.id}` }] : []),
      ...(g.encerradaEm ? [{ ...g, animalId: g.animalId, data: g.encerradaEm, tipo: g.tipoEncerramento ?? "ENCERRADA", motivo: g.motivoEncerramento, grupo: "Gestação", chaveHistorico: `gestacao:encerramento:${g.id}` }] : []),
    ] : []),
  ];
}

export function nomeAvaliacao(f: FatoHistorico) {
  if (f.exame?.formatoSnapshot.nome) return nomeExame(f.exame.tipoExameId, f.exame.formatoSnapshot.nome);
  switch (f.exame?.finalidadePrincipal) {
    case "DIAGNOSTICO":
    case "DIAGNOSTICO_GESTACAO": return "Diagnóstico de gestação";
    case "RECONFIRMACAO": return "Reconfirmação da gestação";
    case "SEXAGEM": return "Sexagem";
    case "APTIDAO_REPRODUTIVA": return "Exame de aptidão";
    default: return ["POSITIVO", "NEGATIVO", "INCONCLUSIVO"].includes(f.resultado ?? "") ? "Diagnóstico de gestação" : "Avaliação reprodutiva";
  }
}

export function tituloMarco(f: FatoHistorico) {
  switch (f.grupo) {
    case "Avaliação": return nomeAvaliacao(f);
    case "Acompanhamento": return f.registro ?? "Acompanhamento agendado";
    case "Protocolo": return rotulosProtocolo[f.tipo ?? ""] ?? "Protocolo reprodutivo";
    case "Gestação": return f.reversao ? "Gestação revertida" : f.tipo === "GESTANTE" ? "Gestação confirmada"
      : f.tipo === "PARTO" ? "Gestação encerrada pelo parto" : rotulosReprodutivos[f.tipo ?? ""] ?? "Gestação encerrada";
    case "Restrição": return "Restrição reprodutiva";
    case "Situação inicial": return "Situação inicial registrada";
    case "Parto": return f.declarado ? tituloFato(f) : foiAborto(f) ? "Aborto registrado" : "Parto";
    default: return tituloFato(f);
  }
}

const rotulosProtocolo: Record<string, string> = {
  PROTOCOLO_PROGRAMADO: "Início de protocolo programado",
  PROTOCOLO_INICIADO: "Entrada em protocolo",
  PROTOCOLO_ENCERRADO: "Participação encerrada",
  ETAPA_REALIZADA: "Etapa de protocolo realizada",
  ETAPA_PREVISTA: "Etapa de protocolo prevista",
};

/** Uma confirmação só pode ser atribuída a um exame criador válido e inequívoco. */
export function examesCriadoresPorGestacao(fatos: FatoHistorico[]) {
  const confirmacoes = new Map(fatos.filter(f => f.grupo === "Gestação" && f.tipo === "GESTANTE" && valido(f)).map(f => [f.id, f]));
  const candidatas = new Map<string, FatoHistorico[]>();
  for (const f of fatos) {
    if (f.grupo !== "Avaliação" || !valido(f) || f.exame?.realizacao !== "REALIZADO"
      || f.gestacaoCriada !== true || f.resultado !== "POSITIVO") continue;
    const gestacao = confirmacoes.get(f.gestacaoId ?? "");
    if (!gestacao || gestacao.animalId !== f.animalId || !dataComprovada(f) || diaFato(f.data) !== diaFato(gestacao.data)
      || (f.tentativaId && gestacao.tentativaId && f.tentativaId !== gestacao.tentativaId)) continue;
    const exames = candidatas.get(gestacao.id) ?? [];
    exames.push(f);
    candidatas.set(gestacao.id, exames);
  }
  const unicos = new Map<string, FatoHistorico>();
  for (const [id, exames] of candidatas) {
    if (exames.length === 1) unicos.set(id, exames[0]);
  }
  return unicos;
}

export function montarHistoriaCiclo(fatos: FatoHistorico[], referencia: Referencia, hoje: string, historicoParcial = false, saldoSemDetalhe = false) {
  const registros = [...new Map(fatos.filter(f => !f.data || diaFato(f.data) <= hoje || f.previsto)
    .map(f => [chaveFato(f), f])).values()];
  const partos = registros.filter(partoValido).sort((a, b) => a.data.localeCompare(b.data) || (a.ocorridoEm ?? "").localeCompare(b.ocorridoEm ?? "") || a.id.localeCompare(b.id));
  const primeiro = partos[0];
  const ultimo = partos.at(-1);
  const inicial = registros.filter(f => f.grupo === "Situação inicial" && valido(f) && dataComprovada(f))
    .sort((a, b) => a.data.localeCompare(b.data))[0];
  const corteExterno = referencia && referencia.tipo !== "SITUACAO_INICIAL" && (!ultimo || referencia.data > diaFato(ultimo.data))
    ? referencia.data : undefined;
  const inicioConhecido = referencia?.tipo === "SITUACAO_INICIAL" ? referencia.data : inicial ? diaFato(inicial.data) : undefined;
  const parcial = historicoParcial || Boolean(corteExterno) || Boolean(inicioConhecido && inicioConhecido !== diaFato(inicial?.data ?? ""));
  const nomeLimite = (f: FatoHistorico) => `${foiAborto(f) ? "Aborto" : "Parto"} de ${formatBRDateISO(diaFato(f.data))}`;
  const anterior: CicloHistoria = {
    id: ANTES_DO_PARTO, nome: primeiro ? `Até ${nomeLimite(primeiro).toLocaleLowerCase("pt-BR")}` : "Histórico anterior",
    inicio: inicioConhecido && (!primeiro || inicioConhecido <= diaFato(primeiro.data)) ? inicioConhecido : undefined,
    fim: primeiro ? diaFato(primeiro.data) : corteExterno,
    parcial: parcial || !inicioConhecido || saldoSemDetalhe,
  };
  const sucessores = partos.map((parto, i): CicloHistoria => {
    const proximo = partos[i + 1];
    return {
      id: parto.id, inicio: diaFato(parto.data), fim: proximo ? diaFato(proximo.data) : corteExterno, parcial,
      nome: proximo ? `${nomeLimite(parto)} até ${nomeLimite(proximo).toLocaleLowerCase("pt-BR")}` : `Desde ${nomeLimite(parto).toLocaleLowerCase("pt-BR")}`,
    };
  });
  const atualId = corteExterno ? CICLO_ATUAL : ultimo?.id ?? ANTES_DO_PARTO;
  const ciclosConhecidos = [anterior, ...sucessores];
  if (corteExterno) ciclosConhecidos.push({ id: CICLO_ATUAL, nome: "Ciclo atual", inicio: corteExterno, parcial: true });
  const atual = ciclosConhecidos.find(c => c.id === atualId)!;
  atual.nome = `Ciclo atual${atual.inicio ? ` · desde ${formatBRDateISO(atual.inicio)}` : ""}`;
  const tentativas = new Map(registros.filter(f => f.grupo === "Tentativa").map(f => [f.id, f]));
  const gestacoes = new Map(registros.filter(f => f.grupo === "Gestação" && f.tipo === "GESTANTE" && valido(f)).map(f => [f.id, f]));
  const criadorasPorGestacao = examesCriadoresPorGestacao(registros);
  const vinculoExibido = new Map<string, FatoHistorico>();
  for (const f of registros) {
    if (f.grupo === "Tentativa") vinculoExibido.set(`TENTATIVA:${f.id}`, f);
    if (f.grupo === "Avaliação" && f.exame?.id) vinculoExibido.set(`EXAME:${f.exame.id}`, f);
  }
  const execucoesReunidas = new Map<FatoHistorico, FatoHistorico>();
  const etapasReunidas = new Set<FatoHistorico>();
  for (const registro of registros) {
    const vinculo = registro.etapa?.vinculo;
    const fato = vinculo && vinculoExibido.get(`${vinculo.tipo}:${vinculo.id}`);
    if (!fato || !valido(fato) || execucoesReunidas.has(fato)) continue;
    // A execução aponta para o registro efetivo por tipo e ID, inclusive para exames interpretados.
    execucoesReunidas.set(fato, registro);
    etapasReunidas.add(registro);
  }
  const partosRecentes = [...partos].reverse();
  function cicloNaData(f: FatoHistorico) {
    const data = diaFato(f.data);
    // A contagem do domínio só reinicia para tentativas posteriores ao dia do parto.
    const admiteMesmoDia = f.grupo !== "Tentativa";
    const passouCorte = (limite: string) => data > limite || (admiteMesmoDia && data === limite);
    if (corteExterno && passouCorte(corteExterno)) return CICLO_ATUAL;
    return partosRecentes.find(p => passouCorte(diaFato(p.data)))?.id
      ?? (anterior.inicio && data < anterior.inicio ? ANTES_DA_SITUACAO : ANTES_DO_PARTO);
  }
  const indicesPartos = new Map(partos.map((parto, indice) => [parto.id, indice]));
  const partosPorGestacao = new Map(partos.flatMap(p => p.gestacaoId ? [[p.gestacaoId, p]] : []));
  const revertidas = new Set(registros.filter(f => f.reversao).map(f => f.id));
  const marcos = registros.flatMap<MarcoHistoria>(original => {
    // O diagnóstico anulado e a correção são os dois marcos. A chave antiga segue consultável.
    if (original.grupo === "Gestação" && original.tipo === "GESTANTE" &&
      original.status === "ANULADO" && revertidas.has(original.id)) return [];
    if (etapasReunidas.has(original)) return [];
    const execucao = execucoesReunidas.get(original);
    const f = execucao ? { ...original, etapa: execucao.etapa, participacao: execucao.participacao,
      registro: original.registro ?? execucao.registro } : original;
    if (f.grupo === "Gestação" && valido(f)) {
      if (f.tipo === "GESTANTE" && criadorasPorGestacao.has(f.id)) return [];
      if (f.tipo === "PARTO" && diaFato(partosPorGestacao.get(f.id)?.data ?? "") === diaFato(f.data)) return [];
    }
    const gestacao = gestacoes.get(f.gestacaoId ?? "");
    const tentativa = tentativas.get(f.tentativaId ?? f.tentativaConfirmadaId ?? gestacao?.tentativaId ?? "");
    const origem = tentativa && valido(tentativa) && dataComprovada(tentativa) && diaFato(tentativa.data) <= diaFato(f.data) ? tentativa : undefined;
    const indice = partoValido(f) ? indicesPartos.get(f.id) ?? -1 : -1;
    const ciclos = indice >= 0 ? [partos[indice - 1]?.id ?? ANTES_DO_PARTO, f.id]
      : !dataComprovada(f) ? [SEM_DATA]
      : [cicloNaData(origem ?? f)];
    return [{ chave: chaveFato(f), fato: f, titulo: tituloMarco(f), ciclos, tentativa, gestacao,
      confirmadaPorExame: Boolean(gestacao && criadorasPorGestacao.get(gestacao.id) === original) }];
  }).sort((a, b) => {
    if (!a.fato.data || !b.fato.data) return Number(!a.fato.data) - Number(!b.fato.data) || a.chave.localeCompare(b.chave);
    return diaFato(a.fato.data).localeCompare(diaFato(b.fato.data))
      || Number(partoValido(b.fato)) - Number(partoValido(a.fato))
      || a.fato.data.localeCompare(b.fato.data) || a.chave.localeCompare(b.chave);
  });
  const ciclos = [...ciclosConhecidos].reverse();
  if (anterior.inicio && marcos.some(m => m.ciclos.includes(ANTES_DA_SITUACAO))) {
    ciclos.push({ id: ANTES_DA_SITUACAO, nome: `Antes da situação inicial de ${formatBRDateISO(anterior.inicio)}`, parcial: true });
  }
  if (marcos.some(m => m.ciclos.includes(SEM_DATA))) ciclos.push({ id: SEM_DATA, nome: "Sem data comprovada", parcial: true });
  return { atual, ciclos, marcos };
}

/** Exibe o intervalo somente entre dois nascimentos consecutivos com datas comprovadas. */
export function intervaloDoParto(partos: FatoHistorico[], atual: FatoHistorico, ciclos: CicloHistoria[]) {
  if (!partoValido(atual) || foiAborto(atual)) return;
  const fim = diaFato(atual.data);
  const anteriores = ciclos.filter(c => c.fim === fim && c.inicio && !c.parcial);
  if (anteriores.length !== 1) return;
  const ciclo = anteriores[0];
  const anterior = partos.find(p => p.id === ciclo.id && partoValido(p));
  if (!anterior || foiAborto(anterior) || !ciclo.inicio || ciclo.inicio >= fim) return;
  if (partos.some(p => p.declarado && valido(p) && (!dataComprovada(p) ||
    (diaFato(p.data) >= ciclo.inicio! && diaFato(p.data) <= fim)))) return;
  return (Date.parse(fim) - Date.parse(ciclo.inicio)) / 86_400_000;
}
