import { Button as ShadcnButton } from "@/components/ui/button";
import { useRef, useState } from "react";
import { estornarTransacao, type Compromisso } from "./novo-api";
import { DialogFinanceiro as Modal } from "./DialogFinanceiro";
import { Textarea } from "@/components/ui/textarea";
import { brl, Button, dataBR, ErrorBox, StatusPill } from "./financeiro-ui";
import { navegarPara } from "../router";
import { FORMAS_PAGAMENTO } from "./lib/parceiros";
import { getUsuario } from "../lib/auth";
import { podeAcessarTab } from "../navegacaoAuth";

/** Nome de conta clicável que abre o extrato já posicionado no movimento correspondente. */
export function LinkConta({ contaId, movimentoId, nome, periodo }: { contaId: string; movimentoId: string; nome: string; periodo?: { inicio: string; fim: string } }) {
  const usuario = getUsuario();
  if (usuario && !podeAcessarTab(usuario, "caixinha")) return <span>{nome}</span>;
  const recorte = periodo ? `?${new URLSearchParams(periodo)}` : "";
  const href = `/financeiro/contas/${contaId}${recorte}#movimento-${movimentoId}`;
  return <ShadcnButton asChild variant="link" className="h-auto whitespace-normal p-0 font-semibold text-primary underline underline-offset-4">
    <a href={href} onClick={event => {
      if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        event.preventDefault(); navegarPara(href);
      }
    }}>{nome}</a>
  </ShadcnButton>;
}

/** Detalhe da parcela com o valor original, o realizado e os eventos de liquidação. */
export function HistoricoLiquidacoes({ compromisso, podeLancar, onEstornado, mostraDadosBancarios = true, mostraBancoReferencia = true, podeVerValores = true }: {
  compromisso: Compromisso; podeLancar: boolean; mostraDadosBancarios?: boolean; mostraBancoReferencia?: boolean; podeVerValores?: boolean; onEstornado: () => Promise<void>;
}) {
  const [estornando, setEstornando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [processando, setProcessando] = useState(false);
  const processandoRef = useRef(false);
  const mostrarContas = podeVerValores && mostraDadosBancarios;
  const cancelado = compromisso.status === "CANCELADO";
  const podeEstornar = podeVerValores && podeLancar && !cancelado && !compromisso.itemFolha && compromisso.operacao.tipo !== "FOLHA_SALARIAL";
  const receber = compromisso.tipo === "RECEBER";
  const restante = compromisso.saldoExigivel ?? (cancelado ? null : compromisso.saldoPendente);
  const usuario = getUsuario();
  const podeAbrirConta = !usuario || podeAcessarTab(usuario, "caixinha");
  const confirmar = async () => {
    if (!podeEstornar || !estornando || motivo.trim().length < 5 || processandoRef.current) return;
    processandoRef.current = true; setProcessando(true);
    try {
      setErro(null);
      await estornarTransacao(estornando, motivo.trim(), ...(compromisso.propriedadeId == null ? [] as [] : [compromisso.propriedadeId] as [number]));
      setEstornando(null); setMotivo(""); await onEstornado();
    }
    catch (e) { setErro(e instanceof Error ? e.message : String(e)); }
    finally { processandoRef.current = false; setProcessando(false); }
  };
  return <>
    {cancelado && <div className="mb-3"><StatusPill status={compromisso.status} /></div>}
    {podeVerValores ? <div className="grid gap-3 rounded-lg bg-muted p-4 text-sm sm:grid-cols-3">
      <div><span className="block text-xs text-ink-3">Valor da parcela</span><strong className="tabular-nums">{brl(compromisso.valorOriginal)}</strong></div>
      <div><span className="block text-xs text-ink-3">{receber ? "Recebido" : "Pago"}</span><strong className="tabular-nums">{brl(compromisso.valorLiquidado)}</strong></div>
      <div><span className="block text-xs text-ink-3">{receber ? "Restante a receber" : "Restante a pagar"}</span><strong className="tabular-nums">{brl(restante)}</strong></div>
    </div> : <p role="status" className="text-sm text-ink-3">Valores da parcela ocultos pelo seu perfil.</p>}
    <div className="mt-4 space-y-3">
      {compromisso.liquidacoes?.length ? compromisso.liquidacoes.map(liquidacao => {
        const { transacao } = liquidacao;
        const primeiroMovimento = mostrarContas && podeAbrirConta ? transacao.movimentos?.[0] : undefined;
        return <div key={liquidacao.id} className="rounded-xl border border-border bg-card p-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              {podeVerValores && <strong className="mr-2 tabular-nums">{brl(liquidacao.valor)}</strong>}
              <span className="text-ink-3">{dataBR(transacao.data)}{podeVerValores && ` · ${transacao.formaPagamento ? FORMAS_PAGAMENTO[transacao.formaPagamento] ?? transacao.formaPagamento : "Sem forma informada"}`}</span>
            </div>
            <StatusPill status={liquidacao.revogadoEm ? "REVERTIDA" : transacao.status} />
          </div>
          {podeVerValores && mostraBancoReferencia && transacao.bancoReferencia && <p className="mt-2 text-xs text-ink-3">Banco de referência: {transacao.bancoReferencia}</p>}
          {mostrarContas && !!transacao.movimentos?.length && <div className="mt-3 space-y-1 text-ink-2">{transacao.movimentos.map(movimento => <div key={movimento.id}>{movimento.direcao === "ENTRADA" ? "Entrada" : "Saída"} em {movimento.conta.nome} · {brl(movimento.valor)}</div>)}</div>}
          <div className="mt-4 flex flex-wrap gap-2">
            {primeiroMovimento && <Button secondary onClick={() => navegarPara(`/financeiro/contas/${primeiroMovimento.contaId}#movimento-${primeiroMovimento.id}`)}>Ver movimentação</Button>}
            {!liquidacao.revogadoEm && transacao.status === "CONFIRMADA" && podeEstornar && <Button danger onClick={() => setEstornando(transacao.id)}>Estornar {compromisso.tipo === "PAGAR" ? "pagamento" : "recebimento"}</Button>}
          </div>
        </div>;
      }) : <p className="rounded-lg border border-dashed border-border p-4 text-sm text-ink-3">Esta parcela ainda não tem pagamento ou recebimento registrado.</p>}
    </div>
    {estornando && podeEstornar && <Modal tom="alerta" titulo="Estornar liquidação" eyebrow="Ação reversível" onClose={() => { if (!processando) setEstornando(null); }} className="sm:max-w-lg">
      <div className="p-6">
        <p className="text-sm text-ink-3">{compromisso.liquidacoes?.find(l => l.transacao.id === estornando)?.transacao.semMovimentoConta || !mostrarContas
          ? "O estorno devolve o valor ao saldo pendente e preserva o histórico da liquidação."
          : "O estorno cria o movimento inverso na conta e preserva o histórico da liquidação."}</p>
        <ErrorBox erro={erro} />
        <label className="mt-4 block text-sm font-medium">Motivo do estorno *<Textarea aria-label="Motivo do estorno" disabled={processando} value={motivo} onChange={e => setMotivo(e.target.value)} className="mt-1.5 min-h-24 w-full rounded-lg border border-border bg-card p-3 font-normal" /></label>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end"><Button secondary disabled={processando} onClick={() => setEstornando(null)}>Cancelar</Button><Button danger disabled={processando || motivo.trim().length < 5} onClick={() => { void confirmar(); }}>{processando ? "Estornando…" : "Confirmar estorno"}</Button></div>
      </div>
    </Modal>}
  </>;
}
