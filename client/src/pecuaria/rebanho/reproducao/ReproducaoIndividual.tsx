import { PrevisaoPartoModal } from "./PrevisaoPartoModal";
import { ModalRegistroReprodutivo } from "./ModalRegistroReprodutivo";
import { DadoReprodutivo, GradeReprodutiva, RodapeReprodutivo } from "./GradeReprodutiva";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { RegistrarPartoConferido } from "./RegistrarPartoConferido";
import { DeclararPartoModal, DetalhePartoDeclarado } from "./PartosDeclarados";
import { listarPartosDeclarados, type PartoDeclarado } from "./maternidade-api";
import { abrirPreparacaoIatf } from "./preparar-iatf";
import { Button } from "../../../components/ui/button";
import { consultarElegibilidade, type ElegibilidadeNaData } from "./elegibilidade-api";
import { FaseAtual } from "./FaseAtual";
import { nomeAvaliacao, nomeRetorno, retornoPrioritario } from "./CalendarioAvaliacoes";

import { DetalheParto } from "./DetalheParto";
import { listarDemandasAcompanhamento, type ResumoAcompanhamentos, type RetornoAvulso } from "./acompanhamento-api";
import { FormParticipacaoIndividual } from "../protocolos/FormParticipacaoIndividual";
import { navegarPara } from "../../../router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, HeartCrack, ScanHeart, ShieldPlus, Stethoscope, CalendarCheck, X, ChevronRight, HeartPulse, Baby, Target, History, ClipboardList, CircleDollarSign, Clock, Syringe, CalendarPlus } from "lucide-react";
import { ErrorBox } from "../../../financeiro/financeiro-ui";
import { getHojeISO, formatBRDateISO } from "../../../lib/hoje";
import { CustosDiretos } from "../custos/CustosDiretos";
import { podeEditarCustos } from "../custos/permissoes";
import { obterReproducao, type PainelReprodutivo } from "./api";
import { ResultadoReversao, type ComprovanteReversao } from "./ReversaoGestacao";
import { AcoesReprodutivas } from "./AcoesReprodutivas";
import { DetalheFato } from "./DetalheFato";
import { DemandasAcompanhamento, DetalheAcompanhamento, type DemandaAcompanhamento } from "./DemandasAcompanhamento";
import { ElegibilidadeAnimal } from "./ElegibilidadeAnimal";
import { FormReproducao, type AcaoReprodutiva } from "./FormReproducao";
import { HistoricoReprodutivo, materialDaTentativa } from "./HistoricoReprodutivo";
import { rotulosReprodutivos, type FatoHistorico } from "./fatos-historico";
import { chaveFato, diaFato, fatosDoAnimal, intervaloDoParto, montarHistoriaCiclo, tituloMarco } from "./ciclo-reprodutivo";
import { useConsultaHistoricoAnimal } from "./consulta-historico-animal";
import { ProtocolosReprodutivosAnimal, urlParticipacaoReprodutiva, useHistoricoProtocolosReprodutivos } from "./ProtocolosReprodutivosAnimal";
import { ContextoModalHistoria, VinculoModalHistoria } from "./ModalHistoriaCiclo";
import { fatoDaDemanda, indexarHistoria, tituloDetalheHistoria, vinculosHistoria } from "./vinculos-historia";
import "./reproducao-individual.css";
import { EsqueletoLista } from "../../../components/Esqueleto";
import { dataValida } from "./periodo-consulta";

const abasSecundarias = [
  { id: "aptidao", label: "Aptidão e restrições" },
  { id: "partos", label: "Partos e crias" },
  { id: "intervalos", label: "Intervalos" },
  { id: "custos", label: "Custos diretos" },
  { id: "gestacao", label: "Gestação" },
  { id: "protocolos", label: "Protocolos" },
] as const;

type AbaSecundaria = typeof abasSecundarias[number]["id"];

export type ReproducaoIndividualProps = { menuFicha?: {acoes: React.ReactNode; fechar: () => void}; animalId: string; identificacaoAnimal?: string; propriedadeId?: number | null; podeLancar: boolean; recarregarToken?: number; onSituacao?: (situacao: string | null) => void; onMudou?: () => void };
/** A identidade do contexto desmonta formulários e invalida leituras ao trocar animal/sítio. */
export function ReproducaoIndividual(props: ReproducaoIndividualProps) {
  return <ConteudoReproducao key={`${props.animalId}:${props.propriedadeId ?? "consolidado"}`} {...props}/>;
}
type QuadroHistoria = { chave: string; focoVinculo?: string };
const novoQuadro = (chave: string): QuadroHistoria => ({ chave });

function lerRegistroUrl() {
  const parametros = new URLSearchParams(window.location.search);
  return { fato: parametros.get("fatoId"), tentativa: parametros.get("tentativaId"), demanda: parametros.get("demandaId") };
}

function escreverRegistroUrl(chave?: string) {
  const url = new URL(window.location.href);
  url.searchParams.delete("fatoId");
  url.searchParams.delete("tentativaId");
  url.searchParams.delete("demandaId");
  if (chave) url.searchParams.set("fatoId", chave);
  if (url.href !== window.location.href) {
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }
}

function acionadorDoRegistro(chave: string) {
  const secao = document.getElementById("historico-reprodutivo-animal");
  return Array.from(secao?.querySelectorAll<HTMLElement>("[data-registro]") ?? [])
    .find(elemento => elemento.dataset.registro === chave) ?? null;
}

