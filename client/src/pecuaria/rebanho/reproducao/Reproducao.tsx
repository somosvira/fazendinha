import { executarComGuardaNavegacao } from "../../../navegacaoGuardada";
import { LinkInterno } from "../../../components/LinkInterno";
import type { AnimalResumo } from "../types";
import { Settings, Plus } from "lucide-react";
import "./reproducao-navegacao.css";
import "./reproducao-v4.css";
import { ListaManejoReprodutivo } from "./ListaManejoReprodutivo";
import { chavesHistorico, navegarConsultaComSitio, urlConsultaComSitio } from "./contexto-consulta";
import { SubTabs } from "../../../components/SubTabs";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { ConsultaPorSitio } from "./ConsultaPorSitio";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Button, PageHeader, PaginaFinanceira } from "../../../financeiro/financeiro-ui";
import { navegarPara } from "../../../router";
import { EsqueletoTabela } from "../../../components/Esqueleto";

const ProgramacoesReproducao = lazy(() => import("./ProgramacoesReproducao").then(m => ({ default: m.ProgramacoesReproducao })));
const ConteudoReproducao = lazy(() => import("./ConteudoReproducao").then(m => ({ default: m.ConteudoReproducao })));
const ParticipacaoProtocolo = lazy(() => import("../protocolos/ParticipacaoProtocolo").then(m => ({ default: m.ParticipacaoProtocolo })));
const ManejoReprodutivo = lazy(() => import("./ManejoReprodutivo").then(m => ({ default: m.ManejoReprodutivo })));
const DetalheParto = lazy(() => import("./DetalheParto").then(m => ({ default: m.DetalheParto })));
const PartosPosParto = lazy(() => import("./PartosPosParto").then(m => ({ default: m.PartosPosParto })));
const AcompanhamentoReprodutivo = lazy(() => import("./AcompanhamentoReprodutivo").then(m => ({ default: m.AcompanhamentoReprodutivo })));
const VisaoGeralReprodutiva = lazy(() => import("./VisaoGeralReprodutiva").then(m => ({ default: m.VisaoGeralReprodutiva })));

const ROTINAS = [
  { id:"geral", label:"Visão geral" },
  { id: "ciclos", label: "Animais e acompanhamentos" },
  { id: "agenda", label: "Agenda" },
  { id: "programacoes", label: "Protocolos" },
  { id: "partos", label: "Partos e pós-parto" },
  { id: "historico", label: "Histórico" },
] as const;
type Rotina = typeof ROTINAS[number]["id"];
function rotinaDaUrl(): Rotina {
  const p = new URLSearchParams(window.location.search);
  const valor = p.get("rotina");
  if (!valor && p.has("programacaoId")) return "programacoes";
  // Links de busca, agendas e indicadores anteriores à aba de Histórico.
  if ((!valor || valor === "ciclos") && (p.get("visao") === "historico" || chavesHistorico.some(k => p.has(k)))) return "historico";
  return ROTINAS.find(r => r.id === valor)?.id ?? (valor === "indicadores" ? "geral" : "ciclos");
}

type Props = { podeLancar: boolean; onSelecionarSitio?: (id: number) => void };

export function Reproducao(props: Props) {
  return <Suspense fallback={<EsqueletoTabela label="Carregando reprodução" />}>
    <RotinasReprodutivas {...props} />
  </Suspense>;
}

function RotinasReprodutivas({ podeLancar, onSelecionarSitio }: Props) {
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
        : rotina === "agenda" ? <AcompanhamentoReprodutivo atualizacao="consolidado" podeLancar={podeLancar}/>
        : rotina === "programacoes" ? <ProgramacoesReproducao propriedadeId={null} podeLancar={podeLancar}/>
        : lista(null)}
    </div>;
    return <ConsultaPorSitio consolidado={consolidado}>{sitioId => <div key={`${sitioId}:${rotina}`} className="space-y-5">
      {rotina === "geral" ? <VisaoGeralReprodutiva propriedadeId={sitioId} podeLancar={podeLancar}/>
        : rotina === "partos" ? <PartosPosParto propriedadeId={sitioId} podeLancar={podeLancar}/>
        : rotina === "agenda" ? <AcompanhamentoReprodutivo atualizacao={sitioId} propriedadeId={sitioId} podeLancar={podeLancar}/>
        : rotina === "programacoes" ? <ProgramacoesReproducao propriedadeId={sitioId} podeLancar={podeLancar}/>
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
        : <ProgramacoesReproducao propriedadeId={sitioId} podeLancar={podeLancar} paginaProgramacao onCancelarProgramacao={voltar}/>
    }</ConsultaPorSitio></PaginaFinanceira>;
  }
  if(detalheRota) {
    const [,tipo,id]=detalheRota;
    const destinoRetorno=retorno?.startsWith("/pecuaria/")?retorno:urlConsultaComSitio(`/pecuaria/reproducao?rotina=${tipo==="partos"?"partos":"programacoes"}`);
    const voltar=()=>navegarPara(destinoRetorno);
    const detalheNoSitio = (sitioId: number) => <div key={`${tipo}:${id}:${sitioId}`} className="mt-5">{tipo === "partos"
      ? <DetalheParto id={id} propriedadeId={sitioId} podeLancar={podeLancar} retornoFicha={retornoFicha}/>
      : <ProgramacoesReproducao programacaoId={id} propriedadeId={sitioId} podeLancar={podeLancar} onFecharDetalhe={voltar}/>}</div>;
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

      <div className="abas-superficie">
        <Suspense fallback={<EsqueletoTabela label="Carregando rotina reprodutiva" />}>
          {conteudoDaRotina()}
        </Suspense>
      </div>

    </div>
    </PaginaFinanceira>
  );
}
