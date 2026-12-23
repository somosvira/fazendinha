import { useBuscaUrl } from "@/lib/useBuscaUrl";
import { fatosDoPainel } from "./ciclo-reprodutivo";
import type { FatoHistorico } from "./fatos-historico";
import { MovimentacoesReprodutivas } from "./MovimentacoesReprodutivas";
import { RegistrarPartoConferido } from "./RegistrarPartoConferido";
import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { executarComGuardaNavegacao } from "../../../navegacaoGuardada";
import { VisaoGeralReprodutiva } from "./VisaoGeralReprodutiva";
import { LinkInterno } from "../../../components/LinkInterno";
import { abrirPreparacaoIatf } from "./preparar-iatf";
import type { AnimalResumo } from "../types";
import { ChevronDown, Settings, Plus } from "lucide-react";
import "./reproducao-navegacao.css";
import { ParticipacaoProtocolo } from "../protocolos/ParticipacaoProtocolo";
import { filtrosDasColunas, type CampoConsulta } from "@/financeiro/FiltroColunaConsulta";
import { useRascunhoConsulta } from "@/financeiro/useRascunhoConsulta";
import { CampoFiltro } from "@/financeiro/PainelFiltros";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { useOrdenacaoTabela } from "@/financeiro/OrdenarConsulta";
import "./reproducao-v4.css";
import { ReproducaoIndividual } from "./ReproducaoIndividual";
import { ManejoReprodutivo } from "./ManejoReprodutivo";
import { ListaManejoReprodutivo } from "./ListaManejoReprodutivo";
import { navegarConsultaComSitio, urlConsultaComSitio } from "./contexto-consulta";
import {CirculoMarcosReprodutivos} from "./CirculoMarcosReprodutivos";
import {DemandasAcompanhamento,type DemandaAcompanhamento} from "./DemandasAcompanhamento";
import { CustosDiretos } from "../custos/CustosDiretos";
import { SubTabs } from "../../../components/SubTabs";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
// Aba Indicadores oculta por ora; os indicadores seguem em Relatórios da Pecuária.
// import { IndicadoresReprodutivos } from "./IndicadoresReprodutivos";
import { ConsultaPorSitio } from "./ConsultaPorSitio";
import { DetalheParto } from "./DetalheParto";
import { PartosPosParto } from "./PartosPosParto";
import { ElegibilidadeAnimal } from "./ElegibilidadeAnimal";
import { AcompanhamentoReprodutivo } from "./AcompanhamentoReprodutivo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  CabecalhoTabela,
  ErrorBox,
  PageHeader,
  PaginaFinanceira,
  Panel,
  Pill,
  } from "../../../financeiro/financeiro-ui";
import { classeInput } from "../../../financeiro/PainelCadastro";
import { navegarPara } from "../../../router";
import {
  obterReproducao,
  type AnimalReprodutivo,
  type PainelReprodutivo,
} from "./api";
import { FormReproducao, type AcaoReprodutiva } from "./FormReproducao";

