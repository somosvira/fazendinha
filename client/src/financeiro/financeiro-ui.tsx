import { AjudaCampo, Dica } from "@/components/Dica";
import { FiltroColunaConsulta, type FiltrosColunas } from "./FiltroColunaConsulta";
import { CabecalhoColunaOrdenavel, campoOrdenavel, type OrdenacaoCabecalho } from "./OrdenarConsulta";
import "./barra-consulta.css";
import "./tabela-movel.css";
import { useTelaPequena } from "./useTelaPequena";
import { PaginacaoTerrano, type PaginacaoTerranoProps } from "@/components/PaginacaoTerrano";
import { getHoje, getHojeISO } from "../lib/hoje";
import { navegarPara } from "../router";
import { Button as ShadcnButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableCaption, TableFooter } from "@/components/ui/table";
import { SkeletonListaFinanceira } from "./CarregamentoFinanceiro";
import "./cores-financeiro.css";
import { Fragment, cloneElement, isValidElement, forwardRef, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { LucideIcon, LucideProps } from "lucide-react";
import type { ComponentType } from "react";
type IconeItem = ComponentType<Pick<LucideProps, "size" | "aria-hidden">>;
import { ArrowDown, ArrowUp, Check, ChevronRight, Inbox, LoaderCircle, Pencil, Power, PowerOff } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const brl = (valor: string | number | null | undefined) => valor == null ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(valor));
export const dataBR = (valor: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(new Date(valor));
export const hoje = getHojeISO;
export const emDias = (dias: number) => { const d = getHoje(); d.setDate(d.getDate() + dias); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const mesAtual = () => getHojeISO().slice(0, 7);
export const limitesMes = (mes: string) => { const [ano, numero] = mes.split("-").map(Number); return { inicio: `${mes}-01`, fim: new Date(Date.UTC(ano, numero, 0, 23, 59, 59)).toISOString() }; };

export const TIPO_OPERACAO: Record<string, string> = {
  COMPRA_ESTOQUE: "Compra para estoque", COMPRA_CONSUMO_DIRETO: "Compra para consumo direto", COMPRA_ANIMAIS: "Compra de animais",
  SERVICO: "Serviço", VENDA: "Venda", APORTE: "Aporte", RETIRADA: "Retirada",
  TRANSFERENCIA_FINANCEIRA: "Transferência", AJUSTE_ESTOQUE: "Ajuste de estoque",
  TRANSFERENCIA_ESTOQUE: "Transferência de estoque", INVENTARIO_INICIAL: "Inventário inicial",
  FOLHA_SALARIAL: "Folha salarial", PAGAMENTO_FOLHA_SALARIAL: "Pagamento de folha salarial",
  BONIFICACAO: "Bonificação", DEVOLUCAO: "Devolução", PRODUCAO: "Produção própria",
};

export const STATUS: Record<string, string> = {
  RASCUNHO: "Rascunho", CONFIRMADA: "Confirmada", CONFIRMADO: "Confirmado", CANCELADA: "Cancelada",
  PENDENTE: "Pendente", PARCIAL: "Parcial", LIQUIDADO: "Liquidado", CANCELADO: "Cancelado",
  REVERTIDA: "Revertida", REVERTIDO: "Revertido", PROCESSANDO: "Processando", CONCLUIDO: "Concluído", FALHOU: "Falhou",
};

/* Envelope de toda página financeira. O gutter e o ritmo vertical (inclusive a
 * folga que impede o botão flutuante de menu de cobrir o cabeçalho em ≤900px)
 * vêm de `.shell-wide.pagina-financeira` em base.css — utilitário Tailwind de
 * padding não funciona aqui, `.shell-wide` é regra não-camada e vence a camada. */
export type TomFinanceiro = "entrada" | "saida" | "pendente" | "info" | "alerta" | "neutro";

export function PaginaFinanceira({ children, colorida = false }: { children: React.ReactNode; colorida?: boolean }) {
  return <div className={`shell-wide pagina-financeira ${colorida ? "financeiro-colorido" : ""}`}>{children}</div>;
}

/* Skeleton compartilhado preserva o envelope e a folga do menu. */
export function PaginaCarregando({ label, estrutura = "lista" }: { label: string; estrutura?: "lista" | "dashboard" }) {
  return <div className="shell-wide pagina-financeira"><SkeletonListaFinanceira label={label} estrutura={estrutura} paginaInteira /></div>;
}

/* Página cujos dados ainda não chegaram: carrega, ou mostra o erro. Existe para
 * que uma falha no fetch nunca deixe a tela girando para sempre — o guard
 * `if (!dados) return <PaginaCarregando/>` sozinho engole o erro, porque os
 * dados continuam nulos e o ErrorBox lá embaixo nunca é alcançado. */
export function PaginaSemDados({ titulo, descricao, label, erro, onTentarNovamente }: { titulo: string; descricao?: string; label: string; erro: string | null; onTentarNovamente?: () => void }) {
  if (!erro) return <PaginaCarregando label={label} />;
  return <PaginaFinanceira><PageHeader eyebrow="" titulo={titulo} descricao={descricao} /><ErrorBox erro={erro} />{onTentarNovamente && <Button secondary className="mt-4" onClick={onTentarNovamente}>Tentar novamente</Button>}</PaginaFinanceira>;
}

export function PageHeader({ titulo, descricao, acao, extra, contexto, children, eyebrow = "", integrado = false, nivel = 1 }: { nivel?: 1 | 2; titulo: React.ReactNode; descricao?: React.ReactNode; acao?: React.ReactNode; extra?: React.ReactNode; contexto?: React.ReactNode; children?: React.ReactNode; eyebrow?: string; integrado?: boolean }) {
  return <header className={`fin-cabecalho-pagina ${integrado ? "fin-cabecalho-integrado" : ""}`}>
    <div className="fin-cabecalho-identidade">
      {eyebrow && <div className="eyebrow">{eyebrow}</div>}
      {nivel === 1 ? <h1 className="h1">{titulo}</h1> : <h2 className="h1">{titulo}</h2>}
      {descricao && <p className="fin-cabecalho-descricao">{descricao}</p>}
      {contexto && <div className="fin-cabecalho-contexto">{contexto}</div>}
      {children}
    </div>
    {(extra || acao) && <div className="fin-cabecalho-comandos">
      {extra && <div className="fin-cabecalho-extra">{extra}</div>}
      {acao && <div className="fin-cabecalho-acoes">{acao}</div>}
    </div>}
  </header>;
}

// forwardRef (não ref-as-prop): um <Button> usado como `asChild` de um
// PopoverTrigger/DialogTrigger do Radix precisa repassar a ref de verdade
// para o <button> nativo, senão o Radix não consegue posicionar/focar nele.
type PropsBotao = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "type"> & {
  children: React.ReactNode;
  type?: "button" | "submit";
  onClick?: () => void;
  carregando?: boolean;
  danger?: boolean;
  secondary?: boolean;
  ariaDescribedby?: string;
};

export const Button = forwardRef<HTMLButtonElement, PropsBotao>(
  ({ children, type = "button", disabled, carregando = false, danger, secondary, className = "", ariaDescribedby, ...props }, ref) => {
    const cor = secondary && !danger ? "border-border bg-card text-foreground hover:bg-muted hover:text-foreground" : "";
    return <ShadcnButton {...props} ref={ref} variant={danger ? "destructive" : secondary ? "outline" : "default"}
      type={type} disabled={disabled || carregando} aria-busy={carregando || props["aria-busy"]}
      aria-describedby={ariaDescribedby ?? props["aria-describedby"]}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${cor} ${className}`}>
      {carregando && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
      {children}
    </ShadcnButton>;
  },
);
Button.displayName = "Button";

export function CabecalhoTabela({ titulo, descricao, ajuda, rotuloAjuda, acao, icon: Icon }: { titulo: string; descricao?: string; ajuda?: React.ReactNode; rotuloAjuda?: string; acao?: React.ReactNode; icon?: LucideIcon }) {
  return <header className="fin-tabela-cabecalho"><div className="min-w-0"><h2 className="h3 flex items-center gap-3 font-semibold">{Icon && <span className="fin-section-icon"><Icon aria-hidden size={18} /></span>}{titulo}{ajuda && <AjudaCampo texto={ajuda} rotulo={rotuloAjuda ?? `Sobre ${titulo.toLocaleLowerCase("pt-BR")}`} />}</h2>{descricao && <p className="mt-1 text-sm text-muted-foreground">{descricao}</p>}</div>{acao && <div className="fin-tabela-acoes">{acao}</div>}</header>;
}

export function Panel({ children, className = "", tom }: { children: React.ReactNode; className?: string; tom?: TomFinanceiro }) {
  return <Card asChild className={`rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(30,35,28,.04)] gap-0 py-0 ${className}`}><section data-fin-tom={tom} data-slot="financeiro-panel">{children}</section></Card>;
}

export function Pill({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "green" | "amber" | "red" | "blue" | "brown" }) {
  const tons = { neutral: "bg-stone-100 text-stone-700", green: "bg-green-100 text-green-800", amber: "bg-[#eee7d8] text-[#63543c]", red: "bg-red-100 text-destructive", blue: "bg-[#eee7d8] text-[#63543c]", brown: "bg-[#eee7d8] text-[#63543c]" };
  return <Badge data-fin-tom={tone === "green" ? "entrada" : tone === "red" ? "alerta" : tone === "amber" ? "pendente" : tone === "blue" ? "info" : tone === "brown" ? "info" : "neutro"} className={`fin-selo inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${tons[tone]}`}>{children}</Badge>;
}

export function StatusPill({ status }: { status: string }) {
  const tone = status === "CONFIRMADA" || status === "CONFIRMADO" || status === "LIQUIDADO" || status === "CONCLUIDO" ? "green" : status === "PENDENTE" || status === "PROCESSANDO" ? "amber" : status === "PARCIAL" ? "blue" : status.includes("CANCEL") || status === "REVERTIDA" || status === "REVERTIDO" || status === "FALHOU" ? "red" : "neutral";
  return <Pill tone={tone}>{STATUS[status] ?? status}</Pill>;
}

/** Fonte de um valor em destaque que cabe numa linha do card: encolhe pela
 *  largura do contêiner (@container) e pelo número de caracteres, sem quebrar
 *  dentro do número. ~0,62em por caractere com algarismos tabulares. */
export function tamanhoValorDestaque(valor: string, minimo: number, maximo: number): CSSProperties {
  const caracteres = Math.max(valor.length, 6);
  return { fontSize: `clamp(${minimo}px, calc(100cqw / ${(caracteres * 0.62).toFixed(2)}), ${maximo}px)` };
}

export function Metric({ label, valor, detalhe, icon: Icon, tone = "default", tom, compacto = false }: { compacto?: boolean; label: string; valor: string; detalhe?: string; icon: LucideIcon; tone?: "default" | "green" | "red"; tom?: TomFinanceiro }) {
  const iconTone = tone === "green" ? "bg-green-50 text-green-800" : tone === "red" ? "bg-[color:var(--fin-danger-bg)] text-destructive" : "bg-muted text-mast";
  return <Panel tom={tom} className={`@container ${compacto ? "p-3" : "p-5"} ${tom ? "fin-indicador" : ""}`}><div className="flex items-start justify-between gap-4"><div className="@container min-w-0 flex-1"><div className="text-[11px] font-semibold uppercase tracking-[.12em] text-ink-3">{label}</div><div className={`${compacto ? "mt-1" : "mt-3"} whitespace-nowrap font-sans leading-none tracking-tight tabular-nums ${tom ? "fin-valor" : "text-ink"}`} style={tamanhoValorDestaque(valor, 12, 28)}>{valor}</div></div><div className={`fin-metric-icone shrink-0 rounded-lg p-2.5 @max-[240px]:hidden ${iconTone}`}><Icon size={18} /></div></div>{detalhe && <div className={`${compacto ? "mt-2" : "mt-3"} break-words text-xs text-ink-3`}>{detalhe}</div>}</Panel>;
}

/** Rodapé das listas operacionais. No celular, contagem, setas e página cabem numa linha só. */
export function Paginacao({ className, compacta, ...props }: PaginacaoTerranoProps) {
  const pequena = useTelaPequena(639);
  return <PaginacaoTerrano {...props} compacta={compacta ?? pequena} className={`fin-paginacao border-t border-border ${pequena ? "px-3 py-2" : "px-4 py-3"} ${className ?? ""}`} />;
}

/* Filtro de listagem no padrão visual do app (Radix Select estilizado), no
 * lugar do <select> nativo. O Radix não aceita value "", então a opção "todos"
 * (valor "") trafega por um sentinela interno. */
const FILTRO_TODOS = "__todos__";
export function SelectFiltro({ rotulo, valor, onChange, opcoes, className = "" }: { rotulo: string; valor: string; onChange: (valor: string) => void; opcoes: { valor: string; texto: string }[]; className?: string }) {
  return <Select value={valor === "" ? FILTRO_TODOS : valor} onValueChange={(v) => onChange(v === FILTRO_TODOS ? "" : v)}>
    <SelectTrigger aria-label={rotulo} title={opcoes.find((o) => o.valor === valor)?.texto} className={`h-10 w-full justify-between rounded-lg bg-card px-3 text-left text-sm font-normal sm:w-auto sm:w-44 [&>span]:whitespace-nowrap ${className}`}><SelectValue /></SelectTrigger>
    <SelectContent className="z-[1300]">{opcoes.map((o) => <SelectItem key={o.valor || FILTRO_TODOS} value={o.valor === "" ? FILTRO_TODOS : o.valor}>{o.texto}</SelectItem>)}</SelectContent>
  </Select>;
}

/* Coluna de ações de cadastro: editar e desativar/reativar, com reordenação
 * opcional. Os botões param a propagação para não disparar o `onAbrir` da
 * linha (que também abre a edição). Compartilhada por todos os cadastros no
 * padrão Financeiro (contas, parceiros, categorias, centros de custo e, na
 * Pecuária, lotes/raças/motivos de baixa). */
export function AcoesLinha({ nome, ativo, onEditar, onAlternar, onSubir, onDescer, podeSubir = false, podeDescer = false }: { nome: string; ativo: boolean; onEditar: () => void; onAlternar: () => void; onSubir?: () => void; onDescer?: () => void; podeSubir?: boolean; podeDescer?: boolean }) {
  const parar = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
  const cls = "rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-ink";
  const alternar = ativo ? "Desativar" : "Reativar";
  return <div className="flex items-center justify-end gap-1">
    {onSubir && <ShadcnButton variant="ghost" type="button" disabled={!podeSubir} onClick={parar(onSubir)} aria-label={`Mover ${nome} para cima`} className={`${cls} disabled:cursor-not-allowed disabled:opacity-30`}><ArrowUp size={16} /></ShadcnButton>}
    {onDescer && <ShadcnButton variant="ghost" type="button" disabled={!podeDescer} onClick={parar(onDescer)} aria-label={`Mover ${nome} para baixo`} className={`${cls} disabled:cursor-not-allowed disabled:opacity-30`}><ArrowDown size={16} /></ShadcnButton>}
    <Dica asChild rotulo={`Editar ${nome}`} conteudo="Editar"><ShadcnButton variant="ghost" type="button" onClick={parar(onEditar)} aria-label={`Editar ${nome}`} className={cls}><Pencil size={16} /></ShadcnButton></Dica>
    <Dica asChild rotulo={`${alternar} ${nome}`} conteudo={alternar}><ShadcnButton variant="ghost" type="button" onClick={parar(onAlternar)} aria-label={`${alternar} ${nome}`} className={ativo ? `${cls} hover:text-destructive` : cls}>{ativo ? <PowerOff size={16} /> : <Power size={16} />}</ShadcnButton></Dica>
  </div>;
}

export function ErrorBox({ erro }: { erro: string | null }) {
  return erro ? <div role="alert" className="fin-erro mt-5 rounded-lg border border-destructive/30 bg-[color:var(--fin-danger-bg)] p-4 text-sm text-destructive">{erro}</div> : null;
}

/** Lista, gráfico ou seção sem registros: mesmo desenho do EmptyState compacto. */
export type DestaqueDado = {
  valor: React.ReactNode; rotulo: React.ReactNode; tom?: "alerta" | "ok";
  /** identifica o destaque quando o rótulo não é texto */
  chave?: string;
  /** frase curta sob o rótulo (regra, referência ou pendência do número) */
  detalhe?: React.ReactNode; detalheId?: string;
  /** com `onClick` o destaque vira um filtro: botão com estado pressionado */
  onClick?: () => void; pressionado?: boolean; ariaLabel?: string;
};
/** Números-chave logo abaixo de um título: valor grande + rótulo curto, em vez de uma linha cinza de texto. */
export function Destaques({ itens, className = "" }: { itens: DestaqueDado[]; className?: string }) {
  return <ul className={`destaques ${className}`.trim()}>{itens.map(i => {
    const corpo = <><strong>{i.valor}</strong><span>{i.rotulo}</span>{i.detalhe != null && <small id={i.detalheId}>{i.detalhe}</small>}</>;
    return <li key={i.chave ?? String(i.rotulo)} className="destaque" data-tom={i.tom} data-acao={i.onClick ? "" : undefined}>
      {i.onClick ? <button type="button" className="destaque-acao" aria-pressed={i.pressionado} aria-label={i.ariaLabel} aria-describedby={i.detalheId} onClick={i.onClick}>{corpo}</button> : corpo}
    </li>;
  })}</ul>;
}
export function Empty({ children, icone: Icone = Inbox, acao }: { children: React.ReactNode; icone?: LucideIcon; acao?: React.ReactNode }) {
  return <div className="fin-vazio" role="note"><span aria-hidden className="fin-vazio-icone"><Icone size={20} strokeWidth={1.5} /></span><div className="fin-vazio-texto">{children}</div>{acao && <div className="fin-vazio-acao">{acao}</div>}</div>;
}

export function ReviewLine({ children, tone = "green" }: { children: React.ReactNode; tone?: "green" | "amber" | "brown" | "neutral" }) {
  const cor = { green: "text-[#9fc28d]", amber: "text-[#e3c66f]", brown: "text-[#d3bd8c]", neutral: "text-[#aeb9aa]" }[tone];
  return <div data-fin-review={tone} className="flex gap-2"><Check size={16} className={`mt-0.5 shrink-0 ${cor}`} /><span>{children}</span></div>;
}

/* ────────────────────────────────────────────────────────────────────────────
   Tabela financeira responsiva.

   Uma única declaração de colunas alimenta as DUAS representações, então o
   alinhamento do cabeçalho e o do conteúdo nunca divergem — `alinhamento` é a
   fonte única para <th> e <td> (e para o valor no card).

     ≥768px  tabela com rolagem HORIZONTAL própria (a largura mínima vive no
             wrapper `overflow-x-auto`, nunca vaza para a página);
     <768px  cartões empilhados — a coluna `principal` vira o título e as demais
             viram pares rótulo/valor, sem truncar dinheiro.
   ──────────────────────────────────────────────────────────────────────────── */

export type ColunaTabela<T> = {
  chave: string;
  titulo: string;
  /** Controle opcional no cabeçalho; o título textual continua nos cartões. */
  cabecalho?: React.ReactNode;
  /** Permite que um conjunto reutilizável de colunas receba seu controle de ordenação. */
  ordenacao?: OrdenacaoCabecalho;
  /** governa <th>, <td> e o valor no cartão — não repetir alinhamento na célula */
  alinhamento?: "esquerda" | "centro" | "direita";
  celula: (item: T) => React.ReactNode;
  /** Largura de referência (px): define a proporção e o mínimo total da tabela. */
  larguraMinima?: number;
  /** coluna que vira o título do cartão no mobile (uma por tabela) */
  principal?: boolean;
  /** Recebe a largura restante da tabela. */
  larguraFlexivel?: boolean;
  /** célula com botões próprios: no cartão é renderizada FORA do botão que abre
   *  a linha (evita <button> dentro de <button>) */
  acoes?: boolean;
  /** No cartão, mantém o rótulo e dá à célula toda a largura na linha seguinte. */
  linhaInteira?: boolean;
  /** Celular: entra em texto corrido na linha abaixo do título, separado por "·", sem rótulo. */
  resumo?: boolean;
  /** Celular: aparece ao lado do título (ex.: selo de situação). */
  noTitulo?: boolean;
  /** Celular: `true` faz desta coluna o valor sem rótulo à direita do título;
   *  `false` a mantém como par rótulo/valor mesmo alinhada à direita. Sem a
   *  marcação, vale a primeira coluna alinhada à direita. */
  valor?: boolean;
};

/** Um resumo por item. Nome e valor encabeçam a linha. Dois dados secundários
 * formam um segundo par. Controles independentes vão em indicador ou acao,
 * fora do botão que abre a ficha. Para tabelas sem resumo, ListaMovelColunas
 * preserva os campos e controles das colunas originais. */
export type LinhaMovel<T> = {
  titulo: (item: T) => React.ReactNode;
  detalhe?: (item: T) => React.ReactNode;
  estado?: (item: T) => React.ReactNode;
  acao?: (item: T) => React.ReactNode;
  indicador?: (item: T) => React.ReactNode;
  valor?: (item: T) => React.ReactNode;
  /** Informação associada ao valor, como o total original de uma parcela. */
  complemento?: (item: T) => React.ReactNode;
};

const temConteudo = (no: React.ReactNode) => no != null && no !== false && no !== "";

export function ListaMovel<T>({ itens, chaveDe, onAbrir, podeAbrir, classeLinha, ancoraDe, rotuloLinha, rotulo, movel }: {
  itens: T[]; chaveDe: (item: T) => React.Key; onAbrir?: (item: T) => void; podeAbrir?: (item: T) => boolean;
  classeLinha?: (item: T) => string; ancoraDe?: (item: T) => string; rotuloLinha?: (item: T) => string; rotulo: string; movel: LinhaMovel<T>;
}) {
  const idLista = useId();
  return <ul className="fin-lista-movel" aria-label={rotulo}>{itens.map((item, indice) => {
    const valor = movel.valor?.(item);
    const detalhe = movel.detalhe?.(item);
    const complemento = movel.complemento?.(item);
    const estado = movel.estado?.(item);
    const acao = movel.acao?.(item);
    const indicador = movel.indicador?.(item);
    const id = `${idLista}-${indice}`;
    const temValor = temConteudo(valor) || temConteudo(complemento);
    // A situação e a ação têm prioridade na segunda linha. Com uma vaga,
    // o complemento fica sob o valor ou o detalhe sob o título.
    const par = temConteudo(valor)
      ? Object.entries({ estado, acao, complemento, detalhe })
          .filter(([, conteudo]) => temConteudo(conteudo)).slice(0, 2).map(([campo]) => campo)
      : [];
    const separarDetalhe = par.length === 2 && par.includes("detalhe");
    const separarComplemento = par.length === 2 && par.includes("complemento");
    const descricao = [
      separarDetalhe && id + "-detalhe", temConteudo(estado) && id + "-estado",
      temValor && id + "-valor", separarComplemento && id + "-complemento",
    ].filter(Boolean).join(" ");
    const abrir = onAbrir && (podeAbrir?.(item) ?? true) ? () => onAbrir(item) : undefined;
    const apoio = temConteudo(detalhe) && <span id={id + "-detalhe"} className="fin-lista-movel-detalhe">{detalhe}</span>;
    const adicional = temConteudo(complemento) && <span id={id + "-complemento"} className="fin-lista-movel-complemento">{complemento}</span>;
    const identificacao = <>
      <span className="fin-lista-movel-titulo">{movel.titulo(item)}</span>
      {!separarDetalhe && apoio && <> {apoio}</>}
    </>;
    return <li key={chaveDe(item)} aria-label={rotuloLinha?.(item)} data-ancora={ancoraDe?.(item)} className={`fin-lista-movel-item ${classeLinha?.(item) ?? ""}`}>
      <div className="fin-lista-movel-corpo fin-linha-resumo" data-abre={abrir ? true : undefined}
        onClick={abrir && (e => { if (!cliqueDeControle(e)) abrir(); })}>
        <div className="fin-linha-identificacao">
          {temConteudo(indicador) && <div className="fin-linha-indicador">{indicador}</div>}
          {abrir
            ? <button type="button" className="fin-linha-abrir h-auto" aria-describedby={descricao || undefined} onClick={abrir}>{identificacao}</button>
            : <div className="min-w-0">{identificacao}</div>}
        </div>
        {/* Evita que o navegador direcione o toque no valor ao atalho vizinho.
            O botão do título continua sendo a única parada de teclado para a ficha. */}
        {temValor && <div id={id + "-valor"} className="fin-lista-movel-valor"
          tabIndex={abrir && temConteudo(acao) ? -1 : undefined}>
          {valor}
          {!separarComplemento && adicional}
        </div>}
        {(par.length === 2 || temConteudo(estado) || temConteudo(acao)) && <div className="fin-linha-contexto">
          {separarDetalhe && apoio}
          {temConteudo(estado) && <div id={id + "-estado"} className="fin-lista-movel-estado">{estado}</div>}
          {temConteudo(acao) && <div className="fin-lista-movel-acao">{acao}</div>}
          {separarComplemento && adicional}
        </div>}
      </div>
    </li>;
  })}</ul>;
}

/** Variações da tabela padrão (todas opcionais e combináveis):
 *  - `grupos`: linhas reunidas sob um título com resumo (ex.: ordenhas por dia);
 *  - `detalhe`: a linha abre um painel embaixo dela, sem sair da tela;
 *  - `editavel`: células com campos; no celular viram um formulário curto;
 *  - `vazio`: mensagem no lugar das linhas, mantendo o cabeçalho no desktop;
 *  - `documento`: folha para papel/PDF; continua tabela também no celular. */
export type GruposTabela<T> = {
  de: (item: T) => string;
  titulo: (grupo: string, itens: T[]) => React.ReactNode;
  resumo?: (grupo: string, itens: T[]) => React.ReactNode;
  /** Nome acessível do grupo (padrão: "<rótulo da tabela>: <grupo>"). */
  rotulo?: (grupo: string) => string;
  /** Segundo nível dentro de cada grupo (ex.: sítio dentro do dia), com título e resumo próprios.
   *  Grupo com um único subgrupo não ganha faixa própria: o título do grupo deve identificá-lo. */
  subgrupo?: Omit<GruposTabela<T>, "subgrupo" | "rotulo">;
};
export type DetalheTabela<T> = {
  /** Conteúdo do painel; `null` quando a linha não tem detalhe. */
  conteudo: (item: T) => React.ReactNode;
  /** Controle externo (ex.: uma linha aberta por vez). Sem ele, a tabela guarda o estado. */
  aberto?: (item: T) => boolean;
  onAlternar?: (item: T) => void;
  rotulo?: (item: T) => string;
  /** Quando outra ação da linha abre o painel: sem chevron nem botão próprio. */
  semAlternador?: boolean;
};

function agrupar<T>(itens: T[], grupos?: Pick<GruposTabela<T>, "de">): { grupo: string | null; itens: T[] }[] {
  if (!grupos) return [{ grupo: null, itens }];
  const mapa = new Map<string, T[]>();
  for (const item of itens) { const g = grupos.de(item); mapa.set(g, [...(mapa.get(g) ?? []), item]); }
  return [...mapa].map(([grupo, lista]) => ({ grupo, itens: lista }));
}

// Desktop e celular precisam conservar exatamente a mesma ordem e os
// mesmos agrupamentos. Evita calcular duas vezes os subgrupos de cada linha.
function gruposDaConsulta<T>(itens: T[], grupos?: GruposTabela<T>) {
  return agrupar(itens, grupos).map(grupo => ({
    ...grupo,
    subgrupos: grupos?.subgrupo ? agrupar(grupo.itens, grupos.subgrupo) : [],
  }));
}

function useDetalhe<T>(chaveDe: (item: T) => React.Key, detalhe?: DetalheTabela<T>) {
  const [abertos, setAbertos] = useState<Set<React.Key>>(() => new Set());
  const aberto = (item: T) => detalhe?.aberto?.(item) ?? abertos.has(chaveDe(item));
  const alternar = (item: T) => {
    if (detalhe?.onAlternar) { detalhe.onAlternar(item); return; }
    setAbertos(atual => { const novo = new Set(atual); const k = chaveDe(item); if (novo.has(k)) novo.delete(k); else novo.add(k); return novo; });
  };
  return { aberto, alternar };
}
const idDetalhe = (rotulo: string, chave: React.Key) => `detalhe-${rotulo}-${String(chave)}`.replace(/[^\w-]/g, "-");

function MensagemVazia({ vazio }: { vazio: React.ReactNode }) {
  return typeof vazio === "string" ? <Empty>{vazio}</Empty> : <>{vazio}</>;
}

/** Linha compacta montada das próprias colunas, para tabelas sem `movel`: a
 *  coluna principal é o título, a primeira alinhada à direita é o valor, as de
 *  ação ficam na linha do título e as demais viram pares rótulo e valor. As
 *  células podem ter botões e links, então a linha abre como a da tabela
 *  (clique e teclado no contêiner), sem um <button> em volta. */
function ListaMovelColunas<T>({ colunas, principal, itens, chaveDe, onAbrir, podeAbrir, classeLinha, ancoraDe, rotuloLinha, rotulo, rodape, iconeDe, grupos, detalhe, editavel, vazio }: {
  colunas: ColunaTabela<T>[]; principal: ColunaTabela<T>; itens: T[]; chaveDe: (item: T) => React.Key; onAbrir?: (item: T) => void;
  podeAbrir?: (item: T) => boolean; classeLinha?: (item: T) => string; ancoraDe?: (item: T) => string; rotuloLinha?: (item: T) => string; rotulo: string;
  rodape?: Partial<Record<string, React.ReactNode>>; icone?: IconeItem; iconeDe?: (item: T) => IconeItem | undefined;
  grupos?: GruposTabela<T>; detalhe?: DetalheTabela<T>; editavel?: boolean; vazio?: React.ReactNode;
}) {
  const estadoDetalhe = useDetalhe(chaveDe, detalhe);
  const valor = colunas.find(c => c.valor === true && c !== principal) ?? colunas.find(c => c !== principal && c.valor !== false && !c.acoes && !c.noTitulo && !c.resumo && c.alinhamento === "direita");
  const indicePrincipal = colunas.indexOf(principal);
  // Ação antes do título (caixa de seleção) vai à esquerda; as demais ficam na
  // linha do título ou, quando há valor, na linha do último campo.
  const antes = colunas.filter((c, i) => c.acoes && i < indicePrincipal);
  const acoes = colunas.filter((c, i) => c.acoes && i > indicePrincipal);
  const noTitulo = colunas.filter(c => c !== principal && !c.acoes && c.noTitulo);
  const resumo = colunas.filter(c => c !== principal && c !== valor && !c.acoes && !c.noTitulo && c.resumo);
  const campos = colunas.filter(c => c !== principal && c !== valor && !c.acoes && !c.noTitulo && !c.resumo);
  // Só os controles das colunas de ação (ex.: marcar todos): filtros de
  // cabeçalho repetem o que o painel de filtros da tela já oferece.
  const controles = colunas.filter(c => c.acoes && c.cabecalho);
  const totais = colunas.filter(c => temConteudo(rodape?.[c.chave]));
  const conteudos = (lista: ColunaTabela<T>[], item: T) => lista.map(c => ({ c, conteudo: c.celula(item) })).filter(p => temConteudo(p.conteudo));
  // Os botões ficam dentro da área que abre o item: o clique neles não a aciona.
  const isolar = { onClick: (e: React.MouseEvent) => e.stopPropagation(), onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation() };
  const linha = (item: T) => {
    const abre = !!onAbrir && (podeAbrir?.(item) ?? true);
    const conteudoValor = valor?.celula(item);
    const comValor = temConteudo(conteudoValor);
    const pares = conteudos(campos, item);
    const linhaResumo = conteudos(resumo, item);
    const selos = conteudos(noTitulo, item);
    const botoes = conteudos(acoes, item);
    const inicio = conteudos(antes, item);
    // No celular, só o ícone que distingue itens (iconeDe) aparece; o mesmo ícone
    // repetido em toda linha só tomaria espaço do texto.
    const comIcone = !!iconeDe?.(item);
    const painel = detalhe ? detalhe.conteudo(item) : null;
    const comDetalhe = temConteudo(painel);
    const aberto = comDetalhe && estadoDetalhe.aberto(item);
    const id = idDetalhe(rotulo, chaveDe(item));
    // Com muitos pares, a ação ao lado espremeria os campos: ela desce para uma linha própria.
    const aoLado = comValor && botoes.length > 0 && pares.length <= 3 && !pares.some(({ c }) => c.linhaInteira);
    const blocoBotoes = botoes.length > 0 && <div className={`fin-lista-movel-acoes-linha ${comValor ? "fin-lista-movel-acoes-fim" : ""}`} data-linha-propria={(comValor && !aoLado) || undefined} {...isolar}>{botoes.map(({ c, conteudo }) => <div key={c.chave}>{conteudo}</div>)}</div>;
    return <li key={chaveDe(item)} aria-label={rotuloLinha?.(item)} data-ancora={ancoraDe?.(item)} data-com-inicio={inicio.length > 0 || undefined} className={`fin-lista-movel-item ${classeLinha?.(item) ?? ""}`}>
      {inicio.length > 0 && <div className="fin-lista-movel-inicio">{inicio.map(({ c, conteudo }) => <div key={c.chave}>{conteudo}</div>)}</div>}
      <div className="fin-lista-movel-corpo" data-abre={abre || undefined} data-com-icone={comIcone || undefined}
        {...(abre ? { onClick: (e: React.MouseEvent) => { if (!cliqueDeControle(e)) onAbrir!(item); }, tabIndex: 0, onKeyDown: (e: React.KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onAbrir!(item); } } } : editavel ? {} : { "data-abre-principal": true, onClick: (e: React.MouseEvent) => abrirPeloPrincipal(e, ".fin-lista-movel-titulo") })}>
        <div className="fin-lista-movel-titulo fin-lista-movel-titulo-livre"><ComIconeItem item={item} iconeDe={iconeDe}>{selos.length > 0 ? <div className="fin-lista-movel-titulo-linha"><div className="min-w-0">{principal.celula(item)}</div>{selos.map(({ c, conteudo }) => <span key={c.chave} className="fin-lista-movel-selo">{conteudo}</span>)}</div> : principal.celula(item)}</ComIconeItem></div>
        {comValor ? <div className="fin-lista-movel-valor">{conteudoValor}</div> : blocoBotoes}
        {linhaResumo.length > 0 && <p className="fin-lista-movel-resumo">{linhaResumo.map(({ c, conteudo }, i) => <Fragment key={c.chave}>{i > 0 && <span aria-hidden="true"> · </span>}<span>{conteudo}</span></Fragment>)}</p>}
        {pares.length > 0 && (editavel
          ? <div className="fin-lista-movel-formulario" {...isolar}>{pares.map(({ c, conteudo }) => <div key={c.chave} className="fin-lista-movel-campo-form">{c.titulo && <span className="fin-lista-movel-rotulo-form">{c.titulo}</span>}{conteudo}</div>)}</div>
          : <dl className="fin-lista-movel-campos" data-ao-lado={aoLado || undefined}>{pares.map(({ c, conteudo }) => <div key={c.chave} className="fin-lista-movel-campo" data-linha-inteira={c.linhaInteira || undefined} data-sem-rotulo={!c.titulo || undefined}>{c.titulo && <dt>{c.titulo}</dt>}<dd>{conteudo}</dd></div>)}</dl>)}
        {comValor && blocoBotoes}
        {comDetalhe && !detalhe?.semAlternador && <button type="button" className="fin-lista-movel-alternar" aria-expanded={aberto} aria-controls={id} {...isolar} onClick={e => { e.stopPropagation(); estadoDetalhe.alternar(item); }}><ChevronRight size={16} aria-hidden className="fin-detalhe-seta" />{aberto ? "Ocultar detalhes" : detalhe?.rotulo?.(item) ?? "Ver detalhes"}</button>}
      </div>
      {aberto && <div id={id} className="fin-lista-movel-detalhe-painel">{painel}</div>}
    </li>;
  };
  if (itens.length === 0 && vazio != null) return <div className="fin-lista-movel-consulta fin-lista-movel-vazia"><MensagemVazia vazio={vazio} /></div>;
  return <div className="fin-lista-movel-consulta">
    {controles.length > 0 && <div className="fin-lista-movel-controles">{controles.map(c => <div key={c.chave}>{c.cabecalho}</div>)}</div>}
    {gruposDaConsulta(itens, grupos).map(({ grupo, itens: lista, subgrupos }) => <Fragment key={grupo ?? "lista"}>
      {grupo != null && grupos && <div className="fin-lista-movel-grupo"><strong>{grupos.titulo(grupo, lista)}</strong>{grupos.resumo && <span>{grupos.resumo(grupo, lista)}</span>}</div>}
      {grupos?.subgrupo && subgrupos.length > 1 ? subgrupos.map(({ grupo: sub, itens: subLista }) => <Fragment key={sub}>
        <div className="fin-lista-movel-subgrupo"><strong>{grupos.subgrupo!.titulo(sub!, subLista)}</strong>{grupos.subgrupo!.resumo && <span>{grupos.subgrupo!.resumo(sub!, subLista)}</span>}</div>
        <ul className="fin-lista-movel" aria-label={`${grupo != null ? grupos.rotulo?.(grupo) ?? `${rotulo}: ${grupo}` : rotulo} · ${sub}`}>{subLista.map(linha)}</ul>
      </Fragment>)
        : <ul className="fin-lista-movel" aria-label={grupo != null && grupos ? grupos.rotulo?.(grupo) ?? `${rotulo}: ${grupo}` : rotulo}>{lista.map(linha)}</ul>}
    </Fragment>)}
    {totais.length > 0 && <dl className="fin-lista-movel-rodape">{totais.map(c => <div key={c.chave}>{c !== principal && c.titulo && <dt>{c.titulo}</dt>}<dd>{rodape![c.chave]}</dd></div>)}</dl>}
  </div>;
}

function ComIconeItem<T>({ item, icone, iconeDe, children }: { item: T; icone?: IconeItem; iconeDe?: (item: T) => IconeItem | undefined; children: React.ReactNode }) {
  const Icone = iconeDe?.(item) ?? icone;
  if (!Icone) return <>{children}</>;
  return <div className="tabela-item-com-icone"><span className="tabela-item-icone" aria-hidden><Icone size={18} aria-hidden /></span><div className="min-w-0">{children}</div></div>;
}
/** Clique que nasceu num controle dentro da linha (link, botão, campo) é dele,
 *  não da linha; selecionar texto ou clicar num portal (menu, diálogo) também
 *  não abre o item. */
function cliqueDeControle(e: React.MouseEvent): boolean {
  if (window.getSelection?.()?.toString()) return true;
  // Menus e diálogos em portal propagam o clique pela árvore do React até a linha.
  if (!(e.currentTarget as Element).contains(e.target as Node)) return true;
  const alvo = (e.target as Element).closest?.("a, button, input, select, textarea, label, summary, [role='button'], [role='checkbox'], [role='link'], [role='menuitem']");
  return !!alvo && alvo !== e.currentTarget && (e.currentTarget as Element).contains(alvo);
}

/** Linha sem `onAbrir`: o clique em qualquer ponto dela faz o mesmo que o link
 *  (ou botão) da coluna principal, para o item inteiro ser clicável em todas as
 *  tabelas. Ctrl/⌘ num link abre em outra aba, como no próprio link. */
const CONTROLE_PRINCIPAL = ":is(a[href], button:not(:disabled))";
function abrirPeloPrincipal(e: React.MouseEvent, seletorPrincipal: string) {
  if (cliqueDeControle(e)) return;
  const alvo = (e.currentTarget as Element).querySelector<HTMLElement>(`${seletorPrincipal} ${CONTROLE_PRINCIPAL}`);
  if (!alvo) return;
  if (alvo instanceof HTMLAnchorElement && (e.metaKey || e.ctrlKey)) { window.open(alvo.href, "_blank", "noopener"); return; }
  alvo.click();
}

const alinhaCelula = (alinhamento?: "esquerda" | "centro" | "direita") => alinhamento === "direita" ? "text-right" : alinhamento === "centro" ? "text-center" : "text-left";

export function TabelaFinanceira<T>({ colunas, itens, chaveDe, onAbrir: onAbrirItem, podeAbrir: podeAbrirItem, destinoDe, classeLinha, rotulo, ancoraDe, rotuloLinha, barraRolagemSuperior = false, compacta = false, filtrosColunas, rodape, ordenacao, icone, iconeDe, movel, grupos, detalhe, editavel = false, vazio, documento = false, titulo }: {
  /** Linha compacta no celular. Sem ela, a linha é montada das colunas;
   *  `false` mantém a tabela com rolagem lateral. */
  movel?: LinhaMovel<T> | false;
  /** Linhas reunidas sob um título (ex.: por dia). */
  grupos?: GruposTabela<T>;
  /** Painel que a linha abre embaixo dela. */
  detalhe?: DetalheTabela<T>;
  /** Células com campos: no celular cada linha vira um formulário curto. */
  editavel?: boolean;
  /** Mensagem quando não há linhas (texto ou um <Empty> com ação). */
  vazio?: React.ReactNode;
  /** Folha para papel/PDF: linhas finas, sem clique; tabela também no celular. */
  documento?: boolean;
  /** Título visível acima da tabela de um documento. */
  titulo?: React.ReactNode;
  /** Mesmo ícone do cartão do item, exibido antes da coluna principal. */
  icone?: IconeItem;
  iconeDe?: (item: T) => IconeItem | undefined;
  ordenacao?: OrdenacaoCabecalho;
  filtrosColunas?: FiltrosColunas;
  /** Totais já calculados pelo chamador, associados às chaves das colunas. */
  rodape?: Partial<Record<string, React.ReactNode>>;
  compacta?: boolean;
  colunas: ColunaTabela<T>[];
  itens: T[];
  chaveDe: (item: T) => React.Key;
  /** Endereço da tela do item: a linha inteira abre essa tela (Ctrl/⌘ abre em outra aba). */
  destinoDe?: (item: T) => string | null | undefined;
  onAbrir?: (item: T) => void;
  /** Quando só algumas linhas têm destino: as demais ficam sem clique nem foco. */
  podeAbrir?: (item: T) => boolean;
  classeLinha?: (item: T) => string;
  ancoraDe?: (item: T) => string;
  /** Nome acessível de cada linha (aria-label da linha e do item no celular). */
  rotuloLinha?: (item: T) => string;
  rotulo: string;
  /** Exibe uma barra horizontal acima da tabela em telas intermediárias. */
  barraRolagemSuperior?: boolean;
}) {
  const onAbrir = onAbrirItem ?? (destinoDe ? (item: T) => { const destino = destinoDe(item); if (destino) navegarPara(destino); } : undefined);
  const podeAbrir = podeAbrirItem ?? (destinoDe ? (item: T) => !!destinoDe(item) : undefined);
  const abrirPorClique = (e: React.MouseEvent, item: T) => {
    if (cliqueDeControle(e)) return;
    const destino = destinoDe?.(item);
    if (destino && (e.metaKey || e.ctrlKey)) { window.open(destino, "_blank", "noopener"); return; }
    onAbrir!(item);
  };
  const larguraMinima = colunas.reduce((soma, coluna) => soma + (coluna.larguraMinima ?? 120), 0);
  const principal = colunas.find((coluna) => coluna.principal) ?? colunas[0];
  const flexivel = colunas.find((coluna) => coluna.larguraFlexivel);
  const consultaRef = useRef<HTMLDivElement>(null);
  const tabelaRef = useRef<HTMLDivElement>(null);
  const barraRef = useRef<HTMLDivElement>(null);
  const telaPequena = useTelaPequena(639);
  const listaMovel = telaPequena && !documento && movel !== false;
  const [temRolagem, setTemRolagem] = useState(false);
  const estadoDetalhe = useDetalhe(chaveDe, detalhe);
  // Largura real da tabela renderizada — colunas com conteúdo longo podem
  // esticar além de `larguraMinima`, então o espaçador da barra precisa
  // medir o scrollWidth de verdade para a barra rolar até o fim.
  const [larguraRolagem, setLarguraRolagem] = useState(larguraMinima);
  useEffect(() => {
    const consulta = consultaRef.current;
    const tabela = tabelaRef.current;
    if (!consulta || !tabela) return;
    const atualizar = () => {
      setTemRolagem(tabela.scrollWidth > tabela.clientWidth + 1);
      setLarguraRolagem(tabela.scrollWidth);
    };
    atualizar();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", atualizar);
      return () => window.removeEventListener("resize", atualizar);
    }
    const observador = new ResizeObserver(atualizar);
    observador.observe(consulta);
    observador.observe(tabela);
    const conteudo = tabela.querySelector("table");
    if (conteudo) observador.observe(conteudo);
    return () => observador.disconnect();
  }, [barraRolagemSuperior, larguraMinima, itens.length, listaMovel]);
  const sincronizarRolagem = (origem: "tabela" | "barra") => {
    const tabela = tabelaRef.current;
    const barra = barraRef.current;
    if (!tabela || !barra) return;
    if (origem === "tabela" && barra.scrollLeft !== tabela.scrollLeft) barra.scrollLeft = tabela.scrollLeft;
    if (origem === "barra" && tabela.scrollLeft !== barra.scrollLeft) tabela.scrollLeft = barra.scrollLeft;
  };
  const roladaPorTeclado = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "ArrowRight") { e.currentTarget.scrollLeft += 96; e.preventDefault(); }
    else if (e.key === "ArrowLeft") { e.currentTarget.scrollLeft -= 96; e.preventDefault(); }
  };
  const tabelaRolavel = temRolagem;
  if (telaPequena && !documento && movel && !grupos && !detalhe && !editavel && !rodape) return itens.length === 0 && vazio != null ? <div className="fin-lista-movel-consulta fin-lista-movel-vazia"><MensagemVazia vazio={vazio} /></div> : <ListaMovel itens={itens} chaveDe={chaveDe} onAbrir={onAbrir} podeAbrir={podeAbrir} classeLinha={classeLinha} ancoraDe={ancoraDe} rotuloLinha={rotuloLinha} rotulo={rotulo} movel={movel} />;
  if (listaMovel) return <ListaMovelColunas colunas={colunas} principal={principal} itens={itens} chaveDe={chaveDe} onAbrir={onAbrir} podeAbrir={podeAbrir} classeLinha={classeLinha} ancoraDe={ancoraDe} rotuloLinha={rotuloLinha} rotulo={rotulo} rodape={rodape} icone={icone} iconeDe={iconeDe} grupos={grupos} detalhe={detalhe} editavel={editavel} vazio={vazio} />;
  const abreLinha = (item: T) => !documento && !!onAbrir && (podeAbrir?.(item) ?? true);
  const densa = compacta || documento;
  const celulaPrincipal = (item: T, coluna: ColunaTabela<T>) => {
    const painel = detalhe ? detalhe.conteudo(item) : null;
    const conteudo = <ComIconeItem item={item} icone={icone} iconeDe={iconeDe}>{coluna.celula(item)}</ComIconeItem>;
    if (!detalhe || detalhe.semAlternador) return conteudo;
    const comDetalhe = temConteudo(painel);
    const aberto = comDetalhe && estadoDetalhe.aberto(item);
    return <div className="fin-detalhe-linha-titulo">
      {comDetalhe ? <button type="button" className="fin-detalhe-alternar" aria-expanded={aberto} aria-controls={idDetalhe(rotulo, chaveDe(item))} aria-label={detalhe.rotulo?.(item) ?? "Ver detalhes"} onClick={e => { e.stopPropagation(); estadoDetalhe.alternar(item); }} onKeyDown={e => e.stopPropagation()}><ChevronRight size={16} aria-hidden className="fin-detalhe-seta" /></button> : <span className="fin-detalhe-espaco" aria-hidden />}
      <div className="min-w-0">{conteudo}</div>
    </div>;
  };
  const linhas = (lista: T[]) => lista.map((item) => {
    const abre = abreLinha(item);
    const painel = detalhe ? detalhe.conteudo(item) : null;
    const aberto = temConteudo(painel) && estadoDetalhe.aberto(item);
    return <Fragment key={chaveDe(item)}><TableRow
      aria-label={rotuloLinha?.(item)} data-ancora={ancoraDe?.(item)} data-detalhe-aberto={aberto || undefined}
      /* linha acionável pelo teclado sem sobrescrever o role="row" — trocar
         por role="button" quebraria a semântica de tabela para leitores de tela */
      {...(abre ? { onClick: (e: React.MouseEvent) => abrirPorClique(e, item), tabIndex: 0, onKeyDown: (e: React.KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onAbrir!(item); } } } : documento || editavel ? {} : { "data-abre-principal": true, onClick: (e: React.MouseEvent) => abrirPeloPrincipal(e, ":scope > [data-fin-principal]") })}
      className={`${abre ? "cursor-pointer hover:bg-muted" : ""} ${classeLinha?.(item) ?? ""}`}
    >{colunas.map((coluna) => <TableCell key={coluna.chave} data-fin-coluna={coluna.chave} data-fin-principal={coluna === principal || undefined} data-fin-acoes={coluna.acoes || undefined} className={`whitespace-normal ${densa ? "px-3 py-2" : "p-4"} align-middle ${alinhaCelula(coluna.alinhamento ?? (coluna.acoes ? "direita" : undefined))}`}>{coluna === principal ? celulaPrincipal(item, coluna) : coluna.celula(item)}</TableCell>)}</TableRow>
    {aberto && <TableRow className="fin-detalhe-painel-linha"><TableCell id={idDetalhe(rotulo, chaveDe(item))} colSpan={colunas.length} className="fin-detalhe-painel whitespace-normal">{painel}</TableCell></TableRow>}
    </Fragment>;
  });
  const grupoLista = gruposDaConsulta(itens, grupos);
  return <div ref={consultaRef} className={`fin-consulta-responsiva ${documento ? "fin-documento" : ""}`} data-fin-editavel={editavel || undefined}>
    {documento && titulo && <div className="fin-documento-titulo">{titulo}</div>}
    {/* A largura disponível determina se todas as colunas cabem. */}
    {barraRolagemSuperior && temRolagem && <div ref={barraRef} role="group" aria-label={`Rolagem horizontal: ${rotulo}`} tabIndex={0} onKeyDown={roladaPorTeclado} className="sticky top-0 z-10 hidden overflow-x-auto border-b border-border bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6f7d68]/40 md:block" onScroll={() => sincronizarRolagem("barra")}>
      <div style={{ width: larguraRolagem, height: 1 }} />
    </div>}
    <div ref={tabelaRef} role={tabelaRolavel ? "region" : undefined} aria-label={tabelaRolavel ? `Rolagem horizontal: ${rotulo}` : undefined} tabIndex={tabelaRolavel ? 0 : undefined} onKeyDown={tabelaRolavel ? roladaPorTeclado : undefined} className={`fin-tabela-desktop overflow-x-auto border-t border-border focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2`} onScroll={() => sincronizarRolagem("tabela")}>
      <Table semContainer data-fin-compacta={densa || undefined} data-fin-documento={documento || undefined} className="fin-tabela w-full text-left text-sm" style={{ minWidth: larguraMinima }}>
        <TableCaption className="sr-only">{rotulo}</TableCaption>
        <colgroup>{colunas.map((coluna) => <col key={coluna.chave} style={{ "--fin-coluna-largura": coluna === (flexivel ?? principal) ? undefined : `${coluna.larguraMinima ?? 120}px`, "--fin-coluna-proporcao": flexivel ? undefined : `${(coluna.larguraMinima ?? 120) / larguraMinima * 100}%` } as CSSProperties} />)}</colgroup>
        <TableHeader className="sticky top-0 z-[1] bg-muted text-[11px] uppercase tracking-[.08em] text-ink-3">
          <TableRow>{colunas.map(coluna => {
            const controle = documento || coluna.acoes ? undefined : coluna.ordenacao ?? ordenacao;
            const ordenavel = !!campoOrdenavel(controle, coluna.chave);
            const filtro = filtrosColunas?.[coluna.chave];
            const cabecalho = coluna.cabecalho ?? (filtro ? <FiltroColunaConsulta titulo={coluna.titulo} {...filtro} /> : undefined);
            const filtroCustomizado = isValidElement<Parameters<typeof FiltroColunaConsulta>[0]>(cabecalho) && cabecalho.type === FiltroColunaConsulta;
            const acoes = ordenavel && cabecalho != null ? filtroCustomizado ? cloneElement(cabecalho, { somenteIcone: true }) : cabecalho : undefined;
            return <CabecalhoColunaOrdenavel as={TableHead} key={coluna.chave} campo={coluna.chave} controle={controle} data-fin-coluna={coluna.chave} acoes={acoes} className={`${densa ? "px-3 py-2" : "p-4"} font-semibold ${alinhaCelula(coluna.alinhamento ?? (coluna.acoes ? "direita" : undefined))}`}>
              {ordenavel ? coluna.titulo : cabecalho ?? coluna.titulo}
            </CabecalhoColunaOrdenavel>;
          })}</TableRow>
        </TableHeader>
        {itens.length === 0 && vazio != null
          ? <TableBody><TableRow className="fin-tabela-vazia"><TableCell colSpan={colunas.length} className="whitespace-normal p-0"><MensagemVazia vazio={vazio} /></TableCell></TableRow></TableBody>
          : grupoLista.map(({ grupo, itens: lista, subgrupos }) => <TableBody key={grupo ?? "linhas"} className="divide-y divide-border" aria-label={grupo != null && grupos ? grupos.rotulo?.(grupo) ?? `${rotulo}: ${grupo}` : undefined}>
            {grupo != null && grupos && <TableRow className="fin-grupo-linha"><TableCell colSpan={colunas.length} className="fin-grupo-titulo whitespace-normal"><strong>{grupos.titulo(grupo, lista)}</strong>{grupos.resumo && <span>{grupos.resumo(grupo, lista)}</span>}</TableCell></TableRow>}
            {grupos?.subgrupo && subgrupos.length > 1 ? subgrupos.map(({ grupo: sub, itens: subLista }) => <Fragment key={sub}>
              <TableRow className="fin-subgrupo-linha"><TableCell colSpan={colunas.length} className="fin-subgrupo-titulo whitespace-normal"><strong>{grupos.subgrupo!.titulo(sub!, subLista)}</strong>{grupos.subgrupo!.resumo && <span>{grupos.subgrupo!.resumo(sub!, subLista)}</span>}</TableCell></TableRow>
              {linhas(subLista)}
            </Fragment>) : linhas(lista)}
          </TableBody>)}
        {rodape && <TableFooter className="fin-tabela-rodape"><TableRow>{colunas.map(coluna => <TableCell key={coluna.chave} className={alinhaCelula(coluna.alinhamento)}>{rodape[coluna.chave] ?? null}</TableCell>)}</TableRow></TableFooter>}
      </Table>
    </div>
  </div>;
}
