import { useCallback } from "react";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogFinanceiro } from "./DialogFinanceiro";
import { brl, dataBR, Pill, StatusPill } from "./financeiro-ui";
import { consultarParcelaFolha } from "./folha/api";
import { percentualPago, ProgressoFolha } from "./folha/progresso";
import { EstadoLeitura, useConsultaFolha } from "./folha/ui";
import { tituloCompromisso } from "./lib/compromissos";
import { LinkFolhaCompromisso } from "./LinkFolhaCompromisso";
import { LinkOperacaoFinanceira } from "./LinkOperacaoFinanceira";
import type { Compromisso } from "./novo-api";

export function CompromissoDetalheDialog({ compromisso, onClose, onLiquidar }: {
  compromisso: Compromisso;
  onClose: () => void;
  onLiquidar?: (compromisso: Compromisso) => void;
}) {
  const { id, folhaParcela, itemFolha, propriedadeId } = compromisso;
  const daFolha = !!(folhaParcela || itemFolha);
  const folhaId = folhaParcela?.folhaId;
  const sitio = propriedadeId ?? itemFolha?.folha.propriedadeId;
  const consultar = useCallback((signal: AbortSignal) => consultarParcelaFolha(sitio!, folhaId!, id, signal), [sitio, folhaId, id]);
  const leitura = useConsultaFolha(consultar, !!folhaId && sitio != null && (folhaParcela?.pendentes ?? 0) > 0);
  const pendentes = leitura.dados?.itens.filter(i => i.situacao !== "CANCELADO" && Number(i.emAberto) > 0);
  const emAberto = ["PENDENTE", "PARCIAL"].includes(compromisso.status);
  const percentual = folhaParcela ? percentualPago(folhaParcela.pago, compromisso.valorOriginal) : null;
  const acao = daFolha
    ? <LinkFolhaCompromisso compromisso={compromisso} />
    : onLiquidar && emAberto && <Button onClick={() => { onClose(); onLiquidar(compromisso); }}>
      {compromisso.tipo === "PAGAR" ? "Registrar pagamento" : "Registrar recebimento"}
    </Button>;

  return <DialogFinanceiro icon={CalendarDays} tom="pendente" titulo="Detalhes do compromisso" onClose={onClose}
    rodape={acao ? <div className="flex justify-end">{acao}</div> : undefined}>
    <div className="space-y-5">
      <div className="fin-compromisso-resumo rounded-lg bg-muted p-4">
        <h3 className="h3 break-words">{tituloCompromisso(compromisso)}</h3>
        <p className="mt-1 text-sm text-ink-3">{folhaParcela
          ? `${folhaParcela.pessoas - folhaParcela.pendentes} de ${folhaParcela.pessoas} pagos`
          : compromisso.parceiro?.nome ?? "Sem parceiro"}</p>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div><div className="text-sm text-ink-3">{compromisso.tipo === "PAGAR" ? "Saldo a pagar" : "Saldo a receber"}</div>
            <strong className="fin-valor mt-1 block text-3xl tabular-nums">{brl(compromisso.saldoPendente)}</strong></div>
          <div><div className="text-sm text-ink-3">Vencimento</div><strong className="mt-1 block tabular-nums">{dataBR(compromisso.dataVencimento)}</strong></div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2"><StatusPill status={compromisso.status} />{compromisso.vencido && <Pill tone="red">Vencido</Pill>}
          {percentual != null && <span className="text-sm"><ProgressoFolha percentual={percentual} /></span>}
        </div>
        {percentual != null && <ProgressoFolha percentual={percentual} barra />}
      </div>
      <dl className="grid gap-5 text-sm sm:grid-cols-2">
        <div><dt className="text-ink-3">Valor original</dt><dd className="mt-1 font-semibold tabular-nums">{brl(compromisso.valorOriginal)}</dd></div>
        <div><dt className="text-ink-3">Operação</dt><dd className="mt-1"><LinkOperacaoFinanceira id={compromisso.operacao.id} numero={compromisso.operacao.numero} /></dd></div>
      </dl>
      {!!folhaParcela?.pendentes && <section aria-label="Pessoas com pagamento pendente" className="space-y-2">
        <h3 className="font-semibold">Quem falta pagar</h3>
        <EstadoLeitura {...leitura} />
        {pendentes && (pendentes.length ? <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-md border border-border">
          {pendentes.map(i => <li className="flex justify-between gap-2 px-3 py-2 text-sm" key={i.id}>
            <span>{i.nome}</span><strong className="tabular-nums">{brl(i.emAberto)}</strong>
          </li>)}
        </ul> : <p className="text-sm">Nenhum pagamento pendente neste vencimento.</p>)}
      </section>}
    </div>
  </DialogFinanceiro>;
}
