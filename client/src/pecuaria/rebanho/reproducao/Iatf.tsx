import { SeletorProdutoRemoto } from "../../../estoque/SeletorProdutoRemoto";
import { listarPoliticasAcompanhamento, type PoliticaAcompanhamento } from "./acompanhamento-api";
import { usePropriedades } from "../../../api/propriedades";
import "./programar-protocolo.css";
import { SeletorVersaoProtocolo } from "../protocolos/SeletorVersaoProtocolo";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { registrarGuardaNavegacao, executarComGuardaNavegacao } from "../../../navegacaoGuardada";
import { EscolhaModeloProgramacao } from "./EscolhaModeloProgramacao";
import type { AnimalPlanner } from "./planner-api";
import { SelecaoAnimaisProgramacao } from "./SelecaoAnimaisProgramacao";
import { ListaProtocolosReprodutivos } from "./ListaProtocolosReprodutivos";
import type { ComponentProps } from "react";
import { DatasDiagnosticoIndividual } from "../protocolos/DatasDiagnosticoIndividual";
import "../telas/ficha-geral.css";
import { CalendarDays, Check, ClipboardList, Info, Users, Syringe } from "lucide-react";
import { descreverErroDisponibilidade } from "./elegibilidade-api";
import { AvisosProgramacao, ImpedimentosProgramacao, TabelaParticipantesProgramacao, CalendarioProgramacao, ConsumoProgramacao, chaveAvisoAptidao, type GrupoPrevisto, type ConsumoPrevisto, type AvisoProgramacao, type AnimalProgramacao } from "./ConferenciaProgramacao";
import { PreparacaoAutomacao, type PreparacaoAutomacaoEntrada, type RevisaoRetroativaAutomacao } from "../protocolos/PreparacaoAutomacao";
import { useAcoesInicioProtocolo } from "../protocolos/useAcoesInicioProtocolo";
import { ParticipacoesProgramacao } from "./ParticipacoesProgramacao";
import { BarraConsulta } from "../../../financeiro/BarraConsulta";
import { BuscaLista } from "../../../components/BuscaLista";
import { CampoFiltro } from "../../../financeiro/PainelFiltros";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { useRascunhoConsulta } from "../../../financeiro/useRascunhoConsulta";
import { useConsultaCadastroProtocolos } from "../protocolos/useConsultaCadastroProtocolos";
import { urlCadastroProtocolo } from "../protocolos/rotas-cadastro";
import "../protocolos/protocolos.css";
import { SelectBuscavel } from "../../../components/SelectBuscavel";
import { opcoesProtocolo, detalheProdutoSanitario } from "../protocolos/opcoesProtocolo";
import { type ReferenciasCustoCadastro } from "../protocolos/CamposReferenciasCusto";
import { listarCadastrosProtocolos, type CadastroProtocoloMeta } from "../protocolos/cadastros-api";
import { CatalogoModelosProtocolos } from "../protocolos/CatalogoModelosProtocolos";
import { momentoParaCadastro, type MomentoCadastro, type SubtipoAplicacaoCadastro } from "../protocolos/CamposMomentoAcao";

import { obterCabecalhoProtocolo, protocoloConcluido, reqProtocolo, consultaProtocolo, type CabecalhoProtocolo, type TarefaOperacional } from "../protocolos/api";
import { ListaRascunho } from "../protocolos/ListaRascunho";
import { OperacaoProtocolo } from "../protocolos/OperacaoProtocolo";
import { CampoDataIatf, dataHoraISO, horarioIatf } from "./CampoDataIatf";
export { dataHoraISO, horarioIatf, inputHorarioIatf } from "./CampoDataIatf";
import { navegarPara } from "../../../router";
import { RegularizarOrigem, consumoMantidoUltimaAnulacao } from "./RegularizarOrigem";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CampoErro } from "../../../financeiro/CamposOperacao";
import {
  Button,
  ErrorBox,
  Empty,
  Panel,
  Pill,
  TabelaFinanceira,
} from "../../../financeiro/financeiro-ui";
import {
  classeInput,
  PainelCadastro,
} from "../../../financeiro/PainelCadastro";
import { Paginacao } from "../ui";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { reqV4, type AnimalReprodutivo } from "./api";
import { type UnidadeMedida } from "../../../lib/unidades";
import { EsqueletoFicha, EsqueletoTabela } from "../../../components/Esqueleto";
export type EtapaIatf = {
  chaveEdicao?: string;
  intervaloPendente?: boolean;
  referenciaPrazoDiagnostico?: boolean;
  referenciaPrazoReconfirmacao?: boolean;
  exameDgAlterado?: boolean;
  tentativaTipo?: "IA" | "TE" | "COBERTURA";
  referenciasCusto?: ReferenciasCustoCadastro;
  ordem?: number;
  momento?: MomentoCadastro;
  subtipo?: SubtipoAplicacaoCadastro;
  nome: string;
  tipo: "APLICACAO" | "MANEJO" | "RETIRADA" | "TENTATIVA" | "AVALIACAO" | "EXAME";
  intervalo: number;
  unidade: "DIAS" | "HORAS";
  orientacaoTemporal?: {versao:1;referencia:"INICIO_EFETIVO"|"ETAPA_ANTERIOR";intervaloHoras:number;toleranciaAntesMinutos:number;toleranciaDepoisMinutos:number;efeito:"ALERTA"};
  planoAplicacao?: {
    produtoId: string;
    produtoCatalogoId?: string;
    categoriaId?: string;
    nomeProduto?: string;
    dose: string;
    unidadeDose: UnidadeMedida;
    via?: string | null;
    tipoAplicacaoId?: string | null;
  };
  planoTentativa?: {
    tipo: "IA" | "TE";
    materialId: string;
    quantidade: number;
  };
  planoExame?: { tipoExameId: string };
  planoAvaliacao?: { tipoExameId?: string; tipo: "DIAGNOSTICO" | "RECONFIRMACAO" | "SEXAGEM" };
};
/** Projeções de leitura incluem referências congeladas, que não pertencem à entrada de cadastro. */
export function etapaParaCadastro(e: EtapaIatf, contratoNovo = false): EtapaIatf {
  return {
    referenciasCusto:e.referenciasCusto, nome: e.nome, tipo: e.tipo, intervalo: e.intervalo, unidade: e.unidade,
    ...(e.momento ? { momento: momentoParaCadastro(e.momento) } : {}),
    ...(e.referenciaPrazoDiagnostico ? { referenciaPrazoDiagnostico: true } : {}),
    ...(e.referenciaPrazoReconfirmacao ? { referenciaPrazoReconfirmacao: true } : {}),
    ...(e.tipo === "APLICACAO" && e.subtipo ? { subtipo: e.subtipo } : {}),
    ...(e.orientacaoTemporal ? {orientacaoTemporal:e.orientacaoTemporal} : {}),
    ...(e.tipo === "APLICACAO" && e.planoAplicacao ? { planoAplicacao: { ...(e.planoAplicacao.produtoId ? { produtoId: e.planoAplicacao.produtoId } : { produtoCatalogoId: e.planoAplicacao.produtoCatalogoId, categoriaId: e.planoAplicacao.categoriaId }), dose: e.planoAplicacao.dose, unidadeDose: e.planoAplicacao.unidadeDose, via: e.planoAplicacao.via, ...(e.planoAplicacao.tipoAplicacaoId ? { tipoAplicacaoId: e.planoAplicacao.tipoAplicacaoId } : {}) } } : {}),
    ...(e.tipo === "TENTATIVA" && e.tentativaTipo && !e.planoTentativa ? { tentativaTipo: e.tentativaTipo } : {}),
    ...(e.tipo === "TENTATIVA" && contratoNovo ? { tentativaTipo: e.tentativaTipo ?? e.planoTentativa?.tipo } : {}),
    ...(e.tipo === "TENTATIVA" && !contratoNovo && e.planoTentativa ? { planoTentativa: { tipo: e.planoTentativa.tipo, materialId: e.planoTentativa.materialId, quantidade: e.planoTentativa.quantidade } } : {}),
    ...(e.tipo === "EXAME" && e.planoExame ? { planoExame: { tipoExameId: e.planoExame.tipoExameId } } : {}),
    ...(e.tipo === "AVALIACAO" && e.planoAvaliacao ? { planoAvaliacao: { tipoExameId: e.planoAvaliacao.tipoExameId, tipo: e.planoAvaliacao.tipo } } : {}),
  } as EtapaIatf;
}
export type ProtocoloIatf = {
  id: string;
  nome: string;
  versao: number;
  publicado: boolean;
  referenciaTecnica?: {fonte?:{titulo:string;url:string};versaoReferencia?:string;protocoloOrigemId?:string}|null;
  ativo?: boolean;
  utilizada?: boolean;
  descricao?: string | null;
  etapas: EtapaIatf[];
};
export type TarefaIatf = {
  situacaoOperacional?: TarefaOperacional["situacao"];
  motivoOperacional?: string | null;
  precisaoTemporal?: "DIA" | "HORA";
  precisaoRealizacao?: "DIA" | "HORA" | null;
  previsaoPendente?: boolean;
  id: string;
  nome?: string;
  tipo: string;
  previstaEm: string;
  realizadaEm?: string | null;
  status: string;
  etapa?: number;
  planejadoSnapshot?: {
    previsaoPendente?: boolean;
    etapa: EtapaIatf;
    referencias?: Record<string, unknown>;
    previstaEm: string;
    previsaoOriginal: string;
    inicioReferencia: string;
  } | null;
  realizadoSnapshot?: {
    tipo: string;
    precisaoRealizacao?: "DIA" | "HORA";
    realizadaEm: string;
    dados: Record<string, unknown>;
  } | null;
  desviosSnapshot?: {
    aferido: boolean;
    horarioAferido?: boolean;
    orientacaoTemporal?:{estado:"NAO_CONFIGURADA"|"NAO_AFERIVEL"|"DENTRO"|"FORA";previstaPara?:string;diferencaMinutos?:number;motivo?:string;regra?:{referencia:string}};
    diferencas: { campo: string; planejado: unknown; realizado: unknown }[];
    motivo?: string | null;
  } | null;
  dispensadaEm?: string | null;
  aplicacaoId?: string | null;
  tentativaId?: string | null;
  avaliacaoId?: string | null;
  fatoId?: string | null;
  regularizacaoPendente?: boolean;
  historicoRegularizacao?: Array<{acao?: string; destinoConsumo?: string | null}>;
};
export type ParticipanteIatf = {
  precisaoTemporal?: "DIA" | "HORA";
  precisaoInicioEfetivo?: "DIA" | "HORA" | null;
  id: string;
  animalId: string;
  inicioPrevisto: string;
  inicioEfetivo: string | null;
  status?: string;
  encerradoEm?: string | null;
  motivoEncerramento?: string | null;
  tarefas: TarefaIatf[];
  animal?: { brinco: string; nome?: string | null };
};
export type ProgramacaoIatf = {
  precisaoTemporal?: "DIA" | "HORA";
  id: string;
  nome: string;
  protocoloId: string;
  inicioPrevisto: string;
  status: string;
  protocolo?: ProtocoloIatf;
  participantes: ParticipanteIatf[];
};
export const statusTarefaIatf = (t: TarefaIatf) =>
  t.historicoRegularizacao?.at(-1)?.acao === "ENCERRAR_SEM_SUBSTITUICAO" ? "Encerrada sem substituição" : t.realizadaEm ? "Realizada" : t.dispensadaEm ? "Dispensada" : "Pendente";
