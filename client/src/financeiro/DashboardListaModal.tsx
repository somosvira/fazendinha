import { modoFinanceiroVigente, revisaoFinanceira, usePrivacidadeFinanceira, vinculoBancarioVigente } from "./privacidadeFinanceira";
import { useEffect, useState } from "react";
import { linkTransacaoAvulsa } from "./navegacao";
import { navegarPara } from "../router";
import { Button } from "@/components/ui/button";
import { DialogFinanceiro } from "./DialogFinanceiro";
import { SkeletonListaFinanceira } from "./CarregamentoFinanceiro";
import { CompromissoDetalheDialog } from "./CompromissoDetalheDialog";
import { listarLancamentosRealizados, type Compromisso, type LancamentoRealizado } from "./novo-api";
import { brl, dataBR, Paginacao } from "./financeiro-ui";
import { tituloCompromisso } from "./lib/compromissos";
import { OperacoesConciliadasFolha } from "./folha/OperacoesConciliadasFolha";
import { LinkOperacaoFinanceira } from "./LinkOperacaoFinanceira";
import { LinkConta } from "./HistoricoLiquidacoes";
import { TIPOS_TRANSACAO } from "./lib/parceiros";
import { podeVerValoresFinanceiros } from "./permissoes";
import { getUsuario } from "../lib/auth";
import { podeAcessarTab } from "../navegacaoAuth";
import { getPropriedadeAtiva } from "../propriedadeScope";

export type TipoListaDashboard = "recebimentos" | "pagamentos" | "pagar" | "receber";
const TITULOS = { recebimentos: "Últimos recebimentos", pagamentos: "Últimos pagamentos", pagar: "Compromissos a pagar", receber: "Compromissos a receber" };

type Consulta = { chave: string; revisao: number; dados: LancamentoRealizado[]; erro?: never } | { chave: string; erro: string; dados?: never; revisao?: never };

function LinhaRealizada({ item, inicio, fim, referenciaVisivel, contaVisivel }: {
  item: LancamentoRealizado; inicio: string; fim: string; referenciaVisivel: boolean; contaVisivel: boolean;
}) {
  const { transacao, conta, contaId, movimentoId } = item;
  const usuario = getUsuario();
  const podeAbrirOperacao = !usuario || podeAcessarTab(usuario, "lancar");
  const avulso = !transacao.operacao && transacao.semMovimentoConta && podeAbrirOperacao ? linkTransacaoAvulsa(item.transacaoId) : null;
  const estorno = transacao.tipo === "REVERSAO";
  const situacao = estorno ? "Estorno" : transacao.status === "REVERTIDA" ? "Revertida" : null;
  return <li className="py-3">
    <div className="flex flex-wrap justify-between gap-2">
      <strong className="min-w-0 flex-1 break-words text-sm">{transacao.descricao ?? TIPOS_TRANSACAO[transacao.tipo] ?? transacao.tipo}</strong>
      <strong className={`tabular-nums ${Number(item.valorRealizado) < 0 ? "text-destructive" : item.campo === "entradas" ? "text-[var(--pos)]" : ""}`}>{brl(item.valorRealizado)}</strong>
    </div>
    <p className="mt-1 break-words text-xs text-muted-foreground">
      {[dataBR(transacao.data), referenciaVisivel ? transacao.bancoReferencia : null, transacao.parceiro?.nome, situacao].filter(Boolean).join(" · ")}
      {contaVisivel && conta && <>{" · "}{contaId && movimentoId
        ? <LinkConta contaId={contaId} movimentoId={movimentoId} nome={conta.nome} periodo={{ inicio, fim }} />
        : conta.nome}</>}
    </p>
    {transacao.operacao && podeAbrirOperacao && <LinkOperacaoFinanceira id={transacao.operacao.id} numero={transacao.operacao.numero} />}
    <OperacoesConciliadasFolha itens={transacao.operacoesFolha} origem={transacao.operacao?.id} propriedadeId={item.propriedadeId} />
    {avulso && <a className="text-sm text-primary underline" href={avulso} onClick={evento => {
      if (evento.button === 0 && !evento.ctrlKey && !evento.metaKey && !evento.shiftKey && !evento.altKey) {
        evento.preventDefault(); navegarPara(avulso);
      }
    }}>Abrir transação avulsa</a>}
  </li>;
}

