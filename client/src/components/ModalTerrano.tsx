import { useLayoutEffectNoNavegador } from "@/lib/useLayoutEffectNoNavegador";
import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";
import { createContext, useContext, useRef, type ComponentPropsWithoutRef, type PointerEvent, type ReactNode, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import "./modal-terrano.css";

/** O contexto da ficha atravessa os portais. Uma janela filha pode identificar outro registro ou omitir a identificação com null. */
export const ContextoModaisFicha = createContext<string | undefined>(undefined);

export type TomModal = "primario" | "azul" | "violeta" | "ambar" | "perigo";
/** compacta: confirmação e poucos campos · padrao: formulário e detalhe · ampla: tabela · maxima: tabela larga ou duas colunas. */
export type LarguraModal = "compacta" | "padrao" | "ampla" | "maxima";

type ConteudoDialogo = Omit<ComponentPropsWithoutRef<typeof DialogContent>, "title" | "children" | "showCloseButton">;

export type ModalTerranoProps = ConteudoDialogo & {
  aberto?: boolean;
  titulo: ReactNode;
  /** Identifica o registro em uma linha abaixo do título: animal, período, produto. */
  contexto?: ReactNode;
  icone: LucideIcon;
  tom?: TomModal;
  largura?: LarguraModal;
  onFechar: () => void;
  /** Gravação em andamento: X, Escape e clique fora não fecham. */
  bloqueado?: boolean;
  mostrarFechar?: boolean;
  rotuloFechar?: string;
  rodape?: ReactNode;
  /** Botão que abre o modal, quando ele não é controlado só por estado. */
  gatilho?: ReactNode;
  onAbrir?: () => void;
  /** Ao mudar, leva o foco ao título e recupera a rolagem daquela etapa. */
  etapa?: string;
  /** Conteúdo que controla a própria rolagem e ocupa o corpo de borda a borda (buscas, prévias). */
  corpoLivre?: boolean;
  /** Conteúdo com abas: o modal mantém a altura ao trocar de aba e só o corpo rola. */
  alturaFixa?: boolean;
  refTitulo?: Ref<HTMLHeadingElement>;
  refConteudo?: Ref<HTMLDivElement>;
  children?: ReactNode;
};

/** Botão com texto cortado mostra o rótulo inteiro ao passar o mouse. */
function mostrarTextoCortado(evento: PointerEvent<HTMLDivElement>) {
  const botao = evento.target instanceof Element ? evento.target.closest<HTMLElement>('[data-slot="button"]') : null;
  if (!botao || (botao.hasAttribute("title") && botao.title !== botao.dataset.dicaAutomatica)) return;
  if (botao.scrollWidth > botao.clientWidth) {
    botao.title = botao.textContent ?? "";
    botao.dataset.dicaAutomatica = botao.title;
  } else {
    botao.removeAttribute("title");
    delete botao.dataset.dicaAutomatica;
  }
}

/** Padrão único dos modais: ícone, título e contexto no topo; corpo rolável; ações sempre à vista no rodapé. */
export function ModalTerrano({
  aberto = true, titulo, contexto: contextoProprio, icone: Icone, tom = "primario", largura = "padrao", onFechar, bloqueado = false,
  mostrarFechar = true, rotuloFechar = "Fechar", rodape, gatilho, onAbrir, etapa, corpoLivre = false, alturaFixa = false, refTitulo, refConteudo,
  children, className, onEscapeKeyDown, ...conteudo
}: ModalTerranoProps) {
  const ficha = useContext(ContextoModaisFicha);
  const contexto = contextoProprio === undefined ? ficha : contextoProprio;
  const corpo = useRef<HTMLDivElement>(null);
  const etapaAnterior = useRef(etapa);
  const alturaAnterior = useRef(0);
  const posicoes = useRef(new Map<string | undefined, number>());

  useLayoutEffectNoNavegador(() => {
    const modal = corpo.current?.parentElement;
    if (!modal || !corpo.current) return;
    if (etapaAnterior.current === etapa) { alturaAnterior.current = modal.offsetHeight; return; }
    // A etapa seguinte pode ser mais curta: o modal não encolhe no meio do percurso.
    if (alturaAnterior.current) modal.style.minHeight = `min(${alturaAnterior.current}px, calc(100dvh - 40px))`;
    etapaAnterior.current = etapa;
    const tituloAtual = modal.querySelector<HTMLElement>('[data-slot="dialog-title"]');
    tituloAtual?.focus({ preventScroll: true });
    corpo.current.scrollTop = posicoes.current.get(etapa) ?? 0;
  });

  return <Dialog open={aberto} onOpenChange={abrir => { if (abrir) onAbrir?.(); else if (!bloqueado) onFechar(); }}>
    {gatilho && <DialogTrigger asChild>{gatilho}</DialogTrigger>}
    <DialogContent
      {...(contexto ? {} : { "aria-describedby": undefined })}
      {...conteudo}
      ref={refConteudo}
      showCloseButton={false}
      data-ficha={ficha ? "individual" : undefined}
      data-tom={tom}
      data-largura={largura}
      data-altura={alturaFixa ? "fixa" : undefined}
      className={cn("modal-terrano", className)}
      onEscapeKeyDown={evento => { if (bloqueado) evento.preventDefault(); else onEscapeKeyDown?.(evento); }}
    >
      <DialogHeader className="modal-terrano-cabecalho">
        <span className="modal-terrano-icone" aria-hidden="true"><Icone /></span>
        <div className="min-w-0">
          <DialogTitle ref={refTitulo} tabIndex={-1}>{titulo}</DialogTitle>
          {contexto && <DialogDescription className="modal-terrano-contexto">{contexto}</DialogDescription>}
        </div>
      </DialogHeader>
      <div className="modal-terrano-corpo" data-livre={corpoLivre || undefined} ref={corpo}
        onScroll={evento => { posicoes.current.set(etapa, evento.currentTarget.scrollTop); }}>{children}</div>
      {rodape && <div className="modal-terrano-rodape" data-slot="dialog-footer" onPointerOver={mostrarTextoCortado}>{rodape}</div>}
      {mostrarFechar && <DialogClose asChild>
        <Button type="button" variant="ghost" size="icon" data-slot="dialog-close" className="modal-terrano-fechar" aria-label={rotuloFechar} disabled={bloqueado}>
          <X aria-hidden="true" />
        </Button>
      </DialogClose>}
    </DialogContent>
  </Dialog>;
}
