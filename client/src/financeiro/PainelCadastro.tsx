import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert, type LucideIcon } from "lucide-react";
import { AjudaCampo } from "@/components/Dica";

export function PainelCadastro({ aberto, titulo, subtitulo, onFechar, children, rodape, largura = "sm:max-w-3xl", compacto = false, bloqueado = false, alteracoesExternas = false, detectarAlteracoes = true, rascunhoPersistido = false, camada = "padrao", erroRodape, mostrarFechar = true, className, onOpenAutoFocus }: {
  erroRodape?: string | null;
  mostrarFechar?: boolean;
  className?: string;
  onOpenAutoFocus?: (evento: Event) => void;
  camada?: "padrao" | "sobreDetalhe";
  aberto: boolean;
  titulo: string;
  subtitulo?: ReactNode;
  onFechar: () => void;
  children: ReactNode;
  rodape: ReactNode | ((fechar: () => void) => ReactNode);
  /** classe Tailwind de largura máxima do painel — mais largo para conteúdo com tabela (ex.: seletor de animais). */
  largura?: string;
  compacto?: boolean;
  bloqueado?: boolean;
  alteracoesExternas?: boolean;
  /** Desative quando o chamador controla o rascunho completo, inclusive os valores preenchidos pela consulta. */
  detectarAlteracoes?: boolean;
  rascunhoPersistido?: boolean;
  /** Mantido por compatibilidade e ignorado: o título do painel não leva ícone. */
  icon?: LucideIcon;
}) {
  const sobreDetalhe = camada === "sobreDetalhe";
  const overlay = sobreDetalhe ? "z-[1290]" : "z-[1090]";
  const conteudoCamada = sobreDetalhe ? "z-[1300]" : "z-[1100]";
  const alterado = useRef(false);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const fechar = () => { if (bloqueado) return; if (!rascunhoPersistido && (alterado.current || alteracoesExternas)) setConfirmarSaida(true); else onFechar(); };
  const corpo = <div className="min-h-0 flex-1 overflow-y-auto p-4" onChangeCapture={(e) => {
    if (detectarAlteracoes && e.target instanceof Element && !e.target.closest("[data-controle-de-exibicao]")) alterado.current = true;
  }}>{children}</div>;
  const confirmar = <ConfirmDialog camada={camada} open={confirmarSaida} title="Descartar alterações?" message="Os dados preenchidos não serão salvos." confirmLabel="Descartar alterações" cancelLabel="Continuar editando" tone="danger" processando={bloqueado} onConfirm={() => { if (!bloqueado) onFechar(); }} onCancel={() => setConfirmarSaida(false)} />;
  return <><Dialog open={aberto} onOpenChange={v => { if (!v) fechar(); }}>
    <DialogContent showCloseButton={mostrarFechar} onOpenAutoFocus={onOpenAutoFocus} className={`financeiro-colorido fin-cadastro-dialog ${conteudoCamada} flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 ${compacto ? "max-w-lg" : largura} ${className ?? ""}`} overlayClassName={overlay} onEscapeKeyDown={e => { if (bloqueado) e.preventDefault(); }}>
      <DialogHeader className="fin-cabecalho shrink-0 border-b border-border p-5 pr-12"><DialogTitle>{titulo}</DialogTitle><DialogDescription className={subtitulo ? "text-sm" : "sr-only"}>{subtitulo ?? titulo}</DialogDescription></DialogHeader>
      {corpo}<DialogFooter className="shrink-0 border-t border-border bg-card p-4">{erroRodape !== undefined ? <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center"><p role={erroRodape ? "alert" : undefined} className="flex min-w-0 flex-1 items-start gap-1.5 text-sm text-destructive">{erroRodape && <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />}{erroRodape}</p><div className="flex shrink-0 justify-end gap-2">{typeof rodape === "function" ? rodape(fechar) : rodape}</div></div> : typeof rodape === "function" ? rodape(fechar) : rodape}</DialogFooter>
    </DialogContent>
  </Dialog>{confirmar}</>;


}

/* Rótulo + controle + mensagem de erro junto ao campo. O controle recebe
 * `id`, `aria-invalid` e `aria-describedby` via render prop para ficar ligado
 * à mensagem sem o chamador ter que repetir a fiação. */
export const classeInput = "mt-1.5 block w-full rounded-lg border border-border bg-card p-2.5 font-normal disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-3 aria-[invalid=true]:border-destructive";

export function CampoFormulario({ id, rotulo, erro, ajuda, children, acaoAoLado, obrigatorio = false }: {
  id: string;
  rotulo: string;
  erro?: string;
  ajuda?: string;
  obrigatorio?: boolean;
  acaoAoLado?: ReactNode;
  children: (props: { id: string; "aria-label": string; "aria-invalid": boolean; "aria-describedby": string | undefined }) => ReactNode;
}) {
  const descricao = [erro && `${id}-erro`, ajuda && `${id}-ajuda`].filter(Boolean).join(" ") || undefined;
  const controle = children({ id, "aria-label": rotulo, "aria-invalid": Boolean(erro), "aria-describedby": descricao });
  return <div className="text-sm font-medium">
    <span className="campo-formulario-rotulo inline-flex min-h-6 items-center gap-1"><label htmlFor={id}>{rotulo}{obrigatorio && <span aria-hidden="true"> *</span>}</label>{ajuda && <AjudaCampo texto={ajuda} rotulo={`Ajuda: ${rotulo}`} />}</span>
    {acaoAoLado ? <div className="grid items-center gap-3 sm:grid-cols-2 sm:gap-4">{controle}<div className="sm:mt-1.5">{acaoAoLado}</div></div> : controle}
    {erro && <p id={`${id}-erro`} role="alert" className="mt-1 flex items-start gap-1.5 text-xs font-normal leading-5 text-destructive"><CircleAlert size={14} className="mt-[3px] shrink-0" aria-hidden />{erro}</p>}
    {ajuda && <p id={`${id}-ajuda`} className="sr-only">{ajuda}</p>}
  </div>;
}

/** Aguarda a abertura de seções com erro antes de levar foco ao primeiro campo inválido. */
export function useErrosCadastro(erros: Record<string, string>, erroGeral: string | null) {
  const formulario = useRef<HTMLFormElement>(null);
  const mensagem = erroGeral ?? Object.values(erros)[0] ?? null;
  useEffect(() => {
    if (!mensagem) return;
    let segundoQuadro = 0;
    const quadro = requestAnimationFrame(() => {
      segundoQuadro = requestAnimationFrame(() => {
        const alvo = formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]');
        if (!alvo) return;
        const foco = alvo.matches('input, button, select, textarea') ? alvo
          : alvo.querySelector<HTMLElement>('[role="checkbox"]') ?? alvo.querySelector<HTMLElement>('input, button, select, textarea') ?? alvo;
        if (!foco.matches('input, button, select, textarea')) foco.tabIndex = -1;
        foco.focus({ preventScroll: true });
        alvo.scrollIntoView({ block: "center", behavior: "instant" });
      });
    });
    return () => { cancelAnimationFrame(quadro); cancelAnimationFrame(segundoQuadro); };
  }, [erros, erroGeral, mensagem]);
  return { formulario, mensagem };
}