export const statusParticipanteIatf = (p: ParticipanteIatf) =>
  p.encerradoEm ? "Encerrada" : p.inicioEfetivo ? "Iniciada" : "Prevista";
type PreviaInicioColetivo = { protocolo:{nome:string;versao:number}; itens: Array<{id:string;nome:string;previstaPara:string|null;precisaoTemporal:"DIA"|"HORA"}>; total:number; pagina:number; porPagina:number; participantes:AnimalProgramacao[]; dataReferenciaContexto?:string; todosGrupos?:GrupoPrevisto[]; avisos:string[]; avisosAptidao?: AvisoProgramacao[]; grupos?: GrupoPrevisto[]; totalGrupos?: number; paginaGrupos?: number; consumoPrevisto?: ConsumoPrevisto; impedimentos?: { animalId: string; descricao: string; codigo: string }[] };
export function Iatf({
  programacaoId, onAbrirProgramacao, onFecharDetalhe, paginaProgramacao = false, onCancelarProgramacao,
  solicitarProgramacao, onProgramacaoAberta, acaoProgramarNoCabecalho = false,
  animais = [],
  modo = "operacao",
  podeLancar,
  onMudou,
  animaisIndicadosInicialmente,
  propriedadeId,
}: {
  paginaProgramacao?: boolean;
  onCancelarProgramacao?: () => void;
  solicitarProgramacao?: boolean;
  onProgramacaoAberta?: () => void;
  acaoProgramarNoCabecalho?: boolean;
  programacaoId?: string;
  onAbrirProgramacao?: (id: string) => void;
  onFecharDetalhe?: () => void;
  animais?: Array<Pick<AnimalReprodutivo, "animalId" | "brinco" | "nome"> & Partial<Pick<AnimalReprodutivo, "restricoes">> & { temRestricao?: boolean }>;
  animaisIndicadosInicialmente?: string[];
  propriedadeId?: number;
  modo?: "operacao" | "cadastros";
  podeLancar: boolean;
  onMudou?: () => Promise<void>;
}) {
  const sitioEfetivo = propriedadeId ?? getPropriedadeAtiva();
  const contexto = `${sitioEfetivo ?? "consolidado"}:${modo}`;
  const contextoAtual = useRef(contexto);
  contextoAtual.current = contexto;
  const reqIatf = useCallback(
    <T,>(path: string, body?: object, method = "POST") => {
      const consulta =
        sitioEfetivo && !body
          ? `${path}${path.includes("?") ? "&" : "?"}propriedadeId=${sitioEfetivo}`
          : path;
      return reqV4<T>(consulta, body, method, sitioEfetivo ?? undefined);
    },
    [sitioEfetivo],
  );
  const [consulta, setConsulta] = useState<{
    contexto: string;
    protocolos: CadastroProtocoloMeta[];
    protocolosTotal: number; protocolosPagina: number;
    programacoes: CabecalhoProtocolo[];
    total: number; pagina: number;
  } | null>(null);
  const [leitura, setLeitura] = useState<{
    contexto: string;
    carregando: boolean;
    erro: string | null;
  }>({ contexto, carregando: true, erro: null });
  const consultaVisivel = consulta?.contexto === contexto ? consulta : null;
  const protocolos = consultaVisivel?.protocolos ?? [];
  const { pagina: paginaProtocolos, setPagina: setPaginaProtocolos, busca: buscaProtocolos, setBusca: setBuscaProtocolos, situacao: situacaoProtocolos, setSituacao: setSituacaoProtocolos } = useConsultaCadastroProtocolos(modo === "cadastros");
  const programacoes = consultaVisivel?.programacoes ?? [];
  const [buscaProgramacao,setBuscaProgramacao]=useState(()=>new URLSearchParams(window.location.search).get("iatfBusca")??"");
  const [paginaProgramacoes,setPaginaProgramacoes]=useState(()=>Math.max(1,Math.floor(Number(new URLSearchParams(window.location.search).get("iatfPagina"))||1)));
  useEffect(()=>{if(programacaoId||modo!=="operacao")return;const u=new URL(window.location.href);buscaProgramacao?u.searchParams.set("iatfBusca",buscaProgramacao):u.searchParams.delete("iatfBusca");paginaProgramacoes>1?u.searchParams.set("iatfPagina",String(paginaProgramacoes)):u.searchParams.delete("iatfPagina");window.history.replaceState(window.history.state,"",u.pathname+u.search+u.hash);},[buscaProgramacao,paginaProgramacoes,programacaoId,modo]);
  useEffect(()=>{const restaurar=()=>{const p=new URLSearchParams(window.location.search);setBuscaProgramacao(p.get("iatfBusca")??"");setPaginaProgramacoes(Math.max(1,Math.floor(Number(p.get("iatfPagina"))||1)));};window.addEventListener("popstate",restaurar);return()=>window.removeEventListener("popstate",restaurar);},[]);
  const filtradas = programacoes;
  const [criterios, setCriterios] = useState(() => ({ status: new URLSearchParams(window.location.search).get("iatfStatus") ?? "", ordem: new URLSearchParams(window.location.search).get("iatfOrdem") ?? "RECENTES" }));
  const edicaoProgramacoes = useRascunhoConsulta({ busca: buscaProgramacao, ...criterios }, { busca: "", status: "", ordem: "RECENTES" }, v => {
    setBuscaProgramacao(v.busca); setPaginaProgramacoes(1); setCriterios({ status: v.status, ordem: v.ordem });
    const url = new URL(window.location.href); for (const [k, valor] of [["iatfStatus", v.status], ["iatfOrdem", v.ordem]]) valor ? url.searchParams.set(k, valor) : url.searchParams.delete(k); window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  });
  useEffect(() => { const restaurar = () => { const p = new URLSearchParams(window.location.search); setCriterios(c=>{ const v={ status: p.get("iatfStatus") ?? "", ordem: p.get("iatfOrdem") ?? "RECENTES" }; return JSON.stringify(c)===JSON.stringify(v)?c:v; }); }; window.addEventListener("popstate", restaurar); return () => window.removeEventListener("popstate", restaurar); }, []);
  const paginasProgramacoes=Math.max(1,Math.ceil((consultaVisivel?.total ?? 0)/10));
  const paginaLista = consultaVisivel?.pagina ?? paginaProgramacoes;
  const carregando = leitura.contexto !== contexto || leitura.carregando;
  const erroConsulta = leitura.contexto === contexto ? leitura.erro : null;
  const sequenciaConsulta = useRef(0);
  const [detalheCarregado, setDetalheCarregado] = useState<{
    contexto: string;
    valor: CabecalhoProtocolo;
  } | null>(null);
  const detalhe =
    detalheCarregado?.contexto === contexto ? detalheCarregado.valor : null;
  const setDetalhe = (valor: CabecalhoProtocolo | null) =>
    setDetalheCarregado(valor ? { contexto, valor } : null);
  const [leituraDetalhe, setLeituraDetalhe] = useState<{
    contexto: string;
    id: string;
    carregando: boolean;
    erro: string | null;
  } | null>(null);
  const detalheAtual =
    leituraDetalhe?.contexto === contexto ? leituraDetalhe : null;
  const [erro, setErro] = useState<string | null>(null);
  const [novo, setNovo] = useState<
    "programacao" | "participantes" | null
  >(null);
  const [ocupado, setOcupado] = useState(false);
  const liberarSaidaProgramacao = useRef(false);
  const programacaoAlterada = useRef(false);
  const resolverSaida = useRef<((ok: boolean) => void) | null>(null);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  useEffect(() => {
    if (!paginaProgramacao || !novo) return;
    const remover = registrarGuardaNavegacao(() => {
      if (liberarSaidaProgramacao.current) return Promise.resolve(true);
      if (ocupado) return Promise.resolve(false);
      if (!programacaoAlterada.current) return Promise.resolve(true);
      return new Promise(resolve => { resolverSaida.current = resolve; setConfirmarSaida(true); });
    });
    const proteger = (e: BeforeUnloadEvent) => { if (!liberarSaidaProgramacao.current && (programacaoAlterada.current || ocupado)) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", proteger);
    return () => { remover(); window.removeEventListener("beforeunload", proteger); resolverSaida.current?.(false); resolverSaida.current = null; };
  }, [paginaProgramacao, novo, ocupado]);
  const [nome, setNome] = useState("");
  const [identificados, setIdentificados] = useState<Array<{animalId:string;brinco:string;nome:string|null;loteNome?:string|null;aviso?:string|null;aptidao?:string|null}>>(animais);
  const receberIdentificados = useCallback((novos: AnimalPlanner[]) => setIdentificados(atuais => [...atuais.filter(a => !novos.some(n => n.animalId === a.animalId)), ...novos.map(a => ({ animalId: a.animalId, brinco: a.brinco ?? "Animal selecionado", nome: a.nome ?? null, loteNome: a.lote?.nome ?? null, aviso: a.impedimentoProgramacao ?? null, aptidao: a.aptidaoReprodutiva ?? null }))]), []);
  const animaisConhecidos = new Map<string, (typeof identificados)[number]>();
  for (const item of identificados) animaisConhecidos.set(item.animalId, item);
  const comRestricao = new Set<string>();
  for (const item of animais) {
    if (!animaisConhecidos.has(item.animalId)) animaisConhecidos.set(item.animalId, item);
    if (item.temRestricao || item.restricoes?.length) comRestricao.add(item.animalId);
  }
  const [cienciaSanitaria, setCienciaSanitaria] = useState(false);
  const [haImpedimentoSanitario, setHaImpedimentoSanitario] = useState(false);
  const [chaveProgramacao, setChaveProgramacao] = useState(() =>
    crypto.randomUUID(),
  );
  const chavesEnvio = useRef(new Map<string, string>());
  useEffect(() => { chavesEnvio.current.clear(); }, [contexto, novo]);
  const [protocoloId, setProtocoloId] = useState("");
  const [modeloEscolhido, setModeloEscolhido] = useState<{nome:string;versao:number}|null>(null);
  const [inicio, setInicio] = useState("");
  useEffect(() => {
    setIdentificados(atuais => atuais.map(animal => ({ ...animal, aptidao: null, aviso: null })));
  }, [inicio, sitioEfetivo]);
  const [passo, setPasso] = useState(0);
  const idIdentificacao = useId();
  const [erroIdentificacao, setErroIdentificacao] = useState<{ campo: "nome" | "modelo" | "inicio"; mensagem?: string } | null>(null);
  useEffect(() => {
    if (ocupado || passo !== 0 || !erroIdentificacao) return;
    const alvo = document.getElementById(`${idIdentificacao}-${erroIdentificacao.campo}`);
    alvo?.scrollIntoView?.({ block: "nearest" });
    alvo?.focus({ preventScroll: true });
  }, [erroIdentificacao, idIdentificacao, ocupado, passo]);
  const [passoLiberado, setPassoLiberado] = useState(0);
  const operacaoProgramacao = useRef(false);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [confirmarRetirada, setConfirmarRetirada] = useState(false);
  const animaisMarcados = confirmarRetirada ? marcados.map(id => {
    const animal = animaisConhecidos.get(id);
    return { id, brinco: animal?.brinco ?? "Animal selecionado", nome: animal?.nome ?? null };
  }) : [];
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const grupoInicial = useRef<string[]>([]);
  const [retirados, setRetirados] = useState<string[]>([]);
  const [ciencias, setCiencias] = useState<AvisoProgramacao[]>([]);
  const receberCiencias = useCallback((avisos: AvisoProgramacao[]) => setCiencias(avisos), []);
  useEffect(() => { setRetirados([]); setMarcados([]); setPasso(0); setErroIdentificacao(null); }, [sitioEfetivo, contexto, novo]);
  useEffect(() => { setPassoLiberado(0); }, [contexto, novo, protocoloId, inicio]);
  const [diagnosticosIndividuais,setDiagnosticosIndividuais]=useState<Record<string,string>>({});
  // Receber um grupo da consulta não é uma edição do rascunho.
  const grupoEditado = selecionados.length !== grupoInicial.current.length || selecionados.some((id, i) => id !== grupoInicial.current[i]);
  programacaoAlterada.current = !!(nome || protocoloId || inicio || grupoEditado || Object.keys(diagnosticosIndividuais).length);
  useEffect(()=>setDiagnosticosIndividuais({}),[contexto,novo]);
  const modeloInicioId = novo === "participantes" ? detalhe?.protocolo.id ?? "" : novo ? protocoloId : "";
  const modeloInicio = useAcoesInicioProtocolo(modeloInicioId, sitioEfetivo ?? undefined);
  const [politicaDg, setPoliticaDg] = useState<PoliticaAcompanhamento | null | undefined>(undefined);
  useEffect(() => { let ativo = true; setPoliticaDg(undefined); if (paginaProgramacao && novo && modeloInicioId && sitioEfetivo != null) void listarPoliticasAcompanhamento(sitioEfetivo).then(politicas => { if (ativo) { const hoje = new Date().toLocaleDateString("en-CA", {timeZone:"America/Sao_Paulo"}); setPoliticaDg(politicas.filter(p => p.vigenteDesde.slice(0,10) <= hoje).sort((a,b) => b.vigenteDesde.localeCompare(a.vigenteDesde))[0] ?? null); } }).catch(() => { if (ativo) setPoliticaDg(undefined); }); return () => { ativo = false; }; }, [paginaProgramacao, novo, modeloInicioId, sitioEfetivo]);
  const regrasDg = modeloInicio.modelo?.configuracaoAcompanhamento?.regras.filter(r => r.finalidade === "DIAGNOSTICO") ?? [];
  const prazosDg = (["IA", "TE", "COBERTURA"] as const).map(tipo => {
    const regra = regrasDg.find(r => r.publico === tipo);
    if (regra) return `${tipo}: ${regra.intervalo} dias (versão)`;
    const sitio = politicaDg?.parametros;
    const prazoSitio = sitio?.versao === 1 ? sitio.diagnostico?.diasAposTentativa : sitio?.regras.find(r => r.finalidade === "DIAGNOSTICO" && r.publico === tipo)?.intervalo;
    return prazoSitio == null ? `${tipo}: sem prazo configurado` : `${tipo}: ${prazoSitio} dias (sítio)`;
  });
  const resumoDg = politicaDg === undefined && regrasDg.length < 3 ? `${prazosDg.join(" · ")}. Regra do sítio não consultada.` : `${prazosDg.join(" · ")}. O prazo é contado após a tentativa realizada.`;
  const identidadePreparo = `${modeloInicioId}:${inicio}:${selecionados.join(",")}:${sitioEfetivo}`;
  useEffect(() => {
    setCiencias([]);
    setPassoLiberado(anterior => Math.min(anterior, 1));
  }, [identidadePreparo]);
  const [preparo, setPreparo] = useState<{identidade:string;entradas:PreparacaoAutomacaoEntrada[];pronta:boolean;revisoes:RevisaoRetroativaAutomacao[]}|null>(null);
  const temAutomaticas = modeloInicio.etapas?.some(e=>e.momento?.politicaExecucao==="AUTOMATICA_EXCECAO")??false;
  const automacaoPronta = !temAutomaticas || preparo?.identidade===identidadePreparo && preparo.pronta;
  const receberPreparo = useCallback((entradas:PreparacaoAutomacaoEntrada[],pronta:boolean,revisoes:RevisaoRetroativaAutomacao[]=[])=>{setPreparo({identidade:identidadePreparo,entradas,pronta,revisoes});},[identidadePreparo]);
  const identidadeConferencia = JSON.stringify({ contexto, novo, nome, modeloInicioId, inicio, selecionados, diagnosticosIndividuais, cienciaSanitaria, preparo });
  const identidadeConferenciaAtual = useRef(identidadeConferencia);
  identidadeConferenciaAtual.current = identidadeConferencia;
  const [conferenciaInicio, setConferenciaInicio] = useState<{identidade:string;dados:PreviaInicioColetivo; aguardaCiencia?: boolean}|null>(null);
  useEffect(() => {
    if (paginaProgramacao) setConferenciaInicio(null);
  }, [paginaProgramacao, identidadePreparo]);
  const conferenciaAtual = conferenciaInicio?.identidade === identidadeConferencia ? conferenciaInicio : null;
  const previaInicio = conferenciaAtual?.dados ?? null;
  async function conferirInicio(pagina=1) {
    const identidade = identidadeConferencia;
    const dados = await reqProtocolo<PreviaInicioColetivo>("/programacoes/previa", prop(), { propriedadeId: prop(), protocoloId: modeloInicioId, inicioReferencia: dataHoraISO(inicio), animaisIds: selecionados, cienciaSanitaria, ...(paginaProgramacao && novo === "programacao" ? { aptidaoComoAviso: true } : {}), pagina, porPagina:10 });
    if (identidadeConferenciaAtual.current !== identidade) return false;
    if (!dados?.protocolo || typeof dados.protocolo.nome !== "string" || !dados.protocolo.nome.trim() || !Number.isInteger(dados.protocolo.versao) || !Array.isArray(dados.itens) || !Array.isArray(dados.participantes) || !Array.isArray(dados.avisos)) {
      setConferenciaInicio(null);
      throw new Error("A conferência retornou dados incompletos. Seu rascunho foi preservado; tente conferir o calendário novamente.");
    }
    setHaImpedimentoSanitario((dados.impedimentos ?? []).some(item => /sanitári|sanitari/i.test(item.descricao)));
    const chavesAvisos = new Set((dados.avisosAptidao ?? []).map(chaveAvisoAptidao));
    setCiencias(atuais => atuais.filter(aviso => chavesAvisos.has(chaveAvisoAptidao(aviso))));
    setConferenciaInicio({ identidade, dados });
    return true;
  }
  const [operacaoRevisao, setOperacaoRevisao] = useState(0);
  const [acao, setAcao] = useState<{
    tipo: "inicio" | "revisao" | "retirada";
    id: string;
  } | null>(null);
  const [dataHora, setDataHora] = useState("");
  const [motivo, setMotivo] = useState("");
  const aberturaAtual = useRef(0);
  const carregar = useCallback(async () => {
    if (contextoAtual.current !== contexto) return;
    const pedido = ++sequenciaConsulta.current;
    const atual = () =>
      sequenciaConsulta.current === pedido && contextoAtual.current === contexto;
    setLeitura({ contexto, carregando: true, erro: null });
    try {
      const [protocolos, programacoes] = await Promise.all([
        modo === "cadastros" ? listarCadastrosProtocolos("REPRODUTIVO", paginaProtocolos, buscaProtocolos, situacaoProtocolos) : Promise.resolve({ itens: [] as CadastroProtocoloMeta[], total: 0, pagina: 1, porPagina: 10 }),
        modo === "cadastros" || programacaoId || paginaProgramacao ? Promise.resolve({ itens: [] as CabecalhoProtocolo[], total: 0, pagina: 1, porPagina: 10 }) : reqProtocolo<{ itens: CabecalhoProtocolo[]; total: number; pagina: number; porPagina: number }>(`/programacoes${consultaProtocolo({ tipo: "REPRODUTIVO", busca: buscaProgramacao, status: criterios.status || undefined, ordem: criterios.ordem === "RECENTES" ? undefined : criterios.ordem, pagina: paginaProgramacoes })}`, sitioEfetivo ?? undefined),
      ]);
      if (atual()) {
        setConsulta({ contexto, protocolos: protocolos.itens, protocolosTotal: protocolos.total, protocolosPagina: protocolos.pagina, programacoes: programacoes.itens, total: programacoes.total, pagina: programacoes.pagina });
        if (modo === "operacao" && !programacaoId && programacoes.pagina !== paginaProgramacoes) setPaginaProgramacoes(programacoes.pagina);
        setLeitura({ contexto, carregando: false, erro: null });
      }
    } catch (e) {
      if (atual())
        setLeitura({
          contexto,
          carregando: false,
          erro: e instanceof Error ? e.message : String(e),
        });
    }
  }, [contexto, modo, reqIatf, programacaoId, paginaProgramacao, buscaProgramacao, criterios, paginaProgramacoes, sitioEfetivo, paginaProtocolos, buscaProtocolos, situacaoProtocolos]);
  useEffect(() => {
    setDetalheCarregado(null);
    setLeituraDetalhe(null);
    setNovo(null);
    setAcao(null);
    setErro(null);
    setOcupado(false);
    setProtocoloId("");
    grupoInicial.current = [];
    setSelecionados([]);
    setInicio("");
    setNome("");
    setCienciaSanitaria(false);
    setDataHora("");
    setMotivo("");
    void carregar();
    return () => {
      sequenciaConsulta.current++;
      aberturaAtual.current++;
    };
  }, [carregar]);
  useEffect(() => {
    if (!solicitarProgramacao || !podeLancar || !sitioEfetivo || carregando || erroConsulta || modo !== "operacao" || programacaoId) return;
    setNome(""); setNovo("programacao"); setChaveProgramacao(crypto.randomUUID()); setCienciaSanitaria(false);
    onProgramacaoAberta?.();
  }, [solicitarProgramacao, podeLancar, sitioEfetivo, carregando, erroConsulta, modo, programacaoId, onProgramacaoAberta]);
  const abrir = useCallback(
    async (id: string) => {
      if (contextoAtual.current !== contexto) return;
      const pedido = ++aberturaAtual.current;
      const atual = () =>
        pedido === aberturaAtual.current && contextoAtual.current === contexto;
      setDetalheCarregado((anterior) =>
        anterior?.contexto === contexto && anterior.valor.id === id
          ? anterior
          : null,
      );
      setLeituraDetalhe({ contexto, id, carregando: true, erro: null });
      try {
        const resultado = await obterCabecalhoProtocolo({ programacaoId: id }, sitioEfetivo ?? undefined);
        if (atual()) {
          setDetalheCarregado({ contexto, valor: resultado });
          setLeituraDetalhe({ contexto, id, carregando: false, erro: null });
        }
      } catch (e) {
        if (atual())
          setLeituraDetalhe({
            contexto,
            id,
            carregando: false,
            erro: e instanceof Error ? e.message : String(e),
          });
      }
    },
    [contexto, sitioEfetivo],
  );
  useEffect(() => {
    const atualizar = () => {
      const id = programacaoId ?? new URLSearchParams(window.location.search).get("programacaoId");
      if (id) void abrir(id);
      else {
        aberturaAtual.current++;
        setDetalheCarregado(null);
        setLeituraDetalhe(null);
      }
    };
    atualizar();
    window.addEventListener("popstate", atualizar);
    return () => {
      aberturaAtual.current++;
      window.removeEventListener("popstate", atualizar);
    };
  }, [abrir, programacaoId]);
  const idsIndicadosUrl = new URLSearchParams(window.location.search).get("acao") === "prepararIatf" ? new URLSearchParams(window.location.search).getAll("animalIndicado") : [];
  const indicacaoIds = animaisIndicadosInicialmente ?? idsIndicadosUrl;
  const chaveIndicacao = indicacaoIds.join(",");
  const pedidoIndicacao = animaisIndicadosInicialmente ? `props:${chaveIndicacao}` : new URLSearchParams(window.location.search).get("pedidoPreparacao") ?? `url:${chaveIndicacao}`;
  const indicacaoAberta = useRef<string | null>(null);
  useEffect(() => {
    // A leitura inicial zera o rascunho. Aguarde também a remontagem do StrictMode
    // antes de consumir uma única vez os participantes da URL.
    if (carregando || erroConsulta || !indicacaoIds.length || indicacaoAberta.current === pedidoIndicacao || !podeLancar || !sitioEfetivo) return;
    indicacaoAberta.current = pedidoIndicacao;
    const url = new URL(window.location.href);
    if (url.searchParams.get("acao") === "prepararIatf") { url.searchParams.delete("acao"); url.searchParams.delete("animalIndicado"); url.searchParams.delete("pedidoPreparacao"); window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash); }
    grupoInicial.current = [...new Set(indicacaoIds)];
    setSelecionados(grupoInicial.current);
    setNome("");
    setInicio("");
    setProtocoloId("");
    setCienciaSanitaria(false);
    setChaveProgramacao(crypto.randomUUID());
    setNovo("programacao");
  }, [chaveIndicacao, pedidoIndicacao, podeLancar, sitioEfetivo, carregando, erroConsulta]);
  const prop = () => {
    const p = propriedadeId ?? getPropriedadeAtiva();
    if (!p) throw new Error("Selecione um sítio.");
    return p;
  };
  const executar = async (fn: () => Promise<void | boolean>) => {
    if (contextoAtual.current !== contexto) return;
    setOcupado(true);
    setErro(null);
    try {
      const alterou = await fn();
      if (alterou !== false && contextoAtual.current === contexto) { setOperacaoRevisao(v => v + 1); await onMudou?.(); }
    } catch (e) {
      if (contextoAtual.current === contexto) {
        const mensagem = e instanceof Error ? e.message : String(e);
        setErro(descreverErroDisponibilidade(mensagem));
      }
    } finally {
      if (contextoAtual.current === contexto) setOcupado(false);
    }
  };
  const executarNaProgramacao = async (fn: () => Promise<void | boolean>) => {
    if (ocupado || operacaoProgramacao.current) return;
    operacaoProgramacao.current = true;
    try {
      await executar(fn);
    } finally {
      operacaoProgramacao.current = false;
    }
  };
  const mudarPasso = (destino: number) => {
    if (ocupado || operacaoProgramacao.current || destino === passo) return;
    if (destino < passo) {
      setErro(null);
      setPasso(destino);
      return;
    }
    const campoInicio = document.getElementById(`${idIdentificacao}-inicio`);
    const dataInvalida = campoInicio instanceof HTMLInputElement && campoInicio.validity.customError;
    const pendencia = nome.trim().length < 2
      ? { campo: "nome", mensagem: nome.trim() ? "Informe um nome com pelo menos 2 caracteres." : "Informe o nome da programação." } as const
      : !protocoloId ? { campo: "modelo", mensagem: "Selecione um modelo publicado." } as const
      : dataInvalida ? { campo: "inicio" } as const
      : !inicio ? { campo: "inicio", mensagem: "Informe a data de início prevista." } as const
      : null;
    if (pendencia) {
      if (pendencia.campo === "inicio" && dataInvalida) campoInicio.checkValidity();
      setErro(null);
      setPasso(0);
      setErroIdentificacao(pendencia);
      return;
    }
    setErroIdentificacao(null);
    if (!modeloInicio.etapas) {
      setPasso(0);
      return;
    }
    void executarNaProgramacao(async () => {
      if (destino >= 2) {
        if (!selecionados.length || !automacaoPronta) {
          setPasso(1);
          throw new Error(!selecionados.length ? "Selecione ao menos um animal." : "Conclua a preparação das etapas automáticas.");
        }
        if (!previaInicio && !await conferirInicio()) return false;
      }
      setPasso(destino);
      setPassoLiberado(anterior => Math.max(anterior, destino));
      return false;
    });
  };
  const programacaoGuiada = paginaProgramacao && novo === "programacao";
  const errosCampos = programacaoGuiada ? erroIdentificacao : null;
  const limparErroIdentificacao = (campo: NonNullable<typeof erroIdentificacao>["campo"]) => {
    setErroIdentificacao(atual => atual?.campo === campo ? null : atual);
  };
  const estrutura = programacaoGuiada && modeloInicio.etapas ? {
    etapas: new Set(modeloInicio.etapas.map(chaveGrupoModelo)).size,
    procedimentos: modeloInicio.etapas.length,
  } : null;
  const chavesCiencias = new Set(ciencias.map(chaveAvisoAptidao));
  const avisosSemCiencia = previaInicio?.avisosAptidao?.some(aviso => !chavesCiencias.has(chaveAvisoAptidao(aviso)));
  const enviarProgramacao = async () => {
    if (paginaProgramacao && novo === "programacao" && passo !== 3) throw new Error("Conclua a conferência antes de confirmar.");
    if (previaInicio?.impedimentos?.length || avisosSemCiencia) throw new Error("Revise os impedimentos e confirme ciência dos avisos antes de continuar.");
    if(!modeloInicio.etapas || !automacaoPronta)throw new Error("Conclua a preparação das etapas automáticas antes de confirmar.");
    if (!previaInicio) { if (paginaProgramacao && novo === "programacao") throw new Error("Confira novamente a programação antes de confirmar."); await conferirInicio(); return false; }
    const cienciasCanonicas = (previaInicio.avisosAptidao ?? [])
      .filter(aviso => chavesCiencias.has(chaveAvisoAptidao(aviso)))
      .sort((a, b) => chaveAvisoAptidao(a).localeCompare(chaveAvisoAptidao(b)))
      .map(({ animalId, descricao, motivos }) => ({ animalId, descricao, motivos: [...motivos].sort() }));
    const identidadeEnvio = JSON.stringify({ contexto, novo, nome, modeloInicioId, inicio, selecionados, diagnosticosIndividuais, cienciaSanitaria, ciencias: cienciasCanonicas, preparo });
    const chaveAtual = chavesEnvio.current.get(identidadeEnvio) ?? (chavesEnvio.current.size ? crypto.randomUUID() : chaveProgramacao);
    chavesEnvio.current.set(identidadeEnvio, chaveAtual);
    let programacaoCriada: { id: string } | undefined;
    if (novo === "participantes" && detalhe)
      await reqIatf(
        `/reproducao/programacoes/${detalhe.id}/participantes`,
        {
          chave: chaveAtual,
          propriedadeId: prop(),
          cienciaSanitaria,
          ...(temAutomaticas ? {automacoes:preparo!.entradas,revisaoRetroativa:preparo!.revisoes} : {}),
          animais: selecionados.map((animalId) => ({
            animalId,
            inicioPrevisto: dataHoraISO(inicio),
            ...(diagnosticosIndividuais[animalId]?{diagnosticoIndividualEm:diagnosticosIndividuais[animalId]}:{}),
          })),
        },
      );
    else try {
      programacaoCriada = await reqIatf<{ id: string }>("/reproducao/programacoes", {
        chave: chaveAtual,
        propriedadeId: prop(),
        nome,
        cienciaSanitaria,
        protocoloId,
        ...(previaInicio.avisosAptidao?.length
          ? { cienciaMotivosAptidao: cienciasCanonicas }
          : {}),
        ...(temAutomaticas ? {automacoes:preparo!.entradas,revisaoRetroativa:preparo!.revisoes} : {}),
        inicioPrevisto: dataHoraISO(inicio),
        animais: selecionados.map((animalId) => ({ animalId, ...(diagnosticosIndividuais[animalId]?{diagnosticoIndividualEm:diagnosticosIndividuais[animalId]}:{}) })),
      });
    } catch (erro) { if (erro instanceof Error && (("code" in erro && erro.code === "CONFLITO" && "campo" in erro && erro.campo === "cienciaMotivosAptidao") || erro.message.includes("Os avisos mudaram"))) { setCiencias([]); await conferirInicio(); } throw erro; }
    if (contextoAtual.current !== contexto) return;
    if (paginaProgramacao && !programacaoCriada?.id) throw new Error("A confirmação não retornou a identificação da programação. Confira a lista antes de tentar novamente.");
    setNovo(null);
    if (paginaProgramacao && programacaoCriada?.id) { liberarSaidaProgramacao.current = true; onAbrirProgramacao?.(programacaoCriada.id); return; }
    await carregar();
    if (detalhe) await abrir(detalhe.id);
  };
  const abrirCadastro = (p: CadastroProtocoloMeta, derivar: boolean) => {
    if (!ocupado) navegarPara(urlCadastroProtocolo("REPRODUTIVO", p.id, !derivar));
  };
  return (
    <div className="protocolos-pagina protocolos-superficie space-y-5">
      <ConfirmDialog open={confirmarSaida} title="Descartar programação?" message="A preparação ainda não foi salva." confirmLabel="Descartar" cancelLabel="Continuar editando" onConfirm={() => { setConfirmarSaida(false); resolverSaida.current?.(true); }} onCancel={() => { setConfirmarSaida(false); resolverSaida.current?.(false); }} />
      {!paginaProgramacao && <ErrorBox erro={erro} />}
      {modo === "operacao" && !programacaoId && !paginaProgramacao && <Panel>
        <div className="repro-consulta-titulo"><h2 className="sr-only">Protocolos</h2><div className="flex gap-1" role="group" aria-label="Situação dos protocolos">
          {[["", "Todos"], ["ABERTA", "Ativos"], ["ENCERRADA", "Histórico"]].map(([status, rotulo]) => <Button key={status} secondary={criterios.status !== status} aria-pressed={criterios.status === status} onClick={() => {
            setCriterios(c => ({ ...c, status })); setPaginaProgramacoes(1);
            const url = new URL(window.location.href);
            status ? url.searchParams.set("iatfStatus", status) : url.searchParams.delete("iatfStatus");
            window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
          }}>{rotulo}</Button>)}
        </div></div>
        <BarraConsulta edicaoFiltros={edicaoProgramacoes} campos={[
          { chave: "busca", conteudo: <CampoFiltro rotulo="Protocolo ou grupo"><input className={classeInput} aria-label="Buscar programação no filtro" value={edicaoProgramacoes.rascunho.busca} onChange={e=>edicaoProgramacoes.editar("busca",e.target.value)}/></CampoFiltro> },
          { chave: "situacao", conteudo: <CampoFiltro rotulo="Situação"><SelectCampo value={edicaoProgramacoes.rascunho.status} onValueChange={v=>edicaoProgramacoes.editar("status",v)}><option value="">Todas</option><option value="ABERTA">Aberta</option><option value="ENCERRADA">Encerrada</option></SelectCampo></CampoFiltro> },
          { chave: "ordem", conteudo: <CampoFiltro rotulo="Ordenar por"><SelectCampo value={edicaoProgramacoes.rascunho.ordem} onValueChange={v=>edicaoProgramacoes.editar("ordem",v)}><option value="RECENTES">Mais recentes</option><option value="NOME">Nome do grupo</option></SelectCampo></CampoFiltro> },
        ].map(c=>({...c,ativo:false,limpar:edicaoProgramacoes.limpar}))} criterios={criterios.status?[{id:"status",rotulo:criterios.status==="ABERTA"?"Aberta":"Encerrada",limpar:()=>{setCriterios(c=>({...c,status:""}));setPaginaProgramacoes(1);const u=new URL(window.location.href);u.searchParams.delete("iatfStatus");window.history.replaceState(window.history.state,"",u.pathname+u.search+u.hash);}}]:[]} acao={<>
          {podeLancar && !acaoProgramarNoCabecalho && <Button disabled={!sitioEfetivo || carregando || !!erroConsulta} onClick={() => { setNome(""); setNovo("programacao"); setChaveProgramacao(crypto.randomUUID()); setCienciaSanitaria(false); }}>Programar protocolo</Button>}
        </>}><BuscaLista rotulo="Buscar programação" placeholder="Protocolo ou grupo" valor={buscaProgramacao} onChange={v=>{setBuscaProgramacao(v);setPaginaProgramacoes(1);}}/></BarraConsulta>
        <div className="space-y-3">
          {carregando && (consultaVisivel
            ? <p role="status" className="rounded-lg bg-muted p-3 text-sm">Atualizando programações… Os dados confirmados continuam visíveis.</p>
            : <EsqueletoTabela label="Carregando programações" />)}
          <ErrorBox erro={erroConsulta} />
          {erroConsulta && <Button secondary onClick={() => void carregar()}>Tentar novamente</Button>}
          <ListaProtocolosReprodutivos itens={filtradas} sitio={sitioEfetivo ?? undefined} aoAbrir={id => onAbrirProgramacao ? onAbrirProgramacao(id) : void abrir(id)} />
          {(consultaVisivel?.total ?? 0)>10&&<Paginacao paginaAtual={paginaLista} totalPaginas={paginasProgramacoes} totalItens={consultaVisivel?.total ?? 0} itensPorPagina={10} onPaginaChange={setPaginaProgramacoes} rotulo="programações" idSelect="pagina-programacoes-iatf"/>}
          {!carregando && !erroConsulta && consultaVisivel && !!buscaProgramacao.trim() && !programacoes.length && <Empty>Nenhuma programação encontrada com esta busca. Ajuste os critérios para consultar outras programações.</Empty>}
          {!carregando &&
            !erroConsulta &&
            consultaVisivel &&
            !programacoes.length && !buscaProgramacao.trim() && (
              <Empty>
                <div className="space-y-3">
                  <p className="font-semibold text-ink">
                    {sitioEfetivo
                      ? "Nenhuma programação neste sítio."
                      : "Nenhuma programação no contexto consultado."}
                  </p>
                  
                  {!sitioEfetivo ? (
                    <p>Selecione um sítio para criar uma programação.</p>
                  ) : null}
                </div>
              </Empty>
            )}
        </div>
      </Panel>}
      {modo === "operacao" && detalheAtual?.carregando && (
        detalhe
          ? <p role="status" className="rounded-lg border bg-card p-4 text-sm">Atualizando programação…</p>
          : <EsqueletoFicha label="Carregando programação" />
      )}
      {modo === "operacao" && detalheAtual?.erro && (
        <div className="rounded-lg border bg-card p-4">
          <ErrorBox erro={detalheAtual.erro} />
          <Button secondary onClick={() => void abrir(detalheAtual.id)}>
            Tentar abrir novamente
          </Button>
        </div>
      )}
      {modo === "operacao" && detalhe && (
        <div className="repro-programacao-detalhe pec-ficha ficha-v4 ficha-animal-geral">
          <header className="ficha-animal-cabecalho">
            <div className="ficha-animal-ilustracao bg-accent text-primary"><ClipboardList size={36} strokeWidth={1.6}/></div>
            <div className="ficha-animal-identidade">
              <h2 className="ficha-animal-identificacao">
                <span className="ficha-animal-brinco">{detalhe.nome}</span>
                <span className="ficha-animal-nome">{detalhe.protocolo.nome}</span>
              </h2>
              <ul className="col-span-full flex flex-wrap items-center gap-2" aria-label="Dados da programação">
                <li><Pill>Versão {detalhe.protocolo.versao}</Pill></li>
                <li><Pill>Início {horarioIatf(detalhe.inicioReferencia, detalhe.precisaoTemporal).replace(" · horário não informado", "")}</Pill></li>
                <li><Pill>{detalhe.participantesTotal ?? "—"} {detalhe.participantesTotal === 1 ? "participante" : "participantes"}</Pill></li>
                <li><Pill tone={detalhe.status === "ABERTA" && !protocoloConcluido(detalhe) ? "green" : "neutral"}>
                  {protocoloConcluido(detalhe) ? (detalhe.contagens.atendidos > 0 ? "Concluída" : "Encerrada") : detalhe.status === "ABERTA" ? "Em andamento" : detalhe.status === "ENCERRADA" ? "Encerrada" : "A conferir"}
                </Pill></li>
              </ul>
            </div>
          </header>

          {!onFecharDetalhe && <div className="mb-3 flex justify-end"><Button secondary onClick={() => { void executarComGuardaNavegacao(() => { aberturaAtual.current++; setLeituraDetalhe(null); setDetalhe(null); }); }}>Fechar detalhes</Button></div>}
          <OperacaoProtocolo aoRetirar={podeLancar && detalhe.status === "ABERTA" && detalhe.propriedadeId === sitioEfetivo ? id => { setAcao({tipo:"retirada",id}); setMotivo(""); } : undefined} ocultarCabecalho programacaoId={detalhe.id} propriedadeId={sitioEfetivo ?? undefined} podeLancar={podeLancar} revisao={operacaoRevisao}

            gestao={<ParticipacoesProgramacao
              podeRevisarBloqueio={podeLancar && sitioEfetivo != null && detalhe.propriedadeId === sitioEfetivo && detalhe.status === "ABERTA"}
              aoRevisarBloqueio={() => {
                setOperacaoRevisao(v => v + 1);
                void Promise.all([abrir(detalhe.id), onMudou?.()]);
              }}
              acoes={podeLancar && sitioEfetivo != null && detalhe.propriedadeId === sitioEfetivo && detalhe.status === "ABERTA" ? <Button secondary onClick={() => { setNovo("participantes"); setChaveProgramacao(crypto.randomUUID()); setInicio(""); setSelecionados([]); setCienciaSanitaria(false); }}>Adicionar ou reintegrar participantes</Button> : undefined} key={`participacoes:${detalhe.id}:${sitioEfetivo}`} id={detalhe.id} propriedadeId={sitioEfetivo ?? undefined} revisao={operacaoRevisao} aoRetirar={podeLancar && detalhe.status === "ABERTA" && detalhe.propriedadeId === sitioEfetivo ? id => { setAcao({tipo:"retirada",id}); setMotivo(""); } : undefined}/>}

            aoSalvar={() => { setOperacaoRevisao(v => v + 1); void Promise.all([detalhe ? abrir(detalhe.id) : Promise.resolve(), onMudou?.()]); }}
            regularizacao={(t, aoSalvar) => t.propriedadeId ? <RegularizarOrigem path={`/reproducao/tarefas-iatf/${t.id}/regularizacao`} propriedadeId={t.tarefaOrigem.propriedadeRegularizacaoId ?? t.propriedadeId} consumoMantido={consumoMantidoUltimaAnulacao(t.tarefaOrigem.historicoRegularizacao)} onMudou={async () => { aoSalvar(); await onMudou?.(); }} /> : null}
          />
        </div>
      )}
      {modo === "cadastros" && <CatalogoModelosProtocolos tipo="REPRODUTIVO" protocolos={protocolos}
        total={consultaVisivel?.protocolosTotal ?? 0} pagina={consultaVisivel?.protocolosPagina ?? paginaProtocolos}
        carregando={carregando} erro={erroConsulta} ocupado={ocupado} podeLancar={podeLancar}
        busca={buscaProtocolos} situacao={situacaoProtocolos}
        onBusca={valor=>{setBuscaProtocolos(valor);setPaginaProtocolos(1);}}
        onSituacao={valor=>{setSituacaoProtocolos(valor);setPaginaProtocolos(1);}} onPagina={setPaginaProtocolos}
        onRecarregar={()=>void carregar()} onNovo={()=>navegarPara(urlCadastroProtocolo("REPRODUTIVO"))}
        onNovaVersao={p=>abrirCadastro(p,true)} onConcluir={p=>abrirCadastro(p,false)}
        onInativar={p=>void executar(async()=>{await reqIatf(`/reproducao/protocolos/${p.id}/inativar`,{});await carregar();})}/>}
      {novo && (
        <SuperficieProgramacao
          pagina={programacaoGuiada}
          passo={passo}
          passoLiberado={passoLiberado}
          participantes={selecionados.length}
          onPasso={mudarPasso}
          assunto={nome}
          modelo={modeloEscolhido ? `${modeloEscolhido.nome} · versão ${modeloEscolhido.versao}` : "Modelo a selecionar"}
          resumo={<dl className="programacao-resumo">
            <div><dt>Sítio</dt><dd><NomeSitioProgramacao id={sitioEfetivo}/></dd></div>
            <div><dt>Início previsto</dt><dd>{inicio ? horarioIatf(dataHoraISO(inicio), inicio.includes("T") ? "HORA" : "DIA").replace(" · horário não informado", "") : "Não definido"}</dd></div>
            <div><dt>Participantes</dt><dd>{selecionados.length} {selecionados.length === 1 ? "animal" : "animais"}</dd></div>
            {estrutura && <div><dt>Estrutura</dt><dd>{estrutura.etapas} {estrutura.etapas === 1 ? "etapa" : "etapas"} · {estrutura.procedimentos} {estrutura.procedimentos === 1 ? "procedimento" : "procedimentos"}</dd></div>}
          </dl>}
          aberto
         
          titulo={novo === "participantes" ? "Adicionar ou reintegrar participantes" : "Programar protocolo"}
          onFechar={() => { if (paginaProgramacao) void executarComGuardaNavegacao(() => onCancelarProgramacao?.()); else setNovo(null); }}
          bloqueado={ocupado}
          rodape={
            <>
              {programacaoGuiada ? <>
                <Button type="button" secondary disabled={ocupado} onClick={() => { if (passo > 0) mudarPasso(passo - 1); else void executarComGuardaNavegacao(() => onCancelarProgramacao?.()); }}>Voltar</Button>
                {passo < 3
                  ? <Button type="button" disabled={ocupado} onClick={() => mudarPasso(passo + 1)}>{passo === 0 ? "Ir para animais" : passo === 1 ? "Conferir insumos" : "Ir para conferência"}</Button>
                  : <Button type="button" onClick={() => void executarNaProgramacao(enviarProgramacao)} disabled={ocupado || !previaInicio || !!previaInicio.impedimentos?.length || avisosSemCiencia}>Confirmar programação</Button>}
              </> : <>{previaInicio && <Button secondary disabled={ocupado} onClick={() => setConferenciaInicio(null)}>Editar preparação</Button>}<Button type="submit" form="novo-iatf" disabled={ocupado || !modeloInicio.etapas || !automacaoPronta || !selecionados.length || !!previaInicio?.impedimentos?.length}> {previaInicio ? "Confirmar programação" : "Conferir calendário"}</Button></>}
            </>
          }
        >
          <form
            id="novo-iatf"
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!programacaoGuiada) void executar(enviarProgramacao);
            }}
          >
            <ErrorBox erro={erro} />
            <fieldset className={(!paginaProgramacao && previaInicio) || (paginaProgramacao && passo >= 2) ? "hidden" : "grid gap-4"} hidden={(!paginaProgramacao && !!previaInicio) || (paginaProgramacao && passo >= 2)} disabled={(!paginaProgramacao && !!previaInicio) || (paginaProgramacao && passo >= 2) || ocupado}>
            <section hidden={paginaProgramacao && passo !== 0} className={paginaProgramacao ? "programacao-bloco programacao-identificacao" : "contents"}>
            {paginaProgramacao && <h2>Identificação e calendário</h2>}
            <div className={paginaProgramacao ? "programacao-campos" : "contents"}>
            {novo !== "participantes" && (
              <label className="text-sm">
                Nome
                <input
                  id={programacaoGuiada ? `${idIdentificacao}-nome` : undefined}
                  aria-label="Nome"
                  aria-invalid={errosCampos?.campo === "nome" || undefined}
                  aria-describedby={errosCampos?.campo === "nome" ? `${idIdentificacao}-nome-erro` : undefined}
                  className={classeInput}
                  required
                  minLength={2}
                  value={nome}
                  onChange={(e) => { setNome(e.target.value); limparErroIdentificacao("nome"); }}
                />
                {errosCampos?.campo === "nome" && <CampoErro id={`${idIdentificacao}-nome-erro`}>{errosCampos.mensagem}</CampoErro>}
              </label>
            )}
                {novo !== "participantes" && (
                  paginaProgramacao ? <EscolhaModeloProgramacao id={`${idIdentificacao}-modelo`}
                    erroCampo={errosCampos?.campo === "modelo" ? errosCampos.mensagem : undefined}
                    modeloAtual={modeloEscolhido} onEscolhido={setModeloEscolhido} valor={protocoloId} propriedadeId={sitioEfetivo ?? undefined}
                    onChange={id => { setProtocoloId(id); setCienciaSanitaria(false); limparErroIdentificacao("modelo"); }} />
                  : <SeletorVersaoProtocolo tipo="REPRODUTIVO" rotulo="Versão publicada" valor={protocoloId} propriedadeId={sitioEfetivo ?? undefined} onChange={setProtocoloId} />
                )}
                <CampoDataIatf rotulo="Início previsto" valor={inicio} id={programacaoGuiada ? `${idIdentificacao}-inicio` : undefined}
                  erro={errosCampos?.campo === "inicio" ? errosCampos.mensagem : undefined}
                  onChange={valor => { setInicio(valor); if (paginaProgramacao) { setCienciaSanitaria(false); limparErroIdentificacao("inicio"); } }}
                  className={paginaProgramacao ? "programacao-data" : undefined} />
                {modeloInicioId && !modeloInicio.etapas && !modeloInicio.erro && <p role="status">Carregando etapas da versão…</p>}
                {paginaProgramacao && modeloInicio.etapas && <EstruturaModeloProgramacao key={modeloInicioId} etapas={modeloInicio.etapas}/>}
                <ErrorBox erro={modeloInicio.erro}/>
                {modeloInicio.erro && <Button secondary onClick={modeloInicio.recarregar}>Atualizar etapas</Button>}
                </div></section>
                <section hidden={paginaProgramacao && passo !== 1} className={paginaProgramacao ? "programacao-bloco" : "contents"}>
                {(!paginaProgramacao || cienciaSanitaria || haImpedimentoSanitario || selecionados.some(id => comRestricao.has(id)) || /sanitári|sanitari/i.test(erro ?? "")) && <label className="text-sm">
                  <input
                    type="checkbox"
                    checked={cienciaSanitaria}
                    onChange={(e) => setCienciaSanitaria(e.target.checked)}
                  />{" "}
                  Confirmo ciência dos alertas sanitários configurados para
                  estes animais, quando aplicáveis.
                </label>}
                {!paginaProgramacao && <p className="text-sm">Participantes: {selecionados.length}{novo === "participantes" ? "/100" : ""}</p>}
                {!paginaProgramacao ? <ListaRascunho itens={animais} rotulo="animais disponíveis" texto={a => `${a.brinco} ${a.nome ?? ""}`} renderizar={a => <label key={a.animalId}><input type="checkbox" checked={selecionados.includes(a.animalId)} disabled={novo === "participantes" && !selecionados.includes(a.animalId) && selecionados.length >= 100} onChange={e => setSelecionados(e.target.checked ? [...selecionados, a.animalId] : selecionados.filter(id => id !== a.animalId))}/>{a.brinco} {a.nome}</label>}/> : <>
                  <section className="grid gap-3" aria-label="Seleção de participantes">
                    <header className="programacao-participantes-cabecalho">
                      <h2>Animais selecionados</h2>
                      {sitioEfetivo && <SelecaoAnimaisProgramacao key={sitioEfetivo} propriedadeId={sitioEfetivo}
                        data={inicio.slice(0, 10)} inicio={inicio} selecionados={selecionados}
                        onSelecionados={ids => { setSelecionados(ids); setCienciaSanitaria(false); setMarcados([]); setRetirados([]); }}
                        onIdentificados={receberIdentificados} />}
                    </header>
                    {selecionados.length ? <>
                      <TabelaParticipantesProgramacao animais={selecionados.map(id => {
                        const animal = animaisConhecidos.get(id);
                        return { id, brinco: animal?.brinco ?? "Animal selecionado", nome: animal?.nome ?? null, loteNome: animal?.loteNome, aviso: animal?.aviso, aptidao: animal?.aptidao };
                      })} aptidaoCompacta marcados={marcados} onMarcar={setMarcados} />
                      {!!marcados.length && <div><Button type="button" danger onClick={() => setConfirmarRetirada(true)}>Retirar marcados ({marcados.length})</Button></div>}
                    </> : <p className="text-sm text-muted-foreground">Nenhum animal selecionado.</p>}
                  </section>
                  {(!sitioEfetivo || !inicio) && <p>Informe a data de início para consultar os animais no sítio.</p>}
                </>}
                {paginaProgramacao && !!retirados.length && <Button type="button" secondary onClick={() => { setSelecionados(ids => [...ids, ...retirados.filter(id => !ids.includes(id))]); setCienciaSanitaria(false); setRetirados([]); }}>Desfazer última retirada ({retirados.length})</Button>}
                <ConfirmDialog open={confirmarRetirada} title="Retirar animais do grupo?" message={<div className="grid gap-3">
                  <p>{marcados.length} {marcados.length === 1 ? "animal será retirado." : "animais serão retirados."}</p>
                  <div className="max-h-[min(45dvh,24rem)] overflow-y-auto">
                    <TabelaParticipantesProgramacao animais={animaisMarcados} compactaAviso />
                  </div>
                </div>} confirmLabel="Retirar" tone="danger" focoInicial="cancelar" onCancel={() => setConfirmarRetirada(false)} onConfirm={() => { setSelecionados(ids => ids.filter(id => !marcados.includes(id))); setCienciaSanitaria(false); setRetirados(marcados); setMarcados([]); setConfirmarRetirada(false); }}/>

                {!paginaProgramacao && <DatasDiagnosticoIndividual animais={selecionados.map(id=>({id,brinco:animaisConhecidos.get(id)?.brinco??"Animal selecionado",nome:animaisConhecidos.get(id)?.nome}))} valores={diagnosticosIndividuais} onChange={(id,data)=>{setDiagnosticosIndividuais(v=>({...v,[id]:data}));setChaveProgramacao(crypto.randomUUID());}}/>}
                {temAutomaticas && modeloInicio.etapas && sitioEfetivo != null && selecionados.length > 0 && <PreparacaoAutomacao protocoloId={modeloInicioId} etapas={modeloInicio.etapas} animais={selecionados.map(id=>({id,brinco:animaisConhecidos.get(id)?.brinco??id}))} propriedadeId={sitioEfetivo} inicio={inicio} onChange={receberPreparo}/>}
                </section>
            </fieldset>
            {paginaProgramacao && passo === 2 && previaInicio?.consumoPrevisto && <ConsumoProgramacao consumo={previaInicio.consumoPrevisto} total={selecionados.length}/>}
            {previaInicio && (!paginaProgramacao || passo === 3) && <section className="programacao-conferencia" aria-label="Conferência do início coletivo">

              {paginaProgramacao && <section className="programacao-bloco programacao-avisos-grupo" aria-label="Avisos do grupo">
                <h3>Avisos do grupo</h3>
                {!previaInicio.impedimentos?.length && !previaInicio.avisosAptidao?.length && <p>Nenhum aviso de aptidão para os animais selecionados.</p>}
                <ImpedimentosProgramacao itens={previaInicio.impedimentos ?? []} animais={previaInicio.participantes}/>
                <AvisosProgramacao aceitos={ciencias} avisos={previaInicio.avisosAptidao ?? []} animais={previaInicio.participantes} onCiencia={receberCiencias}/>
                <aside className="programacao-conferencia-aviso"><div><p><strong>Diagnóstico de gestação (DG)</strong></p><p>{resumoDg} A data depende do registro da tentativa.</p></div></aside>
                {(temAutomaticas || previaInicio.avisos.length > 0) && <aside className="programacao-conferencia-aviso" aria-label="Avisos da confirmação">
                  <Info size={16} aria-hidden />
                  <div>{temAutomaticas && <p>As etapas automáticas serão autorizadas.</p>}{previaInicio.avisos.map(aviso => <p key={aviso}>{aviso}</p>)}</div>
                </aside>}
              </section>}

              <section className="programacao-bloco">
                <header className="programacao-conferencia-cabecalho">
                  <CalendarDays size={20} aria-hidden />
                  <div>
                    <h3>Calendário previsto</h3>
                    <p>{novo === "participantes" ? "Inclusão no grupo" : nome}
                      {!paginaProgramacao && <> · {previaInicio.protocolo.nome} · versão {previaInicio.protocolo.versao}</>}
                    </p>
                  </div>
                  <span className="programacao-conferencia-total">{previaInicio.totalGrupos ?? previaInicio.total} {(previaInicio.totalGrupos ?? previaInicio.total) === 1 ? "etapa" : "etapas"} · {previaInicio.total} {previaInicio.total === 1 ? "procedimento" : "procedimentos"}</span>
                </header>
              <CalendarioProgramacao grupos={(paginaProgramacao ? previaInicio.todosGrupos : previaInicio.grupos) ?? previaInicio.itens.map(p => ({ id: p.id, nome: p.nome, legado: true, procedimentos: [p] }))} modo={id => { const revisoes = preparo?.revisoes.filter(r => r.etapaId === id) ?? []; return revisoes.length ? <span>{revisoes.map(r => <span className="block" key={`${r.animalId}:${r.etapaId}`}>{animaisConhecidos.get(r.animalId)?.brinco ?? "Animal selecionado"}: {r.decisao === "DISPENSAR" ? "Dispensa preparada" : "Registro manual"} · {r.motivo}</span>)}</span> : modeloInicio.etapas?.find(e => e.id === id)?.momento?.politicaExecucao === "AUTOMATICA_EXCECAO" ? "Execução automática" : "Confirmação obrigatória"; }}/>
                {!paginaProgramacao && (previaInicio.totalGrupos ?? previaInicio.total) > 10 && <Paginacao paginaAtual={previaInicio.paginaGrupos ?? previaInicio.pagina} totalPaginas={Math.ceil((previaInicio.totalGrupos ?? previaInicio.total) / 10)}
                  totalItens={previaInicio.totalGrupos ?? previaInicio.total} itensPorPagina={10}
                  onPaginaChange={p => void executar(async () => { await conferirInicio(p); return false; })}
                  rotulo="etapas previstas" idSelect="previa-coletiva-etapas" />}
              </section>
              <section className="programacao-bloco">
                <header className="programacao-conferencia-cabecalho">
                  <Users size={20} aria-hidden />
                  <h3>Participantes</h3>
                  <span className="programacao-conferencia-total">{previaInicio.participantes.length} {previaInicio.participantes.length === 1 ? "animal" : "animais"}</span>
                </header>
                {Object.entries(diagnosticosIndividuais).filter(([id]) => previaInicio.participantes.some(a => a.id === id)).map(([id, data]) => <p key={id}>DG individual legado · {previaInicio.participantes.find(a => a.id === id)?.brinco}: {data.split("-").reverse().join("/")}</p>)}
                {paginaProgramacao && <p>Contexto em {previaInicio.dataReferenciaContexto?.split("-").reverse().join("/") ?? "data não informada"}.</p>}
                <TabelaParticipantesProgramacao contexto={paginaProgramacao} animais={previaInicio.participantes.map(a => ({ ...a, aviso: previaInicio.avisosAptidao?.find(aviso => aviso.animalId === a.id)?.descricao ?? previaInicio.impedimentos?.find(item => item.animalId === a.id)?.descricao }))}/>
              </section>
              <div>{previaInicio.consumoPrevisto && <ConsumoProgramacao consumo={previaInicio.consumoPrevisto} total={selecionados.length}/>}</div>
              {!paginaProgramacao && <div>
              <ImpedimentosProgramacao itens={previaInicio.impedimentos ?? []} animais={previaInicio.participantes}/>
              <AvisosProgramacao aceitos={ciencias} avisos={previaInicio.avisosAptidao ?? []} animais={previaInicio.participantes} onCiencia={receberCiencias}/>
              </div>}
              {!paginaProgramacao && (temAutomaticas || previaInicio.avisos.length > 0) && <aside className="programacao-conferencia-aviso" aria-label="Avisos da confirmação">
                <Info size={16} aria-hidden />
                <div>
                  {temAutomaticas && <p>As etapas automáticas serão autorizadas.</p>}
                  {previaInicio.avisos.map(aviso => <p key={aviso}>{aviso}</p>)}
                </div>
              </aside>}
            </section>}
          </form>
        </SuperficieProgramacao>
      )}
      {acao && (
        <PainelCadastro icon={Syringe}
          aberto
          titulo={
            acao.tipo === "inicio"
              ? "Confirmar início efetivo"
              : acao.tipo === "retirada"
                ? "Retirar participação"
                : "Revisar data da etapa"
          }
          onFechar={() => setAcao(null)}
          bloqueado={ocupado}
          rodape={
            <>
              <Button type="submit" form="acao-iatf" disabled={ocupado}>
                Confirmar
              </Button>
            </>
          }
        >
          <form
            id="acao-iatf"
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void executar(async () => {
                await reqIatf(
                  `/reproducao/${acao.tipo === "revisao" ? "tarefas-iatf" : "participantes-iatf"}/${acao.id}/${acao.tipo === "inicio" ? "inicio" : acao.tipo === "retirada" ? "retirada" : "reprogramacao"}`,
                  acao.tipo === "inicio"
                    ? {
                        propriedadeId: prop(),
                        inicioEfetivo: dataHoraISO(dataHora),
                        cienciaSanitaria,
                      }
                    : acao.tipo === "retirada"
                      ? { propriedadeId: prop(), motivo }
                      : {
                          propriedadeId: prop(),
                          previstaEm: dataHoraISO(dataHora),
                          motivo,
                        },
                );
                setAcao(null);
                if (detalhe) await abrir(detalhe.id);
              });
            }}
          >
            <ErrorBox erro={erro} />
            {acao.tipo !== "retirada" && (
              <CampoDataIatf rotulo="Data" valor={dataHora} onChange={setDataHora} />
            )}
            {acao.tipo === "inicio" && (
              <label className="text-sm">
                <input
                  type="checkbox"
                  checked={cienciaSanitaria}
                  onChange={(e) => setCienciaSanitaria(e.target.checked)}
                />{" "}
                Ciência dos alertas sanitários configurados, quando aplicáveis.
              </label>
            )}
            {acao.tipo !== "inicio" && (
              <>
                
                <label className="text-sm">
                  Motivo
                  <input
                    className={classeInput}
                    minLength={5}
                    required
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                  />
                </label>
              </>
            )}
          </form>
        </PainelCadastro>
      )}

    </div>
  );
}

