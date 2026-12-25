import type { LucideIcon } from "lucide-react";
import { useColunaSitio } from "../components/colunaSitio";
import { ChevronDown, ChevronRight, Landmark, ClipboardCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { Compromisso, Conta } from "./novo-api";
import { navegarPara } from "../router";
import { brl, Empty, tamanhoValorDestaque, type TomFinanceiro } from "./financeiro-ui";

export function resumoVencidos(itens: Compromisso[], tipo: Compromisso["tipo"], compacto = false) {
  const vencidos = itens.filter(item => item.vencido && item.tipo === tipo);
  if (!vencidos.length) return undefined;
  const centavos = vencidos.reduce((total, item) => total + Math.round(Number(item.saldoPendente) * 100), 0);
  if (compacto) return `Vencido ${brl(centavos / 100)}`;
  return `Vencido: ${brl(centavos / 100)} · ${vencidos.length} ${vencidos.length === 1 ? "item" : "itens"}`;
}

export function IndicadorFinanceiro({ label, valor, valorFormatado, detalhe, icon: Icon, alerta = false, href, onClick, tom = "info", className = "", ativo }: {
  ativo?: boolean; label: string; valor?: string; valorFormatado?: string; detalhe?: string; icon: LucideIcon; alerta?: boolean; href?: string; onClick?: () => void; tom?: TomFinanceiro; className?: string;
}) {
  const texto = valorFormatado ?? brl(valor);
  const card = <Card data-fin-tom={tom} className={`fin-indicador dashboard-indicador w-full text-left h-full @container min-w-0 gap-1 rounded-lg border-border p-3 shadow-none ${ativo ? "border-primary" : ""} ${href || onClick ? "" : className}`}>
    <div className="flex items-center gap-2 text-sm text-muted-foreground"><Icon size={16} aria-hidden="true" />{label}{(href || onClick) && <ChevronRight className="ml-auto" size={14} aria-hidden="true" />}</div>
    <strong className="whitespace-nowrap font-sans leading-tight tabular-nums" style={tamanhoValorDestaque(texto, 12, 26)}>{texto}</strong>
    {detalhe && <p className={`text-xs ${alerta ? "text-destructive" : "text-muted-foreground"}`}>{detalhe}</p>}
  </Card>;
  return onClick ? <Button variant="ghost" aria-label={`Ver ${label.toLocaleLowerCase("pt-BR")}`} aria-pressed={ativo} onClick={onClick} className={`h-auto min-w-0 w-full whitespace-normal p-0 text-left ${className}`}>{card}</Button> : href ? <a href={href} aria-label={`Ver ${label.toLocaleLowerCase("pt-BR")}`} className={`min-w-0 rounded-lg outline-none transition hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring ${className}`} onClick={event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); navegarPara(href); } }}>{card}</a> : card;
}

function ListaContas({ contas, onAbrir }: { contas: Conta[]; onAbrir: (conta: Conta) => void }) {
  const colunaSitio = useColunaSitio();
  return <ul className="divide-y divide-border">{contas.map(conta => <li key={conta.id}>
    <Button variant="ghost" onClick={() => onAbrir(conta)} className="h-auto w-full justify-between gap-3 whitespace-normal rounded-none px-4 py-3 text-left">
      <span className="flex min-w-0 items-center gap-2">{conta.tipo === "BANCO" ? <Landmark aria-hidden="true" /> : <ClipboardCheck aria-hidden="true" />}<span className="min-w-0 break-words">{conta.nome}{colunaSitio.mostrar && conta.propriedadeId != null && <span className="block text-sm font-normal text-muted-foreground">{colunaSitio.nome(conta.propriedadeId)}</span>}</span></span>
      <strong className={`shrink-0 tabular-nums ${Number(conta.saldoAtual) < 0 ? "text-destructive" : "fin-valor"}`}>{brl(conta.saldoAtual)}</strong>
    </Button>
  </li>)}</ul>;
}

export function ContasDisponibilidade({ contas, onAbrir, onAbrirConta, coberturaParcial = false }: { contas: Conta[]; coberturaParcial?: boolean; onAbrir: () => void; onAbrirConta: (conta: Conta) => void }) {
  const incluidas = contas.filter(conta => conta.incluirNoSaldoGeral);
  const excluidas = contas.filter(conta => !conta.incluirNoSaldoGeral);
  const saldo = incluidas.reduce((total, conta) => total + Math.round(Number(conta.saldoAtual) * 100), 0) / 100;
  return <Card data-fin-tom="entrada" className="fin-painel h-full min-w-0 gap-0 overflow-hidden rounded-lg border-border py-0 shadow-none">
    <div className="fin-cabecalho flex items-center gap-3 p-4"><span className="fin-section-icon"><Landmark aria-hidden="true" /></span><div><h2 className="font-sans text-xl">Contas e disponibilidade</h2></div></div>
    {coberturaParcial && <p className="px-4 pb-2 text-xs text-muted-foreground">Saldo apenas dos sítios que usam Contas e extratos.</p>}
    {!!incluidas.length && <div className="px-4 pb-3"><p className="text-xs text-muted-foreground">Saldo disponível · {incluidas.length} {incluidas.length === 1 ? "conta" : "contas"}</p><strong className={`text-2xl tabular-nums ${saldo < 0 ? "text-destructive" : "text-[var(--pos)]"}`}>{brl(saldo)}</strong></div>}
    {incluidas.length ? <ListaContas contas={incluidas} onAbrir={onAbrirConta} /> : <Empty icone={Landmark}>Nenhuma conta incluída no saldo disponível.</Empty>}
    {!!excluidas.length && <Collapsible className="border-t border-border">
      <CollapsibleTrigger asChild><Button variant="ghost" className="h-auto w-full justify-between whitespace-normal rounded-none p-4 text-left">{excluidas.length} {excluidas.length === 1 ? "conta fora do saldo" : "contas fora do saldo"}<ChevronDown aria-hidden="true" /></Button></CollapsibleTrigger>
      <CollapsibleContent><ListaContas contas={excluidas} onAbrir={onAbrirConta} /></CollapsibleContent>
    </Collapsible>}
    <Button variant="outline" className="m-4 mt-auto" onClick={onAbrir}>Ver contas e extratos</Button>
  </Card>;
}