import { Exposicoes } from "./Exposicoes";
import { Iatf } from "./Iatf";
import { DetalheFato } from "./DetalheFato";
import { AcoesReprodutivas } from "./AcoesReprodutivas";
import { EsqueletoTabela } from "../../../components/Esqueleto";
import { ICONES_TABELA } from "../../../components/iconesTabela";
function acaoDaUrl(): AcaoReprodutiva | null {
  const acao = new URLSearchParams(window.location.search).get("acao");
  return ["avaliacao", "tentativa", "parto", "situacao", "restricao"].includes(acao ?? "") ? acao as AcaoReprodutiva : null;
}
const ROTULOS: Record<string, string> = {
  VAZIA: "Vazia",
  GESTANTE: "Gestante",
  DESCONHECIDA: "Desconhecida",
  AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico",
  POSITIVO: "Positivo",
  RECONFIRMACAO: "Reconfirmada",
  SEXAGEM: "Sexagem",
  NEGATIVO: "Negativo",
  NAO_AVALIADO: "Não avaliado",
  INCONCLUSIVO: "Inconclusivo",
};
export function ReproducaoAnimal({
  menuFicha,
  animalId,
  identificacaoAnimal,
  podeLancar,
  recarregarToken = 0,
  onSituacao,
  onMudou,
  propriedadeId,
}: {
  menuFicha?: import("./ReproducaoIndividual").ReproducaoIndividualProps["menuFicha"];
  animalId: string;
  identificacaoAnimal?: string;
  propriedadeId?: number | null;
  podeLancar: boolean;
  recarregarToken?: number;
  onSituacao?: (situacao: string | null) => void;
  onMudou?: () => void;
}) {
  return (
    <ReproducaoIndividual menuFicha={menuFicha}
      onSituacao={onSituacao}
      onMudou={onMudou}
      animalId={animalId}
      identificacaoAnimal={identificacaoAnimal}
      podeLancar={podeLancar}
      recarregarToken={recarregarToken}
      propriedadeId={propriedadeId ?? null}
    />
  );
}
const ROTINAS = [
  { id:"geral", label:"Visão geral" },
  { id: "ciclos", label: "Animais e acompanhamentos" },
  { id: "agenda", label: "Agenda" },
  { id: "programacoes", label: "Protocolos" },
  { id: "partos", label: "Partos e pós-parto" },
  { id: "historico", label: "Histórico" },
  // Oculta por ora: { id: "indicadores", label: "Indicadores" },
] as const;
type Rotina = typeof ROTINAS[number]["id"];
const chavesHistorico = ["animalId", "fatoId", "tentativaId", "acao"];
function rotinaDaUrl(): Rotina {
  const p = new URLSearchParams(window.location.search);
  const valor = p.get("rotina");
  if (!valor && p.has("programacaoId")) return "programacoes";
  // Links de busca, agendas e indicadores anteriores à aba de Histórico.
  if ((!valor || valor === "ciclos") && (p.get("visao") === "historico" || chavesHistorico.some(k => p.has(k)))) return "historico";
  return ROTINAS.find(r => r.id === valor)?.id ?? (valor === "indicadores" ? "geral" : "ciclos");
}

