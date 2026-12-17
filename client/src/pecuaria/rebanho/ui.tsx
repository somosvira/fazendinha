import { BarraConsulta } from "@/financeiro/BarraConsulta";
import { SelectCampo } from "@/financeiro/SelectCampo";
// Peças compartilhadas pelas telas do Rebanho que NÃO existem no financeiro
// (as que existem — PaginaFinanceira, PageHeader, Panel, Modal, TabelaFinanceira,
// etc. — vêm de client/src/financeiro/financeiro-ui.tsx e devem ser importadas
// de lá, não recriadas aqui).

import { useCallback, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { X, TriangleAlert } from "lucide-react";
import { useToast } from "../../components/Toast";
import { Button, CabecalhoTabela, ErrorBox, Paginacao as PaginacaoFinanceira, Panel, Pill } from "../../financeiro/financeiro-ui";
import { classeInput, PainelCadastro } from "../../financeiro/PainelCadastro";
import { desfazerMovimentacao, RebanhoApiError } from "./api";
import { fracaoReduzida, PRESETS_FRACAO, somaFracoes } from "./lib/composicao";
import type { CatalogoRaca, CategoriaOrigem, CategoriaRef, ComposicaoItemInput } from "./types";

function mensagemErro(e: unknown): string {
  return e instanceof RebanhoApiError ? e.message : e instanceof Error ? e.message : String(e);
}

/**
 * Toast "N animais movimentados" com ação "Desfazer", igual ao que já existia só em
 * DetalheLote.tsx — extraído para ListaAnimais.tsx, ListaLotes.tsx e DetalheAnimal.tsx
 * mostrarem o mesmo aviso (K8). Quem chama só precisa recarregar seus próprios dados
 * (animais, painel, histórico…) depois de mover; o desfazer usa o mesmo `recarregar`.
 */
export function useAoMovimentarComToast(recarregar: () => Promise<void>) {
  const toast = useToast();
  return useCallback(async (resultado: { movimentacaoId: string; movidos: number }) => {
    await recarregar();
    toast.success(
      `${resultado.movidos} ${resultado.movidos === 1 ? "animal movimentado" : "animais movimentados"}`,
      undefined,
      { action: { label: "Desfazer", onClick: () => {
        void desfazerMovimentacao(resultado.movimentacaoId, "Desfeito logo após a movimentação")
          .then(() => recarregar())
          .catch((e) => toast.error("Não foi possível desfazer", mensagemErro(e)));
      } } },
    );
  }, [recarregar, toast]);
}

/** Mostra somente a categoria vigente; a comparação com o cálculo fica na ajuda. */
export function CategoriaPill({ categoria, categoriaOrigem, categoriaCalculada }: {
  categoria: CategoriaRef | null;
  categoriaOrigem: CategoriaOrigem;
  categoriaCalculada?: CategoriaRef | null;
}) {
  if (categoriaOrigem === "SEM_CATEGORIA" || !categoria) return <Pill>Sem categoria</Pill>;
  const manual = categoriaOrigem === "MANUAL";
  return <span className="inline-flex items-center gap-1.5" title={manual ? `cálculo: ${categoriaCalculada?.nome ?? "sem categoria"}` : undefined}>
    <Pill>{categoria.nome}</Pill>
  </span>;
}

/** Card de seção da ficha do animal: cabeçalho com ícone + título (e uma ação opcional à direita,
 *  ex. "Desfazer última movimentação") separado do conteúdo por uma régua — cada bloco de dados
 *  fica visualmente isolado e identificável pelo ícone. */
export function CardFicha({ icon: Icon, titulo, acao, children, className = "", tabela = false }: {
  icon: LucideIcon;
  titulo: string;
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Cabeçalho compartilhado e tabela junto às bordas do painel. */
  tabela?: boolean;
}) {
  return <Panel className={`pec-card-ficha min-w-0 overflow-hidden ${className}`}>
    {tabela ? <CabecalhoTabela titulo={titulo} acao={acao} icon={Icon} /> : <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
      <h2 className="flex items-center gap-2.5 text-sm font-semibold text-ink">
        <span aria-hidden="true" className="pec-icone shrink-0"><Icon size={16} /></span>
        {titulo}
      </h2>
      {acao}
    </header>}
    <div className={tabela ? "" : "p-5"}>{children}</div>
  </Panel>;
}

/** Par rótulo/valor da ficha, com ícone pequeno à esquerda. */
export function DadoFicha({ icon: Icon, rotulo, children }: { icon: LucideIcon; rotulo: string; children: ReactNode }) {
  return <div className="flex min-w-0 items-start gap-2.5">
    <Icon aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-ink-3" />
    <div className="min-w-0"><dt className="text-xs text-ink-3">{rotulo}</dt><dd className="mt-0.5 break-words text-sm text-ink">{children}</dd></div>
  </div>;
}

/** Faixa de destaque (valor atual) dentro de um CardFicha — ex. "Recria · desde 10/01/2026". */
export function DestaqueFicha({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-border bg-surface-2 px-4 py-3 text-sm">{children}</div>;
}

/** Leva o usuário até o campo com problema: rola até ele (centralizado) e foca — mesmo
 *  comportamento do FormOperacao do financeiro. Roda no próximo frame para o campo já ter
 *  recebido `aria-invalid`/mensagem do render que marcou o erro. */
export function rolarParaCampo(elementId: string) {
  requestAnimationFrame(() => {
    const elemento = document.getElementById(elementId);
    elemento?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    elemento?.focus?.({ preventScroll: true });
  });
}

/** Container da barra de busca/filtros no topo de um Panel — mesma moldura da
 *  lista de Operações financeiras (borda inferior + padding). Os filtros em si
 *  (input de busca, selects) ficam com quem chama. */
export function BarraFiltros({ children }: { children: ReactNode }) {
  return <BarraConsulta>{children}</BarraConsulta>;
}

/** Adaptador de compatibilidade para as telas pecuárias. A implementação, os
 * controles e o comportamento responsivo são únicos e ficam no componente
 * compartilhado do Financeiro. */
export function Paginacao({ paginaAtual, totalPaginas, totalItens, itensPorPagina, onPaginaChange, onItensPorPaginaChange, opcoesPorPagina, rotulo, idSelect }: {
  paginaAtual: number;
  totalPaginas: number;
  totalItens: number;
  itensPorPagina: number;
  onPaginaChange: (pagina: number) => void;
  onItensPorPaginaChange?: (tamanho: number) => void;
  opcoesPorPagina?: readonly number[];
  /** substantivo no plural para o texto de contagem, ex. "animais", "operações" */
  rotulo: string;
  idSelect: string;
}) {
  return <PaginacaoFinanceira pagina={paginaAtual} totalPaginas={Math.max(1, totalPaginas)} total={totalItens} porPagina={itensPorPagina} rotulo={`Paginação de ${rotulo}`} substantivo={rotulo} idSelect={idSelect} onPagina={onPaginaChange} onPorPagina={onItensPorPaginaChange} opcoesPorPagina={opcoesPorPagina} />;
}

/** Sub-abas sublinhadas genéricas — mesmo visual das abas de Configurações
 *  financeiras e da navegação principal do Rebanho (`NavRebanho`), mas
 *  parametrizadas para uso local dentro de uma tela (ex.: Lotes · Raças ·
 *  Motivos de baixa em Cadastros). */
export function SubAbas<T extends string>({ abas, ativa, onSelecionar }: {
  abas: { valor: T; rotulo: string; icon?: LucideIcon }[];
  ativa: T;
  onSelecionar: (valor: T) => void;
}) {
  return <div className="mt-6 flex gap-2 overflow-x-auto border-b border-border">
    {abas.map(({ valor, rotulo, icon: Icon }) => <button key={valor} type="button" onClick={() => onSelecionar(valor)} className={`flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold ${ativa === valor ? "border-mast text-ink" : "border-transparent text-ink-3"}`}>{Icon && <Icon size={16} className="shrink-0" />}{rotulo}</button>)}
  </div>;
}

/** Editor de composição racial: raça + fração em 64 avos, com pré-sets e
 *  validação de soma <= 64 (mesma regra de lib/composicao.ts). Usado no
 *  cadastro do animal e na edição de composição. */
export function CampoComposicao({ racas, itens, onChange, erro, limite64 = 64, idBase = "composicao" }: {
  racas: CatalogoRaca[];
  itens: ComposicaoItemInput[];
  onChange: (itens: ComposicaoItemInput[]) => void;
  erro?: string;
  limite64?: number;
  /** prefixo dos ids (`<idBase>-raca-N`, `<idBase>-fracao-N`) */
  idBase?: string;
}) {
  const soma = somaFracoes(itens);
  const atualizar = (indice: number, patch: Partial<ComposicaoItemInput>) =>
    onChange(itens.map((item, i) => (i === indice ? { ...item, ...patch } : item)));
  const remover = (indice: number) => onChange(itens.filter((_, i) => i !== indice));
  const adicionar = () => onChange([...itens, { racaId: "", fracao64: 0 }]);

  return <div className="space-y-3">
    {itens.map((item, indice) => <div key={indice} className="flex flex-wrap items-end gap-3 rounded-lg border border-border p-3">
      <div className="min-w-[180px] flex-1 text-sm font-medium">
        <label htmlFor={`${idBase}-raca-${indice}`}>Raça</label>
        <SelectCampo id={`${idBase}-raca-${indice}`} className={classeInput} value={item.racaId} onValueChange={(valorSelecionado) => atualizar(indice, { racaId: valorSelecionado })}>
          <option value="">Selecione</option>
          {racas.map((raca) => <option key={raca.id} value={raca.id}>{raca.nome} ({raca.sigla})</option>)}
        </SelectCampo>
      </div>
      <div className="w-28 text-sm font-medium">
        <label htmlFor={`${idBase}-fracao-${indice}`}>Fração (/64)</label>
        <input id={`${idBase}-fracao-${indice}`} type="number" min={1} max={limite64} className={classeInput} value={item.fracao64 || ""} onChange={(e) => atualizar(indice, { fracao64: Number(e.target.value) })} />
      </div>
      {item.fracao64 >= 1 && item.fracao64 <= 64 && <span className="pb-2.5 text-sm font-semibold text-ink" aria-label={`Fração reduzida ${fracaoReduzida(item.fracao64)}`}>= {fracaoReduzida(item.fracao64)}</span>}
      <div className="flex flex-wrap gap-1 pb-0.5">
        {PRESETS_FRACAO.filter((preset) => preset.fracao64 <= limite64).map((preset) => <button key={preset.label} type="button" onClick={() => atualizar(indice, { fracao64: preset.fracao64 })} className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-ink-2 hover:bg-surface-2">{preset.label}</button>)}
      </div>
      <button type="button" onClick={() => remover(indice)} aria-label="Remover raça da composição" className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-destructive"><X size={16} /></button>
    </div>)}
    <Button secondary onClick={adicionar}>Adicionar raça</Button>
    <p className={`text-xs ${soma > limite64 ? "font-semibold text-destructive" : "text-ink-3"}`}>Soma atual: {soma > 0 && soma <= 64 ? `${fracaoReduzida(soma)} (${soma}/64)` : `${soma}/64`}{soma > limite64 ? ` — reduza para no máximo ${limite64}/64` : ""}</p>
    {erro && <p role="alert" className="text-xs text-destructive">{erro}</p>}
  </div>;
}

/** Modal de ação irreversível com motivo obrigatório (>= 5 caracteres) — mesmo
 *  padrão do estorno em OperacaoFinanceiraDetalhe.tsx: caixa de impacto (op.),
 *  textarea de motivo e botões Manter/Confirmar. Usado em baixa, estorno de
 *  baixa e "excluir cadastro" do animal. */
export function ModalMotivo({ titulo, eyebrow, resumo, impacto, risco = true, icone = TriangleAlert, labelMotivo = "Motivo", labelConfirmar, confirmando, erro, onConfirmar, onFechar }: {
  titulo: string;
  eyebrow: string;
  resumo?: ReactNode;
  impacto?: ReactNode;
  icone?: LucideIcon;
  risco?: boolean;
  labelMotivo?: string;
  labelConfirmar: string;
  confirmando: boolean;
  erro?: string | null;
  onConfirmar: (motivo: string) => void;
  onFechar: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  return <PainelCadastro aberto titulo={titulo} subtitulo={eyebrow} icon={icone} tom={risco ? "perigo" : "primario"}
    onFechar={onFechar} bloqueado={confirmando} rodape={fechar => <>
      <Button secondary disabled={confirmando} onClick={fechar}>Cancelar</Button>
      <Button danger={risco} disabled={confirmando || motivo.trim().length < 5} onClick={() => onConfirmar(motivo.trim())}>
        {confirmando ? "Salvando…" : labelConfirmar}
      </Button>
    </>}>
    <ErrorBox erro={erro ?? null} />
    {resumo}
    {impacto && <div className={risco ? "rounded-lg bg-[color:var(--fin-danger-bg)] p-3 text-sm text-red-950" : "text-sm"}>{impacto}</div>}
    <label className="grid gap-1 text-sm font-medium">{labelMotivo} *
      <textarea aria-label={labelMotivo} aria-required="true" minLength={5} maxLength={300} disabled={confirmando}
        value={motivo} onChange={e => setMotivo(e.target.value)} className="min-h-24 w-full rounded-lg border border-border bg-card p-3 font-normal" />
      <span className="text-sm font-normal text-muted-foreground">Mínimo de 5 caracteres.</span>
    </label>
  </PainelCadastro>;
}
