import "./folha/recorrentes.css";
import { useCallback, useEffect, useState } from "react";
import { CalendarDays, CheckCheck, ChevronLeft, ChevronRight, MoreHorizontal, ChevronDown, Users, ListFilter } from "lucide-react";
import { Button as UiButton } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { navegarPara } from "../router";
import type { Tab } from "../components/Shell";
import { codigoOperacao } from "../estoque/navegacao";
import { brl, Button, CabecalhoTabela, dataBR, Empty, hoje, mesAtual, PageHeader, PaginaFinanceira, Panel, Pill, StatusPill, TabelaFinanceira } from "./financeiro-ui";
import { DialogFinanceiro } from "./DialogFinanceiro";
import { deslocarMes, nomeMes } from "./lib/calendario";
import { SelectCampo } from "./SelectCampo";
import { consultarFolha, consultarOperacoesFolha, consultarParcelaFolha, type ItemFolha, type PagamentoFolha, type ParcelaFolha } from "./folha/api";
import { PagarFolhaDialog } from "./folha/PagarFolhaDialog";
import { CorrigirFolhaDialog, PrepararFolhaDialog, RetirarItemFolhaDialog } from "./folha/PrepararFolhaDialog";
import { BarraConsulta } from "./BarraConsulta";
import { useOrdenacaoTabela } from "./OrdenarConsulta";
import { normalizarBuscaFinanceira } from "./ListaCadastroFinanceiro";
import { percentualPago, ProgressoFolha } from "./folha/progresso";
import { ConfiguracaoFolha } from "./folha/ConfiguracaoFolha";
import { VencimentosFolhaDialog } from "./folha/VencimentosFolhaDialog";
import { EstadoLeitura, LinkOperacaoFolha, PaginacaoFolha, useConsultaFolha } from "./folha/ui";

const rota = "/financeiro/gastos-recorrentes";
const competenciaValida = (valor: string | null): valor is string => !!valor && /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(valor);
function competenciaDaUrl() {
  const valor = new URLSearchParams(window.location.search).get("competencia");
  return competenciaValida(valor) ? valor : mesAtual();
}

function ControleCompetencia({ competencia, onChange }: { competencia: string; onChange: (mes: string) => void }) {
  const opcoes = Array.from({ length: 25 }, (_, i) => deslocarMes(competencia, 6 - i)).filter(competenciaValida);
  return <div className="inline-flex max-w-full items-center" role="group" aria-label="Selecionar competência">
    <UiButton type="button" variant="outline" size="icon" aria-label="Mês anterior" className="min-h-10 shrink-0 rounded-r-none"
      disabled={competencia === "1900-01"} onClick={() => onChange(deslocarMes(competencia, -1))}><ChevronLeft aria-hidden /></UiButton>
    <SelectCampo aria-label="Competência" value={competencia} onValueChange={onChange} className="min-h-10 min-w-0 rounded-none border-x-0">
      {opcoes.map(mes => <option key={mes} value={mes}>{nomeMes(mes)}</option>)}
    </SelectCampo>
    <UiButton type="button" variant="outline" size="icon" aria-label="Próximo mês" className="min-h-10 shrink-0 rounded-l-none"
      disabled={competencia === "2099-12"} onClick={() => onChange(deslocarMes(competencia, 1))}><ChevronRight aria-hidden /></UiButton>
  </div>;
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

function ResumoDaParcela({ parcela, editarVencimentos }: { parcela: ParcelaFolha; editarVencimentos?: () => void }) {
  const { devido, pago, emAberto, pessoas } = parcela.resumo;
  const percentual = percentualPago(pago, devido);
  return <>
    <dl className="folha-totais">
      <div><dt>Devido aos funcionários</dt><dd>{brl(devido)}</dd></div>
      <div><dt>Já pago</dt><dd>{brl(pago)}</dd></div>
      <div><dt>Falta pagar</dt><dd>{brl(emAberto)}</dd></div>
    </dl>
    <div className="folha-vencimento">
      {situacaoParcela(parcela)}
      <span>Vencimento em <strong>{dataBR(parcela.vencimento)}</strong></span>
      <span>· {pessoas} {pessoas === 1 ? "pessoa" : "pessoas"}</span>
      {editarVencimentos && <UiButton variant="outline" size="sm" onClick={editarVencimentos}><CalendarDays aria-hidden />Vencimentos</UiButton>}
      {percentual != null && <div className="folha-progresso">
        <ProgressoFolha percentual={percentual} barra />
        <ProgressoFolha percentual={percentual} />
      </div>}
    </div>
  </>;
}

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(parte => /\p{L}/u.test(parte));
  if (!partes.length) return "—";
  return (partes[0].charAt(0) + (partes.length > 1 ? partes[partes.length - 1].charAt(0) : "")).toLocaleUpperCase("pt-BR");
}