function ConteudoReproducao({ menuFicha, animalId, identificacaoAnimal, propriedadeId, podeLancar, recarregarToken = 0, onSituacao, onMudou }: ReproducaoIndividualProps) {
  const [consultaHistorico, atualizarConsultaHistorico] = useConsultaHistoricoAnimal();
  const [abaSecundaria, setAbaSecundaria] = useState<AbaSecundaria | "tentativas" | null>(null);
  const origemConsulta = useRef<HTMLElement | null>(null);
  const [portalAjuste, setPortalAjuste] = useState<HTMLDivElement | null>(null);
  const [grupo, setGrupo] = useState("Reprodução");
  useEffect(() => { if (!menuFicha) setGrupo("Reprodução"); }, [!!menuFicha]);
  const [revisaoProtocolos, setRevisaoProtocolos] = useState(0);
  const [iniciandoProtocolo, setIniciandoProtocolo] = useState(false);
  const [declarando, setDeclarando] = useState(false);
  const [declarados, setDeclarados] = useState<PartoDeclarado[]>([]);
  const [erroDeclaracoes, setErroDeclaracoes] = useState("");
  const [painel, setPainel] = useState<PainelReprodutivo | null>(null);
  const [leituraDemandas, setLeituraDemandas] = useState<{
    escopo: string;
    demandas: DemandaAcompanhamento[];
    resumo: ResumoAcompanhamentos;
    retornos: RetornoAvulso[];
  } | null>(null);
  const retornoDoRegistro = useRef<string | null>(null);
  const [retornoSalvo, setRetornoSalvo] = useState<string | null>(null);
  const [demandaAvulsa, setDemandaAvulsa] = useState<FatoHistorico | null>(null);
  const [revisaoDemandas, setRevisaoDemandas] = useState(0);
  const [falhaDemandas, setFalhaDemandas] = useState<{ escopo: string; texto: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [acao, setAcao] = useState<AcaoReprodutiva | null>(() => new URLSearchParams(window.location.search).get("acao") === "parto" && podeLancar ? "parto" : null);
  const [demanda, setDemanda] = useState<DemandaAcompanhamento | null>(null);
  const [consultandoPrevisao, setConsultandoPrevisao] = useState(false);
  const [registrosUrl, setRegistrosUrl] = useState<ReturnType<typeof lerRegistroUrl> | null>(lerRegistroUrl);
  const [caminho, setCaminho] = useState<QuadroHistoria[]>([]);
  const retornoAoHistorico = useRef<HTMLElement | null>(null);
  const acionador = useRef<HTMLElement | null>(null);
  const protocolos = useHistoricoProtocolosReprodutivos(animalId, propriedadeId ?? undefined, recarregarToken + revisaoProtocolos);
  const geracao = useRef(0);
  const carregar = useCallback(async () => {
    const g = ++geracao.current;
    setCarregando(true); setErro(null);
    try { const dados = await obterReproducao(animalId, propriedadeId ?? undefined); if (g === geracao.current) setPainel(dados); }
    catch (e) { if (g === geracao.current) setErro(e instanceof Error ? e.message : String(e)); }
    finally { if (g === geracao.current) setCarregando(false); }
  }, [animalId, propriedadeId]);
  useEffect(() => { void carregar(); return () => { geracao.current++; }; }, [carregar, recarregarToken]);
  const fatos = useMemo(() => painel ? fatosDoAnimal(painel, animalId) : [], [painel, animalId]);
  useEffect(() => {
    function restaurar() {
      setCaminho([]);
      setDemandaAvulsa(null);
      acionador.current = null;
      setRegistrosUrl(lerRegistroUrl());
    }
    window.addEventListener("popstate", restaurar);
    return () => window.removeEventListener("popstate", restaurar);
  }, []);
  const animal = painel?.animais.find(a => a.animalId === animalId);
  const dataDemandas = useMemo(() => {
    if (animal || propriedadeId == null) return;
    const hoje = getHojeISO();
    return fatos.reduce<string | undefined>((maisRecente, f) => {
      // O sítio da gestação registra a confirmação. O encerramento pode ter ocorrido em outro sítio.
      if (f.grupo === "Gestação" && f.tipo !== "GESTANTE") return maisRecente;
      const data = diaFato(f.data);
      return f.propriedadeId === propriedadeId && f.status === "VALIDO" && dataValida(data)
        && data <= hoje && (!maisRecente || data > maisRecente) ? data : maisRecente;
    }, undefined);
  }, [animal, propriedadeId, fatos]);
  const sitioDemandas = animal ? propriedadeId ?? animal.propriedadeId : dataDemandas ? propriedadeId : undefined;
  const escopoDemandas = sitioDemandas == null ? null : `${animalId}:${sitioDemandas}:${dataDemandas ?? "atual"}`;
  const demandas = leituraDemandas?.escopo === escopoDemandas ? leituraDemandas.demandas : null;
  const resumoDemandas = leituraDemandas?.escopo === escopoDemandas ? leituraDemandas.resumo : null;
  const retornosAvulsos = leituraDemandas?.escopo === escopoDemandas ? leituraDemandas.retornos : [];
  const erroDemandas = falhaDemandas?.escopo === escopoDemandas ? falhaDemandas.texto : null;
  useEffect(() => {
    if (sitioDemandas == null || !escopoDemandas) return;
    let vigente = true;
    setFalhaDemandas(null);
    const listar = (pagina: number) => listarDemandasAcompanhamento(sitioDemandas, animalId, pagina, "", "", 10, dataDemandas);
    void (async () => {
      try {
        const primeira = await listar(1);
        if (!vigente) return;
        const itens = [...primeira.itens];
        const paginas = Math.ceil(primeira.total / primeira.porPagina);
        for (let pagina = 2; vigente && pagina <= paginas; pagina++) {
          const resposta = await listar(pagina);
          itens.push(...resposta.itens);
        }
        if (vigente) setLeituraDemandas({
          escopo: escopoDemandas, resumo: primeira.resumo, retornos: primeira.retornosAvulsos ?? [], demandas: [...new Map(itens.map(d => [d.id, d])).values()],
        });
      } catch (e) {
        if (vigente) setFalhaDemandas({ escopo: escopoDemandas, texto: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => { vigente = false; };
  }, [animalId, sitioDemandas, dataDemandas, escopoDemandas, recarregarToken, painel, revisaoDemandas]);
  useEffect(() => { onSituacao?.(carregando || erro ? null : animal?.situacao ?? null); }, [onSituacao, animal?.situacao, carregando, erro]);
  const sitioPartos = propriedadeId ?? animal?.propriedadeId ?? undefined;
  useEffect(() => {
    let atual = true;
    setErroDeclaracoes("");
    if (painel) void listarPartosDeclarados(animalId, propriedadeId ?? undefined).then(d => { if (atual) setDeclarados(d); }).catch(e => { if (atual) setErroDeclaracoes(e.message); });
    return () => { atual = false; };
  }, [animalId, propriedadeId, painel]);
  const fatosDeclarados = useMemo(() => declarados.filter(p => p.parto?.status !== "VALIDO").map<FatoHistorico>(p => ({
    id: p.id, animalId, propriedadeId: p.propriedadeId, grupo: "Parto", tipo: p.crias.length ? "Maternidade informada" : "Parto declarado",
    declarado: true, data: p.referencia ?? "", dataEstimada: p.nascimentoEstimado,
    resultado: p.saldoAnterior === "A_CONFERIR" ? "Contagem a conferir" : "Declarado",
    crias: p.crias.map(c => ({ animalId: c.animalId, brinco: c.cria.brinco, viva: true, sexo: c.cria.sexo })),
    nomesCrias: Object.fromEntries(p.crias.map(c => [c.animalId, c.cria.nome ?? ""])),
    observacao: p.observacao,
  })), [animalId, declarados]);
  const totalPartos = animal?.totalPartosHistorico ?? animal?.partos;
  const saldoSemDetalhe = animal?.saldoSemDetalhe ?? 0;
  const resumo = animal?.resumoAcompanhamento ?? null;
  const referencia = resumo?.referencia;
  const hoje = resumo?.dataReferencia ?? animal?.dataReferencia ?? getHojeISO();
  const gestacao = animal?.situacao === "GESTANTE" && animal.gestacao?.status === "VALIDO" && !animal.gestacao.encerradaEm
    ? animal.gestacao : null;
  const previsao = gestacao?.previsaoParto;
  const aguardando = animal?.situacao === "AGUARDANDO_DIAGNOSTICO";
  const ultimaTentativa = animal?.ultimaTentativa;
  const ultimoPartoNoSitio = painel?.partos.filter(p => p.animalId === animalId && p.status === "VALIDO" && p.desfecho !== "ABORTO" && p.tipo !== "ABORTO" && diaFato(p.data) <= hoje)
    .reduce<string | undefined>((ultima, parto) => !ultima || parto.data > ultima ? parto.data : ultima, undefined);
  const ultimoParto = referencia?.tipo === "PARTO" && (!ultimoPartoNoSitio || referencia.data >= diaFato(ultimoPartoNoSitio))
    ? referencia.data : ultimoPartoNoSitio;
  const ultimoNegativo = painel?.avaliacoes.find(a => a.animalId === animalId && a.status === "VALIDO"
    && a.resultado === "NEGATIVO" && diaFato(a.data) <= hoje
    && (ultimaTentativa ? a.tentativaId === ultimaTentativa.id || a.data >= ultimaTentativa.data : true));
  const perdaMaisRecente = painel?.gestacoes?.find(g => g.animalId === animalId && g.status === "VALIDO"
    && g.tipoEncerramento === "PERDA" && g.encerradaEm && diaFato(g.encerradaEm) <= hoje);
  const protocoloAtual = protocolos.participacoes.find(p => !p.encerradoEm
    && (p.fase.situacao === "EM_ANDAMENTO" || p.fase.situacao === "ESCOPO_PARCIAL" && p.fase.atual)
    && (p.inicioEfetivo || p.etapasRealizadas?.length));
  const etapaAtual = protocoloAtual?.fase.atual;
  const ultimaEtapaRealizada = protocoloAtual?.etapasRealizadas?.at(-1);
  const podeRegistrarParto = Boolean(podeLancar && animal && sitioPartos);
  const temCriasParaIdentificar = podeLancar && fatos.some(f => f.grupo === "Parto" && f.status !== "ANULADO"
    && f.crias?.some(c => c.viva && c.animalId && c.animal?.identificacaoProvisoria !== false));
  const fatosDemandas = useMemo(() => sitioDemandas == null ? [] : (demandas ?? [])
    .filter(d => !d.animalId || d.animalId === animalId)
    .map(d => fatoDaDemanda(d, animalId, sitioDemandas)), [animalId, demandas, sitioDemandas]);
  const proximoRetorno = animal && propriedadeId != null ? fatosDemandas.find(f => f.previsto) : undefined;
  const proximaDemanda = proximoRetorno?.demanda;
  const registros = useMemo(() => [...fatos, ...fatosDeclarados, ...protocolos.eventos], [fatos, fatosDeclarados, protocolos.eventos]);
  const historia = useMemo(() => {
    const marcos = [...registros];
    if (proximoRetorno?.data && !protocolos.eventos.some(evento => evento.previsto && proximaDemanda?.tarefaId
      && evento.etapa?.tarefaId === proximaDemanda.tarefaId)) {
      marcos.push(proximoRetorno);
    }
    const partosVisiveis = fatos.filter(f => f.grupo === "Parto" && f.status === "VALIDO" && diaFato(f.data) <= hoje
      && !f.incluidoSaldoAnterior && f.tipo !== "ABORTO" && f.desfecho !== "ABORTO").length;
    const parcial = propriedadeId != null && (!animal || (animal.partos - (animal.partosAntesDaEntrada ?? 0)) > partosVisiveis);
    return montarHistoriaCiclo(marcos, referencia ?? null, hoje, parcial, saldoSemDetalhe > 0);
  }, [animal, fatos, hoje, propriedadeId, protocolos.eventos, referencia, saldoSemDetalhe, proximaDemanda, proximoRetorno, registros]);
  const indice = useMemo(() => indexarHistoria([
    ...registros, ...historia.marcos.map(m => m.fato), ...(demandaAvulsa ? [demandaAvulsa] : []), ...fatosDemandas,
  ], animalId, propriedadeId), [animalId, propriedadeId, registros, historia.marcos, demandaAvulsa, fatosDemandas]);
  useEffect(() => {
    if (!registrosUrl) return;
    const id = registrosUrl.fato ?? registrosUrl.tentativa ?? registrosUrl.demanda;
    if (!id) return;
    const destinos = [...indice.values()];
    const corresponde = (f: FatoHistorico) => f.id === id || f.exame?.id === id;
    const registro = registrosUrl.fato
      ? indice.get(id) ?? historia.marcos.find(m => indice.has(m.chave) && corresponde(m.fato))?.fato
        ?? destinos.find(corresponde)
      : registrosUrl.tentativa ? destinos.find(f => f.grupo === "Tentativa" && f.id === id)
        : indice.get(`retorno:${id}`);
    if (!registro) return;
    const chave = chaveFato(registro);
    const marco = historia.marcos.find(m => m.chave === chave
      || m.gestacao && chaveFato(m.gestacao) === chave
      || registro.grupo === "Protocolo" && registro.etapa?.tarefaId && m.fato.etapa?.tarefaId === registro.etapa.tarefaId);
    const ciclo = marco?.ciclos.includes(historia.atual.id) ? historia.atual.id : marco?.ciclos[0];
    if (!consultaHistorico.ciclo && ciclo && ciclo !== historia.atual.id) atualizarConsultaHistorico({ ciclo });
    acionador.current = acionadorDoRegistro(chave);
    setCaminho([novoQuadro(chave)]);
    // Uma URL pode aguardar dados assíncronos, mas só abre a raiz uma vez.
    setRegistrosUrl(null);
  }, [registrosUrl, indice, historia, consultaHistorico.ciclo, atualizarConsultaHistorico]);
  const quadro = caminho.at(-1);
  const fato = quadro ? indice.get(quadro.chave) : undefined;
  const relatoSelecionado = fato?.declarado ? declarados.find(p => p.id === fato.id) : undefined;
  const retornoAberto = fato?.demanda;
  const demandaUrlIndisponivel = Boolean(registrosUrl?.demanda && !erroDemandas && (demandas || painel && sitioDemandas == null));
  const detalheSituacao = gestacao?.confirmadaEm ? `DG positivo em ${formatBRDateISO(gestacao.confirmadaEm)}`
    : aguardando && ultimaTentativa ? `Tentativa registrada em ${formatBRDateISO(diaFato(ultimaTentativa.data))}`
    : aguardando ? "A previsão será calculada após o diagnóstico positivo com tentativa vinculada."
    : animal?.situacao === "DESCONHECIDA" ? "Situação inicial a confirmar."
    : perdaMaisRecente?.encerradaEm && (!referencia || diaFato(perdaMaisRecente.encerradaEm) > referencia.data)
      && (!ultimoNegativo || perdaMaisRecente.encerradaEm >= ultimoNegativo.data) ? `Perda gestacional em ${formatBRDateISO(diaFato(perdaMaisRecente.encerradaEm))}`
    : ultimoNegativo && (!referencia || diaFato(ultimoNegativo.data) > referencia.data) ? `DG negativo em ${formatBRDateISO(diaFato(ultimoNegativo.data))}`
    : referencia?.tipo === "PARTO" ? `Parto registrado em ${formatBRDateISO(referencia.data)}`
    : referencia?.tipo === "ABORTO" ? `Aborto registrado em ${formatBRDateISO(referencia.data)}`
    : referencia?.tipo === "SITUACAO_INICIAL" ? `Situação inicial de ${formatBRDateISO(referencia.data)}`
    : animal?.situacao === "VAZIA" ? "Sem gestação em andamento." : undefined;

  function abrirFato(registro: FatoHistorico, origem: HTMLElement | null) {
    const chave = chaveFato(registro);
    acionador.current = origem;
    origem?.focus({ preventScroll: true });
    setRegistrosUrl(null);
    setCaminho([novoQuadro(chave)]);
    escreverRegistroUrl(chave);
  }
  function abrirExameRetorno(id: string, origem: HTMLElement) {
    const exame = fatos.find(f => f.grupo === "Avaliação" && (f.id === id || f.exame?.id === id));
    if (exame) abrirFato(exame, origem);
    else setFalhaDemandas({ escopo: escopoDemandas!, texto: "O exame não está disponível neste histórico." });
  }
  function abrirDemanda(registro: DemandaAcompanhamento, origem: HTMLElement | null) {
    if (sitioDemandas == null || registro.animalId && registro.animalId !== animalId) return;
    const alvo = fatoDaDemanda(registro, animalId, sitioDemandas);
    setDemandaAvulsa(alvo);
    abrirFato(alvo, origem);
  }
  function fecharFato() {
    const raiz = caminho[0];
    const origem = acionador.current ?? (raiz && acionadorDoRegistro(raiz.chave));
    setCaminho([]);
    setRegistrosUrl(null);
    setDemandaAvulsa(null);
    escreverRegistroUrl();
    if (origem) {
      requestAnimationFrame(() => {
        if (origem.isConnected && !document.activeElement?.closest('[role="dialog"]')) origem.focus({ preventScroll: true });
      });
    }
  }
  function abrirVinculo(alvo: FatoHistorico) {
    const chave = chaveFato(alvo);
    setCaminho(atual => [...atual.map((q, i) => i === atual.length - 1 ? { ...q, focoVinculo: chave } : q), novoQuadro(chave)]);
    escreverRegistroUrl(chave);
  }
  function voltarRegistro() {
    const anterior = caminho.at(-2);
    if (!anterior) return;
    setCaminho(caminho.slice(0, -1));
    escreverRegistroUrl(anterior.chave);
  }
  const fechar = () => { retornoAoHistorico.current = null; setAcao(null); setDemanda(null); const url = new URL(window.location.href); url.searchParams.delete("acao"); window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash); };
  const atualizar = async () => {
    // O aviso confirma apenas o último lançamento, mesmo se o exame anterior continuar no histórico.
    setRetornoSalvo(retornoDoRegistro.current);
    retornoDoRegistro.current = null;
    setRevisaoProtocolos(v => v + 1);
    await carregar();
    onMudou?.();
  };
  const tentativasDesteCiclo = historia.marcos
    .filter(m => m.ciclos.includes(historia.atual.id) && m.fato.grupo === "Tentativa" && m.fato.status === "VALIDO");
  const procedencias = tentativasDesteCiclo.flatMap(m => m.fato.origemManejo && m.fato.origemManejo !== "DESCONHECIDA" ? [m.fato.origemManejo] : []);
  const avulsas = procedencias.filter(origem => origem === "AVULSA").length;
  const porProtocolo = procedencias.length - avulsas;
  const procedenciaTentativas = resumo && procedencias.length > 0 && procedencias.length === resumo.tentativas
    ? [avulsas ? `${avulsas} ${avulsas === 1 ? "avulsa" : "avulsas"}` : null, porProtocolo ? `${porProtocolo} por protocolo` : null].filter(Boolean).join(" · ")
    : null;
  const origemCiclo = referencia ? `${referencia.tipo === "SITUACAO_INICIAL" ? "Situação inicial" : referencia.tipo === "ABORTO" ? "Aborto registrado" : "Último parto registrado"} · ${formatBRDateISO(referencia.data)}` : null;
  const temGestacao = Boolean(gestacao || painel?.gestacoes?.some(g => g.animalId === animalId && g.tipoEncerramento === "PERDA"));
  const abas = abasSecundarias.filter(({ id }) => (id !== "custos" || propriedadeId != null) && (id !== "gestacao" || temGestacao));
  const consulta = abasSecundarias.find(a => a.id === abaSecundaria);
  const [painelAptidao, verPainel] = useState<"aptidao" | "restricoes" | "retornos">("aptidao");
  const abrirExame = useRef<(() => void) | null>(null);
  const [comprovante, setComprovante] = useState<ComprovanteReversao | null>(null);
  const abrirPerda = useRef<(() => void) | null>(null);
  const abrirConsulta = (id: typeof abaSecundaria, painel: typeof painelAptidao = "aptidao") => {
    const foco = document.activeElement;
    if (id && !abaSecundaria) {
      origemConsulta.current = menuFicha ? document.getElementById("acoes-animal-trigger")
        : foco instanceof HTMLElement && !foco.closest("[role=dialog]") ? foco : null;
    }
    verPainel(painel);
    menuFicha?.fechar();
    if (id !== "protocolos") setIniciandoProtocolo(false);
    setAbaSecundaria(id);
  };
  const icones = { aptidao: Target, partos: Baby, intervalos: Clock, custos: CircleDollarSign, gestacao: HeartPulse, protocolos: ClipboardList };
  const atalhos = abas.map(({id, label}) => {
    const Icone = icones[id];
    return <Button key={id} type="button" variant="outline" aria-label={label} onClick={() => abrirConsulta(id)}>
      <Icone size={17} aria-hidden />{id === "aptidao" ? "Aptidão" : label}
    </Button>;
  });
  const iniciar = (tipo: AcaoReprodutiva) => {
    menuFicha?.fechar();
    setDemanda(null);
    setAcao(tipo);
  };
  const vazia = animal?.situacao === "VAZIA";
  const [elegibilidade, setElegibilidade] = useState<ElegibilidadeNaData | null>(null);
  useEffect(() => {
    setElegibilidade(null);
    if (!vazia || propriedadeId == null) return;
    let vigente = true;
    void consultarElegibilidade(animalId, propriedadeId, hoje).then(dados => {
      if (vigente && dados?.animalId === animalId && dados.propriedadeId === propriedadeId && dados.dataReferencia === hoje) {
        setElegibilidade(dados);
      }
    }).catch(() => { if (vigente) setElegibilidade(null); });
    return () => { vigente = false; };
  }, [animalId, propriedadeId, hoje, vazia, painel]);
  const apta = elegibilidade?.elegivel === true && elegibilidade.aptidao?.estado === "APTA";
  const retornoAptidao = elegibilidade?.aptidao?.retornoEm;
  const restrita = !!animal?.restricoes?.length || !!elegibilidade?.restricaoIds?.length;
  const cuidado = gestacao ? fatosDemandas.find(f => f.previsto && f.demanda?.finalidade === "RECONFIRMACAO"
    && (!f.demanda.gestacaoId || f.demanda.gestacaoId === gestacao.id)) : proximoRetorno;
  const retorno = cuidado?.demanda;
  const avulso = retornoPrioritario(retornosAvulsos, retorno ? retorno.previstaPara : previsao);
  const mostrarPrevisao = !!gestacao && !retorno && !avulso;
  const emProtocolo = !!protocoloAtual && !gestacao;
  const aposParto = vazia && !apta && !emProtocolo && !restrita && referencia?.tipo === "PARTO"
    && elegibilidade?.ciclo?.partoId && diaFato(elegibilidade.ciclo.inicioCiclo) === referencia.data
    && resumo?.tentativas === 0 && !fatos.some(f => f.grupo === "Avaliação" && f.status === "VALIDO" && diaFato(f.data) > referencia.data);
  const abrirProtocolo = () => {
    if (protocoloAtual) navegarPara(urlParticipacaoReprodutiva(protocoloAtual, propriedadeId ?? protocoloAtual.propriedadeId ?? undefined,
      etapaAtual?.etapaId ?? ultimaEtapaRealizada?.etapaId, etapaAtual?.tarefaId ?? ultimaEtapaRealizada?.tarefaId));
  };
  const proximo = avulso
    ? { manejo: nomeRetorno(avulso), data: avulso.previstaPara, acao: "Ver retornos", onAcao: () => abrirConsulta("aptidao", "retornos") }
    : retorno && cuidado
    ? { manejo: nomeAvaliacao(retorno), data: retorno.previstaPara, acao: "Ver acompanhamento", onAcao: () => abrirFato(cuidado, document.activeElement as HTMLElement) }
    : mostrarPrevisao
    ? { manejo: "Previsão de parto", data: previsao, acao: "Ver gestação", onAcao: () => abrirConsulta("gestacao") }
    : restrita
    ? { manejo: "Restrição vigente", acao: "Ver restrições", onAcao: () => abrirConsulta("aptidao", "restricoes") }
    : aguardando
    ? { manejo: "Diagnóstico", acao: podeLancar ? "Registrar diagnóstico" : "Ver avaliações", onAcao: () => podeLancar ? iniciar("avaliacao") : abrirConsulta("aptidao") }
    : emProtocolo && protocoloAtual
    ? { manejo: etapaAtual?.nome ?? protocoloAtual.protocolo.nome, data: etapaAtual?.previstaPara, acao: "Ver protocolo", onAcao: abrirProtocolo }
    : retornoAptidao && !apta
    ? { manejo: "Retorno de aptidão", data: retornoAptidao, acao: "Consultar aptidão", onAcao: () => abrirConsulta("aptidao") }
    : apta && podeLancar && resumoDemandas && !erroDemandas && !protocolos.carregando && !protocolos.erro
    ? { manejo: "Sem manejo agendado", acao: "Registrar tentativa", onAcao: () => iniciar("tentativa") }
    : animal?.situacao === "DESCONHECIDA" && podeLancar
    ? { manejo: "Definir situação inicial", acao: "Registrar situação inicial", onAcao: () => iniciar("situacao") }
    : { manejo: erroDemandas ? "Não consultado" : propriedadeId == null ? "Sítio não informado" : !resumoDemandas ? "Consultando…" : "Sem manejo agendado",
        acao: "Consultar aptidão", onAcao: () => abrirConsulta("aptidao") };
  const registrosParto = [...fatos.filter(f => f.grupo === "Parto"), ...fatosDeclarados].sort((a, b) => b.data.localeCompare(a.data));
  const ultimoPartoRegistrado = ultimoParto ? registrosParto.find(f => !f.declarado && f.status === "VALIDO"
    && f.tipo !== "ABORTO" && f.desfecho !== "ABORTO" && diaFato(f.data) === diaFato(ultimoParto)) : undefined;
  const criasDoUltimoParto = ultimoPartoRegistrado?.crias;
  const totalCriasVivas = criasDoUltimoParto?.filter(c => c.viva).length ?? 0;
  const totalNatimortas = criasDoUltimoParto?.filter(c => !c.viva).length ?? 0;
  const ultimaAvaliacaoPorTentativa = new Map<string, FatoHistorico>();
  const idsTentativas = new Set(tentativasDesteCiclo.map(m => m.fato.id));
  let ultimoDiagnosticoNoCiclo: FatoHistorico | undefined;
  for (const avaliacao of fatos) {
    if (avaliacao.grupo !== "Avaliação" || avaliacao.status !== "VALIDO" || !avaliacao.tentativaId
      || !idsTentativas.has(avaliacao.tentativaId) || !["POSITIVO", "NEGATIVO", "INCONCLUSIVO"].includes(avaliacao.resultado ?? "")
      || avaliacao.exame?.realizacao === "NAO_REALIZADO" || diaFato(avaliacao.data) > hoje) continue;
    const anterior = ultimaAvaliacaoPorTentativa.get(avaliacao.tentativaId);
    if (!anterior || avaliacao.data > anterior.data) ultimaAvaliacaoPorTentativa.set(avaliacao.tentativaId, avaliacao);
    if (!ultimoDiagnosticoNoCiclo || avaliacao.data > ultimoDiagnosticoNoCiclo.data) ultimoDiagnosticoNoCiclo = avaliacao;
  }
  const sitioFato = fato?.propriedadeId ?? propriedadeId;
  const partoOperacional = fato?.grupo === "Parto" && !fato.declarado && sitioFato != null
    ? { id: fato.id, sitio: sitioFato, data: fato.data, titulo: tituloDetalheHistoria(fato) } : null;
  const vinculos = fato ? vinculosHistoria(fato, indice) : [];
  const linhasVinculos = vinculos.length ? vinculos.map(({ alvo, motivo }) => {
    const chave = chaveFato(alvo);
    const dia = diaFato(alvo.data);
    const data = dia ? (dia.length < 10 ? dia.split("-").reverse().join("/") : formatBRDateISO(dia)) : "Sem data informada";
    const estado = alvo.demanda ? { PENDENTE: "Pendente", RESOLVIDA: "Resolvida", ENCERRADA: "Encerrada" }[alvo.demanda.estado]
      : alvo.status === "ANULADO" ? "Anulado" : alvo.previsto ? "Previsto" : alvo.exame?.realizacao === "NAO_REALIZADO" ? "Não realizado"
        : alvo.grupo === "Avaliação" && alvo.resultado ? rotulosReprodutivos[alvo.resultado]
          : alvo.grupo === "Tentativa" && alvo.status === "VALIDO" ? "Realizada" : alvo.status === "VALIDO" ? "Registrado" : undefined;
    const titulo = alvo.etapa?.nome ?? (alvo.grupo === "Protocolo" ? alvo.registro : undefined) ?? tituloDetalheHistoria(alvo);
    return <VinculoModalHistoria key={chave} id={chave} motivo={motivo} titulo={titulo}
      metadado={[data, estado].filter(Boolean).join(" · ")} onAbrir={() => abrirVinculo(alvo)}/>;
  }) : undefined;
  const tentativaRelacionada = vinculos.find(v => v.alvo.grupo === "Tentativa")?.alvo;
  const tentativaExibida = fato?.grupo === "Tentativa" ? fato : tentativaRelacionada;
  const diagnosticos = tentativaExibida ? fatosDemandas.filter(d => d.previsto && d.demanda?.finalidade === "DIAGNOSTICO"
    && d.demanda.tentativaId === tentativaExibida.id) : [];
  const diagnostico = diagnosticos.length === 1 ? diagnosticos[0].demanda : undefined;
  const podeDiagnosticar = podeLancar && aguardando && fato?.grupo === "Tentativa" && fato.status === "VALIDO"
    && ultimaTentativa?.id === fato.id && sitioFato != null && sitioFato === propriedadeId && diagnosticos.length <= 1
    && !!demandas && !erroDemandas && !diagnostico?.pendencias?.includes("EXAME_ORIGEM_INVALIDO");
  const exameComRetorno = retornoSalvo ? fatos.find(f => f.id === retornoSalvo && f.grupo === "Avaliação"
    && f.status === "VALIDO" && f.retornoEm && (!f.propriedadeId || f.propriedadeId === propriedadeId)) : undefined;
  useEffect(() => { setRetornoSalvo(null); }, [animalId, propriedadeId]);
  function diagnosticarTentativa() {
    retornoAoHistorico.current = acionador.current;
    fecharFato();
    setDemanda(diagnostico ?? null);
    setAcao("avaliacao");
  }

  return <div className="repro-individual">
    <ErrorBox erro={erro}/>{erro && <Button variant="outline" onClick={() => void carregar()}>Tentar novamente</Button>}
    {carregando && <EsqueletoLista label="Carregando reprodução" />}
    {painel && <>
      <div className="repro-visao">
        {animal ? <FaseAtual animal={identificacaoAnimal ?? [animal.brinco, animal.nome].filter(Boolean).join(" · ")}
          situacao={rotulosReprodutivos[animal.situacao] ?? animal.situacao}
          contexto={gestacao?.confirmadaEm ? "Desde " + formatBRDateISO(gestacao.confirmadaEm) : restrita ? "Com restrição" : emProtocolo ? "Em protocolo" : aposParto ? "Após o parto" : apta ? "Apta" : undefined}
          fase={gestacao ? 2 : aguardando ? 1 : aposParto ? 3 : vazia ? 0 : null}
          tentativas={resumo && (referencia || resumo.tentativas) ? resumo.tentativas : "—"}
          partos={totalPartos ?? "—"} hoje={hoje} {...proximo} previsaoParto={mostrarPrevisao}
          onPrevisao={mostrarPrevisao && sitioPartos && previsao ? () => setConsultandoPrevisao(true) : undefined}
          onFase={fase => abrirConsulta(fase === 0 ? "aptidao" : fase === 1 ? "tentativas" : fase === 2 ? "gestacao" : "partos")}
          onTentativas={() => abrirConsulta("tentativas")} onPartos={() => abrirConsulta("partos")}
        /> : <p className="p-5">Consulta histórica neste sítio. O animal não pertence ao efetivo atual.</p>}
      <HistoricoReprodutivo historia={historia} consulta={consultaHistorico} atualizar={atualizarConsultaHistorico} onAbrir={abrirFato}
        avisos={<>
          {exameComRetorno?.retornoEm && <div className="modal-terrano-faixa">
            <CalendarCheck aria-hidden="true"/>
            <span role="status">Retorno registrado para <strong>{formatBRDateISO(diaFato(exameComRetorno.retornoEm))}</strong></span>
            <Button variant="outline" size="sm" onClick={e => abrirFato(exameComRetorno, e.currentTarget)}>Ver exame</Button>
            <Button variant="ghost" size="icon" aria-label="Dispensar aviso de retorno" onClick={() => setRetornoSalvo(null)}><X/></Button>
          </div>}
          <ErrorBox erro={erroDeclaracoes}/>
          {demandaUrlIndisponivel && <ErrorBox erro="O cuidado deste endereço não está disponível para este animal e sítio."/>}
          {protocolos.erro && <p role="status">Histórico de protocolos não consultado. A opção de tentar novamente está em Protocolos reprodutivos.</p>}
          {protocolos.carregando && <p role="status">Consultando histórico de protocolos…</p>}
        </>}/>
      </div>
      <nav className="repro-atalhos" aria-label="Consultas da matriz">{atalhos}</nav>
      {consulta?.id === "aptidao" && <ModalRegistroReprodutivo acao="aptidao" titulo={consulta.label}
        animal={identificacaoAnimal ?? animal?.brinco} etapa={painelAptidao} retornoFoco={origemConsulta.current} onFechar={() => abrirConsulta(null)}
        rodape={(podeLancar || painelAptidao !== "aptidao") && <RodapeReprodutivo fechar={painelAptidao !== "aptidao" &&
          <Button variant="outline" onClick={() => verPainel("aptidao")}><ArrowLeft/>Voltar</Button>}>
          {podeLancar && (painelAptidao === "restricoes"
            ? <Button onClick={() => iniciar("restricao")}><ShieldPlus/>Registrar restrição</Button>
            : <Button variant={painelAptidao === "aptidao" ? "outline" : "default"} onClick={() => iniciar("avaliacao")}>
                <ScanHeart/>{aguardando || animal?.situacao === "DESCONHECIDA" ? "Registrar diagnóstico" : "Avaliação avulsa"}
              </Button>)}
          {painelAptidao === "aptidao" && podeLancar && animal && propriedadeId != null &&
            <Button onClick={e => { e.currentTarget.focus({ preventScroll: true }); abrirExame.current?.(); }}><Stethoscope/>Registrar exame de aptidão</Button>}
        </RodapeReprodutivo>}>
        {(painelAptidao !== "aptidao" || !animal || propriedadeId == null) &&
          <ToggleGroup type="single" className="repro-guias-aptidao" aria-label="Consultas de aptidão" value={painelAptidao}
            onValueChange={v => { if (v === "aptidao" || v === "restricoes" || v === "retornos") verPainel(v); }}>
            <ToggleGroupItem value="aptidao">Aptidão</ToggleGroupItem>
            <ToggleGroupItem value="restricoes">Restrições</ToggleGroupItem>
            {animal && propriedadeId != null && <ToggleGroupItem value="retornos">Retornos</ToggleGroupItem>}
          </ToggleGroup>}
        <div hidden={painelAptidao !== "aptidao"}>
          {animal && propriedadeId != null
            ? <ElegibilidadeAnimal naFicha animalId={animalId} propriedadeId={propriedadeId} painel={painel} podeLancar={podeLancar}
                onMudou={atualizar} consulta={{animal, detalheSituacao, verPainel, abrirExame,
                  pendentes: resumoDemandas ? resumoDemandas.pendentes + retornosAvulsos.length : null}}/>
            : <p>{detalheSituacao ?? "É necessário o sítio comprovado no histórico de localização."}</p>}
        </div>
        {painelAptidao === "restricoes" && <div className="repro-individual repro-conteudo">
          <AcoesReprodutivas modo="restricoes" painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} onMudou={atualizar}/>
        </div>}
        {painelAptidao === "retornos" && <div className="repro-individual repro-conteudo">
          {erroDemandas && <div><p role="alert">Acompanhamentos não consultados: {erroDemandas}</p><Button variant="outline" onClick={() => setRevisaoDemandas(v => v + 1)}>Tentar consultar vínculos novamente</Button></div>}
          {animal && propriedadeId != null && <DemandasAcompanhamento naFicha retornos={retornosAvulsos} abrirExame={abrirExameRetorno} resumo={resumoDemandas} proxima={proximaDemanda} animalId={animalId} propriedadeId={propriedadeId} painel={painel} podeLancar={podeLancar} atualizacao={recarregarToken} onMudou={atualizar} onAbrirDetalhe={abrirDemanda} onAvaliar={d => { setDemanda(d); setAcao("avaliacao"); }}/>}
        </div>}
      </ModalRegistroReprodutivo>}
      {comprovante?.resultado.animalId === animalId && <ResultadoReversao comprovante={comprovante}
        animal={identificacaoAnimal ?? animal?.brinco} retornoFoco={origemConsulta.current} fechar={() => setComprovante(null)}/>}
      {consulta?.id === "gestacao" && <ModalRegistroReprodutivo acao="gestacao" titulo={consulta.label}
        animal={identificacaoAnimal ?? animal?.brinco} retornoFoco={origemConsulta.current} onFechar={() => abrirConsulta(null)}
        rodape={!temGestacao ? <RodapeReprodutivo><Button variant="outline" onClick={() => abrirConsulta("tentativas")}><Syringe/>Consultar tentativas e diagnósticos</Button></RodapeReprodutivo> : gestacao && podeLancar && <RodapeReprodutivo>
          {gestacao && podeLancar && <Button variant="outline" onClick={e => { e.currentTarget.focus({ preventScroll: true }); abrirPerda.current?.(); }}><HeartCrack/>Registrar perda</Button>}
          {gestacao && podeRegistrarParto && <Button onClick={() => iniciar("parto")}><Baby/>Registrar parto</Button>}
        </RodapeReprodutivo>}>
        {temGestacao
          ? <AcoesReprodutivas modo="gestacao" painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined}
              podeLancar={podeLancar} onMudou={atualizar} consultaGestacao={{hoje, abrirPerda,
                aoReverter: resultado => { abrirConsulta(null); setComprovante(resultado); void atualizar(); },
                abrirDetalhes: previsao && sitioPartos ? () => setConsultandoPrevisao(true) : undefined}}/>
          : <div className="modal-terrano-secao grid gap-1">
              <strong>Sem gestação em andamento neste histórico</strong>
              <p className="text-sm text-muted-foreground">Também não há uma perda registrada. Consulte as tentativas e os diagnósticos para conferir os vínculos.</p>
            </div>}
      </ModalRegistroReprodutivo>}
      {abaSecundaria && abaSecundaria !== "aptidao" && abaSecundaria !== "gestacao" &&
        <ModalRegistroReprodutivo
          key={abaSecundaria} acao={abaSecundaria} titulo={consulta?.label ?? "Tentativas no ciclo"}
          animal={identificacaoAnimal ?? animal?.brinco} retornoFoco={origemConsulta.current} onFechar={() => abrirConsulta(null)}
          rodape={
            abaSecundaria === "tentativas" ? <RodapeReprodutivo>
              <Button variant="outline" onClick={() => abrirConsulta("aptidao", "retornos")}><CalendarCheck/>Avaliações e retornos</Button>
              {vazia && podeLancar && <Button onClick={() => iniciar("tentativa")}><Syringe/>Registrar tentativa</Button>}
            </RodapeReprodutivo> : abaSecundaria === "partos" && podeRegistrarParto ? <RodapeReprodutivo>
              <Button variant="outline" onClick={() => setDeclarando(true)}><History/>Informar parto anterior</Button>
              <Button onClick={() => iniciar("parto")}><Baby/>{gestacao || aguardando ? "Registrar parto" : "Registrar parto avulso"}</Button>
            </RodapeReprodutivo> : abaSecundaria === "protocolos" && podeLancar && propriedadeId != null ? <RodapeReprodutivo>
              <Button onClick={() => setIniciandoProtocolo(true)}><CalendarPlus/>Iniciar protocolo individual</Button>
            </RodapeReprodutivo> : abaSecundaria === "custos" && propriedadeId != null && podeEditarCustos(podeLancar) ? <RodapeReprodutivo><div ref={setPortalAjuste}/></RodapeReprodutivo> : null
          }>
          <div className="repro-individual repro-conteudo">
            {abaSecundaria === "tentativas" && <>
              <GradeReprodutiva titulo="Resumo do ciclo" icone={Syringe}>
                <DadoReprodutivo rotulo="Tentativas" destaque>{!resumo ? "Contagem não informada" : referencia || resumo.tentativas > 0
                  ? procedenciaTentativas ?? resumo.tentativas
                  : "Não apurado"}</DadoReprodutivo>
                {ultimoDiagnosticoNoCiclo?.resultado && <DadoReprodutivo rotulo="Último diagnóstico vinculado" destaque>
                  {rotulosReprodutivos[ultimoDiagnosticoNoCiclo.resultado]} · {formatBRDateISO(diaFato(ultimoDiagnosticoNoCiclo.data))}
                </DadoReprodutivo>}
                <DadoReprodutivo rotulo="Referência" inteiro={!!ultimoDiagnosticoNoCiclo}>{!resumo ? "Referência não informada" : !referencia && resumo.tentativas > 0
                  ? "Tentativas registradas" : !referencia ? "Início não comprovado"
                  : origemCiclo}</DadoReprodutivo>
              </GradeReprodutiva>
              {!tentativasDesteCiclo.length && <p>{referencia && resumo?.tentativas === 0 ? "Nenhuma tentativa neste ciclo." : "Nenhum registro individual disponível neste ciclo."}</p>}
              {tentativasDesteCiclo.map(({ fato: tentativa, chave }) => {
                const resultado = ultimaAvaliacaoPorTentativa.get(tentativa.id)?.resultado;
                const material = materialDaTentativa(tentativa);
                const dados = [material.nome ?? material.produto, resultado && rotulosReprodutivos[resultado]].filter(Boolean);
                const ordem = tentativa.numeroTentativa ?? tentativa.ordem;
                return <Button className="repro-linha-consulta" variant="outline" key={chave} onClick={e => abrirFato(tentativa, e.currentTarget)}>
                  <Syringe aria-hidden/><span><strong>{ordem ? ordem + "ª · " : ""}{tituloMarco(tentativa)} · {formatBRDateISO(diaFato(tentativa.data))}</strong>
                    {dados.length > 0 && <small>{dados.join(" · ")}</small>}</span><ChevronRight aria-hidden/>
                </Button>;
              })}
              {resumo && resumo.tentativas > tentativasDesteCiclo.length && <p role="status">Histórico parcial neste sítio.</p>}
            </>}
            {abaSecundaria === "partos" && <>
              {(ultimoParto || saldoSemDetalhe > 0) && <GradeReprodutiva titulo="Histórico de partos" icone={History}>
                {ultimoParto && <DadoReprodutivo rotulo="Último parto" destaque>{formatBRDateISO(diaFato(ultimoParto))}</DadoReprodutivo>}
                {criasDoUltimoParto && criasDoUltimoParto.length > 0 && <DadoReprodutivo rotulo="Crias nesse parto" destaque>
                  {[totalCriasVivas ? `${totalCriasVivas} ${totalCriasVivas === 1 ? "viva" : "vivas"}` : null,
                    totalNatimortas ? `${totalNatimortas} ${totalNatimortas === 1 ? "natimorta" : "natimortas"}` : null].filter(Boolean).join(" · ")}
                </DadoReprodutivo>}
                {saldoSemDetalhe > 0 && <DadoReprodutivo rotulo="Saldo anterior" destaque>{saldoSemDetalhe} {saldoSemDetalhe === 1 ? "parto sem detalhe" : "partos sem detalhe"}</DadoReprodutivo>}
              </GradeReprodutiva>}
              <ErrorBox erro={erroDeclaracoes}/>
              {registrosParto.length ? <ul className="grid gap-2">
                {registrosParto.map(f => {
                  const data = diaFato(f.data);
                  const quando = data.length === 10 ? formatBRDateISO(data) : data.split("-").reverse().join("/") || "Sem data informada";
                  const crias = (f.crias ?? []).flatMap(c => [
                    c.sexo === "F" ? "Fêmea" : c.sexo === "M" ? "Macho" : null,
                    c.animal?.brinco || c.brinco,
                    c.animal?.nome ?? (c.animalId ? f.nomesCrias?.[c.animalId] : null),
                  ].filter(Boolean));
                  const desfecho = f.desfecho ? rotulosReprodutivos[f.desfecho] : null;
                  const ultimo = f === ultimoPartoRegistrado;
                  const meta = [!ultimo && quando, desfecho, f.status === "ANULADO" ? "Anulado" : f.dataEstimada ? "Data estimada" : null, ...crias].filter(Boolean);

                  return <li key={chaveFato(f)}><Button variant="outline" className="repro-linha-consulta" onClick={e => abrirFato(f, e.currentTarget)}>
                    <Baby aria-hidden/><span><strong>{ultimo ? "Ver parto e cuidados" : tituloMarco(f)}</strong>{meta.length > 0 && <small>{meta.join(" · ")}</small>}</span><ChevronRight aria-hidden/>
                  </Button></li>;
                })}
              </ul> : <p>{saldoSemDetalhe > 0 ? "Sem registro individual dos partos do saldo anterior." : "Nenhum parto informado para este animal."}</p>}
              {temCriasParaIdentificar && <AcoesReprodutivas modo="crias" painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} onMudou={atualizar}/>}
            </>}
            {abaSecundaria === "intervalos" && <>
              {!painel.marcos?.intervalos?.some(i => i.dias != null) && <div className="modal-terrano-secao">
                <strong>Sem intervalos aferidos</strong>
                <p className="mt-1 text-sm text-muted-foreground">Os intervalos aparecem quando as respectivas datas estão comprovadas.</p>
              </div>}
              <GradeReprodutiva titulo="Intervalos reprodutivos" icone={Clock}>
                {painel.marcos?.intervalos?.map(i => <DadoReprodutivo key={i.rotulo} rotulo={i.rotulo.replace(/primeiro serviço/gi, "primeira tentativa")} destaque={i.dias != null}>
                  {i.dias == null ? "Não aferido" : `${i.dias} dias`}
                </DadoReprodutivo>)}
              </GradeReprodutiva>
              {!!painel.marcos?.pendencias?.filter(p => p !== "Primeira liberação válida ainda não comprovada.").length && <div className="repro-pendencias">
                <h4>Informações a conferir</h4><ul>{painel.marcos.pendencias.filter(p => p !== "Primeira liberação válida ainda não comprovada.").map(p => <li key={p}>{p === "Não há início de ciclo comprovado." ? "Não há parto ou situação inicial que comprove o início do acompanhamento." : p}</li>)}</ul>
              </div>}
            </>}
            {abaSecundaria === "protocolos" && <>
              {iniciandoProtocolo && propriedadeId != null && <FormParticipacaoIndividual modalMatriz identificacaoAnimal={identificacaoAnimal ?? animal?.brinco} animalId={animalId} propriedadeId={propriedadeId}
                onFechar={() => setIniciandoProtocolo(false)} onSalvo={id => { setIniciandoProtocolo(false); navegarPara(urlParticipacaoReprodutiva({ id, programacao: null }, propriedadeId)); }}/>}
              <ProtocolosReprodutivosAnimal animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} aoSalvar={() => void atualizar()} revisao={recarregarToken + revisaoProtocolos} fonte={protocolos}/>
            </>}
            {abaSecundaria === "custos" && propriedadeId != null && <CustosDiretos mediaPorTentativa mostrarTitulo={false} animalId={animalId}
              propriedadeId={propriedadeId} podeLancar={podeLancar} finalidadeInicial="REPRODUCAO" portalAjuste={portalAjuste} identificacaoAnimal={identificacaoAnimal ?? animal?.brinco}/>}
          </div>
        </ModalRegistroReprodutivo>}
    </>}
    {menuFicha && podeLancar && <ModalRegistroReprodutivo acao="menu" titulo="Mais ações" animal={identificacaoAnimal} retornoFoco={document.getElementById("acoes-animal-trigger")} onFechar={menuFicha.fechar} rodape={null}>
      <div id="acoes-secundarias-animal" className="repro-comandos">
        <div className="repro-grupos">{["Reprodução","Consultas","Animal"].map(nome =>
          <Button key={nome} variant={grupo === nome ? "default" : "ghost"} aria-pressed={grupo===nome} onClick={()=>setGrupo(nome)}>{nome}</Button>)}</div>
        <div className="repro-opcoes-grupos">
          {([["Animal", menuFicha.acoes], ["Consultas", <>
            {atalhos}
            <Button variant="outline" onClick={() => abrirConsulta("tentativas")}><Syringe aria-hidden/>Tentativas no ciclo</Button>
          </>], ["Reprodução", !painel ? <p>Reprodução indisponível</p> : <>
            <Button variant="outline" onClick={()=>abrirConsulta("aptidao")}><Target aria-hidden/>Aptidão e retornos</Button>
            <Button variant="outline" onClick={()=>iniciar("avaliacao")}><ScanHeart aria-hidden/>{aguardando || animal?.situacao === "DESCONHECIDA" ? "Registrar diagnóstico" : "Avaliação avulsa"}</Button>
            {vazia && <Button variant="outline" onClick={()=>iniciar("tentativa")}><Syringe aria-hidden/>Registrar tentativa</Button>}
            <Button variant="outline" onClick={()=>iniciar("restricao")}><ShieldPlus aria-hidden/>Registrar restrição</Button>
            {propriedadeId != null && <Button variant="outline" onClick={()=>{abrirConsulta("protocolos");setIniciandoProtocolo(true);}}><CalendarPlus aria-hidden/>Iniciar protocolo individual</Button>}
            {temGestacao && <Button variant="outline" onClick={()=>abrirConsulta("gestacao")}><HeartPulse aria-hidden/>Gestação e perdas</Button>}
            {podeRegistrarParto && <>
              <Button variant="outline" onClick={()=>iniciar("parto")}><Baby aria-hidden/>{gestacao || aguardando ? "Registrar parto" : "Registrar parto avulso"}</Button>
              <Button variant="outline" onClick={()=>{menuFicha.fechar();setDeclarando(true);}}><History aria-hidden/>Informar parto anterior</Button>
            </>}
            {animal?.situacao === "DESCONHECIDA" && <Button variant="outline" onClick={()=>iniciar("situacao")}><ClipboardList aria-hidden/>Registrar situação inicial</Button>}
          </>]] as const).filter(([nome]) => grupo === nome).map(([nome, opcoes]) =>
            <div key={nome} className="repro-opcoes">{opcoes}</div>)}
        </div>
      </div>
    </ModalRegistroReprodutivo>}
    {consultandoPrevisao && animal && gestacao && sitioPartos && <PrevisaoPartoModal
      key={gestacao.id} animalId={animalId} animal={[animal.brinco, animal.nome].filter(Boolean).join(" · ")} propriedadeId={sitioPartos}
      gestacaoId={gestacao.id} hoje={hoje}
      onFechar={() => setConsultandoPrevisao(false)}/>}
    {quadro && fato && <ContextoModalHistoria.Provider key={quadro.chave} value={{
      animal: identificacaoAnimal || [animal?.brinco, animal?.nome].filter(Boolean).join(" · ") || undefined,
      vinculos: linhasVinculos, voltar: caminho.length > 1 ? voltarRegistro : undefined,
      focoVinculo: quadro.focoVinculo, acionador: acionador.current,
    }}>
      {retornoAberto && <DetalheAcompanhamento demanda={retornoAberto} podeLancar={podeLancar && Boolean(animal)}
        onFechar={fecharFato} onAvaliar={d => { retornoAoHistorico.current = acionador.current; fecharFato(); setDemanda(d); setAcao("avaliacao"); }}/>}
      {partoOperacional && <DetalheParto id={partoOperacional.id} propriedadeId={partoOperacional.sitio} podeLancar={podeLancar}
        emModal modal={{ titulo: partoOperacional.titulo, data: partoOperacional.data ? formatBRDateISO(diaFato(partoOperacional.data)) : "Sem data informada", fechar: fecharFato,
          temTentativaNaFicha: !!tentativaRelacionada, tentativa: tentativaRelacionada, crias: fato.crias,
          intervaloDias: intervaloDoParto(registrosParto, fato, historia.ciclos) }}
        onMudou={() => void atualizar()}/>}
      {relatoSelecionado && <DetalhePartoDeclarado detalhe={relatoSelecionado} identificacaoAnimal={identificacaoAnimal ?? animal?.brinco}
        edicao={podeLancar && animal && sitioPartos === relatoSelecionado.propriedadeId ? { animalId, sitio: relatoSelecionado.propriedadeId, aoSalvar: () => { fecharFato(); void atualizar(); } } : undefined}
        fechar={fecharFato}/>}
      {!retornoAberto && !partoOperacional && !relatoSelecionado && <DetalheFato
        naFicha titulo={tituloDetalheHistoria(fato)} fato={fato}
        tentativaVinculada={tentativaRelacionada} diagnosticoPrevisto={diagnostico?.tarefaId ? diagnostico.previstaPara : null}
        onRegistrarDiagnostico={podeDiagnosticar ? diagnosticarTentativa : undefined} podeLancar={podeLancar}
        onFechar={fecharFato} onMudou={() => { fecharFato(); void atualizar(); }}/>}
    </ContextoModalHistoria.Provider>}
    {declarando && sitioPartos && <DeclararPartoModal identificacaoAnimal={identificacaoAnimal ?? animal?.brinco} sitio={sitioPartos} animalId={animalId} fechar={() => setDeclarando(false)} aoSalvar={() => { setDeclarando(false); void atualizar(); }} />}
    {acao === "parto" && painel && podeLancar && <RegistrarPartoConferido modalMatriz painel={painel} animalInicial={animalId} propriedadeId={sitioPartos} onFechar={fechar} onSalvo={() => { fechar(); void atualizar(); }} />}
    {acao && acao !== "parto" && painel && podeLancar && <FormReproducao modalMatriz onRetornoRegistrado={id => { retornoDoRegistro.current = id; }} retornoFoco={retornoAoHistorico.current} onPrepararIatf={propriedadeId ? ids => abrirPreparacaoIatf(ids, propriedadeId) : undefined} acao={acao} painel={painel} animalInicial={animalId} propriedadeId={propriedadeId ?? undefined} demandaInicial={demanda ?? undefined} finalidadeInicial={demanda?.finalidade} tipoExameInicial={demanda?.regraSnapshot.tipoExameId ?? undefined} onFechar={fechar} onSalvo={() => { fechar(); void atualizar(); }}/>}
  </div>;
}
