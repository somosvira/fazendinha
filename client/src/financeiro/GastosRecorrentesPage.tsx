import "./folha/recorrentes.css";
import { useTelaPequena } from "./useTelaPequena";
import { useCallback, useEffect, useState } from "react";
import { CheckCheck, ChevronDown, ReceiptText, UserRound, MoreHorizontal, Users, ListFilter, ArrowUpRight } from "lucide-react";
import { Button as UiButton } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { SubTabs } from "@/components/SubTabs";
import { DateRangePicker } from "@/components/DateRangePicker";
import { CONFIG_FINANCEIRO, CONFIG_FOLHA, isConfiguracaoFolha, navegarPara } from "../router";
import type { Tab } from "../components/Shell";
import { codigoOperacao } from "../estoque/navegacao";
import { brl, Button, CabecalhoTabela, dataBR, Empty, hoje, mesAtual, PageHeader, PaginaFinanceira, Panel, Pill, StatusPill, TabelaFinanceira } from "./financeiro-ui";
import { DialogFinanceiro } from "./DialogFinanceiro";
import { nomeMes } from "@/lib/calendario";
import { SelectCampo } from "./SelectCampo";
import { consultarFolha, consultarOperacoesFolha, consultarParcelaFolha, type ItemFolha, type PagamentoFolha, type ParcelaFolha } from "./folha/api";
import { PagarFolhaDialog } from "./folha/PagarFolhaDialog";
import { CorrigirFolhaDialog, PrepararFolhaDialog, RetirarItemFolhaDialog } from "./folha/PrepararFolhaDialog";
import { BarraConsulta } from "./BarraConsulta";
import { useOrdenacaoTabela } from "./OrdenarConsulta";
import { normalizarBuscaFinanceira } from "./ListaCadastroFinanceiro";
import { percentualPago, ProgressoFolha } from "./folha/progresso";
import { ConfiguracaoFolha } from "./folha/ConfiguracaoFolha";
import { VencimentosFolha } from "./folha/VencimentosFolha";
import { abrirLink, enderecoOperacaoFolha, EstadoLeitura, LinkOperacaoFolha, PaginacaoFolha, useConsultaFolha } from "./folha/ui";

const rota = "/financeiro/gastos-recorrentes";
const competenciaValida = (valor: string | null): valor is string => !!valor && /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(valor);
function competenciaDaUrl() {
  const valor = new URLSearchParams(window.location.search).get("competencia");
  return competenciaValida(valor) ? valor : mesAtual();
}

function ControleCompetencia({ competencia, onChange }: { competencia: string; onChange: (mes: string) => void }) {
  const [ano, numero] = competencia.split("-").map(Number);
  const mes = numero - 1;
  const inicio = new Date(ano, mes, 1);
  const rotulo = nomeMes(competencia);
  return <DateRangePicker somenteMes showIcon anchor="right" triggerClassName="max-sm:w-full max-sm:min-h-11" triggerLabel={rotulo} triggerAriaLabel={`Competência: ${rotulo}`}
    value={{ start: inicio, end: new Date(ano, mes + 1, 0) }}
    onChange={({ start }) => { if (start) onChange(`${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}`); }} />;
}