function podeMudarVencimento(item: ItemFolha) {
  return item.podeAlterarVencimento ?? item.podeCorrigir ?? (!item.adotado && item.situacao === "PENDENTE");
}

function itemPagavel(item: ItemFolha) { return item.situacao !== "CANCELADO" && Number(item.emAberto) > 0; }

function contextoDaUrl() {
  const params = new URLSearchParams(window.location.search);
  return { competencia: competenciaDaUrl(), compromissoId: params.get("compromissoId"), configuracao: params.get("aba") === "configuracao", pagar: params.get("pagar") === "todos" };
}

export function GastosRecorrentesPage({ propriedadeId, podeLancar = false, podeAbrirOperacao }: {
  propriedadeId: number | null;
  podeLancar?: boolean;
  podeAbrirOperacao: boolean;
  onNav: (tab: Tab) => void;
}) {
  const [contexto, setContexto] = useState(contextoDaUrl);
  const { competencia, compromissoId, configuracao } = contexto;
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [expandida, setExpandida] = useState(true);
  const [aba, setAba] = useState("equipe");
  const [pagina, setPagina] = useState(1);
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState("todos");
  const [alteracao, setAlteracao] = useState(0);
  const [gesto, setGesto] = useState<"preparar" | "lote" | "individual" | "corrigir" | "retirar" | "historico" | "vencimentos" | null>(null);
  const [selecionado, setSelecionado] = useState<ItemFolha>();
  const [sucesso, setSucesso] = useState<PagamentoFolha | null>(null);
  const consultar = useCallback((signal: AbortSignal) => consultarFolha(competencia, 1, propriedadeId!, signal), [competencia, propriedadeId]);
  const leitura = useConsultaFolha(consultar, propriedadeId != null && !configuracao);
  const folha = leitura.dados?.folha;
  const candidatos = leitura.dados?.candidatos ?? [];
  const pendencias = candidatos.filter(c => c.pendenciaRecorrencia).length;
  const somentePendencias = pendencias > 0 && pendencias === candidatos.length;
  const abrirPreparacao = () => setGesto("preparar");
  const parcelas = folha?.parcelas ?? [];
  const parcela = parcelas.find(p => p.id === compromissoId) ?? parcelas.find(p => p.resumo.pendentes > 0) ?? parcelas[0];
  const folhaId = folha?.id;
  const parcelaId = parcela?.id;
  const consultarDetalhe = useCallback((signal: AbortSignal) => consultarParcelaFolha(propriedadeId!, folhaId!, parcelaId!, signal), [propriedadeId, folhaId, parcelaId]);
  const detalhe = useConsultaFolha(consultarDetalhe, propriedadeId != null && !!folhaId && !!parcelaId && !configuracao);
  const itens = detalhe.dados?.itens ?? [];
  const ordem = useOrdenacaoTabela<ItemFolha>([
    { chave: "nome", rotulo: "Funcionário", tipo: "texto", obter: i => i.nome },
    { chave: "funcao", rotulo: "Função", tipo: "texto", obter: i => i.funcao },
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
      if (window.location.pathname !== rota) return;
      setContexto(contextoDaUrl());
      setPagina(1);
      setGesto(null);
      setSucesso(null);
      setAba("equipe");
      setExpandida(true);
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
    setExpandida(true);
    const params = new URLSearchParams(window.location.search);
    params.set("competencia", mes);
    params.delete("pagar");
    if (id) params.set("compromissoId", id); else params.delete("compromissoId");
    window.history.replaceState(window.history.state, "", `${rota}?${params}`);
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

  function acoesItem(item: ItemFolha) {
    const pagar = podeLancar && itemPagavel(item);
    const ver = podeAbrirOperacao && !!item.operacoes.length;
    const corrigir = podeLancar && (item.podeCorrigir ?? (!item.adotado && item.situacao === "PENDENTE"));
    const retirar = podeLancar && item.podeRetirar;
    const op = item.operacoes[0];
    return <div className="flex flex-wrap items-center justify-end gap-2">
      {pagar && <Button secondary aria-label={`Registrar pagamento de ${item.nome}`} onClick={() => selecionar(item, "individual")}>Registrar pagamento</Button>}
      {!pagar && ver && (item.operacoes.length === 1
        ? <LinkOperacaoFolha id={op.id} numero={op.numero} retorno={retorno} sitio={propriedadeId!} rotuloAcessivel={`Ver pagamento de ${item.nome}`}>Ver pagamento</LinkOperacaoFolha>
        : <Button secondary onClick={() => selecionar(item, "historico")}>Ver pagamento</Button>)}
      {(corrigir || retirar || (pagar && ver)) && <DropdownMenu>
        <DropdownMenuTrigger asChild><UiButton type="button" variant="ghost" size="icon" aria-label={`Mais ações para ${item.nome}`}><MoreHorizontal aria-hidden /></UiButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {pagar && ver && <DropdownMenuItem onSelect={() => selecionar(item, "historico")}>Ver pagamentos registrados</DropdownMenuItem>}
          {corrigir && <DropdownMenuItem onSelect={() => selecionar(item, "corrigir")}>Corrigir valor devido</DropdownMenuItem>}
          {retirar && <DropdownMenuItem onSelect={() => selecionar(item, "retirar")}>Retirar da folha</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>}
    </div>;
  }

  if (configuracao) return <ConfiguracaoFolha propriedadeId={propriedadeId} podeLancar={podeLancar} voltar={() => navegarPara(retorno)} />;

  return <PaginaFinanceira colorida>
    <div className="folha-caminho">Gestão <span>/</span> Financeiro <span>/</span> Gastos recorrentes</div>
    <PageHeader titulo="Gastos recorrentes" acao={propriedadeId != null && <div className="folha-comandos flex flex-wrap items-center gap-2">
      {podeLancar && parcela && parcela.resumo.pendentes > 0 && <Button onClick={() => selecionarParcelaEIniciarPagamento()}><CheckCheck size={16} aria-hidden />Todos pagos</Button>}
      <ControleCompetencia competencia={competencia} onChange={mes => { if (competenciaValida(mes)) selecionarParcela(null, mes); }} />
    </div>} />
    {sucesso && <Panel className="flex flex-row flex-wrap items-center justify-between gap-3 px-5 py-3">
      <p role="status" className="text-sm"><strong>{codigoOperacao(sucesso.numero)}</strong> registrada. {brl(sucesso.valor)} pagos na folha.</p>
      {podeAbrirOperacao && <LinkOperacaoFolha id={sucesso.operacaoId} numero={sucesso.numero} retorno={retorno} sitio={propriedadeId!}>Abrir operação</LinkOperacaoFolha>}
    </Panel>}
    <Panel className="folha-cartao">
      <h2>
        <button type="button" className="folha-titulo" aria-expanded={expandida} aria-controls="folha-conteudo" onClick={() => setExpandida(v => !v)}>
          <Users aria-hidden />
          <span>Folha de pagamento</span>
          {parcela && (parcela.situacao === "CANCELADO" ? <Pill>Cancelada</Pill>
            : !parcela.resumo.pendentes ? <Pill tone="green">Paga</Pill>
            : Number(parcela.resumo.pago) > 0 ? <Pill tone="amber">Parcialmente paga</Pill>
            : <Pill>Em aberto</Pill>)}
          <ChevronDown aria-hidden />
        </button>
      </h2>
      <div id="folha-conteudo" hidden={!expandida}>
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
        {parcelas.length > 1 && <div className="flex flex-wrap gap-2" role="group" aria-label="Vencimentos da folha">
          {parcelas.map(p => <UiButton key={p.id} aria-pressed={p.id === parcelaId} variant={p.id === parcelaId ? "default" : "outline"} onClick={() => selecionarParcela(p.id)}>
            {dataBR(p.vencimento)} · {p.resumo.pessoas} {p.resumo.pessoas === 1 ? "pessoa" : "pessoas"} · {brl(p.resumo.emAberto)} em aberto
          </UiButton>)}
        </div>}
        {parcela && folha && propriedadeId != null && <>
          <ResumoDaParcela parcela={parcela} editarVencimentos={podeLancar && itens.some(podeMudarVencimento) ? () => setGesto("vencimentos") : undefined} />
          <Tabs value={aba} onValueChange={setAba}>
            <TabsList variant="line" aria-label="Folha salarial" className="mb-3">
              <TabsTrigger value="equipe">Equipe</TabsTrigger>
              <TabsTrigger value="pagamentos">Pagamentos</TabsTrigger>
              <TabsTrigger value="composicao">Composição</TabsTrigger>
            </TabsList>
            <TabsContent value="equipe">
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
                    ordenacao={ordem.controle} colunas={[
                      { chave: "nome", titulo: "Funcionário", principal: true, larguraFlexivel: true, larguraMinima: 190, celula: i => <div className="folha-nome">
                        <span aria-hidden>{iniciais(i.nome)}</span>
                        <div><strong>{i.nome}</strong>
                          {i.funcao && <p className="text-xs text-muted-foreground">{i.funcao}</p>}
                          {i.adotado && <p className="text-xs text-muted-foreground">Compromisso de outra operação</p>}
                        </div>
                      </div> },
                      { chave: "devido", titulo: "A pagar no mês", larguraMinima: 135, valor: true, celula: i => brl(i.devido) },
                      { chave: "pago", titulo: "Pago", larguraMinima: 112, celula: i => brl(i.pago) },
                      { chave: "emAberto", titulo: "Em aberto", larguraMinima: 112, celula: i => brl(i.emAberto) },
                      { chave: "situacao", titulo: "Situação", noTitulo: true, larguraMinima: 104, celula: i => i.situacao === "CANCELADO" ? <Pill>Cancelado</Pill> : itemPagavel(i) ? <Pill tone="amber">Pendente</Pill> : <Pill tone="green">Pago</Pill> },
                      { chave: "acao", titulo: "Ação", acoes: true, larguraMinima: 250, celula: acoesItem },
                    ]} />
                  <PaginacaoFolha dados={dadosTabela} onPagina={setPagina} rotulo="Páginas da folha" />
                  {parcela.resumo.pendentes > 0 && <div className="folha-pendentes">
                    <span>{parcela.resumo.pendentes} {parcela.resumo.pendentes === 1 ? "funcionário com saldo em aberto" : "funcionários com saldo em aberto"}</span>
                    <strong>{brl(parcela.resumo.emAberto)}</strong>
                    <UiButton variant="outline" onClick={() => {
                      setBusca("");
                      setSituacao(situacao === "pendente" && !busca ? "todos" : "pendente");
                      setPagina(1);
                      document.getElementById("folha-filtros")?.parentElement?.scrollIntoView?.({ block: "start" });
                    }}>{situacao === "pendente" && !busca ? "Ver todos" : "Ver pendentes"}</UiButton>
                  </div>}
                </>}
              </Panel>
            </TabsContent>
            <TabsContent value="pagamentos">
              <OperacoesDaFolha key={parcela.id} folhaId={folha.id} compromissoId={parcela.id} sitio={propriedadeId} revisao={alteracao} retorno={retorno} podeAbrir={podeAbrirOperacao} />
            </TabsContent>
            <TabsContent value="composicao">
              <Panel className="min-w-0">
                <CabecalhoTabela titulo="Valores deste vencimento" />
                <dl className="divide-y divide-border px-5">
                  {([["Total devido", parcela.resumo.devido], ["Pagamentos registrados", parcela.resumo.pago], ["Saldo", parcela.resumo.emAberto]] as const).map(([rotulo, valor]) =>
                    <div className="flex justify-between gap-3 py-3" key={rotulo}><dt>{rotulo}</dt><dd className="font-semibold tabular-nums">{brl(valor)}</dd></div>)}
                </dl>
              </Panel>
            </TabsContent>
          </Tabs>
        </>}
      </div>
    </Panel>
    {podeLancar && propriedadeId != null && gesto === "preparar" && <PrepararFolhaDialog sitio={propriedadeId} competencia={competencia} candidatos={candidatos} folhaId={folha?.id}
      onClose={() => setGesto(null)} onPreparada={atualizar} />}
    {podeLancar && folha && parcela && propriedadeId != null && (gesto === "lote" || gesto === "individual") && <PagarFolhaDialog sitio={propriedadeId} folha={folha}
      compromissoId={parcela.id} vencimento={parcela.vencimento} jaPago={parcela.resumo.pago}
      item={gesto === "individual" ? selecionado : undefined} onClose={() => setGesto(null)} onPago={atualizar} />}
    {podeLancar && folha && parcela && propriedadeId != null && gesto === "vencimentos" &&
      <VencimentosFolhaDialog sitio={propriedadeId} folhaId={folha.id} vencimentoAtual={parcela.vencimento}
        itens={itens.filter(podeMudarVencimento)} onClose={() => setGesto(null)} onSalvo={atualizar} />}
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
