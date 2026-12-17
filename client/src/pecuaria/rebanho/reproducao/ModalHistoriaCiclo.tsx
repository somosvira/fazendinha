import { createContext, useCallback, useContext, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, FileText, History, ClipboardList, Baby, ScanHeart, Syringe, HeartPulse, ShieldAlert, CalendarClock, type LucideIcon } from "lucide-react";
import type { TomModal } from "@/components/ModalTerrano";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { navegarPara } from "../../../router";
import "./modal-historia-ciclo.css";

const icones: Record<string, LucideIcon> = {
  Tentativa: Syringe, Avaliação: ScanHeart, Gestação: HeartPulse, Restrição: ShieldAlert,
  Protocolo: ClipboardList, Acompanhamento: CalendarClock, Parto: Baby, Declaração: Baby, Cria: Baby,
};

const tons: Record<string, TomModal | undefined> = {
  Tentativa: "azul", Avaliação: "violeta", Gestação: "violeta", Parto: "ambar", Declaração: "ambar", Cria: "ambar", Restrição: "ambar",
};

export const ContextoModalHistoria = createContext<{
  animal?: string;
  vinculos?: ReactNode;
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
  titulo, animal, dataCabecalho, sintese, complemento, acaoSintese, assunto, children, vinculos, registro, aposRegistro, acoes, fechar,
  elevado = false, aoVoltar, retornoFoco, icone, ocultarSintese = false,
}: {
  titulo: string;
  animal?: string;
  dataCabecalho?: string;
  sintese: string;
  complemento?: string;
  acaoSintese?: ReactNode;
  assunto: string;
  children: ReactNode;
  vinculos?: ReactNode;
  registro: ReactNode;
  aposRegistro?: ReactNode;
  acoes?: ReactNode;
  fechar: () => void;
  elevado?: boolean;
  icone?: LucideIcon;
  ocultarSintese?: boolean;
  aoVoltar?: () => void;
  retornoFoco?: HTMLElement | null;
}) {
  const contexto = useContext(ContextoModalHistoria);
  const parto = assunto === "Parto" || assunto === "Declaração";
  const temVinculos = Boolean(vinculos || contexto?.vinculos);
  const painel = useRef<HTMLDivElement>(null);
  const foco = contexto?.focoVinculo;
  const voltar = aoVoltar ?? contexto?.voltar;

  const focarVinculo = useCallback(() => {
    if (!foco) return false;
    const elemento = Array.from(painel.current?.querySelectorAll<HTMLElement>("[data-vinculo]") ?? [])
      .find(el => el.dataset.vinculo === foco);
    elemento?.focus();
    return Boolean(elemento);
  }, [foco]);

  useLayoutEffect(() => {
    if (!foco) return;
    const quadro = requestAnimationFrame(focarVinculo);
    return () => cancelAnimationFrame(quadro);
  }, [foco, focarVinculo]);

  const dados = <section className="historia-registro" aria-label="Dados do registro">
    {!parto && <h3><FileText aria-hidden="true" size={17}/>Dados do registro</h3>}
    {registro}
  </section>;

  return <DialogFinanceiro
    titulo={titulo} eyebrow={[dataCabecalho, animal ?? contexto?.animal].filter(Boolean).join(" · ")} onClose={fechar}
    icon={icone ?? icones[assunto] ?? FileText} tomIcone={tons[assunto]}
    className={`modal-historia-ciclo ${parto ? "historia-parto" : ""} ${elevado ? "z-[1220]" : ""}`}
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
    rodape={(voltar || acoes) && <div className="modal-historia-rodape">
      {voltar && <Button type="button" variant="outline" onClick={voltar}><ArrowLeft aria-hidden="true"/>Voltar</Button>}
      {acoes && <div>{acoes}</div>}
    </div>}>
    <div className="modal-historia-corpo">
      {assunto === "Declaração" && dados}
      {!ocultarSintese && <div className="modal-historia-sintese">
        <div><strong>{sintese}</strong>{complemento && <span>{complemento}</span>}</div>
        {acaoSintese}
      </div>}
      <section aria-label={assunto} className="modal-historia-assunto">{children}</section>
      {assunto !== "Declaração" && dados}
      {aposRegistro}
      {temVinculos && <section className="historia-relacionados" aria-label="Eventos relacionados">
        <h3><History size={17} aria-hidden="true"/>Eventos relacionados</h3>
        <div ref={painel}>{contexto?.vinculos}{vinculos}</div>
      </section>}
    </div>
  </DialogFinanceiro>;
}