function OperacoesDaFolha({ folhaId, compromissoId, sitio, revisao, retorno, podeAbrir }: {
  folhaId: string; compromissoId: string; sitio: number; revisao: number; retorno: string; podeAbrir: boolean;
}) {
  const [pagina, setPagina] = useState(1);
  const consultar = useCallback((signal: AbortSignal) => {
    void revisao;
    return consultarOperacoesFolha(sitio, folhaId, pagina, compromissoId, signal);
  }, [sitio, folhaId, pagina, revisao, compromissoId]);
  const leitura = useConsultaFolha(consultar);
  const dados = leitura.dados;
  return <Panel className="min-w-0">
    <CabecalhoTabela titulo="Operações da folha" />
    <EstadoLeitura {...leitura} />
    {dados && <>
      <TabelaFinanceira compacta rotulo="Operações da folha" itens={dados.itens} chaveDe={op => op.id} vazio="Nenhum pagamento registrado nesta competência."
        destinoDe={podeAbrir ? op => enderecoOperacaoFolha(op.id, retorno, sitio) : undefined}
        movel={{
          titulo: op => codigoOperacao(op.numero),
          valor: op => brl(op.valor),
          detalhe: op => [dataBR(op.data), op.contaNome ?? op.bancoReferencia].filter(Boolean).join(" · "),
          estado: op => <StatusPill status={op.status} />,
        }}
        colunas={[
          { chave: "op", titulo: "Operação", principal: true, larguraMinima: 115, celula: op => <strong>{codigoOperacao(op.numero)}</strong> },
          { chave: "data", titulo: "Data do pagamento", larguraMinima: 140, celula: op => dataBR(op.data) },
          { chave: "conta", titulo: "Conta ou banco", larguraMinima: 155, larguraFlexivel: true, celula: op => op.contaNome ?? op.bancoReferencia ?? "—" },
          { chave: "valor", titulo: "Valor pago", alinhamento: "direita", larguraMinima: 110, celula: op => brl(op.valor) },
          { chave: "situacao", titulo: "Situação", noTitulo: true, larguraMinima: 102, celula: op => <StatusPill status={op.status} /> },
          ...(podeAbrir ? [{ chave: "acao", titulo: "Ação", acoes: true, larguraMinima: 95, celula: (op: typeof dados.itens[number]) =>
            <LinkOperacaoFolha id={op.id} numero={op.numero} retorno={retorno} sitio={sitio}>Abrir</LinkOperacaoFolha> }] : []),
        ]} />
      <PaginacaoFolha dados={dados} rotulo="Páginas de operações da folha" onPagina={setPagina} />
    </>}
  </Panel>;
}

function situacaoParcela(parcela: ParcelaFolha) {
  if (parcela.situacao === "CANCELADO") return <Pill>Cancelado</Pill>;
  if (!parcela.resumo.pendentes) return <Pill tone="green">Quitado</Pill>;
  if (parcela.vencimento < hoje()) return <Pill tone="red">Vencido</Pill>;
  if (parcela.vencimento === hoje()) return <Pill tone="amber">Vence hoje</Pill>;
  return <Pill>Pendente</Pill>;
}

function ResumoDaParcela({ parcela, abrir }: { parcela: ParcelaFolha; abrir: (destino: "todos" | "pagamentos" | "pendente") => void }) {
  const celular = useTelaPequena(639);
  const { devido, pago, emAberto, pessoas } = parcela.resumo;
  const percentual = percentualPago(pago, devido);
  return <>
    <div className="folha-totais" data-extenso={[devido, pago, emAberto].some(v => brl(v).length > 11) || undefined}>
      {([["Devido aos funcionários", devido, "todos"], ["Já pago", pago, "pagamentos"], ["Falta pagar", emAberto, "pendente"]] as const).map(([rotulo, valor, destino]) =>
        <button type="button" key={destino} aria-label={`${rotulo} ${brl(valor)}`} onClick={() => abrir(destino)}>
          <span>{celular && destino === "todos" ? "Devido" : rotulo} <ArrowUpRight size={15} aria-hidden /></span>
          <strong>{brl(valor)}</strong>
        </button>)}
    </div>
    <div className="folha-vencimento">
      {situacaoParcela(parcela)}
      <span>{celular ? "Vence" : "Vencimento em"} <strong>{dataBR(parcela.vencimento)}</strong></span>
      <span>· {pessoas} {pessoas === 1 ? "pessoa" : "pessoas"}</span>
      {percentual != null && <div className="folha-progresso">
        <ProgressoFolha percentual={percentual} barra />
        <ProgressoFolha percentual={percentual} />
      </div>}
    </div>
  </>;
}

function podeMudarVencimento(item: ItemFolha) {
  return item.podeAlterarVencimento ?? item.podeCorrigir ?? (!item.adotado && item.situacao === "PENDENTE");
}

function itemPagavel(item: ItemFolha) { return item.situacao !== "CANCELADO" && Number(item.emAberto) > 0; }

function situacaoSemValores(item: Pick<ItemFolha, "situacao" | "vencimento">) {
  if (item.situacao === "LIQUIDADO") return <Pill tone="green">Pago</Pill>;
  if (item.situacao === "CANCELADO") return <Pill>Cancelado</Pill>;
  return item.vencimento < hoje() ? <Pill tone="red">Vencido</Pill> : <Pill tone="amber">Pendente</Pill>;
}

