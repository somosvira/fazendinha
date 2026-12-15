import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, FileText, Link2, ClipboardList, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { navegarPara } from "../../../router";
import "./modal-historia-ciclo.css";

export type AbaHistoria = "assunto" | "vinculos" | "registro";

export const ContextoModalHistoria = createContext<{
  animal?: string;
  vinculos?: ReactNode;
  aba: AbaHistoria;
  selecionarAba: (aba: AbaHistoria) => void;
  voltar?: () => void;
  focoVinculo?: string;
  acionador: HTMLElement | null;
} | null>(null);

export function VinculoModalHistoria({ titulo, motivo, metadado, id, href, onAbrir }: {
  titulo: string;
  motivo: string;
  metadado?: string;
  id?: string;
} & ({ href: string; onAbrir?: never } | { href?: never; onAbrir: (acionador: HTMLButtonElement) => void })) {
  const conteudo = <>
    <span>
      <small>{motivo}</small>
      <strong>{titulo}</strong>
      {metadado && <small>{metadado}</small>}
    </span>
    <ChevronRight size={18} aria-hidden="true"/>
  </>;
  function abrirLink(evento: MouseEvent<HTMLAnchorElement>) {
    if (!href || evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
    evento.preventDefault();
    navegarPara(href);
  }
  return href ? <a className="modal-historia-vinculo" href={href} onClick={abrirLink} data-vinculo={id}>{conteudo}</a>
    : <button className="modal-historia-vinculo" type="button" data-vinculo={id} onClick={e => onAbrir?.(e.currentTarget)}>{conteudo}</button>;
}

export function PainelHistoria({ titulo, icone: Icone = ClipboardList, aberto, aoAlterar, children }: {
  titulo: string;
  icone?: LucideIcon;
  aberto?: boolean;
  aoAlterar?: (aberto: boolean) => void;
  children: ReactNode;
}) {
  return <Collapsible className="historia-painel" open={aberto} onOpenChange={aoAlterar}>
    <CollapsibleTrigger type="button">
      <Icone size={18} aria-hidden="true"/>
      {titulo}
      <span><ChevronDown size={17} aria-hidden="true"/></span>
    </CollapsibleTrigger>
    <CollapsibleContent>{children}</CollapsibleContent>
  </Collapsible>;
}

export function ModalHistoriaCiclo({
  titulo, animal, sintese, complemento, acaoSintese, assunto, children, vinculos, registro, acoes, fechar,
  elevado = false, aoVoltar, retornoFoco,
}: {
  titulo: string;
  animal?: string;
  sintese: string;
  complemento?: string;
  acaoSintese?: ReactNode;
  assunto: string;
  children: ReactNode;
  vinculos?: ReactNode;
  registro: ReactNode;
  acoes?: ReactNode;
  fechar: () => void;
  elevado?: boolean;
  aoVoltar?: () => void;
  retornoFoco?: HTMLElement | null;
}) {
  const contexto = useContext(ContextoModalHistoria);
  const [abaLocal, setAbaLocal] = useState<AbaHistoria>("assunto");
  const temVinculos = Boolean(vinculos || contexto?.vinculos);
  const selecionada = contexto?.aba ?? abaLocal;
  const aba = selecionada === "vinculos" && !temVinculos ? "assunto" : selecionada;
  const painel = useRef<HTMLDivElement>(null);
  const selecionar = contexto?.selecionarAba ?? setAbaLocal;
  const foco = contexto?.focoVinculo;
  const voltar = aoVoltar ?? contexto?.voltar;

  const focarVinculo = useCallback(() => {
    if (!foco || aba !== "vinculos") return false;
    const elemento = Array.from(painel.current?.querySelectorAll<HTMLElement>("[data-vinculo]") ?? [])
      .find(el => el.dataset.vinculo === foco);
    elemento?.focus();
    return Boolean(elemento);
  }, [aba, foco]);

  useLayoutEffect(() => {
    if (!foco || aba !== "vinculos") return;
    const quadro = requestAnimationFrame(focarVinculo);
    return () => cancelAnimationFrame(quadro);
  }, [aba, foco, focarVinculo]);

  return <DialogFinanceiro
    titulo={titulo} eyebrow={animal ?? contexto?.animal} onClose={fechar}
    className={`modal-historia-ciclo max-w-3xl ${elevado ? "z-[1220]" : ""}`}
    elevado={elevado} retornoFoco={retornoFoco ?? contexto?.acionador}
    focoAoAbrir={evento => {
      const titulo = (evento.target as HTMLElement | null)?.querySelector<HTMLElement>('[data-slot="dialog-title"]');
      if (!titulo) return;
      evento.preventDefault();
      if (!focarVinculo()) {
        titulo.tabIndex = -1;
        titulo.focus({ preventScroll: true });
      }
    }}
    rodape={<div className="modal-historia-rodape">
      {voltar && <Button type="button" variant="outline" onClick={voltar}><ArrowLeft aria-hidden="true"/>Voltar</Button>}
      <div>{acoes}<Button type="button" variant="outline" onClick={fechar}>Fechar registro</Button></div>
    </div>}>
    <div className="modal-historia-corpo">
      <div className="modal-historia-sintese">
        <div><strong>{sintese}</strong>{complemento && <span>{complemento}</span>}</div>
        {acaoSintese}
      </div>
      <section aria-label={assunto} className="modal-historia-assunto">{children}</section>
      {temVinculos && <PainelHistoria titulo="Vínculos" icone={Link2} aberto={aba === "vinculos"}
        aoAlterar={aberto => selecionar(aberto ? "vinculos" : "assunto")}>
        <div ref={painel}>{contexto?.vinculos}{vinculos}</div>
      </PainelHistoria>}
      <PainelHistoria titulo="Registro" icone={FileText} aberto={aba === "registro"}
        aoAlterar={aberto => selecionar(aberto ? "registro" : "assunto")}>
        {registro}
      </PainelHistoria>
    </div>
  </DialogFinanceiro>;
}
