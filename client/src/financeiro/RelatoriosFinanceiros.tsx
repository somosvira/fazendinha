import { conferindoModoRelatorio, usePrivacidadeFinanceira, useVerificadorDownloadFinanceiro } from "./privacidadeFinanceira";
import { useOrdenacaoTabela } from "./OrdenarConsulta";
import { useFiltrosTabelaLocal } from "./useFiltrosTabelaLocal";
import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { contextoEdicaoRascunhoRelatorio, enfileirarSalvamentoRascunhoRelatorio, estadoRascunhoRelatorioAtivo, limparRascunhoRelatorioAtivo, useRascunhoRelatorioAtivo } from "./rascunhoRelatorioAtivo";
import { Input } from "@/components/ui/input";
import { normalizarBuscaFinanceira } from "./ListaCadastroFinanceiro";
import { PeriodoFinanceiroControl } from "./PeriodoFinanceiroControl";
import { isoDate } from "../components/DateRangePicker";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, Download, FileText, Search } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { isNovoRelatorioFinanceiro, navegarPara, parseRelatorioFinanceiroId, pathToTab } from "../router";
import { descartarRascunhoRelatorioFinanceiro, listarRelatoriosFinanceiros, obterConfiguracoesFinanceiras, obterRascunhoRelatorioFinanceiro, salvarPdfRelatorioFinanceiro, type ConfiguracoesFinanceiras, type RascunhoRelatorioFinanceiro, type RelatorioFinanceiro } from "./novo-api";
import { Button, Empty, ErrorBox, PageHeader, PaginaFinanceira, PaginaSemDados, Panel, StatusPill, TabelaFinanceira, Paginacao, type ColunaTabela } from "./financeiro-ui";
import { dataCurta } from "./lib/relatorios";
import { NovoRelatorioFinanceiro } from "./NovoRelatorioFinanceiro";
import { RelatorioFinanceiroDetalhe } from "./RelatorioFinanceiroDetalhe";
import { somenteConsulta } from "../lib/modoApp";

type Vista = { tipo: "lista" } | { tipo: "novo" } | { tipo: "detalhe"; id: string };
const vistaDaUrl = (pathname: string): Vista => {
  if (isNovoRelatorioFinanceiro(pathname)) return { tipo: "novo" };
  const id = parseRelatorioFinanceiroId(pathname);
  return id != null ? { tipo: "detalhe", id } : { tipo: "lista" };
};
const mensagem = (falha: unknown) => falha instanceof Error ? falha.message : String(falha);
const dataHora = (valor: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(valor));
const DESCRICAO = "O histórico preserva o recorte, o autor e o PDF de cada emissão.";