export function PlanoEtapa({
  etapa,
  propriedadeId,
  contratoNovo,
  tipoDefinido,
  bloquearTipoAvaliacao,
  containerPopover,
  onChange,
}: {
  bloquearTipoAvaliacao?: boolean;
  containerPopover?: HTMLElement | null;
  contratoNovo?: boolean;
  tipoDefinido?: boolean;
  etapa: EtapaIatf;
  propriedadeId?: number;
  onChange: (e: EtapaIatf) => void;
}) {
  if (etapa.tipo === "EXAME") return <SelectBuscavel containerPopover={containerPopover} contentClassName={containerPopover ? "z-[1350]" : undefined} buscar={opcoesProtocolo({ opcao: "TIPO_EXAME", origem: "SANITARIO", propriedadeId })} rotulo="Exame sanitário planejado" valor={etapa.planoExame?.tipoExameId ?? ""} onChange={tipoExameId => onChange({ ...etapa, planoExame: tipoExameId ? { tipoExameId } : undefined })}/>;
  if (etapa.tipo === "APLICACAO") {
    const p = etapa.planoAplicacao;
    const alterar = (
      campos: Partial<NonNullable<EtapaIatf["planoAplicacao"]>>,
    ) =>
      onChange({
        ...etapa,
        planoAplicacao: {
          produtoId: p?.produtoId ?? "",
          dose: p?.dose ?? "",
          unidadeDose: p?.unidadeDose ?? "ML",
          via: p?.via ?? null,
          tipoAplicacaoId: p?.tipoAplicacaoId,
          ...campos,
        },
      });
    return (
      <div className="col-span-full grid gap-3 sm:grid-cols-2">
        <SeletorProdutoRemoto detalhe={detalheProdutoSanitario} chaveEscopo={propriedadeId} buscar={opcoesProtocolo({ opcao: "PRODUTO", origem: "SANITARIO", propriedadeId })} rotulo="Produto planejado" valor={p?.produtoId ?? ""} onChange={(produtoId, produto) => produtoId ? alterar({ produtoId, dose: produtoId === p?.produtoId ? p.dose : "", unidadeDose: produtoId === p?.produtoId ? p.unidadeDose : (produto?.unidade ?? "ML") as UnidadeMedida, via: produtoId === p?.produtoId ? p.via : produto?.perfilSanitario?.viaPadrao ?? null, tipoAplicacaoId: produtoId === p?.produtoId ? p.tipoAplicacaoId : produto?.perfilSanitario?.tipoAplicacaoId ?? null }) : onChange({ ...etapa, planoAplicacao: undefined })}/>
        <label>
          Dose planejada
          <input
            className={classeInput}
            type="number"
            min="0.001"
            step="0.001"
            value={p?.dose ?? ""}
            required={!!p}
            onChange={(e) => alterar({ dose: e.target.value })}
          />
        </label>
        <label>
          Unidade da dose (do produto)
          <input className={classeInput} readOnly value={p?.produtoId ? p.unidadeDose : ""} />
        </label>
      </div>
    );
  }
  if (etapa.tipo === "TENTATIVA") {
    if (contratoNovo) return <div className="col-span-full grid gap-3">{!tipoDefinido && <label>Procedimento de reprodução<SelectCampo required className={classeInput} value={etapa.tentativaTipo ?? etapa.planoTentativa?.tipo ?? ""} onValueChange={(valor) => onChange({ ...etapa, tentativaTipo: valor as "IA" | "TE", planoTentativa: undefined })}><option value="" disabled>Selecione o procedimento</option><option value="IA">Inseminação artificial</option><option value="TE">Transferência de embrião</option></SelectCampo></label>}</div>;
    const p = etapa.planoTentativa;
    const alterar = (
      campos: Partial<NonNullable<EtapaIatf["planoTentativa"]>>,
    ) =>
      onChange({
        ...etapa,
        planoTentativa: {
          tipo: p?.tipo ?? "IA",
          materialId: p?.materialId ?? "",
          quantidade: p?.quantidade ?? 0,
          ...campos,
        },
      });
    return (
      <div className="col-span-full grid gap-3 sm:grid-cols-2">
        <label>
          Tentativa planejada
          <SelectCampo
            className={classeInput}
            value={p?.tipo ?? "IA"}
            onValueChange={(valor) =>
              alterar({ tipo: valor as "IA" | "TE", materialId: "" })
            }
          >
            <option value="IA">Inseminação artificial</option>
            <option value="TE">Transferência de embrião</option>
          </SelectCampo>
        </label>
        <SelectBuscavel containerPopover={containerPopover} contentClassName={containerPopover ? "z-[1350]" : undefined} buscar={opcoesProtocolo({ opcao: "MATERIAL", origem: "REPRODUTIVO", tipoTentativa: p?.tipo ?? "IA", propriedadeId })} rotulo="Material planejado" valor={p?.materialId ?? ""} onChange={materialId => materialId ? alterar({ materialId }) : onChange({ ...etapa, planoTentativa: undefined })}/>
        <label>
          Quantidade planejada
          <input
            className={classeInput}
            type="number"
            min="0.001"
            step="0.001"
            required={!!p}
            value={p?.quantidade || ""}
            onChange={(e) => alterar({ quantidade: Number(e.target.value) })}
          />
        </label>
      </div>
    );
  }
  if (etapa.tipo === "AVALIACAO")
    return (
      <div className="col-span-full grid gap-3">
      <SelectBuscavel containerPopover={containerPopover} contentClassName={containerPopover ? "z-[1350]" : undefined} buscar={opcoesProtocolo({ opcao: "TIPO_EXAME", origem: "REPRODUTIVO", propriedadeId })} rotulo="Tipo de exame reprodutivo" valor={etapa.planoAvaliacao?.tipoExameId ?? ""} onChange={tipoExameId => onChange({ ...etapa, planoAvaliacao: { tipo: etapa.planoAvaliacao?.tipo ?? "DIAGNOSTICO", tipoExameId: tipoExameId || undefined } })}/>
      <label>
        Avaliação planejada
        <SelectCampo
          className={classeInput}
          value={etapa.planoAvaliacao?.tipo ?? ""}
          disabled={bloquearTipoAvaliacao}
          onValueChange={(valor) =>
            onChange({
              ...etapa,
              planoAvaliacao: valor
                ? {
                    tipoExameId: etapa.planoAvaliacao?.tipoExameId,
                    tipo: valor as
                      | "DIAGNOSTICO"
                      | "RECONFIRMACAO"
                      | "SEXAGEM",
                  }
                : undefined,
            })
          }
        >
          <option value="">Não definida</option>
          <option value="DIAGNOSTICO">
            Diagnóstico, resultado a registrar
          </option>
          <option value="RECONFIRMACAO">
            Reconfirmação de gestação conhecida
          </option>
          <option value="SEXAGEM">Sexagem de gestação conhecida</option>
        </SelectCampo>
      </label></div>
    );
  return null;
}
export function OrientacaoTemporalEtapa({etapa,onChange}:{etapa:EtapaIatf;onChange:(e:EtapaIatf)=>void}){
 const r=etapa.orientacaoTemporal;const mudar=(v:Partial<NonNullable<EtapaIatf["orientacaoTemporal"]>>)=>r&&onChange({...etapa,orientacaoTemporal:{...r,...v}});
 return <fieldset className="space-y-2 rounded border p-3"><legend>Orientação temporal desta etapa </legend><label className="flex gap-2"><input type="checkbox" checked={!!r} onChange={e=>onChange({...etapa,orientacaoTemporal:e.target.checked?{versao:1,efeito:"ALERTA",referencia:"INICIO_EFETIVO",intervaloHoras:etapa.unidade==="HORAS"?etapa.intervalo:etapa.intervalo*24,toleranciaAntesMinutos:0,toleranciaDepoisMinutos:0}:undefined})}/>Configurar alerta de intervalo</label>{r&&<><label>Referência<SelectCampo className={classeInput} value={r.referencia} onValueChange={(valor) =>mudar({referencia:valor as typeof r.referencia})}><option value="INICIO_EFETIVO">Início efetivo</option><option value="ETAPA_ANTERIOR">Execução válida da etapa anterior</option></SelectCampo></label>{([["intervaloHoras","Intervalo (horas)"],["toleranciaAntesMinutos","Tolerância antes (minutos)"],["toleranciaDepoisMinutos","Tolerância depois (minutos)"]] as const).map(([campo,label])=><label key={campo}>{label}<input className={classeInput} type="number" required min={0} step={campo==="intervaloHoras"?"any":1} value={r[campo]} onChange={e=>mudar({[campo]:Number(e.target.value)})}/></label>)}</>}</fieldset>;
}

