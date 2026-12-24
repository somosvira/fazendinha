import { getPropriedadeAtiva } from "../propriedadeScope";
import { modoFinanceiroVigente, revisaoFinanceira, usePrivacidadeFinanceira, vinculoBancarioVigente } from "./privacidadeFinanceira";
import { compromissoEmAberto } from "./lib/compromissos";
import { useState, type ReactNode } from "react";
import { useTelaPequena } from "./useTelaPequena";
import { ArrowUpRight, Building2, Package, Wallet, X, Users, type LucideIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { StatusPill, brl, dataBR } from "./financeiro-ui";
import { DialogFinanceiro } from "./DialogFinanceiro";
import { podeVerValoresFinanceiros } from "./permissoes";
import { podeAcessarArea } from "../estoque/navegacao";
import { UNIDADE_EMBALAGEM } from "../estoque/embalagem";
import { rotuloUnidade } from "../lib/unidades";
import { modoAppAtivo } from "../lib/modoApp";
import { MovimentoEstoqueModal } from "../estoque/MovimentoEstoqueModal";
import { PAPEIS_PARCEIRO, papeisDoParceiro } from "./lib/parceiros";
import { formatarDocumento } from "./lib/validacao";
import type { Operacao, Parceiro, ParceiroBase } from "./novo-api";

export function InformacoesParceiro({ parceiro }: { parceiro: ParceiroBase & Partial<Parceiro> }) {
  const endereco = [parceiro.logradouro, parceiro.numero, parceiro.complemento, parceiro.bairro, parceiro.cidade, parceiro.uf].filter(Boolean).join(", ");
  return <dl className="operacoes-contexto-dados">
    <div><dt>Papel</dt><dd>{papeisDoParceiro(parceiro).map(p => PAPEIS_PARCEIRO[p]).join(" · ")}</dd></div>
    <div><dt>Situação</dt><dd>{parceiro.ativo ? "Ativo" : "Inativo"}</dd></div>
    <div><dt>CPF/CNPJ</dt><dd>{formatarDocumento(parceiro.documento) || "Não informado"}</dd></div>
    <div><dt>Telefone</dt><dd>{parceiro.telefone || "Não informado"}</dd></div>
    <div><dt>E-mail</dt><dd>{parceiro.email || "Não informado"}</dd></div>
    {parceiro.pessoaContato && <div><dt>Pessoa de contato</dt><dd>{parceiro.pessoaContato}</dd></div>}
    {endereco && <div><dt>Endereço</dt><dd>{endereco}</dd></div>}
    {parceiro.observacoes && <div><dt>Observações</dt><dd>{parceiro.observacoes}</dd></div>}
  </dl>;
}
export function DetalheParceiroConsulta({ parceiro, onFechar }: { parceiro: Parceiro; onFechar: () => void }) {
  return <DialogFinanceiro icon={Users} titulo={parceiro.nome} onClose={onFechar}><div><InformacoesParceiro parceiro={parceiro} /></div></DialogFinanceiro>;
}
function Contexto({ titulo, icone: Icone, acionador, children, classe = "", rotulo }: { titulo: string; icone: LucideIcon; acionador: ReactNode; children: ReactNode; classe?: string; rotulo: string }) {
  const [aberto, setAberto] = useState(false);
  const celular = useTelaPequena(639);
  const botao = <button type="button" aria-label={rotulo} aria-haspopup="dialog" aria-expanded={aberto}
    className={`operacoes-contexto-trigger h-auto ${classe}`} onClick={e => {
      e.stopPropagation();
      if (celular) setAberto(true);
    }}>{acionador}</button>;

  // O espaço acima ou abaixo de uma linha pode ser menor que o próprio cabeçalho do popover.
  if (celular) return <>
    {botao}
    {aberto && <div className="contents" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
      <DialogFinanceiro titulo={titulo} icon={Icone} onClose={() => setAberto(false)}>
        <div className="operacoes-contexto-corpo">{children}</div>
      </DialogFinanceiro>
    </div>}
  </>;
  return <Popover open={aberto} onOpenChange={setAberto}>
    <PopoverTrigger asChild>{botao}</PopoverTrigger>
    <PopoverContent align="start" sideOffset={9} className="financeiro-colorido operacoes-contexto-popover" aria-label={titulo} onCloseAutoFocus={evento => { if (document.querySelector('.operacoes-contexto-popover[data-state="open"], .operacoes-filtro-popover[data-state="open"]')) evento.preventDefault(); }} onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
      <div className="operacoes-popover-cabecalho"><h2><Icone size={18} aria-hidden />{titulo}</h2><Button type="button" size="icon" variant="ghost" aria-label="Fechar informações" onClick={() => setAberto(false)}><X size={16} /></Button></div>
      <div className="operacoes-contexto-corpo">{children}</div>
    </PopoverContent>
  </Popover>;
}
function LinkContexto({ href, children }: { href: string; children: ReactNode }) {
  return <Button asChild variant="outline" className="operacoes-contexto-link"><a href={href}>{children}<ArrowUpRight size={15} aria-hidden /></a></Button>;
}
export function ParceiroOperacao({ parceiro }: { parceiro: ParceiroBase | null }) {
  if (!parceiro) return <span>—</span>;
  return <Contexto titulo={parceiro.nome} icone={Building2} acionador={<span>{parceiro.nome}</span>} rotulo={`Informações de ${parceiro.nome}`} classe="operacoes-parceiro-trigger">
    <InformacoesParceiro parceiro={parceiro} />
    {!modoAppAtivo() && <LinkContexto href={`/financeiro/configuracoes?${new URLSearchParams({ aba: "parceiros", parceiro: parceiro.id })}`}>Ver cadastro do parceiro</LinkContexto>}
  </Contexto>;
}
export function ImpactosOperacao({ operacao, revisaoDados = 0 }: { operacao: Operacao; revisaoDados?: number }) {
  const privacidade = usePrivacidadeFinanceira();
  const sitio = operacao.propriedadeId ?? getPropriedadeAtiva();
  const modo = modoFinanceiroVigente(privacidade, sitio, operacao.modoFinanceiro);
  const verValores = podeVerValoresFinanceiros();
  const transacoes = operacao.transacoes.filter(t => t.tipo !== "REVERSAO").map(transacao => {
    const destino = transacao.propriedadeId ?? sitio;
    const referenciaVigente = !privacidade || (modoFinanceiroVigente(privacidade, destino) != null && revisaoFinanceira(privacidade, destino) <= revisaoDados);
    return {
      ...transacao,
      bancoReferencia: referenciaVigente ? transacao.bancoReferencia : null,
      movimentos: transacao.movimentos?.filter(movimento => vinculoBancarioVigente(privacidade, destino, movimento.conta.propriedadeId ?? null, revisaoDados)),
    };
  });
  const temEstoque = operacao.movimentosEstoque.length > 0;
  const temCompromissos = operacao.compromissos.length > 0;
  const animais = operacao.tipo === "DEVOLUCAO" ? [] : operacao.itens.filter(i => i.animalId);
  const [movimentoAberto, setMovimentoAberto] = useState<{ id: string; unidade?: string } | null>(null);
  return <div className="fin-efeitos-operacao flex flex-wrap gap-1.5">
    {movimentoAberto && <MovimentoEstoqueModal movimentoId={movimentoAberto.id} propriedadeId={operacao.propriedadeId} unidade={movimentoAberto.unidade} onFechar={() => setMovimentoAberto(null)} />}
    {temEstoque && <Contexto titulo="Movimentos de estoque" icone={Package} acionador="estoque" rotulo="Ver impacto no estoque" classe="operacoes-impacto-trigger">
      <ul className="operacoes-contexto-lista">{operacao.movimentosEstoque.map(m => {
        const item = operacao.itens.find(i => i.produtoId === m.produtoId);
        const unidadeEstoque = item?.embalagemSnapshot?.unidadeEstoque ?? m.produto?.unidade;
        const unidade = unidadeEstoque ? rotuloUnidade(unidadeEstoque) : item?.unidade === UNIDADE_EMBALAGEM ? undefined : item?.unidade;
        return <li key={m.id}><strong>{m.tipo === "ENTRADA" ? "Entrada" : m.tipo === "SAIDA" ? "Saída" : "Ajuste"} · {item?.descricao ?? m.produto?.nome ?? "Produto vinculado"}</strong><span>{Number(m.quantidade).toLocaleString("pt-BR")}{unidade ? ` ${unidade}` : ""} · <StatusPill status={m.status} /></span>
          {podeAcessarArea("financeiro") && <button type="button" className="operacoes-contexto-destino" onClick={() => setMovimentoAberto({ id: m.id, unidade })}>Ver movimento #{m.seq}<ArrowUpRight size={14} aria-hidden /></button>}
        </li>;
      })}</ul>
    </Contexto>}
    {animais.length > 0 && <Contexto titulo="Animais cadastrados" icone={Package} acionador="animais" rotulo="Ver animais cadastrados" classe="operacoes-impacto-trigger">
      <ul className="operacoes-contexto-lista">{animais.map(i => <li key={i.id}><strong>{i.animal ? [i.animal.brinco, i.animal.nome].filter(Boolean).join(" · ") : i.descricao}</strong></li>)}</ul>
    </Contexto>}
    {(["PAGAMENTO", "RECEBIMENTO", "TRANSFERENCIA"] as const).map(tipo => {
      const registros = transacoes.filter(t => t.tipo === tipo);
      if (!registros.length) return null;

      const titulo = tipo === "PAGAMENTO" ? "Pagamentos registrados" : tipo === "RECEBIMENTO" ? "Recebimentos registrados" : "Transferências entre contas";
      return <Contexto key={tipo} titulo={titulo} icone={Wallet} acionador={tipo === "PAGAMENTO" ? "pagamento" : tipo === "RECEBIMENTO" ? "recebimento" : "transferência"} rotulo={`Ver ${titulo.toLocaleLowerCase("pt-BR")}`} classe="operacoes-impacto-trigger">

        <ul className="operacoes-contexto-lista">{registros.map(t => <li key={t.id}><strong>{dataBR(t.data)}{verValores && t.valorTotal != null ? ` · ${brl(t.valorTotal)}` : ""}</strong><StatusPill status={t.status} />{t.revertidaPor && <span>Estorno registrado neste histórico.</span>}{verValores && t.bancoReferencia && <span>{t.bancoReferencia}</span>}{verValores && modo !== "GASTOS" && t.movimentos?.map(m => <a key={m.id} className="operacoes-contexto-destino" href={`/financeiro/contas/${encodeURIComponent(m.contaId)}#movimento-${encodeURIComponent(m.id)}`}>{m.direcao === "ENTRADA" ? "Entrada" : "Saída"} · {m.conta.nome}<ArrowUpRight size={14} aria-hidden /></a>)}</li>)}</ul>
      </Contexto>;
    })}
    <ParcelasOperacao operacao={operacao} verValores={verValores} />
    {!temEstoque && !transacoes.length && !temCompromissos && !animais.length && <Contexto titulo="Sem impactos gerados" icone={Wallet} acionador="sem impactos" rotulo="Entender operação sem impactos" classe="operacoes-impacto-trigger"><p>Não há movimentos de estoque, pagamentos, recebimentos ou compromissos vinculados a esta operação.</p></Contexto>}
  </div>;
}

export function ParcelasOperacao({ operacao, verValores }: { operacao: Operacao; verValores: boolean }) {
  return (["PAGAR", "RECEBER"] as const).map(tipo => {
    const parcelas = operacao.compromissos.filter(c => c.tipo === tipo);
    if (!parcelas.length) return null;
    const pendente = parcelas.some(compromissoEmAberto);
    const acao = tipo === "PAGAR" ? "a pagar" : "a receber";
    const quitada = parcelas.every(c => c.status === "LIQUIDADO");
    const cancelada = parcelas.every(c => c.status === "CANCELADO");
    const etiqueta = pendente ? acao : quitada ? "quitada" : cancelada ? "cancelada" : "parcelas";
    const titulo = pendente ? `Contas ${acao}` : quitada ? "Parcelas quitadas" : cancelada ? "Parcelas canceladas" : "Histórico das parcelas";
    return <Contexto key={tipo} titulo={titulo} icone={Wallet} acionador={etiqueta} rotulo={`Ver ${titulo.toLocaleLowerCase("pt-BR")}`} classe="operacoes-impacto-trigger">
      <ul className="operacoes-contexto-lista">{parcelas.map(c => <li key={c.id}><strong>{c.numeroParcela ? `Parcela ${c.numeroParcela}${c.totalParcelas ? ` de ${c.totalParcelas}` : ""}` : "Compromisso"}{verValores && c.valorOriginal != null ? ` · ${brl(c.valorOriginal)}` : ""}</strong><span>Vencimento {dataBR(c.dataVencimento)}</span><StatusPill status={c.status} /><LinkContexto href={`/financeiro/compromissos?${new URLSearchParams({ situacao: tipo === "PAGAR" ? "pagar" : "receber", compromisso: c.id })}`}>Ver compromisso</LinkContexto></li>)}</ul>
    </Contexto>;
  });
}