function recorte(r: RelatorioFinanceiro) {
  // Relatórios antigos guardam `classificacoes`; os novos guardam `grupoIds`.
  const p = r.parametros as typeof r.parametros & { classificacoes?: string[] };
  const partes = [
    p.tipos?.length ? `${p.tipos.length} tipo${p.tipos.length > 1 ? "s" : ""}` : null,
    p.centroCustoIds?.length ? `${p.centroCustoIds.length} centro${p.centroCustoIds.length > 1 ? "s" : ""}` : null,
    p.categoriaIds?.length ? `${p.categoriaIds.length} categoria${p.categoriaIds.length > 1 ? "s" : ""}` : null,
    p.grupoIds?.length ? `${p.grupoIds.length} grupo${p.grupoIds.length > 1 ? "s" : ""}` : p.classificacoes?.length ? p.classificacoes.map((c) => c === "CUSTEIO" ? "custeio" : c === "INVESTIMENTO" ? "investimento" : "não classificadas").join(" + ") : null,
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Sem filtros";
}

export function RelatoriosFinanceiros({ podeExportar = true }: { podeExportar?: boolean }) {
  const trabalho = useRascunhoRelatorioAtivo();
  const [vista, setVista] = useState<Vista>(() => typeof window === "undefined" ? { tipo: "lista" } : vistaDaUrl(window.location.pathname));
  const [relatorios, setRelatorios] = useState<RelatorioFinanceiro[] | null>(null);
  const [cadastros, setCadastros] = useState<ConfiguracoesFinanceiras | null>(null);
  const podePreparar = podeExportar && !somenteConsulta();
  const emLista = vista.tipo === "lista" || (vista.tipo === "novo" && !podePreparar);
  const [rascunhoLido, setRascunho] = useState<RascunhoRelatorioFinanceiro | null>();
  const rascunho = trabalho.conhecido ? trabalho.rascunho : rascunhoLido;
  const [erroPreparacao, setErroPreparacao] = useState<string | null>(null);
  const [tentativa, repetir] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [recente, setRecente] = useState<string | null>(null);
  const [atualizando, setAtualizando] = useState(false);
  const [iniciando, setIniciando] = useState(false);
  const [periodoEmissao, setPeriodoEmissao] = useState({ inicio: "", fim: "" });
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(15);
  const [confirmarNovo, setConfirmarNovo] = useState(false);
  const ordem = useOrdenacaoTabela<RelatorioFinanceiro>([{ chave: "nome", rotulo: "Relatório", tipo: "texto", obter: r => r.nome }, { chave: "gerado", rotulo: "Emissão", tipo: "data", obter: r => r.geradoEm }], "ordemRelatorios", () => setPagina(1));
  const consultaColunas = useFiltrosTabelaLocal<RelatorioFinanceiro>([
    { chave: "nome", naBarra: true, rotulo: "Relatório", tipo: "texto", obter: r => r.nome },
    { chave: "autor", naBarra: true, rotulo: "Autor", tipo: "texto", obter: r => r.autor },
    { chave: "propriedade", rotulo: "Sítio", tipo: "texto", obter: r => r.propriedade },
    { chave: "gerado", naBarra: true, rotulo: "Gerado em", tipo: "data", obter: r => isoDate(new Date(r.geradoEm)) },
  ], () => setPagina(1));

  const carregandoRef = useRef<Promise<RelatorioFinanceiro[]> | null>(null);
  const carregar = useCallback(async () => {
    if (carregandoRef.current) return;
    const pedido = listarRelatoriosFinanceiros();
    carregandoRef.current = pedido;
    setErro(null); setAtualizando(true);
    try {
      const lista = await pedido;
      if (carregandoRef.current === pedido) setRelatorios(lista);
    } catch (falha) {
      if (carregandoRef.current === pedido) setErro(mensagem(falha));
    } finally {
      if (carregandoRef.current === pedido) { carregandoRef.current = null; setAtualizando(false); }
    }
  }, []);
  useEffect(() => {
    if (emLista) void carregar();
    else carregandoRef.current = null;
  }, [emLista, carregar]);
  // O detalhe só precisa do snapshot. A consulta do histórico, inclusive a
  // atualização de PDFs em processamento, não depende dos cadastros do formulário.
  useEffect(() => {
    if (!podePreparar || vista.tipo === "detalhe") return;
    let ativo = true;
    setErroPreparacao(null);
    const preparar = async () => {
      const atual = estadoRascunhoRelatorioAtivo();
      if (!atual.conhecido && rascunhoLido === undefined) {
        const salvo = await obterRascunhoRelatorioFinanceiro();
        if (!ativo) return;
        setRascunho(salvo);
      }
      if (vista.tipo === "novo") {
        const dados = await obterConfiguracoesFinanceiras(undefined, undefined, "nenhum");
        if (ativo) setCadastros(dados);
      }
    };
    void preparar().catch(falha => { if (ativo) setErroPreparacao(mensagem(falha)); });
    return () => { ativo = false; };
  }, [podePreparar, vista.tipo, tentativa]);
  useEffect(() => {
    const onPop = () => {
      if (pathToTab(window.location.pathname) !== "relatorio") return;
      const destino = vistaDaUrl(window.location.pathname);
      if (destino.tipo !== "novo") setCadastros(null);
      setVista(destino);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!emLista || erro || atualizando || !relatorios?.some(r => r.status === "PROCESSANDO")) return;
    let timer: number | undefined;
    const agendar = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "hidden") timer = window.setTimeout(() => void carregar(), 4000);
    };
    agendar();
    document.addEventListener("visibilitychange", agendar);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", agendar); };
  }, [emLista, erro, atualizando, relatorios, carregar]);

  const voltar = () => navegarPara("/financeiro/relatorios");
  const abrirNovo = async (continuar: boolean) => {
    setErro(null); setAviso(null);
    if (!continuar && (rascunho || estadoRascunhoRelatorioAtivo().recuperacao)) {
      setIniciando(true);
      const mesmoContexto = contextoEdicaoRascunhoRelatorio();
      try {
        await enfileirarSalvamentoRascunhoRelatorio(() => {
          if (!mesmoContexto()) throw new Error("O sítio ou a sessão mudou. Reabra o relatório no contexto original.");
          return descartarRascunhoRelatorioFinanceiro();
        });
        if (!mesmoContexto()) return;
        limparRascunhoRelatorioAtivo();
        setRascunho(null);
      }
      catch (falha) { setErro(mensagem(falha)); return; }
      finally { setIniciando(false); }
    }
    navegarPara("/financeiro/relatorios/novo");
  };
  const pedirNovo = () => {
    if (rascunho || trabalho.recuperacao) setConfirmarNovo(true);
    else void abrirNovo(false);
  };
  const aoGerar = (relatorio: RelatorioFinanceiro, avisoDownload: string | null) => {
    setRascunho(null); setRecente(relatorio.id);
    setAviso(avisoDownload ?? `“${relatorio.nome}” foi gerado e o download do PDF começou.`);
    voltar();
  };
  const privacidade = usePrivacidadeFinanceira();
  const verificarDownload = useVerificadorDownloadFinanceiro(podeExportar);
  const baixar = (relatorio: RelatorioFinanceiro) => salvarPdfRelatorioFinanceiro(relatorio, verificarDownload(relatorio.propriedadeId)).catch((falha) => setErro(mensagem(falha)));
  const abrir = (relatorio: RelatorioFinanceiro) => navegarPara(`/financeiro/relatorios/${relatorio.id}`);

  if (vista.tipo === "detalhe") return <RelatorioFinanceiroDetalhe key={vista.id} id={vista.id} podeExportar={podeExportar} onVoltar={voltar} />;
  if (vista.tipo === "novo" && podePreparar) {
    if (!cadastros || rascunho === undefined) return <PaginaSemDados titulo="Novo relatório" descricao={DESCRICAO} label="Preparando relatório" erro={erroPreparacao} onTentarNovamente={erroPreparacao ? () => repetir(n => n + 1) : undefined} />;
    return <NovoRelatorioFinanceiro cadastros={cadastros} rascunho={rascunho} onVoltar={voltar} onGerado={aoGerar} />;
  }
  if (!relatorios) return <><PaginaSemDados titulo="Relatórios financeiros" descricao={DESCRICAO} label="Carregando relatórios" erro={erro} />{erro && <PaginaFinanceira><Button secondary disabled={atualizando} onClick={() => void carregar()}>Tentar novamente</Button></PaginaFinanceira>}</>;

  const relatoriosFiltrados = ordem.ordenar(consultaColunas.filtrar(relatorios).filter(r => { const dia = isoDate(new Date(r.geradoEm)); return normalizarBuscaFinanceira(`${r.nome} ${r.autor}`).includes(normalizarBuscaFinanceira(busca)) && (!periodoEmissao.inicio || dia >= periodoEmissao.inicio) && (!periodoEmissao.fim || dia <= periodoEmissao.fim); }));
  const variasPropriedades = new Set(relatorios.map((r) => r.propriedadeId)).size > 1;
  const totalPaginas = Math.max(1, Math.ceil(relatoriosFiltrados.length / porPagina));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const colunas: ColunaTabela<RelatorioFinanceiro>[] = [
    { chave: "nome", titulo: "Relatório", principal: true, larguraMinima: 240, celula: (r) => <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><strong className="break-words">{r.nome}</strong>{r.status !== "CONCLUIDO" && <StatusPill status={r.status} />}{r.id === recente && <span className="text-[11px] font-semibold uppercase tracking-[.1em] text-green-800">Novo</span>}</div><div className="mt-0.5 text-xs text-ink-3">{recorte(r)}</div>{r.erro && <div className="mt-1 text-xs text-destructive">{r.erro}</div>}</div> },
    { chave: "periodo", titulo: "Período", larguraMinima: 190, celula: (r) => <span className="whitespace-nowrap">{dataCurta(r.parametros.dataInicio)} a {dataCurta(r.parametros.dataFim)}</span> },
    ...(variasPropriedades ? [{ chave: "propriedade", titulo: "Sítio", larguraMinima: 150, celula: (r: RelatorioFinanceiro) => r.propriedade }] : []),
    { chave: "gerado", titulo: "Gerado em", larguraMinima: 140, celula: (r) => <span className="whitespace-nowrap">{dataHora(r.geradoEm)}</span> },
    { chave: "autor", titulo: "Autor", larguraMinima: 140, celula: (r) => r.autor },
    { chave: "acoes", titulo: "", alinhamento: "direita", larguraMinima: podeExportar ? 170 : 60, acoes: true, celula: (r) => {
      const verificando = conferindoModoRelatorio(privacidade, r.propriedadeId);
      return <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
        {podeExportar && r.status === "CONCLUIDO" && <Button secondary carregando={verificando} onClick={() => void baixar(r)}>
          {!verificando && <Download size={16} strokeWidth={1.8} aria-hidden="true" />}<span className="max-sm:sr-only">Baixar PDF</span>
        </Button>}
        <ChevronRight size={16} className="hidden text-ink-3 md:inline" aria-hidden="true" />
      </div>;
    } },
  ];
  // No app do celular os relatórios são só para consultar e baixar.
  const acoes = podePreparar && rascunho !== undefined ? <div className="flex flex-wrap gap-2">
    {(rascunho || trabalho.recuperacao) && <Button secondary onClick={() => void abrirNovo(true)}><FileText size={16} strokeWidth={1.8} aria-hidden="true" /> Continuar rascunho</Button>}
    <Button className="fin-acao-criar" aria-label={iniciando ? "Iniciando…" : "Novo relatório"} disabled={iniciando} onClick={pedirNovo} carregando={iniciando}>{!iniciando && <FileText size={16} strokeWidth={1.8} aria-hidden="true" />} {iniciando ? "Iniciando…" : <span>Novo<span className="max-sm:hidden"> relatório</span></span>}</Button>
  </div> : undefined;

  return <PaginaFinanceira colorida>
    <PageHeader eyebrow="" titulo="Relatórios financeiros" acao={acoes} />
    <ErrorBox erro={erro} />
    {podePreparar && erroPreparacao && !erro && <><ErrorBox erro={erroPreparacao} /><Button secondary onClick={() => repetir(n => n + 1)}>Tentar novamente</Button></>}
    {erro && <Button secondary disabled={atualizando} onClick={() => void carregar()}>Tentar novamente</Button>}
    {aviso && <div role="status" className="mt-4 rounded-lg border border-[color-mix(in_srgb,var(--pos)_30%,var(--card))] bg-[var(--fin-positive-bg)] p-4 text-sm text-[var(--pos)]">{aviso}</div>}
    <Panel className="mt-4 overflow-hidden">
      <BarraConsulta ordenacao={ordem.controle} campos={consultaColunas.campos} edicaoFiltros={consultaColunas.edicao} erroFiltros={consultaColunas.erro} criterios={consultaColunas.criterios} onLimpar={consultaColunas.limpar}>
        <label className="fin-filtro-busca text-sm font-medium"><span className="max-sm:sr-only">Buscar relatório</span><span className="relative mt-1 block"><Search size={18} strokeWidth={1.8} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" /><Input aria-label="Buscar relatório" placeholder="Nome ou autor…" value={busca} onChange={e => { setBusca(e.target.value); setPagina(1); }} className="pl-10" /></span></label>
        <div className="fin-filtro-controle"><PeriodoFinanceiroControl inicio={periodoEmissao.inicio} fim={periodoEmissao.fim} allowAll label="Período de emissão" onChange={periodo => { setPeriodoEmissao(periodo); setPagina(1); }} /></div>
      </BarraConsulta>
      {relatoriosFiltrados.length === 0
        ? <Empty>{relatorios.length ? "Nenhum relatório emitido no período selecionado." : "Nenhum relatório foi gerado ainda."}</Empty>
        : <TabelaFinanceira icone={FileText} ordenacao={ordem.controle} filtrosColunas={consultaColunas.colunas} rotulo="Relatórios gerados" colunas={colunas} compacta itens={relatoriosFiltrados.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina)} chaveDe={(r) => r.id} onAbrir={abrir} classeLinha={(r) => r.id === recente ? "bg-muted" : ""} />}
      <Paginacao pagina={paginaAtual} totalPaginas={totalPaginas} total={relatoriosFiltrados.length} porPagina={porPagina} rotulo="Paginação de relatórios" substantivo="relatórios" idSelect="pagina-relatorios" onPagina={setPagina} onPorPagina={tamanho => { setPorPagina(tamanho); setPagina(1); }} />
    </Panel>
    <ConfirmDialog
      open={confirmarNovo}
      title="Criar um novo relatório?"
      message="Você já tem um rascunho de relatório em andamento. Para começar outro, o rascunho atual será apagado."
      confirmLabel="Descartar e criar"
      cancelLabel="Continuar rascunho"
      dismissLabel="Voltar à lista"
      cancelTone="safe"
      tone="danger"
      processando={iniciando}
      onCancel={() => { setConfirmarNovo(false); void abrirNovo(true); }}
      onDismiss={() => setConfirmarNovo(false)}
      onConfirm={() => { setConfirmarNovo(false); void abrirNovo(false); }}
    />
  </PaginaFinanceira>;
}