const passosProgramacao = ["Protocolo", "Animais", "Insumos", "Conferência"];

function SuperficieProgramacao({ pagina, passo, passoLiberado, participantes, onPasso, assunto, modelo, resumo, ...props }: ComponentProps<typeof PainelCadastro> & {
  pagina: boolean;
  passo: number;
  passoLiberado: number;
  participantes: number;
  onPasso: (passo: number) => void;
  assunto: string;
  modelo: string;
  resumo: import("react").ReactNode;
}) {
  const conteudo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pagina || !conteudo.current) return;
    conteudo.current.scrollTop = 0;
    conteudo.current.focus();
  }, [pagina, passo]);
  if (!pagina) return <PainelCadastro {...props} />;
  return <section className="programar-protocolo" aria-label={props.titulo}>
    <header className="programacao-cabecalho"><h1>{props.titulo}</h1></header>
    <div className="programacao-moldura">
      <nav aria-label="Etapas da programação">
        <ol className="programacao-passos">
          {passosProgramacao.map((nome, indice) => {
            const atual = passo === indice;
            const comGrupo = indice === 1 && participantes > 0;
            const concluido = !atual && indice <= passoLiberado && (indice !== 1 || comGrupo);
            return <li key={nome} data-concluido={concluido || undefined} data-preenchido={(comGrupo && !atual && !concluido) || undefined}>
              <button type="button" className="programacao-passo" aria-current={atual ? "step" : undefined}
                aria-label={comGrupo ? nome : undefined}
                aria-description={comGrupo ? (participantes === 1 ? "1 animal selecionado" : `${participantes} animais selecionados`) : undefined}
                disabled={props.bloqueado || indice > passoLiberado} onClick={() => onPasso(indice)}>
                <span aria-hidden="true">{concluido ? <Check size={14} /> : indice + 1}</span>{comGrupo ? `Animais (${participantes})` : nome}
              </button>
            </li>;
          })}
        </ol>
      </nav>
      <div className="programacao-layout">
        <div ref={conteudo} tabIndex={-1} className="programacao-conteudo" role="region" aria-label={passosProgramacao[passo]}>{props.children}</div>
        <aside className="programacao-revisao" aria-label="Resumo da programação">
          <div className="programacao-revisao-corpo">
            <h2>Resumo da programação</h2>
            <h3 className="programacao-revisao-nome">{assunto.trim() || "Sem nome"}</h3>
            <p className="programacao-revisao-modelo">{modelo}</p>
            {resumo}
          </div>
          <div className="programacao-acoes">{typeof props.rodape === "function" ? props.rodape(props.onFechar) : props.rodape}</div>
        </aside>
      </div>
    </div>
  </section>;
}

