import { PrevisaoPartoModal } from "./PrevisaoPartoModal";
import { situacaoPrevisaoParto } from "./previsao-parto-api";
import { RegistrarPartoConferido } from "./RegistrarPartoConferido";
import { DeclararPartoModal, DetalhePartoDeclarado } from "./PartosDeclarados";
import { listarPartosDeclarados, type PartoDeclarado } from "./maternidade-api";
import { abrirPreparacaoIatf } from "./preparar-iatf";
import { Button } from "../../../components/ui/button";
import { SubTabs } from "../../../components/SubTabs";
import { MenuAcoesFicha } from "../components/MenuAcoesFicha";
import { DetalheParto } from "./DetalheParto";
import { listarDemandasAcompanhamento, type ResumoAcompanhamentos } from "./acompanhamento-api";
import { FormParticipacaoIndividual } from "../protocolos/FormParticipacaoIndividual";
import { navegarPara } from "../../../router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, HeartPulse, Baby, Target, History, ClipboardList, CircleDollarSign, Clock } from "lucide-react";
import { ErrorBox } from "../../../financeiro/financeiro-ui";
import { getHojeISO, formatBRDateISO } from "../../../lib/hoje";
import { CustosDiretos } from "../custos/CustosDiretos";
import { obterReproducao, type PainelReprodutivo } from "./api";
import { AcoesReprodutivas } from "./AcoesReprodutivas";
import { DetalheFato } from "./DetalheFato";
import { DemandasAcompanhamento, DetalheAcompanhamento, type DemandaAcompanhamento } from "./DemandasAcompanhamento";
import { ElegibilidadeAnimal } from "./ElegibilidadeAnimal";
import { FormReproducao, type AcaoReprodutiva } from "./FormReproducao";
import { HistoricoReprodutivo } from "./HistoricoReprodutivo";
import { rotulosReprodutivos, type FatoHistorico } from "./fatos-historico";
import { chaveFato, diaFato, fatosDoAnimal, montarHistoriaCiclo, tituloMarco } from "./ciclo-reprodutivo";
import { useConsultaHistoricoAnimal } from "./consulta-historico-animal";
import { ProtocolosReprodutivosAnimal, situacoesEtapa, urlParticipacaoReprodutiva, useHistoricoProtocolosReprodutivos } from "./ProtocolosReprodutivosAnimal";
import { SecaoReproducaoAnimal } from "./SecaoReproducaoAnimal";
import { ContextoModalHistoria, VinculoModalHistoria, type AbaHistoria } from "./ModalHistoriaCiclo";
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

export type ReproducaoIndividualProps = { animalId: string; identificacaoAnimal?: string; propriedadeId?: number | null; podeLancar: boolean; recarregarToken?: number; onSituacao?: (situacao: string | null) => void; onMudou?: () => void };
/** A identidade do contexto desmonta formulários e invalida leituras ao trocar animal/sítio. */
export function ReproducaoIndividual(props: ReproducaoIndividualProps) {
  return <ConteudoReproducao key={`${props.animalId}:${props.propriedadeId ?? "consolidado"}`} {...props}/>;
}
type QuadroHistoria = { chave: string; aba: AbaHistoria; focoVinculo?: string };
const novoQuadro = (chave: string): QuadroHistoria => ({ chave, aba: "assunto" });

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

