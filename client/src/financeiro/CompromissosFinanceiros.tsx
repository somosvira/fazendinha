import { PagarFolhaDialog } from "./folha/PagarFolhaDialog";
import { percentualPago, ProgressoFolha } from "./folha/progresso";
import { LinkFolhaCompromisso } from "./LinkFolhaCompromisso";
import { limparCachePendenteContexto } from "./cacheCadastroAnimal";
import { useColunaSitio } from "../components/colunaSitio";
import { useOrdenacaoTabela } from "./OrdenarConsulta";
import "./compromissos-consulta.css";
import "./dashboard-grid.css";
import { useFiltrosTabelaLocal } from "./useFiltrosTabelaLocal";
import { useRascunhoConsulta } from "./useRascunhoConsulta";
import { filtrosDasColunas, type CampoConsulta } from "./FiltroColunaConsulta";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { Button as ShadcnButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { MultiSelect } from "../components/MultiSelect";
import { CompromissoDetalheDialog } from "./CompromissoDetalheDialog";
import { LinkOperacaoFinanceira } from "./LinkOperacaoFinanceira";
import { normalizarBuscaFinanceira } from "./ListaCadastroFinanceiro";
import { AtualizandoFinanceiro } from "./CarregamentoFinanceiro";
import { PeriodoFinanceiroControl } from "./PeriodoFinanceiroControl";
import { periodoInicial } from "./lib/periodo";
import { useCallback, useEffect, useState } from "react";
import { CircleAlert, Search, X } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { descartarRascunhoOperacao, listarCompromissos, obterConfiguracoesFinanceiras, obterRascunhoOperacao, type Compromisso, type ConfiguracoesFinanceiras } from "./novo-api";
import { brl, Button, dataBR, Empty, ErrorBox, mesAtual, PageHeader, PaginaCarregando, PaginaFinanceira, Panel, Pill, StatusPill, Paginacao, TabelaFinanceira, type LinhaMovel } from "./financeiro-ui";
import { getHojeISO } from "../lib/hoje";
import type { Tab } from "../components/Shell";
import { abrirRotaNovaOperacao } from "../router";
import { tituloCompromisso } from "./lib/compromissos";
import { CalendarioCompromissos } from "./CalendarioCompromissos";
import { ControleVisaoCompromissos, type VisaoCompromissos } from "./ControleVisaoCompromissos";
import { LiquidarCompromissoModal } from "./LiquidarCompromissoModal";
import { deCentavos, paraCentavos } from "./lib/parcelas";
import { ParceiroOperacao } from "./ContextoOperacao";
import { codigoOperacao } from "../estoque/navegacao";
import { ICONES_TABELA } from "@/components/iconesTabela";

const SITUACOES_COMPROMISSO = ["PENDENTE", "PARCIAL", "LIQUIDADO", "CANCELADO"];
function criteriosIniciaisCompromissos() {
  const query = new URLSearchParams(window.location.search);
  const situacao = query.get("situacao");
  const status = query.get("status");
  return {
    tipos: situacao === "todos" ? [] : [situacao === "receber" ? "RECEBER" : "PAGAR"],
    status: status === "todos" || (!status && situacao === "todos") ? [] : status ? status.split(",").filter(s => SITUACOES_COMPROMISSO.includes(s)) : ["PENDENTE", "PARCIAL"],
    vencidos: query.get("vencidos") === "1",
  };
}

/** Data curta do selo no celular: dia/mês no ano corrente, com o ano nos demais. */
function dataSelo(iso: string) {
  const data = dataBR(iso);
  return iso.slice(0, 4) === getHojeISO().slice(0, 4) ? data.slice(0, 5) : data;
}

/** Vencimento e situação num selo só, para a linha compacta do celular. */
function SeloCompromisso({ compromisso: c }: { compromisso: Compromisso }) {
  if (!["PENDENTE", "PARCIAL"].includes(c.status)) return <StatusPill status={c.status} />;
  const prazo = `${c.vencido ? "vencido em" : "vence em"} ${dataSelo(c.dataVencimento)}`;
  const texto = c.status === "PARCIAL" ? `Parcial · ${prazo}` : prazo.charAt(0).toUpperCase() + prazo.slice(1);
  return c.vencido
    ? <Pill tone="red"><CircleAlert size={13} aria-hidden className="mr-1" />{texto}</Pill>
    : <Pill tone="amber">{texto}</Pill>;
}

function progressoCompromisso(c: Compromisso) {
  return c.folhaParcela ? percentualPago(c.folhaParcela.pago, c.valorOriginal) : null;
}

function ContagemFolha({ compromisso: c }: { compromisso: Compromisso }) {
  const folha = c.folhaParcela;
  if (!folha) return null;
  return <strong className="text-primary">{folha.pessoas - folha.pendentes} de {folha.pessoas} pagos</strong>;
}

function AcaoCompromisso({ c, podeLancar, pagar, movel = false }: {
  c: Compromisso; podeLancar: boolean; pagar: (c: Compromisso) => void; movel?: boolean;
}) {
  const emAberto = ["PENDENTE", "PARCIAL"].includes(c.status);
  if (c.folhaParcela && c.propriedadeId != null && podeLancar && emAberto) {
    return <ShadcnButton variant="outline" onClick={e => { e.stopPropagation(); pagar(c); }}>Todos pagos</ShadcnButton>;
  }
  if (c.folhaParcela || c.itemFolha) return <LinkFolhaCompromisso compromisso={c} />;
  if (!podeLancar || !emAberto) return null;
  const rotulo = c.tipo === "PAGAR" ? "Registrar pagamento" : "Registrar recebimento";
  return <ShadcnButton variant="outline" aria-label={rotulo} className="w-full md:w-auto"
    onClick={e => { e.stopPropagation(); pagar(c); }}>{movel ? c.tipo === "PAGAR" ? "Pagar" : "Receber" : rotulo}</ShadcnButton>;
}

function linhaMovelCompromisso(podeLancar: boolean, pagar: (c: Compromisso) => void): LinhaMovel<Compromisso> {
  return {
    titulo: c => tituloCompromisso(c),
    valor: c => <span className={c.vencido ? "compromisso-saldo-vencido" : ""}>{brl(c.status === "CANCELADO" ? "0" : c.saldoPendente)}</span>,
    detalhe: c => c.folhaParcela ? <ContagemFolha compromisso={c} /> : c.parceiro?.nome ?? "Sem parceiro",
    complemento: c => c.status !== "CANCELADO" && c.valorOriginal != null && Number(c.valorOriginal) !== Number(c.saldoPendente ?? 0) ? `de ${brl(c.valorOriginal)}` : null,
    estado: c => {
      const percentual = progressoCompromisso(c);
      return <><SeloCompromisso compromisso={c} />{percentual != null && <ProgressoFolha percentual={percentual} />}</>;
    },
    acao: c => <AcaoCompromisso c={c} podeLancar={podeLancar} pagar={pagar} movel />,
  };
}

export function CompromissosFinanceiros({ onNav, podeLancar = true }: { onNav: (tab: Tab) => void; podeLancar?: boolean }) {
  const [carregou, setCarregou] = useState(false);
  const [itens, setItens] = useState<Compromisso[]>([]); const [config, setConfig] = useState<ConfiguracoesFinanceiras | null>(null); const [pagando, setPagando] = useState<Compromisso | null>(null); const [erro, setErro] = useState<string | null>(null); const [situacoes, setSituacoes] = useState<string[]>(() => criteriosIniciaisCompromissos().tipos);
  const [soVencidos, setSoVencidos] = useState(() => criteriosIniciaisCompromissos().vencidos);
  const [status, setStatus] = useState<string[]>(() => criteriosIniciaisCompromissos().status);
  const selecionarTipo = (tipos: string[]) => setSituacoes(tipos);
  const [periodo, setPeriodo] = useState(() => periodoInicial({ inicio: "", fim: "" }, { permitirVazio: true }));
  const [carregando, setCarregando] = useState(true);
  const [visao, setVisao] = useState<VisaoCompromissos>("lista");
  const [busca, setBusca] = useState("");
  useEffect(() => {
    const sincronizar = () => {
      if (window.location.pathname !== "/financeiro/compromissos") return;
      const proximo = periodoInicial({ inicio: "", fim: "" }, { permitirVazio: true });
      const criterios = criteriosIniciaisCompromissos();
      setPeriodo(proximo); setSituacoes(criterios.tipos); setStatus(criterios.status); setSoVencidos(criterios.vencidos);
    };
    window.addEventListener("popstate", sincronizar);
    return () => window.removeEventListener("popstate", sincronizar);
  }, []);
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(15);
  const [selecionado, setSelecionado] = useState<Compromisso | null>(null);
  useEffect(() => {
    const alvo = new URLSearchParams(window.location.search).get("compromisso");
    if (alvo) { const item = itens.find(c => c.id === alvo); if (item) setSelecionado(item); }
  }, [itens]);
  const fecharDetalhe = () => {
    setSelecionado(null);
    const url = new URL(window.location.href); url.searchParams.delete("compromisso");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  };

  useEffect(() => setPagina(1), [situacoes, status, soVencidos, busca, periodo.inicio, periodo.fim]);
  useEffect(() => {
    if (window.location.pathname !== "/financeiro/compromissos") return;
    const url = new URL(window.location.href);
    url.searchParams.set("situacao", situacoes.length === 1 ? situacoes[0] === "RECEBER" ? "receber" : "pagar" : "todos");
    url.searchParams.set("status", status.join(",") || "todos");
    if (soVencidos) url.searchParams.set("vencidos", "1"); else url.searchParams.delete("vencidos");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [situacoes, status, soVencidos]);
  const [mes, setMes] = useState(() => periodo.inicio.slice(0, 7) || mesAtual());
  const [novoCompromissoPendente, setNovoCompromissoPendente] = useState<"PAGAR" | "RECEBER" | null>(null); const [preparando, setPreparando] = useState(false);
  const carregar = useCallback(async (vigente: () => boolean = () => true) => {
    setCarregando(true); setErro(null);
    try { const [c, cfg] = await Promise.all([listarCompromissos(), podeLancar ? obterConfiguracoesFinanceiras(undefined, undefined, "nenhum") : Promise.resolve(null)]); if (vigente()) { setItens(c); setConfig(cfg); } }
    catch (e) { if (vigente()) { setItens([]); setErro(e instanceof Error ? e.message : String(e)); } }
    finally { if (vigente()) { setCarregando(false); setCarregou(true); } }
  }, [podeLancar]);
  useEffect(() => { let vigente = true; void carregar(() => vigente); return () => { vigente = false; }; }, [carregar]);
  const consultaColunas = useFiltrosTabelaLocal<Compromisso>([
    { chave: "parceiro", rotulo: "Parceiro", tipo: "opcoes", obter: c => c.parceiro?.id ?? "SEM", opcoes: [{ valor: "SEM", texto: "Sem parceiro" }, ...Array.from(new Map(itens.filter(c => c.parceiro).map(c => [c.parceiro!.id, { valor: c.parceiro!.id, texto: c.parceiro!.nome }])).values())] },
    { chave: "valor", rotulo: "Saldo pendente", tipo: "valor", obter: c => c.status === "CANCELADO" ? "0" : c.saldoPendente, limiteSugerido: Math.max(1, ...itens.map(c => Number(c.saldoPendente))) },
  ], () => setPagina(1));
  const edicaoSituacao = useRascunhoConsulta({ situacoes, status, soVencidos }, { situacoes: [] as string[], status: [] as string[], soVencidos: false }, v => { selecionarTipo(v.situacoes); setStatus(v.status); setSoVencidos(v.soVencidos); });
  const edicao = { iniciar: () => { edicaoSituacao.iniciar(); consultaColunas.edicao.iniciar(); }, limpar: () => { edicaoSituacao.limpar(); consultaColunas.edicao.limpar(); }, aplicar: () => { edicaoSituacao.aplicar(); consultaColunas.edicao.aplicar(); setPagina(1); } };
  const camposSituacao: CampoConsulta[] = [
    { chave: "tipo", naBarra: true, colunas: [], ativo: !!situacoes.length, limpar: () => edicaoSituacao.editar("situacoes", []), conteudo: <MultiSelect compacto label="Tipo de compromisso" placeholder="Todos os tipos" value={edicaoSituacao.rascunho.situacoes} onValueChange={v => edicaoSituacao.editar("situacoes", v)} options={[{ value: "PAGAR", label: "A pagar" }, { value: "RECEBER", label: "A receber" }]} /> },
    { chave: "status", ativo: !!status.length, limpar: () => edicaoSituacao.editar("status", []), conteudo: <MultiSelect compacto label="Situação dos compromissos" placeholder="Todas as situações" value={edicaoSituacao.rascunho.status} onValueChange={v => edicaoSituacao.editar("status", v)} options={[{ value: "PENDENTE", label: "Pendente" }, { value: "PARCIAL", label: "Parcial" }, { value: "LIQUIDADO", label: "Liquidado" }, { value: "CANCELADO", label: "Cancelado" }]} /> },
    { chave: "vencidos", colunas: [], ativo: soVencidos, limpar: () => edicaoSituacao.editar("soVencidos", false), conteudo: <label className="flex items-center gap-2"><Checkbox aria-label="Mostrar somente vencidos" checked={edicaoSituacao.rascunho.soVencidos} onCheckedChange={v => edicaoSituacao.editar("soVencidos", v === true)} />Somente vencidos</label> },
  ];
  const campos = [...camposSituacao, ...consultaColunas.campos];
  const colunaSitio = useColunaSitio();
  const ordem = useOrdenacaoTabela<Compromisso>([{ chave: "vencimento", rotulo: "Vencimento", tipo: "data", obter: c => c.dataVencimento }, { chave: "original", rotulo: "Valor original", tipo: "numero", obter: c => c.valorOriginal }, { chave: "valor", rotulo: "Saldo pendente", tipo: "numero", obter: c => c.status === "CANCELADO" ? "0" : c.saldoPendente }], "ordemCompromissos", () => setPagina(1));
  const listaBase = consultaColunas.filtrar(itens)
    .filter(c => !situacoes.length || situacoes.includes(c.tipo))
    .filter(c => !status.length || status.includes(c.status))
    .filter(c => (!periodo.inicio || c.dataVencimento.slice(0, 10) >= periodo.inicio) && (!periodo.fim || c.dataVencimento.slice(0, 10) <= periodo.fim))
    .filter((c) => !soVencidos || c.vencido)
    .filter(c => normalizarBuscaFinanceira(`${tituloCompromisso(c)} ${c.parceiro?.nome ?? ""} ${codigoOperacao(c.operacao.numero)}`).includes(normalizarBuscaFinanceira(busca)));
  const lista = ordem.ordenar(listaBase);
  const totalPaginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const itensNaVisao = visao === "calendario" ? lista.filter(c => c.dataVencimento.startsWith(mes)) : lista;
  const somarPendentes = (colecao: Compromisso[], tipo: "PAGAR" | "RECEBER") => {
    const abertos = colecao.filter(c => c.tipo === tipo && ["PENDENTE", "PARCIAL"].includes(c.status));
    return abertos.some(c => c.saldoPendente == null) ? null : deCentavos(abertos.reduce((soma, c) => soma + (paraCentavos(c.saldoPendente) ?? 0), 0));
  };
  const totais = { PAGAR: somarPendentes(itensNaVisao, "PAGAR"), RECEBER: somarPendentes(itensNaVisao, "RECEBER") };
  const tiposExibidos = (["PAGAR", "RECEBER"] as const).filter(tipo => !situacoes.length || situacoes.includes(tipo));
  const emAberto = status.length === 2 && status.includes("PENDENTE") && status.includes("PARCIAL");
  const qtdVencidos = itens.filter(c => c.vencido).length;
  const selecionarVencidos = () => { selecionarTipo([]); setStatus(["PENDENTE", "PARCIAL"]); setSoVencidos(true); setPagina(1); };
  const totalDiferente = tiposExibidos.some(tipo => totais[tipo] !== somarPendentes(itens, tipo));

  const criarCompromisso = (tipo: "PAGAR" | "RECEBER") => { limparCachePendenteContexto(); abrirRotaNovaOperacao(tipo); onNav("lancar"); };
  const verRascunhoAtual = () => {
    setNovoCompromissoPendente(null);
    abrirRotaNovaOperacao();
    onNav("lancar");
  };
  const prepararNovoCompromisso = async (tipo: "PAGAR" | "RECEBER") => {
    setPreparando(true); setErro(null);
    try {
      const rascunho = await obterRascunhoOperacao();
      if (rascunho) setNovoCompromissoPendente(tipo);
      else criarCompromisso(tipo);
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); }
    finally { setPreparando(false); }
  };
  const descartarECriarCompromisso = async () => {
    const tipo = novoCompromissoPendente;
    if (!tipo) return;
    setPreparando(true); setErro(null);
    try { await descartarRascunhoOperacao(); setNovoCompromissoPendente(null); criarCompromisso(tipo); }
    catch (e) { setErro(e instanceof Error ? e.message : String(e)); }
    finally { setPreparando(false); }
  };

  if (carregando && !carregou && !erro) return <PaginaCarregando label="Carregando compromissos" />;

  return <PaginaFinanceira colorida>
    <PageHeader eyebrow="" titulo="Compromissos" acao={podeLancar ? <div className="flex flex-wrap gap-2"><Button secondary disabled={preparando} onClick={() => { void prepararNovoCompromisso("RECEBER"); }}>Criar a receber</Button><Button disabled={preparando} onClick={() => { void prepararNovoCompromisso("PAGAR"); }}>Criar a pagar</Button></div> : undefined} />
    <ErrorBox erro={erro} />
    {erro && <Button secondary onClick={() => { void carregar(); }}>Tentar novamente</Button>}
    {carregando && <AtualizandoFinanceiro />}
    {!erro && <div aria-busy={carregando} {...(carregando ? { inert: "" } : {})}>
    <Panel tom="pendente" className="fin-painel compromissos-consulta mt-4 overflow-hidden">
      <div className="compromissos-controles">
        <div role="group" aria-label="Tipo de compromisso" className="compromissos-tipos">{(["PAGAR", "RECEBER"] as const).map(tipo => <ShadcnButton key={tipo} variant={situacoes.length === 1 && situacoes.includes(tipo) ? "default" : "ghost"} aria-pressed={situacoes.length === 1 && situacoes.includes(tipo)} onClick={() => selecionarTipo([tipo])}>{tipo === "PAGAR" ? "A pagar" : "A receber"}{" "}<span className="tabular-nums">{brl(somarPendentes(itens, tipo))}</span></ShadcnButton>)}{qtdVencidos > 0 && <ShadcnButton variant={soVencidos ? "default" : "ghost"} aria-pressed={soVencidos} onClick={() => soVencidos ? setSoVencidos(false) : selecionarVencidos()}>Vencidos{" "}<span className="tabular-nums">{qtdVencidos}</span></ShadcnButton>}</div>
        {emAberto && <ShadcnButton variant="outline" className="compromissos-abertos" aria-label="Remover filtro: Em aberto" onClick={() => setStatus([])}>Em aberto<X size={14} aria-hidden /></ShadcnButton>}
        <div className="compromissos-controles-direita"><ControleVisaoCompromissos visao={visao} onChange={setVisao} /></div>
      </div>
      <BarraConsulta ordenacao={visao === "calendario" ? undefined : ordem.controle} campos={campos} edicaoFiltros={edicao} erroFiltros={consultaColunas.erro} criterios={[...consultaColunas.criterios, ...(!emAberto && status.length ? [{id:"status",rotulo:`Situação: ${status.map(v => ({PENDENTE:"Pendente",PARCIAL:"Parcial",LIQUIDADO:"Liquidado",CANCELADO:"Cancelado"}[v] ?? v)).join(", ")}`,limpar:()=>setStatus([])}] : []), ...(soVencidos ? [{id:"vencidos",rotulo:"Somente vencidos",limpar:()=>setSoVencidos(false)}] : [])]}>
        <label className="fin-filtro-busca min-w-0"><span className="sr-only">Buscar compromisso</span><span className="relative block"><Search aria-hidden="true" size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" /><Input type="search" placeholder="Descrição, parceiro ou operação…" value={busca} onChange={e => setBusca(e.target.value)} className="w-full bg-card pl-9 font-normal" /></span></label>
        <div className="fin-filtro-controle"><PeriodoFinanceiroControl showIcon inicio={periodo.inicio} fim={periodo.fim} allowAll label="Período de vencimento" onChange={p => { setPeriodo(p); if (p.inicio) setMes(p.inicio.slice(0, 7)); }} /></div>

      </BarraConsulta>
      {visao === "calendario" ? <CalendarioCompromissos itens={lista} mes={mes} onChangeMes={setMes} onLiquidar={podeLancar ? setPagando : undefined} /> : <>
      {lista.length ? <>
        <TabelaFinanceira iconeDe={c => c.tipo === "RECEBER" ? ICONES_TABELA.receber : ICONES_TABELA.pagar} ordenacao={ordem.controle} filtrosColunas={filtrosDasColunas(campos, edicao, consultaColunas.erro)} compacta rotulo="Compromissos financeiros" itens={lista.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina)} chaveDe={c => c.id} onAbrir={setSelecionado} classeLinha={c => c.vencido ? "compromisso-vencido" : ""} movel={linhaMovelCompromisso(podeLancar, setPagando)} colunas={[
          { chave: "descricao", titulo: "Compromisso", principal: true, larguraMinima: 240, larguraFlexivel: true, celula: c => <><strong>{tituloCompromisso(c)}</strong><div className="mt-1 text-xs text-ink-3"><LinkOperacaoFinanceira id={c.operacao.id} numero={c.operacao.numero} /></div></> },
          ...(colunaSitio.mostrar ? [{ chave: "sitio", titulo: "Sítio", larguraMinima: 140, celula: (c: Compromisso) => <span className="break-words text-ink-2">{colunaSitio.nome(c.propriedadeId)}</span> }] : []),
          { chave: "parceiro", titulo: "Parceiro", larguraMinima: 180, celula: c => c.folhaParcela ? <ContagemFolha compromisso={c} /> : <ParceiroOperacao parceiro={c.parceiro} /> },
          { chave: "vencimento", titulo: "Vencimento", larguraMinima: 135, celula: c => <div className={c.vencido ? "compromisso-vencimento-atrasado" : ""}><time dateTime={c.dataVencimento}>{dataBR(c.dataVencimento)}</time></div> },
          { chave: "status", titulo: "Situação", larguraMinima: 110, celula: c => {
            const percentual = progressoCompromisso(c);
            return <>{c.vencido ? <Pill tone="red">Vencido</Pill> : <StatusPill status={c.status} />}
              {percentual != null && <div className="mt-1 text-xs text-ink-3"><ProgressoFolha percentual={percentual} /></div>}</>;
          } },
          { chave: "valor", titulo: "Saldo pendente", alinhamento: "direita", larguraMinima: 145, celula: c => <><strong className={`whitespace-nowrap ${c.vencido ? "compromisso-saldo-vencido" : ""}`}>{brl(c.status === "CANCELADO" ? "0" : c.saldoPendente)}</strong>{Number(c.valorOriginal) !== Number(c.status === "CANCELADO" ? 0 : c.saldoPendente) && <div className="mt-1 whitespace-nowrap text-xs text-ink-3">de {brl(c.valorOriginal)}</div>}</> },
          ...(podeLancar || lista.some(c => c.itemFolha || c.folhaParcela) ? [{ chave: "acao", titulo: "Ação", acoes: true, larguraMinima: 170, celula: (c: Compromisso) =>
            <AcaoCompromisso c={c} podeLancar={podeLancar} pagar={setPagando} /> }] : []),
        ]} />
        <div className="compromissos-rodape"><Paginacao pagina={paginaAtual} totalPaginas={totalPaginas} total={lista.length} porPagina={porPagina} rotulo="Paginação dos compromissos" substantivo="compromissos" idSelect="pagina-compromissos" onPagina={setPagina} onPorPagina={tamanho => { setPorPagina(tamanho); setPagina(1); }} />{totalDiferente && <div className="compromissos-totais">{tiposExibidos.map(tipo => <div key={tipo}><span>{tiposExibidos.length === 1 ? "Total pendente" : tipo === "PAGAR" ? "A pagar" : "A receber"}</span><strong>{brl(totais[tipo])}</strong></div>)}</div>}</div>
      </> : <Empty>Nenhum compromisso encontrado.</Empty>}
      </>}
    </Panel></div>}

    {selecionado && <CompromissoDetalheDialog compromisso={selecionado} onClose={fecharDetalhe} onLiquidar={podeLancar ? c => { fecharDetalhe(); setPagando(c); } : undefined} />}
    {podeLancar && pagando && (pagando.folhaParcela && pagando.propriedadeId != null
      ? <PagarFolhaDialog key={pagando.id} sitio={pagando.propriedadeId}
        folha={{ id: pagando.folhaParcela.folhaId, competencia: pagando.folhaParcela.competencia }}
        compromissoId={pagando.id} vencimento={pagando.dataVencimento} jaPago={pagando.folhaParcela.pago}
        onClose={() => setPagando(null)} onPago={() => { setPagando(null); void carregar(); }} />
      : !pagando.itemFolha && <LiquidarCompromissoModal key={pagando.id} compromisso={pagando} contas={config?.contas ?? []} cobertura={config ?? undefined}
        onClose={() => setPagando(null)} onLiquidado={() => carregar()} onErro={setErro} />)}
    <ConfirmDialog
      open={novoCompromissoPendente != null}
      title={novoCompromissoPendente === "RECEBER" ? "Criar um novo valor a receber?" : "Criar um novo valor a pagar?"}
      message={<><p>Você já tem um rascunho de operação em andamento.</p><p className="mt-2">Para iniciar este novo lançamento, o rascunho atual será descartado. Os dados preenchidos e documentos anexados serão excluídos permanentemente.</p></>}
      confirmLabel="Criar mesmo assim"
      cancelLabel="Ver rascunho atual"
      cancelTone="safe"
      tone="danger"
      processando={preparando}
      onCancel={verRascunhoAtual}
      onDismiss={() => setNovoCompromissoPendente(null)}
      onConfirm={() => { void descartarECriarCompromisso(); }}
    />
  </PaginaFinanceira>;
}
