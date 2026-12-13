import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { Button as UiButton } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Tab } from "../components/Shell";
import { codigoOperacao } from "../estoque/navegacao";
import { brl, Button, CabecalhoTabela, dataBR, Empty, mesAtual, PageHeader, PaginaFinanceira, Panel, Pill, StatusPill, TabelaFinanceira } from "./financeiro-ui";
import { DialogFinanceiro } from "./DialogFinanceiro";
import { deslocarMes, nomeMes } from "./lib/calendario";
import { SelectCampo } from "./SelectCampo";
import { consultarFolha, consultarOperacoesFolha, type Folha, type ItemFolha, type PagamentoFolha } from "./folha/api";
import { PagarFolhaDialog } from "./folha/PagarFolhaDialog";
import { CorrigirFolhaDialog, PrepararFolhaDialog, RetirarItemFolhaDialog } from "./folha/PrepararFolhaDialog";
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

function OperacoesDaFolha({ folhaId, sitio, revisao, retorno, podeAbrir }: {
  folhaId: string; sitio: number; revisao: number; retorno: string; podeAbrir: boolean;
}) {
  const [pagina, setPagina] = useState(1);
  const consultar = useCallback((signal: AbortSignal) => {
    void revisao;
    return consultarOperacoesFolha(sitio, folhaId, pagina, signal);
  }, [sitio, folhaId, pagina, revisao]);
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

function resumoFolha(folha: Folha) {
  if (!folha.total) return <Pill>Sem compromissos ativos</Pill>;
  if (Number(folha.resumo.emAberto) === 0) {
    return Number(folha.resumo.pago) >= Number(folha.resumo.devido) ? <Pill tone="green">Saldos quitados</Pill> : <Pill>Sem saldo em aberto</Pill>;
  }
  if (Number(folha.resumo.pago) > 0) return <Pill tone="amber">Parcialmente paga</Pill>;
  return <Pill tone="amber">Em aberto</Pill>;
}

function ResumoDaFolha({ folha }: { folha: Folha }) {
  const totais = [
    { nome: "Devido aos funcionários", valor: folha.resumo.devido },
    { nome: "Já pago", valor: folha.resumo.pago },
    { nome: "Falta pagar", valor: folha.resumo.emAberto },
  ];
  return <dl className="grid grid-cols-2 gap-4 border-t border-border p-5 sm:flex sm:flex-wrap sm:gap-x-10">
    {totais.map(t => <div key={t.nome} className="min-w-0">
      <dt className="text-sm text-muted-foreground">{t.nome}</dt>
      <dd className="mt-1 break-words text-xl font-semibold tabular-nums sm:text-2xl">{brl(t.valor)}</dd>
    </div>)}
  </dl>;
}

function itemPagavel(item: ItemFolha) { return item.situacao !== "CANCELADO" && Number(item.emAberto) > 0; }

export function GastosRecorrentesPage({ propriedadeId, podeLancar = false, podeAbrirOperacao }: {
  propriedadeId: number | null;
  podeLancar?: boolean;
  podeAbrirOperacao: boolean;
  onNav: (tab: Tab) => void;
}) {
  const [competencia, setCompetencia] = useState(competenciaDaUrl);
  const [pagina, setPagina] = useState(1);
  const [alteracao, setAlteracao] = useState(0);
  const [gesto, setGesto] = useState<"preparar" | "lote" | "individual" | "corrigir" | "retirar" | "historico" | null>(null);
  const [selecionado, setSelecionado] = useState<ItemFolha>();
  const [sucesso, setSucesso] = useState<PagamentoFolha | null>(null);
  const consultar = useCallback((signal: AbortSignal) => consultarFolha(competencia, pagina, propriedadeId!, signal), [competencia, pagina, propriedadeId]);
  const leitura = useConsultaFolha(consultar, propriedadeId != null);
  const folha = leitura.dados?.folha;
  const candidatos = leitura.dados?.candidatos ?? [];
  const retorno = `${rota}?${new URLSearchParams({ competencia, ...(propriedadeId == null ? {} : { propriedadeId: String(propriedadeId) }) })}`;

  useEffect(() => {
    const aoNavegar = () => {
      if (window.location.pathname !== rota) return;
      const mes = competenciaDaUrl();
      if (mes !== competencia) {
        setCompetencia(mes);
        setPagina(1);
        setGesto(null);
        setSucesso(null);
      }
    };
    window.addEventListener("popstate", aoNavegar);
    return () => window.removeEventListener("popstate", aoNavegar);
  }, [competencia]);

  function mudarMes(mes: string) {
    if (!competenciaValida(mes) || mes === competencia) return;
    const params = new URLSearchParams(window.location.search);
    params.set("competencia", mes);
    window.history.replaceState(null, "", `${rota}?${params}`);
    setCompetencia(mes);
    setPagina(1);
    setGesto(null);
    setSucesso(null);
  }

  function atualizar(resultado?: PagamentoFolha) {
    setGesto(null);
    setSucesso(resultado ?? null);
    setAlteracao(n => n + 1);
    leitura.recarregar();
  }

  function selecionar(item: ItemFolha, acao: "individual" | "corrigir" | "retirar" | "historico") {
    setSelecionado(item);
    setGesto(acao);
  }

  function acoesItem(item: ItemFolha) {
    const pagar = podeLancar && itemPagavel(item);
    const ver = podeAbrirOperacao && !!item.operacoes.length;
    const corrigir = podeLancar && !item.adotado && item.situacao !== "CANCELADO";
    const retirar = podeLancar && item.podeRetirar;
    const op = item.operacoes[0];
    return <div className="flex flex-wrap items-center justify-end gap-2">
      {pagar && <Button secondary aria-label={`Baixar pagamento de ${item.nome}`} onClick={() => selecionar(item, "individual")}>Baixar</Button>}
      {!pagar && ver && (item.operacoes.length === 1
        ? <LinkOperacaoFolha id={op.id} numero={op.numero} retorno={retorno} sitio={propriedadeId!}>Ver operação</LinkOperacaoFolha>
        : <Button secondary onClick={() => selecionar(item, "historico")}>Ver operações</Button>)}
      {(corrigir || retirar || (pagar && ver)) && <DropdownMenu>
        <DropdownMenuTrigger asChild><UiButton type="button" variant="ghost" size="icon" aria-label={`Mais ações para ${item.nome}`}><MoreHorizontal aria-hidden /></UiButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {pagar && ver && <DropdownMenuItem onSelect={() => selecionar(item, "historico")}>Ver operações</DropdownMenuItem>}
          {corrigir && <DropdownMenuItem onSelect={() => selecionar(item, "corrigir")}>Corrigir valor devido</DropdownMenuItem>}
          {retirar && <DropdownMenuItem onSelect={() => selecionar(item, "retirar")}>Retirar da folha</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>}
    </div>;
  }

  return <PaginaFinanceira>
    <PageHeader titulo="Gastos recorrentes" acao={propriedadeId != null && <div className="flex flex-wrap items-center gap-2">
      {podeLancar && folha && <Button disabled={Number(folha.resumo.emAberto) <= 0} onClick={() => setGesto("lote")}>Baixar folha</Button>}
      <ControleCompetencia competencia={competencia} onChange={mudarMes} />
    </div>} />
    {sucesso && <Panel className="flex flex-row flex-wrap items-center justify-between gap-3 px-5 py-3">
      <p role="status" className="text-sm"><strong>{codigoOperacao(sucesso.numero)}</strong> registrada. {brl(sucesso.valor)} baixados na folha.</p>
      {podeAbrirOperacao && <LinkOperacaoFolha id={sucesso.operacaoId} numero={sucesso.numero} retorno={retorno} sitio={propriedadeId!}>Abrir operação</LinkOperacaoFolha>}
    </Panel>}
    <Panel className="min-w-0">
      <CabecalhoTabela titulo="Folha de pagamento" acao={folha && <div className="flex flex-wrap items-center gap-2">
        {resumoFolha(folha)}
        {podeLancar && !!candidatos.length && <Button secondary onClick={() => setGesto("preparar")}>Incluir funcionários</Button>}
      </div>} descricao={folha && candidatos.length ? `${candidatos.length} ${candidatos.length === 1 ? "funcionário disponível" : "funcionários disponíveis"} para conferir e incluir nesta competência.` : undefined}
        ajuda={folha ? "A situação indica os pagamentos dos compromissos incluídos. A conferência dos funcionários e dos valores da competência pode continuar após a quitação." : undefined} />
      <EstadoLeitura {...leitura} />
      {propriedadeId == null && <Empty>Selecione um sítio para consultar a folha.</Empty>}
      {leitura.dados && !folha && <Empty acao={podeLancar && !!candidatos.length ? <Button onClick={() => setGesto("preparar")}>Preparar folha</Button> : undefined}>
        {candidatos.length ? "Nenhuma folha cadastrada neste mês." : "Nenhum funcionário com vínculo nesta competência."}
      </Empty>}
      {folha && <>
        <ResumoDaFolha folha={folha} />
        <TabelaFinanceira compacta rotulo="Funcionários da folha" itens={folha.itens} chaveDe={item => item.id} vazio="Nenhum funcionário nesta página."
          colunas={[
            { chave: "funcionario", titulo: "Funcionário", principal: true, larguraFlexivel: true, larguraMinima: 175, celula: i => <div>
              <strong>{i.nome}</strong>
              {i.adotado && <p className="text-xs text-muted-foreground">Compromisso de outra operação</p>}
            </div> },
            { chave: "devido", titulo: "Valor devido", alinhamento: "direita", larguraMinima: 105, valor: false, celula: i => brl(i.devido) },
            { chave: "pago", titulo: "Pago", alinhamento: "direita", larguraMinima: 105, valor: false, celula: i => brl(i.pago) },
            { chave: "aberto", titulo: "Em aberto", alinhamento: "direita", larguraMinima: 105, valor: true, celula: i => brl(i.emAberto) },
            { chave: "situacao", titulo: "Situação", noTitulo: true, larguraMinima: 96, celula: i => <StatusPill status={i.situacao} /> },
            { chave: "acao", titulo: "Ação", acoes: true, larguraMinima: 152, celula: acoesItem },
          ]} />
        <PaginacaoFolha dados={folha} onPagina={setPagina} rotulo="Páginas da folha" />
      </>}
    </Panel>
    {folha && propriedadeId != null &&
      <OperacoesDaFolha key={folha.id} folhaId={folha.id} sitio={propriedadeId} revisao={alteracao} retorno={retorno} podeAbrir={podeAbrirOperacao} />}
    {podeLancar && propriedadeId != null && gesto === "preparar" && <PrepararFolhaDialog sitio={propriedadeId} competencia={competencia} candidatos={candidatos} folhaId={folha?.id}
      onClose={() => setGesto(null)} onPreparada={atualizar} />}
    {podeLancar && folha && propriedadeId != null && (gesto === "lote" || gesto === "individual") && <PagarFolhaDialog sitio={propriedadeId} folha={folha}
      item={gesto === "individual" ? selecionado : undefined} onClose={() => setGesto(null)} onPago={atualizar} />}
    {podeLancar && folha && propriedadeId != null && gesto === "corrigir" && selecionado && <CorrigirFolhaDialog sitio={propriedadeId} folhaId={folha.id} item={selecionado}
      onClose={() => setGesto(null)} onCorrigida={atualizar} />}
    {podeLancar && folha && propriedadeId != null && gesto === "retirar" && selecionado && <RetirarItemFolhaDialog sitio={propriedadeId} folhaId={folha.id} item={selecionado}
      onClose={() => setGesto(null)} onRetirado={() => {
        if (folha.itens.length === 1 && pagina > 1) setPagina(pagina - 1);
        atualizar();
      }} />}
    {podeAbrirOperacao && gesto === "historico" && selecionado && <DialogFinanceiro titulo="Operações da folha" eyebrow={selecionado.nome} onClose={() => setGesto(null)}>
      <ul className="divide-y divide-border">
        {selecionado.operacoes.map(op => <li key={op.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
          <div className="mr-auto text-sm">
            <p>{dataBR(op.data)} · {brl(op.valor)}</p>
            {op.status !== "CANCELADA" && Number(op.valorEstornado) > 0 && <p className="text-xs text-muted-foreground">Estornado: {brl(op.valorEstornado)}</p>}
          </div>
          <StatusPill status={op.status} />
          <LinkOperacaoFolha id={op.id} numero={op.numero} retorno={retorno} sitio={propriedadeId!} />
        </li>)}
      </ul>
    </DialogFinanceiro>}
  </PaginaFinanceira>;
}