function chaveGrupoModelo(etapa: EtapaIatf & { id: string }) {
  return etapa.momento ? `momento:${etapa.momento.ordem}` : `acao:${etapa.id}`;
}

function EstruturaModeloProgramacao({ etapas }: { etapas: Array<EtapaIatf & { id: string }> }) {
  const grupos = new Map<string, { nome: string; etapas: Array<EtapaIatf & { id: string }> }>();
  for (const etapa of etapas) {
    const chave = chaveGrupoModelo(etapa);
    const grupo = grupos.get(chave) ?? { nome: etapa.momento?.nome ?? "Sem etapa agrupada", etapas: [] };
    grupo.etapas.push(etapa); grupos.set(chave, grupo);
  }
  const [escolhida, setEscolhida] = useState("");
  const grupo = grupos.get(escolhida) ?? grupos.values().next().value;
  return <div className="col-span-full grid gap-3"><h3>Etapas da versão publicada</h3><div role="group" aria-label="Etapas do modelo" className="flex flex-wrap gap-2">{[...grupos].map(([id, item]) => <Button type="button" key={id} secondary={item !== grupo} aria-pressed={item === grupo} onClick={() => setEscolhida(id)}>{item.nome}</Button>)}</div>{grupo && <TabelaFinanceira compacta rotulo={`Procedimentos · ${grupo.nome}`} itens={grupo.etapas} chaveDe={e => e.id} colunas={[{chave:"procedimento",titulo:"Procedimento",principal:true,celula:e=>e.nome},{chave:"intervalo",titulo:"Intervalo",celula:e=>`${e.unidade === "HORAS" ? "H" : "D"}${e.intervalo}${e.momento?.horarioPadrao ? ` · ${e.momento.horarioPadrao}` : ""}`}]}/>}</div>;
}

function NomeSitioProgramacao({id}: {id: number | null}) {
  const {data, loading} = usePropriedades();
  return <>{data.find(sitio => sitio.id === id)?.nome ?? (loading ? "Consultando sítio…" : "Sítio selecionado")}</>;
}