export function Reproducao({ podeLancar, onSelecionarSitio }: { podeLancar: boolean; onSelecionarSitio?: (id: number) => void }) {
  const [caminho,setCaminho]=useState(window.location.pathname);
  const [rotina, setRotina] = useState<Rotina>(rotinaDaUrl);
  // Só devolve as marcações ao voltar à mesma consulta. O grupo da programação
  // é editado separadamente e a confirmação segue para o detalhe do protocolo.
  const [grupoRetorno, setGrupoRetorno] = useState<{ origem: string; animais: AnimalResumo[] } | null>(null);
  useEffect(() => {
    if (caminho !== "/pecuaria/reproducao/programacoes/nova" || !podeLancar) setGrupoRetorno(null);
  }, [caminho, podeLancar]);
  const propriedadeId = getPropriedadeAtiva();
  const [consultaUrl, setConsultaUrl] = useState(window.location.search);
  // Em Todos os sítios, o parto ou protocolo aberto pela lista é de um sítio: a sidebar passa para ele, como no Acompanhar do Bezerreiro.
  const selecionarSitio = useRef(onSelecionarSitio);
  selecionarSitio.current = onSelecionarSitio;
  const parametrosRota = new URLSearchParams(consultaUrl);
  const detalheRota = caminho.match(/^\/pecuaria\/reproducao\/(programacoes|partos)\/([^/]+)\/?$/);
  const retorno = parametrosRota.get("retorno");
  const retornoFicha = detalheRota && retorno && /^\/pecuaria\/rebanho\/animais\/[^/?#]+\/?(?:[?#]|$)/.test(retorno) ? retorno : undefined;
  const sitioInformado = Number(parametrosRota.get("sitio"));
  const sitioDaRota = Number.isInteger(sitioInformado) && sitioInformado > 0 && sitioInformado <= 2147483647 ? sitioInformado : null;
  useEffect(() => { if (detalheRota && !retornoFicha && sitioDaRota != null && getPropriedadeAtiva() == null) selecionarSitio.current?.(sitioDaRota); }, [caminho, retornoFicha, sitioDaRota]);
  useEffect(() => {
    const atualizar = () => { setCaminho(window.location.pathname); setRotina(rotinaDaUrl()); setConsultaUrl(window.location.search); };
    window.addEventListener("popstate", atualizar);
    return () => window.removeEventListener("popstate", atualizar);
  }, []);
  useEffect(()=>{const p=new URLSearchParams(window.location.search),id=p.get("programacaoId");if(caminho==="/pecuaria/reproducao"&&id&&(!p.get("rotina")||p.get("rotina")==="programacoes")){p.delete("programacaoId");if(!p.has("retorno"))p.set("retorno",`/pecuaria/reproducao?${p}${window.location.hash}`);navegarPara(`/pecuaria/reproducao/programacoes/${encodeURIComponent(id)}?${p}${window.location.hash}`);}},[caminho,consultaUrl]);
  function selecionarRotina(valor: Rotina) {
    const url = new URL(window.location.href);
    url.searchParams.set("rotina", valor);
    if (valor === "ciclos" || valor === "historico") {
      for (const chave of chavesHistorico) url.searchParams.delete(chave);
      if (url.searchParams.get("visao") === "filas" && url.searchParams.get("lote") === "sem-lote") url.searchParams.delete("lote");
      url.searchParams.delete("visao");
      url.searchParams.delete("fila");
    }
    void executarComGuardaNavegacao(() => navegarPara(url.pathname + url.search + url.hash));
  }
  function conteudoDaRotina() {
    const parametros = new URLSearchParams(consultaUrl);
    if (rotina === "historico") {
      const sitio = propriedadeId ?? sitioDaRota;
      return <ConteudoReproducao key={`historico:${sitio}:${parametros.get("animalId") ?? ""}`}
        podeLancar={podeLancar} propriedadeId={sitio} />;
    }
    const filas = parametros.get("visao") === "filas" || parametros.has("fila");
    const voltarAnimais = () => {
      const url = new URL(window.location.href);
      ["visao", "fila"].forEach(chave => url.searchParams.delete(chave));
      if (url.searchParams.get("lote") === "sem-lote") url.searchParams.delete("lote");
      navegarPara(url.pathname + url.search + url.hash);
    };
    const lista = (sitioId: number | null) => filas ? <>
      <Button secondary onClick={voltarAnimais}>Voltar aos animais</Button>
      <ManejoReprodutivo propriedadeId={sitioId} podeLancar={podeLancar}
        onRegistrarEvento={sitioId !== null ? () => navegarConsultaComSitio("/pecuaria/reproducao?rotina=historico&acao=avaliacao", sitioId) : undefined}/>
    </> : <ListaManejoReprodutivo propriedadeId={sitioId} podeLancar={podeLancar}
      marcadasIniciais={grupoRetorno?.origem === window.location.href ? grupoRetorno.animais : undefined}
      onPrepararProtocolo={animais => setGrupoRetorno({ origem: window.location.href, animais })}/>;
    // Todos os sítios: as consultas juntam os sítios; registrar continua no sítio de cada animal ou protocolo.
    const consolidado = <div key={`consolidado:${rotina}`} className="space-y-5">
      {rotina === "geral" ? <VisaoGeralReprodutiva propriedadeId={null} podeLancar={podeLancar}/>
        : rotina === "partos" ? <PartosPosParto propriedadeId={null}/>
        // : rotina === "indicadores" ? <IndicadoresReprodutivos propriedadeId={null} podeLancar={podeLancar} modo="painel"/>
        : rotina === "agenda" ? <AcompanhamentoReprodutivo atualizacao="consolidado" podeLancar={podeLancar}/>
        : rotina === "programacoes" ? <ConteudoReproducao propriedadeId={null} podeLancar={podeLancar} secao="programacoes"/>
        : lista(null)}
    </div>;
    return <ConsultaPorSitio consolidado={consolidado}>{sitioId => <div key={`${sitioId}:${rotina}`} className="space-y-5">
      {rotina === "geral" ? <VisaoGeralReprodutiva propriedadeId={sitioId} podeLancar={podeLancar}/>
        : rotina === "partos" ? <PartosPosParto propriedadeId={sitioId} podeLancar={podeLancar}/>
        // : rotina === "indicadores" ? <IndicadoresReprodutivos propriedadeId={sitioId} podeLancar={podeLancar} modo="painel"/>
        : rotina === "agenda" ? <AcompanhamentoReprodutivo atualizacao={sitioId} propriedadeId={sitioId} podeLancar={podeLancar}/>
        : rotina === "programacoes" ? <ConteudoReproducao propriedadeId={sitioId} podeLancar={podeLancar} secao="programacoes"/>
        : lista(sitioId)
      }
    </div>}</ConsultaPorSitio>;
  }
  const participacaoRota = caminho.match(/^\/pecuaria\/reproducao\/participacoes\/([^/]+)\/?$/);
  if (participacaoRota) return <ParticipacaoProtocolo key={participacaoRota[1]} id={decodeURIComponent(participacaoRota[1])} tipo="REPRODUTIVO" propriedadeId={Number(new URLSearchParams(consultaUrl).get("sitio")) || propriedadeId || undefined} podeLancar={podeLancar} />;
  if (caminho === "/pecuaria/reproducao/programacoes/nova") {
    const retorno = new URLSearchParams(consultaUrl).get("retorno");
    const voltar = () => navegarPara(retorno?.startsWith("/pecuaria/") ? retorno : urlConsultaComSitio("/pecuaria/reproducao?rotina=programacoes", propriedadeId ?? undefined));
    const parametros = new URLSearchParams(consultaUrl);
    const comIndicacao = parametros.get("acao") === "prepararIatf";
    const cabecalho = <PageHeader titulo="Programar protocolo" acao={<Button secondary onClick={voltar}>Voltar</Button>}/>;
    if (!podeLancar) return <PaginaFinanceira>{cabecalho}<p>Você não tem permissão para programar protocolos neste sítio.</p></PaginaFinanceira>;
    return <PaginaFinanceira><ConsultaPorSitio cabecalhoAviso={cabecalho}>{sitioId =>
      comIndicacao && sitioDaRota !== sitioId
        ? <>{cabecalho}<p>Escolha no seletor de sítio o sítio dos animais indicados para preparar a programação.</p></>
        : <ConteudoReproducao secao="programacoes" propriedadeId={sitioId} podeLancar={podeLancar} paginaProgramacao solicitarProgramacao onCancelarProgramacao={voltar}/>
    }</ConsultaPorSitio></PaginaFinanceira>;
  }
  if(detalheRota) {
    const [,tipo,id]=detalheRota;
    const destinoRetorno=retorno?.startsWith("/pecuaria/")?retorno:urlConsultaComSitio(`/pecuaria/reproducao?rotina=${tipo==="partos"?"partos":"programacoes"}`);
    const voltar=()=>navegarPara(destinoRetorno);
    const detalheNoSitio = (sitioId: number) => <div key={`${tipo}:${id}:${sitioId}`} className="mt-5">{tipo === "partos"
      ? <DetalheParto id={id} propriedadeId={sitioId} podeLancar={podeLancar} retornoFicha={retornoFicha}/>
      : <ConteudoReproducao secao="programacoes" programacaoId={id} propriedadeId={sitioId} podeLancar={podeLancar} onFecharDetalhe={voltar}/>}</div>;
    return <PaginaFinanceira>
      {tipo === "programacoes" ? <nav aria-label="Caminho do protocolo" className="protocolo-caminho"><LinkInterno area="pecuaria" href={destinoRetorno}>{retornoFicha ? "Voltar à ficha" : "Reprodução · Protocolos"}</LinkInterno><span aria-hidden="true">/</span><span>Programação</span></nav>
        : <PageHeader titulo="Parto e pós-parto" acao={<Button secondary onClick={voltar}>{retornoFicha ? "Voltar à ficha" : "Voltar à lista"}</Button>}/>}
      {retornoFicha && sitioDaRota != null ? detalheNoSitio(sitioDaRota) : <ConsultaPorSitio>{detalheNoSitio}</ConsultaPorSitio>}
    </PaginaFinanceira>;
  }
  return (
    <PaginaFinanceira>
    <div className="reproducao-v4">
      <PageHeader titulo="Reprodução" acao={<div className="reproducao-comandos">
        <Button secondary onClick={() => { void executarComGuardaNavegacao(() => navegarPara(urlConsultaComSitio("/configuracoes/pecuaria/reproducao", propriedadeId ?? (Number(new URLSearchParams(consultaUrl).get("sitio")) || undefined)))); }}><Settings size={17} aria-hidden/>Configurações</Button>
        {podeLancar && <Button onClick={() => { void executarComGuardaNavegacao(() => navegarPara(urlConsultaComSitio(`/pecuaria/reproducao/programacoes/nova?retorno=${encodeURIComponent(window.location.pathname + window.location.search + window.location.hash)}`, propriedadeId ?? undefined))); }}><Plus size={18} aria-hidden/>Programar protocolo</Button>}
      </div>} />
      <SubTabs variant="financeiro" ariaLabel="Rotinas da reprodução" tabs={[...ROTINAS]}
        active={rotina} onSelect={selecionarRotina} />

      <div className="abas-superficie">{conteudoDaRotina()}</div>

    </div>
    </PaginaFinanceira>
  );
}
function ConteudoReproducao({
  secao = "historico",
  animalId,
  propriedadeId,
  podeLancar,
  recarregarToken = 0,
  programacaoId,
  onFecharDetalhe,
  solicitarProgramacao,
  onProgramacaoAberta,
  paginaProgramacao,
  onCancelarProgramacao,
}: {
  paginaProgramacao?: boolean;
  onCancelarProgramacao?: () => void;
  solicitarProgramacao?: boolean;
  onProgramacaoAberta?: () => void;
  secao?: "historico" | "programacoes";
  programacaoId?: string;
  onFecharDetalhe?: () => void;
  animalId?: string;
  propriedadeId?: number | null;
  podeLancar: boolean;
  recarregarToken?: number;
}) {
  const [demandaAvaliada,setDemandaAvaliada]=useState<DemandaAcompanhamento|null>(null);
  const [fatoAberto, setFatoAberto] = useState<FatoHistorico | null>(null);
  const [ciclosAbertos, setCiclosAbertos] = useState(false);
  const [painel, setPainel] = useState<PainelReprodutivo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [acao, setAcao] = useState<AcaoReprodutiva | null>(acaoDaUrl);
  const [consultaUrl, setConsultaUrl] = useState(window.location.search);
  const parametros = new URLSearchParams(consultaUrl);
  const animalConsultado = animalId ?? parametros.get("animalId") ?? undefined;
  const [animalAcao, setAnimalAcao] = useState(animalConsultado);
  // As consultas de movimentos, ciclos e seleção de matrizes não compartilham filtros.
  const legado = parametros.get("visao") === "historico";
  const [q, setQ] = useBuscaUrl(legado ? "q" : "ciclosBusca");
  const [situacao, setSituacao] = useBuscaUrl(legado ? "situacao" : "ciclosSituacao");
  const consultaAtual = useRef(0);
  const carregar = useCallback(async () => {
    const sequencia = ++consultaAtual.current;
    setCarregando(true);
    setErro(null);
    try {
      const resultado = propriedadeId
        ? await obterReproducao(animalConsultado, propriedadeId)
        : await obterReproducao(animalConsultado);
      if (sequencia === consultaAtual.current) setPainel(resultado);
    } catch (e) {
      if (sequencia === consultaAtual.current) setErro(e instanceof Error ? e.message : String(e));
    } finally {
      if (sequencia === consultaAtual.current) setCarregando(false);
    }
  }, [animalConsultado, propriedadeId]);
  useEffect(() => {
    void carregar();
  }, [carregar, recarregarToken]);
  useEffect(() => {
    if (animalId) return;
    const pop = () => {
      const p = new URLSearchParams(window.location.search);
      setConsultaUrl(window.location.search);
      setAnimalAcao(p.get("animalId") ?? undefined);
      setAcao(acaoDaUrl());
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [animalId]);
  const fecharFormulario = () => {
    setAcao(null);
    setDemandaAvaliada(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("acao");
    if (secao === "historico") url.searchParams.set("rotina", "historico");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setConsultaUrl(url.search);
  };
  const abrir = (tipo: AcaoReprodutiva, id = animalId) => {
    setAnimalAcao(id);
    setAcao(tipo);
  };
  const edicaoConsulta = useRascunhoConsulta({q,situacao},{q:"",situacao:""},v=>{setQ(v.q);setSituacao(v.situacao);});
  const camposConsulta: CampoConsulta[] = [
    {chave:"animal", naBarra: true,ativo:!!q,limpar:()=>edicaoConsulta.editar("q",""),conteudo:<CampoFiltro rotulo="Animal"><input aria-label="Buscar animal no filtro" className={classeInput} value={edicaoConsulta.rascunho.q} onChange={e=>edicaoConsulta.editar("q",e.target.value)}/></CampoFiltro>},
    {chave:"situacao",ativo:!!situacao,limpar:()=>edicaoConsulta.editar("situacao",""),conteudo:<CampoFiltro rotulo="Situação reprodutiva"><SelectCampo aria-label="Filtrar situação reprodutiva" value={edicaoConsulta.rascunho.situacao} onValueChange={v=>edicaoConsulta.editar("situacao",v)}><option value="">Todas as situações</option>{Array.from(new Set((painel?.animais??[]).map(a=>a.situacao))).map(s=><option key={s} value={s}>{ROTULOS[s]??s}</option>)}</SelectCampo></CampoFiltro>},
  ];
  const permiteInicial = painel?.animais.some(a => (!animalId || a.animalId === animalId) && a.situacao === "DESCONHECIDA");
  const animais = !ciclosAbertos ? [] : (painel?.animais ?? []).filter(
    (a) =>
      (!animalId || a.animalId === animalId) &&
      (!situacao || a.situacao === situacao) &&
      `${a.brinco} ${a.nome ?? ""}`.toLowerCase().includes(q.toLowerCase()),
  );
  const fatos = useMemo(() => painel && secao === "historico" ? fatosDoPainel(painel) : [], [painel, secao]);
  const ordemAnimais = useOrdenacaoTabela<AnimalReprodutivo>([
    { chave: "animal", rotulo: "Animal", tipo: "texto", obter: a => `${a.brinco} ${a.nome ?? ""}` },
    { chave: "situacao", rotulo: "Situação", tipo: "texto", obter: a => ROTULOS[a.situacao] ?? a.situacao },
    { chave: "ciclo", rotulo: "Ciclo (partos)", tipo: "numero", obter: a => a.totalPartosHistorico ?? a.partos },
    { chave: "gestacao", rotulo: "Gestação (parto previsto)", tipo: "data", obter: a => a.gestacao?.previsaoParto?.slice(0, 10) },
    { chave: "restricoes", rotulo: "Restrições", tipo: "texto", obter: a => a.restricoes.map(r => r.motivo).join("; ") },
  ], "reproCiclosOrdem");
  const fatoId = parametros.get("fatoId");
  const tentativaId = parametros.get("tentativaId");
  useEffect(() => {
    if (fatoId) setFatoAberto(fatos.find(f => f.id === fatoId || f.exame?.id === fatoId) ?? null);
    else if (tentativaId) setFatoAberto(fatos.find(f => f.grupo === "Tentativa" && f.id === tentativaId) ?? null);
    else setFatoAberto(null);
  }, [fatos, fatoId, tentativaId]);
  function fecharFato() {
    setFatoAberto(null);
    if (!fatoId && !tentativaId) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("fatoId");
    url.searchParams.delete("tentativaId");
    url.searchParams.set("rotina", "historico");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setConsultaUrl(url.search);
  }
  function mostrarTodos() {
    const url = new URL(window.location.href);
    url.searchParams.set("rotina", "historico");
    url.searchParams.delete("visao");
    for (const chave of chavesHistorico) url.searchParams.delete(chave);
    navegarPara(url.pathname + url.search + url.hash);
  }
  if (acao === "avaliacao" && painel && podeLancar) return <FormReproducao
    pagina acao="avaliacao" painel={painel} animalInicial={animalAcao}
    demandaInicial={demandaAvaliada ?? undefined} finalidadeInicial={demandaAvaliada?.finalidade}
    tipoExameInicial={demandaAvaliada?.regraSnapshot.tipoExameId ?? undefined}
    propriedadeId={propriedadeId ?? undefined}
    onPrepararIatf={propriedadeId ? ids => abrirPreparacaoIatf(ids, propriedadeId) : undefined}
    onFechar={fecharFormulario} onSalvo={() => { fecharFormulario(); void carregar(); }}/>;
  if (secao === "programacoes") return <div className="space-y-5">
    <ErrorBox erro={erro}/>
    {erro && <Button secondary onClick={() => void carregar()}>Tentar novamente</Button>}
    {carregando && <EsqueletoTabela label="Carregando programações" />}
    {!carregando && painel && <Iatf paginaProgramacao={paginaProgramacao} onCancelarProgramacao={onCancelarProgramacao} solicitarProgramacao={solicitarProgramacao} onProgramacaoAberta={onProgramacaoAberta} acaoProgramarNoCabecalho={!programacaoId} programacaoId={programacaoId} onFecharDetalhe={onFecharDetalhe} onMudou={carregar} animais={painel.animais} propriedadeId={propriedadeId ?? undefined} painel={painel} podeLancar={podeLancar} onAbrirProgramacao={id=>{ const retorno = paginaProgramacao ? new URLSearchParams(window.location.search).get("retorno") : window.location.pathname+window.location.search; navegarPara(urlConsultaComSitio(`/pecuaria/reproducao/programacoes/${id}?retorno=${encodeURIComponent(retorno?.startsWith("/pecuaria/") ? retorno : "/pecuaria/reproducao?rotina=programacoes")}`,propriedadeId??undefined)); }}/>}
  </div>;
  return (
    <div className="space-y-5">
      <ErrorBox erro={erro} />
      {erro && (
        <Button secondary onClick={() => void carregar()}>
          Tentar novamente
        </Button>
      )}
      {carregando && <EsqueletoTabela label="Carregando movimentações" />}
      {!carregando && !erro && painel && <MovimentacoesReprodutivas
        fatos={fatos} painel={painel} consolidado={propriedadeId == null} animalId={animalConsultado}
        mostrarTodos={mostrarTodos} onAbrir={setFatoAberto} />}
      {!carregando && !erro && painel && <button type="button" aria-expanded={ciclosAbertos}
        className="flex min-h-11 items-center gap-2 font-medium text-primary" onClick={() => setCiclosAbertos(v => !v)}>
        <ChevronDown size={18} aria-hidden className={ciclosAbertos ? "rotate-180" : ""} />Ciclos e registros por animal
      </button>}
      {ciclosAbertos && !carregando && !erro && painel && <>
        <Panel>
          {animalId && <CabecalhoTabela titulo="Situação reprodutiva" acao={podeLancar && (
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["avaliacao", "Avaliar"],
                      ["tentativa", "Tentativa"],
                      ["parto", "Parto"],
                      ["situacao", "Situação inicial"],
                      ["restricao", "Restrição"],
                    ] as [AcaoReprodutiva, string][]
                  ).filter(([a]) => a !== "situacao" || permiteInicial).map(([a, r]) => (
                    <Button
                      secondary
                      key={a}
                      disabled={!painel || carregando}
                      onClick={() => abrir(a)}
                    >
                      {r}
                    </Button>
                  ))}
                </div>
              )} />}
          {!animalId && (
            <BarraConsulta campos={camposConsulta} edicaoFiltros={edicaoConsulta} ordenacao={ordemAnimais.controle} criterios={situacao?[{id:"situacao",rotulo:ROTULOS[situacao]??situacao,limpar:()=>setSituacao("")}]:[]} acao={podeLancar && (
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["avaliacao", "Avaliar"],
                      ["tentativa", "Tentativa"],
                      ["parto", "Parto"],
                      ["situacao", "Situação inicial"],
                      ["restricao", "Restrição"],
                    ] as [AcaoReprodutiva, string][]
                  ).filter(([a]) => a !== "situacao" || permiteInicial).map(([a, r]) => (
                    <Button
                      secondary
                      key={a}
                      disabled={!painel || carregando}
                      onClick={() => abrir(a)}
                    >
                      {r}
                    </Button>
                  ))}
                </div>
              )}>
              <label className="flex-1 text-sm">
                Buscar animal
                <input
                  aria-label="Buscar animal"
                  className={classeInput}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </label>
            </BarraConsulta>
          )}
          <ConsultaOperacional icone={ICONES_TABELA.animal} filtrosColunas={filtrosDasColunas(camposConsulta,edicaoConsulta)}
              rotulo="Animais e ciclos reprodutivos"
              itens={ordemAnimais.ordenar(animais)}
              ordenacao={ordemAnimais.controle}
              chaveDe={(a) => a.animalId}
              colunas={[
                {
                  chave: "animal",
                  titulo: "Animal",
                  principal: true,
                  celula: (a) => (
                    <button
                      className="font-semibold text-mast"
                      onClick={() =>
                        navegarPara(
                          `/pecuaria/rebanho/animais/${a.animalId}#reproducao`,
                        )
                      }
                    >
                      {a.brinco} {a.nome ?? ""}
                    </button>
                  ),
                },
                {
                  chave: "situacao",
                  titulo: "Situação",
                  celula: (a) => <Pill>{ROTULOS[a.situacao] ?? a.situacao}</Pill>,
                },
                {
                  chave: "ciclo",
                  titulo: "Ciclo",
                  celula: (a) =>
                    `${a.totalPartosHistorico ?? a.partos} partos · ${a.tentativasCiclo} tentativas`,
                },
                {
                  chave: "gestacao",
                  titulo: "Gestação",
                  celula: (a) =>
                    a.gestacao
                      ? `${a.gestacao.sexoFetal ?? "Sexo pendente"} · ${a.gestacao.previsaoParto?.slice(0, 10) ?? "Previsão pendente"}`
                      : "Sem gestação confirmada",
                },
                {
                  chave: "restricoes",
                  titulo: "Restrições",
                  celula: (a) =>
                    a.restricoes.length
                      ? a.restricoes.map((r) => r.motivo).join("; ")
                      : "Nenhuma",
                },
                {
                  chave: "acao",
                  titulo: "",
                  acoes: true,
                  celula: (a) =>
                    podeLancar && (
                      <Button
                        secondary
                        onClick={() => abrir("avaliacao", a.animalId)}
                      >
                        Avaliar
                      </Button>
                    ),
                },
              ]}
          />
        </Panel>
        {animalId && painel && propriedadeId != null && <CustosDiretos key={`${animalId}:${recarregarToken}`} animalId={animalId} propriedadeId={propriedadeId} podeLancar={podeLancar} />}
        {animalId&&painel?.marcos&&<CirculoMarcosReprodutivos {...painel.marcos} estado={ROTULOS[painel.marcos.estado]??painel.marcos.estado}/>}
        {animalId&&painel&&propriedadeId!=null&&<DemandasAcompanhamento animalId={animalId} propriedadeId={propriedadeId} painel={painel} podeLancar={podeLancar} onAvaliar={d=>{setDemandaAvaliada(d);abrir("avaliacao",animalId);}} atualizacao={recarregarToken}/>}
        {animalId && painel && (propriedadeId != null ? <ElegibilidadeAnimal
          animalId={animalId} propriedadeId={propriedadeId} painel={painel} podeLancar={podeLancar} onMudou={() => void carregar()} />
          : <p className="text-sm">A elegibilidade exige o sítio comprovado do animal. Confira seu histórico de localização.</p>)}
        {painel && (
          <AcoesReprodutivas
            painel={painel}
            animalId={animalId}
            propriedadeId={propriedadeId ?? undefined}
            podeLancar={podeLancar}
            onMudou={carregar}
          />
        )}
        {!animalId && (
          <>
            <Exposicoes podeLancar={podeLancar} propriedadeId={propriedadeId ?? undefined} />
            <a className="text-sm underline" href="/configuracoes/pecuaria/reproducao/regras-sanitarias">Gerenciar regras sanitárias da reprodução</a>
          </>
        )}
      </>}
      {fatoAberto && (
        <DetalheFato
          podeLancar={podeLancar}
          onMudou={() => {
            fecharFato();
            void carregar();
          }}
          fato={fatoAberto}
          onFechar={fecharFato}
        />
      )}

      {acao === "parto" && painel && podeLancar && <RegistrarPartoConferido modalMatriz painel={painel} animalInicial={animalAcao} propriedadeId={propriedadeId ?? undefined}
        onFechar={fecharFormulario} onSalvo={() => { fecharFormulario(); void carregar(); }} />}
      {acao && acao !== "parto" && painel && podeLancar && (
        <FormReproducao key={animalAcao} onPrepararIatf={propriedadeId ? ids => abrirPreparacaoIatf(ids, propriedadeId) : undefined}
          acao={acao}
          painel={painel}
          animalInicial={animalAcao}
          demandaInicial={demandaAvaliada??undefined}
          finalidadeInicial={demandaAvaliada?.finalidade}
          tipoExameInicial={demandaAvaliada?.regraSnapshot.tipoExameId??undefined}
          propriedadeId={propriedadeId ?? undefined}
          onFechar={fecharFormulario}
          onSalvo={() => {
            fecharFormulario();
            void carregar();
          }}
        />
      )}
    </div>
  );
}