function situacaoItem(item: ItemFolha) {
  if (item.situacao === "CANCELADO") return <Pill>Cancelado</Pill>;
  if (!itemPagavel(item)) return <Pill tone="green">Pago</Pill>;
  return <Pill tone="amber">{item.situacao === "PARCIAL" ? "Parcial" : "Pendente"}</Pill>;
}

function contextoDaUrl() {
  const params = new URLSearchParams(window.location.search);
  return { competencia: competenciaDaUrl(), compromissoId: params.get("compromissoId"), configuracao: isConfiguracaoFolha(window.location.pathname), pagar: params.get("pagar") === "todos" };
}

export function GastosRecorrentesPage({ propriedadeId, podeLancar = false, podeVerValores = true, podeAbrirOperacao }: {
  propriedadeId: number | null;
  podeLancar?: boolean;
  podeVerValores?: boolean;
  podeAbrirOperacao: boolean;
  onNav: (tab: Tab) => void;
}) {
  const [contexto, setContexto] = useState(contextoDaUrl);
  const { competencia, compromissoId, configuracao } = contexto;
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [aba, setAba] = useState("equipe");
  const [pagina, setPagina] = useState(1);
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState("todos");
  const [alteracao, setAlteracao] = useState(0);
  const [gesto, setGesto] = useState<"preparar" | "lote" | "individual" | "corrigir" | "retirar" | "historico" | null>(null);
  const [selecionado, setSelecionado] = useState<ItemFolha>();
  const [sucesso, setSucesso] = useState<PagamentoFolha | null>(null);
  const paginaConsulta = podeVerValores ? 1 : pagina;
  const consultar = useCallback((signal: AbortSignal) => consultarFolha(competencia, paginaConsulta, propriedadeId!, signal), [competencia, paginaConsulta, propriedadeId]);
  const leitura = useConsultaFolha(consultar, propriedadeId != null);
  const folha = podeVerValores ? leitura.dados?.folha : null;
  const candidatos = leitura.dados?.candidatos ?? [];
  const pendencias = candidatos.filter(c => c.pendenciaRecorrencia).length;
  const somentePendencias = pendencias > 0 && pendencias === candidatos.length;
  const abrirPreparacao = () => setGesto("preparar");
  const parcelas = folha?.parcelas ?? [];
  const parcela = parcelas.find(p => p.id === compromissoId) ?? parcelas.find(p => p.resumo.pendentes > 0) ?? parcelas[0];
  const folhaId = folha?.id;
  const parcelaId = parcela?.id;
  const consultarDetalhe = useCallback((signal: AbortSignal) => consultarParcelaFolha(propriedadeId!, folhaId!, parcelaId!, signal), [propriedadeId, folhaId, parcelaId]);
  const detalhe = useConsultaFolha(consultarDetalhe, propriedadeId != null && !!folhaId && !!parcelaId);
  const itens = detalhe.dados?.itens ?? [];
  const ordem = useOrdenacaoTabela<ItemFolha>([
    { chave: "nome", rotulo: "Funcionário", tipo: "texto", obter: i => i.nome },
    { chave: "funcao", rotulo: "Cargo", tipo: "texto", obter: i => i.funcao },
    { chave: "pago", rotulo: "Pago", tipo: "numero", obter: i => i.pago },
    { chave: "emAberto", rotulo: "Em aberto", tipo: "numero", obter: i => i.emAberto },
    { chave: "devido", rotulo: "A pagar no mês", tipo: "numero", obter: i => i.devido },
  ], "ordemFolha", () => setPagina(1));
  const buscaNormalizada = normalizarBuscaFinanceira(busca.trim());
  const lista = ordem.ordenar(itens.filter(item => normalizarBuscaFinanceira(`${item.nome} ${item.funcao ?? ""}`).includes(buscaNormalizada) &&
    (situacao === "todos" || (situacao === "pendente" && itemPagavel(item)) || (situacao === "pago" && item.situacao === "LIQUIDADO"))));
  const porPagina = 15;
  const paginaAtual = Math.min(pagina, Math.max(1, Math.ceil(lista.length / porPagina)));
  const dadosTabela = { itens: lista.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina), pagina: paginaAtual, porPagina, total: lista.length };
  const retorno = `${rota}?${new URLSearchParams({
    competencia, ...((parcelaId ?? compromissoId) ? { compromissoId: (parcelaId ?? compromissoId)! } : {}), ...(propriedadeId == null ? {} : { propriedadeId: String(propriedadeId) }),
  })}`;

  useEffect(() => {
    const aoNavegar = () => {
      if (window.location.pathname !== rota && !isConfiguracaoFolha(window.location.pathname)) return;
      setContexto(contextoDaUrl());
      setPagina(1);
      setGesto(null);
      setSucesso(null);
      setAba("equipe");
    };
    window.addEventListener("popstate", aoNavegar);
    return () => window.removeEventListener("popstate", aoNavegar);
  }, []);

  useEffect(() => {
    if (!contexto.pagar || !folha) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("pagar");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
    setContexto(anterior => ({ ...anterior, pagar: false }));
    if (podeLancar && parcela?.id === compromissoId && parcela.resumo.pendentes > 0) setGesto("lote");
  }, [contexto.pagar, podeLancar, folha, parcela, compromissoId]);

  function selecionarParcela(id: string | null, mes = competencia) {
    const params = new URLSearchParams(window.location.search);
    params.set("competencia", mes);
    params.delete("pagar");
    if (id) params.set("compromissoId", id); else params.delete("compromissoId");
    window.history.replaceState(window.history.state, "", `${configuracao ? CONFIG_FOLHA : rota}?${params}`);
    setContexto(contextoDaUrl());
    setPagina(1);
    setGesto(null);
    setSucesso(null);
  }

  function atualizar(resultado?: PagamentoFolha) {
    setGesto(null);
    setSucesso(resultado ?? null);
    setAlteracao(n => n + 1);
    leitura.recarregar();
    detalhe.recarregar();
  }

  function selecionar(item: ItemFolha, acao: "individual" | "corrigir" | "retirar" | "historico") {
    if (acao === "individual" && parcela && !compromissoId) selecionarParcela(parcela.id);
    setSelecionado(item);
    setGesto(acao);
  }

  function acoesDisponiveis(item: ItemFolha) {
    const pagar = podeLancar && itemPagavel(item);
    const ver = podeAbrirOperacao && !!item.operacoes.length;
    const corrigir = podeLancar && (item.podeCorrigir ?? (!item.adotado && item.situacao === "PENDENTE"));
    const retirar = podeLancar && item.podeRetirar;
    return pagar || ver || corrigir || retirar ? { pagar, ver, corrigir, retirar } : null;
  }

  function destinoPagamento(item: ItemFolha) {
    return podeAbrirOperacao && propriedadeId != null && item.operacoes.length === 1
      ? enderecoOperacaoFolha(item.operacoes[0].id, retorno, propriedadeId) : null;
  }

  function acoesItem(item: ItemFolha, celular = false) {
    const acoes = acoesDisponiveis(item);
    if (!acoes) return null;
    const { pagar, ver, corrigir, retirar } = acoes;
    const destino = !pagar ? destinoPagamento(item) : null;
    return <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {celular ? (
          <UiButton type="button" variant="ghost" size="sm" className="min-h-11 gap-1 px-0">
            {situacaoItem(item)}<ChevronDown aria-hidden />
            <span className="sr-only">Ações para {item.nome}</span>
          </UiButton>
        ) : (
          <UiButton type="button" variant="ghost" size="icon" aria-label={`Ações para ${item.nome}`}>
            <MoreHorizontal aria-hidden />
          </UiButton>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {pagar && <DropdownMenuItem onSelect={() => selecionar(item, "individual")}>Registrar pagamento</DropdownMenuItem>}
        {destino && <DropdownMenuItem asChild>
          <a href={destino} onClick={e => abrirLink(e, () => navegarPara(destino))}>Ver pagamento</a>
        </DropdownMenuItem>}
        {ver && !destino && <DropdownMenuItem onSelect={() => selecionar(item, "historico")}>Ver pagamentos registrados</DropdownMenuItem>}
        {corrigir && <DropdownMenuItem onSelect={() => selecionar(item, "corrigir")}>Corrigir valor devido</DropdownMenuItem>}
        {retirar && <DropdownMenuItem onSelect={() => selecionar(item, "retirar")}>Retirar da folha</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>;
  }

  const seletor = <ControleCompetencia competencia={competencia} onChange={mes => { if (competenciaValida(mes)) selecionarParcela(null, mes); }} />;
  if (!podeVerValores || leitura.dados?.situacoes !== undefined) {
    const dados = leitura.dados?.situacoes;
    return <PaginaFinanceira colorida>
      <PageHeader titulo="Folha de pagamento" acao={propriedadeId != null && seletor} />
      <Panel className="min-w-0">
        <EstadoLeitura {...leitura} />
        {propriedadeId == null && <Empty>Selecione um sítio para consultar a folha.</Empty>}
        {leitura.dados && !dados && <Empty>Nenhuma folha preparada para este mês.</Empty>}
        {dados && <>
          <CabecalhoTabela titulo="Funcionários da folha" />
          <TabelaFinanceira compacta rotulo="Funcionários da folha" itens={dados.itens} chaveDe={i => i.id}
            movel={{
              titulo: i => i.nome,
              detalhe: i => i.funcao,
              valor: i => <><span className="sr-only">Vencimento </span>{dataBR(i.vencimento)}</>,
              estado: situacaoSemValores,
            }}
            vazio="Nenhum compromisso ativo nesta competência." colunas={[
              { chave: "nome", titulo: "Funcionário", principal: true, larguraFlexivel: true, celula: i => <div className="folha-nome"><span aria-hidden><UserRound size={18} /></span><strong>{i.nome}</strong></div> },
              { chave: "funcao", titulo: "Cargo", celula: i => i.funcao || "—" },
              { chave: "vencimento", titulo: "Vencimento", celula: i => dataBR(i.vencimento) },
              { chave: "situacao", titulo: "Situação", celula: situacaoSemValores },
            ]} />
          <PaginacaoFolha dados={dados} onPagina={setPagina} rotulo="Páginas da folha" />
        </>}
      </Panel>
    </PaginaFinanceira>;
  }
  const grupos = parcelas.length > 1 && <div className="flex flex-wrap gap-2" role="group" aria-label="Vencimentos da folha">
    {parcelas.map(p => <UiButton key={p.id} aria-pressed={p.id === parcelaId} variant={p.id === parcelaId ? "default" : "outline"} onClick={() => selecionarParcela(p.id)}>
      {dataBR(p.vencimento)} · {p.resumo.pessoas} {p.resumo.pessoas === 1 ? "pessoa" : "pessoas"} · {brl(p.resumo.emAberto)} em aberto
    </UiButton>)}
  </div>;
  const elegiveis = itens.filter(podeMudarVencimento);
  if (configuracao && podeLancar) return <ConfiguracaoFolha propriedadeId={propriedadeId} podeLancar={podeLancar} voltar={() => navegarPara(CONFIG_FINANCEIRO + new URL(retorno, window.location.origin).search)}>
    {podeLancar && propriedadeId != null && <Panel className="gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Vencimentos da competência</h2>{seletor}
      </div>
      {grupos}
      <EstadoLeitura {...leitura} />
      {parcela && <EstadoLeitura {...detalhe} />}
      {leitura.dados && !parcela && <p>Nenhuma folha preparada para este mês.</p>}
      {parcela && folha && detalhe.dados && (elegiveis.length
        ? <VencimentosFolha key={parcela.id} sitio={propriedadeId} folhaId={folha.id} vencimentoAtual={parcela.vencimento} itens={elegiveis} onSalvo={atualizar} />
        : <p>Nenhum vencimento disponível para alteração neste grupo.</p>)}
    </Panel>}
  </ConfiguracaoFolha>;

  return <PaginaFinanceira colorida>
    <PageHeader titulo="Folha de pagamento" acao={propriedadeId != null && <div className="folha-comandos flex flex-wrap items-center gap-2">
      {seletor}
    </div>} />
    {sucesso && <Panel className="flex flex-row flex-wrap items-center justify-between gap-3 px-5 py-3">
      <p role="status" className="text-sm"><strong>{codigoOperacao(sucesso.numero)}</strong> registrada. {brl(sucesso.valor)} pagos na folha.</p>
      {podeAbrirOperacao && <LinkOperacaoFolha id={sucesso.operacaoId} numero={sucesso.numero} retorno={retorno} sitio={propriedadeId!}>Abrir operação</LinkOperacaoFolha>}
    </Panel>}
    <Panel className="folha-cartao">
      <div id="folha-conteudo">
        {podeLancar && folha && !!candidatos.length && <Panel className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="space-y-1 text-sm">
            <p>{candidatos.length} {candidatos.length === 1 ? "funcionário disponível" : "funcionários disponíveis"} para conferir e incluir nesta competência.</p>
            {pendencias > 0 && <p className="font-medium">{pendencias} {pendencias === 1 ? "pendência de conferência" : "pendências de conferência"} da recorrência.</p>}
          </div>
          <Button secondary onClick={abrirPreparacao}>{somentePendencias ? "Conferir pendências da folha" : "Incluir funcionários"}</Button>
        </Panel>}
        <EstadoLeitura {...leitura} />
        {propriedadeId == null && <Panel><Empty>Selecione um sítio para consultar a folha.</Empty></Panel>}
        {leitura.dados && !parcela && <Panel><Empty acao={podeLancar && !folha && !!candidatos.length ? <Button onClick={abrirPreparacao}>{somentePendencias ? "Conferir pendências da folha" : "Preparar folha"}</Button> : undefined}>
          {folha ? "Nenhum compromisso ativo nesta competência." : somentePendencias ? "A competência tem pessoas com pendência de conferência." : candidatos.length ? "Nenhuma folha cadastrada neste mês." : "Nenhum funcionário com vínculo nesta competência."}
        </Empty></Panel>}
        {grupos}
        {parcela && folha && propriedadeId != null && <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold max-sm:sr-only">{nomeMes(competencia)}</h2>
              {parcela.situacao === "CANCELADO" ? <Pill>Cancelada</Pill>
                : !parcela.resumo.pendentes ? <Pill tone="green">Paga</Pill>
                : Number(parcela.resumo.pago) > 0 ? <Pill tone="amber">Parcialmente paga</Pill> : <Pill>Em aberto</Pill>}
            </div>
            {podeLancar && parcela.resumo.pendentes > 0 && <Button onClick={selecionarParcelaEIniciarPagamento}><CheckCheck size={16} aria-hidden />Pagar todos</Button>}
          </div>
          <ResumoDaParcela parcela={parcela} abrir={destino => {
            setAba(destino === "pagamentos" ? "pagamentos" : "equipe");
            if (destino !== "pagamentos") {
              setBusca("");
              setSituacao(destino);
              setPagina(1);
              setMostrarFiltros(destino === "pendente");
            }
          }} />
          <SubTabs ariaLabel="Folha salarial" active={aba} onSelect={setAba}
            idDaAba={id => "aba-folha-" + id} idDoPainel={id => "painel-folha-" + id}
            tabs={[
              { id: "equipe", label: "Equipe", icon: Users },
              { id: "pagamentos", label: "Pagamentos", icon: ReceiptText },
            ]} />
          <div role="tabpanel" id={`painel-folha-${aba}`} aria-labelledby={`aba-folha-${aba}`}>
            {aba === "equipe" && (
              <Panel className="fin-painel folha-equipe min-w-0 overflow-hidden">
                <UiButton className="folha-botao-filtros" variant="outline" aria-expanded={mostrarFiltros} aria-controls="folha-filtros" onClick={() => setMostrarFiltros(v => !v)}>
                  <ListFilter aria-hidden /> Buscar e filtrar{(busca || situacao !== "todos") && " · Filtros ativos"}
                </UiButton>
                <div id="folha-filtros" className={mostrarFiltros ? "" : "folha-filtros-recolhidos"}>
                  <BarraConsulta ordenacao={ordem.controle}>
                    <div className="fin-filtro-busca">
                      <Input type="search" aria-label="Buscar por nome ou função" placeholder="Buscar por nome ou função" value={busca} onChange={e => { setBusca(e.target.value); setPagina(1); }} />
                    </div>
                    <div className="fin-filtro-controle">
                      <SelectCampo aria-label="Situação" pesquisavel={false} value={situacao} onValueChange={v => { setSituacao(v); setPagina(1); }}>
                        <option value="todos">Todos</option><option value="pendente">Pendente</option><option value="pago">Pago</option>
                      </SelectCampo>
                    </div>
                  </BarraConsulta>
                </div>
                <EstadoLeitura {...detalhe} />
                {detalhe.dados && <>
                  <TabelaFinanceira compacta rotulo="Funcionários da folha" itens={dadosTabela.itens} chaveDe={item => item.id} vazio="Nenhum funcionário encontrado."
                    destinoDe={item => item.situacao === "LIQUIDADO" ? destinoPagamento(item) : null}
                    movel={{
                      titulo: i => i.nome,
                      valor: i => <><span className="sr-only">Devido no mês </span>{brl(i.devido)}</>,
                      detalhe: i => i.adotado && "Compromisso de outra operação",
                      complemento: i => i.situacao === "PARCIAL" && `Falta ${brl(i.emAberto)}`,
                      estado: i => !acoesDisponiveis(i) && situacaoItem(i),
                      acao: i => acoesItem(i, true),
                    }}
                    ordenacao={ordem.controle} colunas={[
                      { chave: "nome", titulo: "Funcionário", principal: true, larguraFlexivel: true, larguraMinima: 190, celula: i => <div className="folha-nome">
                        <span aria-hidden><UserRound size={18} /></span>
                        <div><strong>{i.nome}</strong>
                          {i.adotado && <p className="text-xs text-muted-foreground">Compromisso de outra operação</p>}
                        </div>
                      </div> },
                      { chave: "funcao", titulo: "Cargo", larguraMinima: 120, celula: i => i.funcao || "—" },
                      { chave: "devido", titulo: "A pagar no mês", alinhamento: "direita", larguraMinima: 135, valor: true, celula: i => brl(i.devido) },
                      { chave: "pago", titulo: "Pago", alinhamento: "direita", larguraMinima: 112, celula: i => brl(i.pago) },
                      { chave: "emAberto", titulo: "Em aberto", alinhamento: "direita", larguraMinima: 112, celula: i => brl(i.emAberto) },
                      { chave: "situacao", titulo: "Situação", noTitulo: true, larguraMinima: 104, celula: situacaoItem },
                      { chave: "acao", titulo: "Ações", acoes: true, larguraMinima: 84, celula: acoesItem },
                    ]} />
                  <PaginacaoFolha dados={dadosTabela} onPagina={setPagina} rotulo="Páginas da folha" />
                </>}
              </Panel>
            )}
            {aba === "pagamentos" && (
              <OperacoesDaFolha key={parcela.id} folhaId={folha.id} compromissoId={parcela.id} sitio={propriedadeId} revisao={alteracao} retorno={retorno} podeAbrir={podeAbrirOperacao} />
            )}
          </div>
        </>}
      </div>
    </Panel>
    {podeLancar && propriedadeId != null && gesto === "preparar" && <PrepararFolhaDialog sitio={propriedadeId} competencia={competencia} candidatos={candidatos} folhaId={folha?.id}
      onClose={() => setGesto(null)} onPreparada={atualizar} />}
    {podeLancar && folha && parcela && propriedadeId != null && (gesto === "lote" || gesto === "individual") && <PagarFolhaDialog sitio={propriedadeId} folha={folha}
      compromissoId={parcela.id} vencimento={parcela.vencimento} jaPago={parcela.resumo.pago}
      item={gesto === "individual" ? selecionado : undefined} onClose={() => setGesto(null)} onPago={atualizar} />}
    {podeLancar && folha && propriedadeId != null && gesto === "corrigir" && selecionado && <CorrigirFolhaDialog sitio={propriedadeId} folhaId={folha.id} item={selecionado}
      onClose={() => setGesto(null)} onCorrigida={atualizar} />}
    {podeLancar && folha && propriedadeId != null && gesto === "retirar" && selecionado && <RetirarItemFolhaDialog sitio={propriedadeId} folhaId={folha.id} item={selecionado}
      onClose={() => setGesto(null)} onRetirado={() => atualizar()} />}
    {podeAbrirOperacao && propriedadeId != null && gesto === "historico" && selecionado && <DialogFinanceiro titulo="Pagamentos registrados" eyebrow={selecionado.nome} onClose={() => setGesto(null)}>
      <ul className="divide-y divide-border">
        {selecionado.operacoes.map(op => <li key={op.id} className="flex flex-wrap items-center gap-3 py-3">
          <div className="mr-auto text-sm">
            <p>{dataBR(op.data)} · {brl(op.valor)}</p>
            {op.status !== "CANCELADA" && Number(op.valorEstornado) > 0 && <p className="text-xs text-muted-foreground">Estornado: {brl(op.valorEstornado)}</p>}
          </div>
          <StatusPill status={op.status} />
          <LinkOperacaoFolha id={op.id} numero={op.numero} retorno={retorno} sitio={propriedadeId} />
        </li>)}
      </ul>
    </DialogFinanceiro>}
  </PaginaFinanceira>;

  function selecionarParcelaEIniciarPagamento() {
    if (!parcela) return;
    selecionarParcela(parcela.id);
    setGesto("lote");
  }
}