function ConteudoReproducao({ animalId, identificacaoAnimal, propriedadeId, podeLancar, recarregarToken = 0, onSituacao, onMudou }: ReproducaoIndividualProps) {
  const [consultaHistorico, atualizarConsultaHistorico] = useConsultaHistoricoAnimal();
  const [abaSecundaria, setAbaSecundaria] = useState<AbaSecundaria>("aptidao");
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
  } | null>(null);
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
  const escopoDemandas = sitioDemandas == null ? null : `${sitioDemandas}:${dataDemandas ?? "atual"}`;
  const demandas = leituraDemandas?.escopo === escopoDemandas ? leituraDemandas.demandas : null;
  const resumoDemandas = leituraDemandas?.escopo === escopoDemandas ? leituraDemandas.resumo : null;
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
          escopo: escopoDemandas, resumo: primeira.resumo, demandas: [...new Map(itens.map(d => [d.id, d])).values()],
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
  const leituraPrevisao = previsao ? situacaoPrevisaoParto(previsao, hoje) : null;
  const aguardando = animal?.situacao === "AGUARDANDO_DIAGNOSTICO";
  const ultimaTentativa = animal?.ultimaTentativa;
  const tentativaVinculadaId = gestacao && (painel?.gestacoes?.find(g => g.id === gestacao.id)?.tentativaId ?? gestacao.tentativaId);
  const tentativaVinculada = tentativaVinculadaId ? painel?.tentativas.find(t => t.id === tentativaVinculadaId) : null;
  const tentativaResumo = gestacao ? tentativaVinculada : (resumo?.tentativas ?? 0) > 0 ? ultimaTentativa : null;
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
  function selecionarAba(aba: AbaHistoria) {
    setCaminho(atual => atual.map((q, i) => i === atual.length - 1 ? { ...q, aba, focoVinculo: undefined } : q));
  }
  const fechar = () => { setAcao(null); setDemanda(null); const url = new URL(window.location.href); url.searchParams.delete("acao"); window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash); };
  const atualizar = async () => { setRevisaoProtocolos(v => v + 1); await carregar(); onMudou?.(); };
  const tentativasDesteCiclo = historia.marcos
    .filter(m => m.ciclos.includes(historia.atual.id) && m.fato.grupo === "Tentativa" && m.fato.status === "VALIDO");
  const procedencias = tentativasDesteCiclo.flatMap(m => m.fato.origemManejo && m.fato.origemManejo !== "DESCONHECIDA" ? [m.fato.origemManejo] : []);
  const avulsas = procedencias.filter(origem => origem === "AVULSA").length;
  const porProtocolo = procedencias.length - avulsas;
  const detalheTentativas = resumo && procedencias.length > 0 && procedencias.length === resumo.tentativas
    ? [avulsas ? `${avulsas} ${avulsas === 1 ? "avulsa" : "avulsas"}` : null, porProtocolo ? `${porProtocolo} por protocolo` : null].filter(Boolean).join(" · ")
    : tentativaResumo ? [rotulosReprodutivos[tentativaResumo.tipo ?? ""] ?? tentativaResumo.tipo, formatBRDateISO(diaFato(tentativaResumo.data))].filter(Boolean).join(" · ")
    : referencia ? `${referencia.tipo === "SITUACAO_INICIAL" ? "Situação inicial" : referencia.tipo === "ABORTO" ? "Aborto registrado" : "Último parto registrado"} · ${formatBRDateISO(referencia.data)}`
    : !resumo ? "Referência não informada" : null;
  const temGestacao = Boolean(gestacao || painel?.gestacoes?.some(g => g.animalId === animalId && g.tipoEncerramento === "PERDA"));
  const abas = abasSecundarias.filter(({ id }) => (id !== "custos" || propriedadeId != null) && (id !== "gestacao" || temGestacao));
  const abaAtiva = abas.some(a => a.id === abaSecundaria) ? abaSecundaria : "aptidao";
  const painelDaAba = (id: AbaSecundaria) => ({
    id: `repro-secundaria-painel-${id}`, role: "tabpanel", hidden: abaAtiva !== id,
    "aria-labelledby": `repro-secundaria-aba-${id}`, tabIndex: 0,
  });
  const registrosParto = [...fatos.filter(f => f.grupo === "Parto"), ...fatosDeclarados].sort((a, b) => b.data.localeCompare(a.data));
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
  const temTentativaNaFicha = vinculos.some(v => v.alvo.grupo === "Tentativa");

  return <div className="repro-individual">
    <ErrorBox erro={erro}/>{erro && <Button variant="outline" onClick={() => void carregar()}>Tentar novamente</Button>}
    {carregando && <EsqueletoLista label="Carregando reprodução" />}
    {painel && <>
      <section className="repro-situacao-atual" id="acompanhamento-reprodutivo" aria-labelledby="acompanhamento-reprodutivo-titulo">
        <header>
          <h2 id="acompanhamento-reprodutivo-titulo">Situação atual</h2>
          {animal && <time dateTime={hoje}>{formatBRDateISO(hoje)}</time>}
          {podeLancar && <div className="repro-acoes-situacao"><MenuAcoesFicha rotulo="Registrar" itens={[
            ...(animal?.situacao === "VAZIA" ? [{ id: "tentativa", rotulo: "Registrar tentativa", onSelect: () => { setDemanda(null); setAcao("tentativa"); } }] : []),
            { id: "situacao", rotulo: "Registrar situação inicial", onSelect: () => { setDemanda(null); setAcao("situacao"); } },
          ]}/></div>}
        </header>
        {animal ? <dl className="repro-situacao-cartoes">
          <div>
            <dt>Situação reprodutiva</dt>
            <dd>{rotulosReprodutivos[animal.situacao] ?? animal.situacao}</dd>
            {detalheSituacao && <small>{detalheSituacao}</small>}
            {gestacao && <div className="repro-situacao-previsao">
              <span>Previsão de parto</span>
              {sitioPartos && previsao ? <Button type="button" variant="ghost" className="repro-dado-acao" onClick={() => setConsultandoPrevisao(true)}>
                {formatBRDateISO(previsao)}<ChevronRight aria-hidden="true"/>
              </Button> : <strong>{previsao ? formatBRDateISO(previsao) : "Pendente"}</strong>}
              <small>{leituraPrevisao?.texto ?? (gestacao.temTentativaVinculada || tentativaVinculadaId ? "Previsão pendente" : "Pendente · tentativa desconhecida")}</small>
            </div>}
          </div>
          <div>
            <dt>{resumo && !referencia && resumo.tentativas > 0 ? "Tentativas registradas" : "Tentativas neste ciclo"}</dt>
            <dd>{!resumo ? "Contagem não informada" : !referencia && resumo.tentativas === 0 ? "Início não comprovado" : `${resumo.tentativas} ${resumo.tentativas === 1 ? "tentativa" : "tentativas"}`}</dd>
            {detalheTentativas && <small>{detalheTentativas}</small>}
          </div>
          <div>
            <dt>Partos da matriz</dt>
            <dd>{totalPartos} {totalPartos === 1 ? "parto" : "partos"}</dd>
            {ultimoParto && <small>Último em {formatBRDateISO(diaFato(ultimoParto))}</small>}
          </div>
          <div>
            <dt>Próximo manejo</dt>
            {proximoRetorno && proximaDemanda ? <>
              <dd><Button type="button" variant="ghost" className="repro-dado-acao" onClick={e => abrirFato(proximoRetorno, e.currentTarget)}>{proximoRetorno.registro}</Button></dd>
              <small>{proximaDemanda.previstaPara ? `Agendado para ${formatBRDateISO(diaFato(proximaDemanda.previstaPara))}` : "Sem data definida"}</small>
            </> : protocoloAtual ? <>
              <dd><Button type="button" variant="ghost" className="repro-dado-acao" onClick={() => navegarPara(
                urlParticipacaoReprodutiva({ ...protocoloAtual, programacao: null }, propriedadeId ?? protocoloAtual.propriedadeId ?? undefined, etapaAtual?.etapaId ?? ultimaEtapaRealizada?.etapaId, etapaAtual?.tarefaId ?? ultimaEtapaRealizada?.tarefaId)
              )}>{etapaAtual?.nome ?? protocoloAtual.protocolo.nome}</Button></dd>
              <small>{etapaAtual ? [protocoloAtual.protocolo.nome, situacoesEtapa[etapaAtual.situacao], etapaAtual.previstaPara && formatBRDateISO(diaFato(etapaAtual.previstaPara))].filter(Boolean).join(" · ")
                : `${protocoloAtual.fase.atendidas} de ${protocoloAtual.fase.total} etapas atendidas`}</small>
            </> : <dd className="repro-manejo-sem-agenda">{erroDemandas ? "Não consultado" : propriedadeId == null ? "Sítio não informado" : !resumoDemandas ? "Consultando…" : "Sem manejo agendado"}</dd>}
          </div>
        </dl> : <p className="text-sm text-ink-3">Consulta histórica neste sítio; o animal não pertence ao efetivo atual.</p>}
      </section>
      <HistoricoReprodutivo historia={historia} consulta={consultaHistorico} atualizar={atualizarConsultaHistorico} onAbrir={abrirFato}
        avisos={<>
          <ErrorBox erro={erroDeclaracoes}/>
          {demandaUrlIndisponivel && <ErrorBox erro="O cuidado deste endereço não está disponível para este animal e sítio."/>}
          {protocolos.erro && <p role="status">Histórico de protocolos não consultado. A opção de tentar novamente está em Protocolos reprodutivos.</p>}
          {protocolos.carregando && <p role="status">Consultando histórico de protocolos…</p>}
        </>}/>
      <SubTabs className="repro-secoes-abas" ariaLabel="Seções de reprodução" tabs={abas}
        active={abaAtiva} onSelect={setAbaSecundaria}
        idDaAba={id => `repro-secundaria-aba-${id}`} idDoPainel={id => `repro-secundaria-painel-${id}`}/>
      <div {...painelDaAba("aptidao")}>
        <SecaoReproducaoAnimal principal icon={Target} titulo="Aptidão e avaliações" id="aptidao-reprodutiva-animal" acao={podeLancar ? <Button onClick={() => {setDemanda(null);setAcao("avaliacao");}}>{aguardando || animal?.situacao === "DESCONHECIDA" ? "Registrar diagnóstico" : "Avaliação avulsa"}</Button> : undefined}>
          {animal && (propriedadeId != null ? <ElegibilidadeAnimal naFicha animalId={animalId} propriedadeId={propriedadeId} painel={painel} podeLancar={podeLancar} onMudou={() => void atualizar()}/> : <p>É necessário o sítio comprovado no histórico de localização.</p>)}
          <SecaoReproducaoAnimal titulo="Restrições reprodutivas" icon={HeartPulse} acao={podeLancar ? <Button onClick={() => {setDemanda(null);setAcao("restricao");}}>Registrar restrição</Button> : undefined}>
            <AcoesReprodutivas modo="restricoes" painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} onMudou={atualizar}/>
          </SecaoReproducaoAnimal>
          {erroDemandas && <div><p role="alert">Acompanhamentos não consultados: {erroDemandas}</p><Button variant="outline" onClick={() => setRevisaoDemandas(v => v + 1)}>Tentar consultar vínculos novamente</Button></div>}
          {animal && propriedadeId != null && <DemandasAcompanhamento naFicha resumo={resumoDemandas} proxima={proximaDemanda} animalId={animalId} propriedadeId={propriedadeId} painel={painel} podeLancar={podeLancar} atualizacao={recarregarToken} onMudou={atualizar} onAbrirDetalhe={abrirDemanda} onAvaliar={d => { setDemanda(d); setAcao("avaliacao"); }}/>}
        </SecaoReproducaoAnimal>
      </div>
      <div {...painelDaAba("partos")}>
        <SecaoReproducaoAnimal principal id="partos-animal" icon={History} titulo="Partos e crias" acao={podeRegistrarParto ? <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setDeclarando(true)}>Informar parto anterior</Button>
          <Button variant={gestacao ? "default" : "outline"} onClick={() => {setDemanda(null);setAcao("parto");}}>{gestacao || aguardando ? "Registrar parto" : "Registrar parto avulso"}</Button>
        </div> : undefined}>
          {!!saldoSemDetalhe && <p className="rounded bg-muted px-3 py-2 text-sm text-ink-3">Saldo anterior · {saldoSemDetalhe} {saldoSemDetalhe === 1 ? "parto sem detalhe" : "partos sem detalhe"}</p>}
          {registrosParto.length > 0
            ? <ul className="repro-partos-ficha">
                {registrosParto.map(f => <li key={f.id}>
                  <Button variant="ghost" type="button" onClick={e => abrirFato(f, e.currentTarget)}>{tituloMarco(f)} · {f.data ? formatBRDateISO(diaFato(f.data)) : "Sem data informada"}</Button>
                </li>)}
              </ul>
            : !saldoSemDetalhe && <p>Nenhum parto informado para este animal.</p>}
          {temCriasParaIdentificar && <AcoesReprodutivas modo="crias" painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} onMudou={atualizar}/>}
        </SecaoReproducaoAnimal>
      </div>
      <div {...painelDaAba("intervalos")}>
        <SecaoReproducaoAnimal principal id="intervalos-reprodutivos-animal" titulo="Intervalos comprovados" icon={Clock}>
          {(painel.marcos?.intervalos ?? []).length ? <dl className="repro-metricas">{painel.marcos!.intervalos!.map(i => <div key={i.rotulo}><dt>{i.rotulo.replace(/primeiro serviço/gi, "primeira tentativa")}</dt><dd>{i.dias == null ? "Não aferido" : `${i.dias} dias`}</dd></div>)}</dl> : <p>Sem intervalos aferidos.</p>}
          {!!painel.marcos?.pendencias?.filter(p => p !== "Primeira liberação válida ainda não comprovada.").length && <div className="repro-pendencias"><h4>Informações a conferir</h4><ul>{painel.marcos.pendencias.filter(p => p !== "Primeira liberação válida ainda não comprovada.").map(p => <li key={p}>{p === "Não há início de ciclo comprovado." ? "Não há parto ou situação inicial que comprove o início do acompanhamento." : p}</li>)}</ul></div>}
        </SecaoReproducaoAnimal>
      </div>
      {temGestacao && <div {...painelDaAba("gestacao")}>
        <SecaoReproducaoAnimal principal id="gestacao-partos-animal" icon={Baby} titulo="Gestação">
          <AcoesReprodutivas modo="gestacao" painel={painel} animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} previsaoNoResumo onMudou={atualizar}/>
        </SecaoReproducaoAnimal>
      </div>}
      <div {...painelDaAba("protocolos")}>
        <SecaoReproducaoAnimal principal icon={ClipboardList} titulo="Protocolos reprodutivos" id="protocolos-reprodutivos-animal" acao={podeLancar && propriedadeId != null ? <Button onClick={() => setIniciandoProtocolo(true)}>Iniciar protocolo individual</Button> : undefined}>
          {iniciandoProtocolo && propriedadeId != null && <FormParticipacaoIndividual animalId={animalId} propriedadeId={propriedadeId} onFechar={() => setIniciandoProtocolo(false)} onSalvo={id => { setIniciandoProtocolo(false); navegarPara(urlParticipacaoReprodutiva({ id, programacao: null }, propriedadeId)); }} />}
          <ProtocolosReprodutivosAnimal animalId={animalId} propriedadeId={propriedadeId ?? undefined} podeLancar={podeLancar} aoSalvar={() => void atualizar()} revisao={recarregarToken + revisaoProtocolos} fonte={protocolos}/>
        </SecaoReproducaoAnimal>
      </div>
      {propriedadeId != null && <div {...painelDaAba("custos")}><SecaoReproducaoAnimal principal icon={CircleDollarSign} titulo="Custos diretos" id="custos-reproducao-animal"><CustosDiretos mediaPorTentativa mostrarTitulo={false} animalId={animalId} propriedadeId={propriedadeId} podeLancar={podeLancar} finalidadeInicial="REPRODUCAO"/></SecaoReproducaoAnimal></div>}


    </>}
    {consultandoPrevisao && animal && gestacao && sitioPartos && <PrevisaoPartoModal
      key={gestacao.id} animalId={animalId} animal={[animal.brinco, animal.nome].filter(Boolean).join(" · ")} propriedadeId={sitioPartos}
      gestacaoId={gestacao.id} hoje={hoje}
      onFechar={() => setConsultandoPrevisao(false)}/>}
    {quadro && fato && <ContextoModalHistoria.Provider key={quadro.chave} value={{
      animal: identificacaoAnimal || [animal?.brinco, animal?.nome].filter(Boolean).join(" · ") || undefined,
      vinculos: linhasVinculos, aba: quadro.aba, selecionarAba, voltar: caminho.length > 1 ? voltarRegistro : undefined,
      focoVinculo: quadro.focoVinculo, acionador: acionador.current,
    }}>
      {retornoAberto && <DetalheAcompanhamento demanda={retornoAberto} podeLancar={podeLancar && Boolean(animal)}
        onFechar={fecharFato} onAvaliar={d => { fecharFato(); setDemanda(d); setAcao("avaliacao"); }}/>}
      {partoOperacional && <DetalheParto id={partoOperacional.id} propriedadeId={partoOperacional.sitio} podeLancar={podeLancar}
        emModal modal={{ titulo: partoOperacional.titulo, data: partoOperacional.data ? formatBRDateISO(diaFato(partoOperacional.data)) : "Sem data informada", fechar: fecharFato, temTentativaNaFicha }}
        onMudou={() => void atualizar()}/>}
      {relatoSelecionado && <DetalhePartoDeclarado detalhe={relatoSelecionado}
        edicao={podeLancar && animal && sitioPartos === relatoSelecionado.propriedadeId ? { animalId, sitio: relatoSelecionado.propriedadeId, aoSalvar: () => { fecharFato(); void atualizar(); } } : undefined}
        fechar={fecharFato}/>}
      {!retornoAberto && !partoOperacional && !relatoSelecionado && <DetalheFato
        naFicha titulo={tituloDetalheHistoria(fato)} fato={fato} podeLancar={podeLancar}
        onFechar={fecharFato} onMudou={() => { fecharFato(); void atualizar(); }}/>}
    </ContextoModalHistoria.Provider>}
    {declarando && sitioPartos && <DeclararPartoModal sitio={sitioPartos} animalId={animalId} fechar={() => setDeclarando(false)} aoSalvar={() => { setDeclarando(false); void atualizar(); }} />}
    {acao === "parto" && painel && podeLancar && <RegistrarPartoConferido painel={painel} animalInicial={animalId} propriedadeId={sitioPartos} onFechar={fechar} onSalvo={() => { fechar(); void atualizar(); }} />}
    {acao && acao !== "parto" && painel && podeLancar && <FormReproducao onPrepararIatf={propriedadeId ? ids => abrirPreparacaoIatf(ids, propriedadeId) : undefined} acao={acao} painel={painel} animalInicial={animalId} propriedadeId={propriedadeId ?? undefined} demandaInicial={demanda ?? undefined} finalidadeInicial={demanda?.finalidade} tipoExameInicial={demanda?.regraSnapshot.tipoExameId ?? undefined} onFechar={fechar} onSalvo={() => { fechar(); void atualizar(); }}/>}
  </div>;
}