export function DashboardListaModal({ tipo, inicio, fim, pendentes, onClose }: {
  tipo: TipoListaDashboard; inicio: string; fim: string; pendentes: Compromisso[]; onClose: () => void;
}) {
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(15);
  const [selecionado, setSelecionado] = useState<Compromisso | null>(null);
  const realizado = tipo === "recebimentos" || tipo === "pagamentos";
  const podeVerValores = podeVerValoresFinanceiros();
  const privacidade = usePrivacidadeFinanceira();
  const sitio = getPropriedadeAtiva();
  const revisao = revisaoFinanceira(privacidade);
  const chave = `${sitio}:${tipo}:${inicio}:${fim}:${tentativa}`;
  useEffect(() => {
    let vigente = true;
    if (realizado && podeVerValores) listarLancamentosRealizados(inicio, fim)
      .then(dados => { if (vigente) setConsulta({ chave, dados, revisao }); })
      .catch(falha => {
        if (vigente) setConsulta({ chave, erro: falha instanceof Error ? falha.message : String(falha) });
      });
    return () => { vigente = false; };
  }, [chave, inicio, fim, realizado, podeVerValores, revisao]);
  useEffect(() => { setPagina(1); setSelecionado(null); }, [chave]);

  const atual = consulta?.chave === chave ? consulta : null;
  const compromissos = pendentes.filter(item => item.tipo === (tipo === "pagar" ? "PAGAR" : "RECEBER")).sort((a, b) => a.dataVencimento.localeCompare(b.dataVencimento) || a.seq - b.seq);
  const relevantes = (atual?.dados ?? []).filter(item => item.campo === (tipo === "recebimentos" ? "entradas" : "saidas"));
  const total = realizado ? relevantes.length : compromissos.length;
  const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const deslocamento = (paginaAtual - 1) * porPagina;

  return <DialogFinanceiro titulo={TITULOS[tipo]} eyebrow={`${dataBR(inicio)} a ${dataBR(fim)}`} onClose={onClose} className="max-w-3xl grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
    <div className="min-h-0 overflow-y-auto p-4">
      {!podeVerValores ? <p role="status">Valores financeiros restritos.</p> : atual?.erro ? <div role="alert"><p>{atual.erro}</p><Button variant="outline" onClick={() => setTentativa(valor => valor + 1)}>Tentar novamente</Button></div> : realizado && !atual?.dados ? <SkeletonListaFinanceira label={`Carregando ${tipo}`} /> : <>
        <p className="mb-3 text-xs text-muted-foreground">{realizado ? "Mais recentes primeiro · estornos deduzidos na data do registro · transferências excluídas" : "Ordenados por vencimento · saldo ainda pendente"}</p>
        {!total ? <p role="status" className="py-4">Nenhum item no período selecionado.</p> : <ul className="divide-y divide-border">
          {realizado
            ? relevantes.slice(deslocamento, deslocamento + porPagina).map(item => {
              const id = item.propriedadeId ?? sitio;
              const modo = modoFinanceiroVigente(privacidade, id);
              const atualizada = !privacidade || (modo != null && revisaoFinanceira(privacidade, id) <= (atual?.revisao ?? 0));
              return <LinhaRealizada key={item.id} item={item} inicio={inicio} fim={fim} referenciaVisivel={atualizada} contaVisivel={vinculoBancarioVigente(privacidade, id, item.conta?.propriedadeId ?? null, atual?.revisao ?? 0)} />;
            })
            : compromissos.slice(deslocamento, deslocamento + porPagina).map(item => <li key={item.id}>
              <Button variant="ghost" className="h-auto w-full flex-col items-start gap-1 whitespace-normal px-0 py-3 text-left" onClick={() => setSelecionado(item)}>
                <span className="flex w-full flex-wrap justify-between gap-2"><strong className="min-w-0 flex-1 break-words">{tituloCompromisso(item)}</strong><strong className="tabular-nums">{brl(item.saldoPendente)}</strong></span>
                <span className={`text-xs ${item.vencido ? "text-destructive" : "text-muted-foreground"}`}>{dataBR(item.dataVencimento)} · {item.parceiro?.nome ?? "Sem parceiro"} · {item.vencido ? "Vencido" : item.status === "PARCIAL" ? "Parcial" : "Pendente"}</span>
              </Button>
            </li>)}
        </ul>}
        {!!total && <Paginacao ocultarControlesPaginaUnica pagina={paginaAtual} totalPaginas={totalPaginas} total={total} porPagina={porPagina} rotulo="Paginação dos itens" substantivo="itens" idSelect="pagina-dashboard-modal" onPagina={setPagina} onPorPagina={tamanho => { setPorPagina(tamanho); setPagina(1); }} />}
      </>}
    </div>
    {podeVerValores && selecionado && <CompromissoDetalheDialog compromisso={selecionado} onClose={() => setSelecionado(null)} />}
  </DialogFinanceiro>;
}
