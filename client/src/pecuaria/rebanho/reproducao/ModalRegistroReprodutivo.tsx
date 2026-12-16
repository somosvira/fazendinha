import { CircleCheck, ListChecks, Undo2, Baby, CalendarPlus, ClipboardList, HeartPulse, ScanHeart, ShieldAlert, Syringe, Target, X } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { AcaoReprodutiva } from "./FormReproducao";
import "./modal-registro-reprodutivo.css";

const icones = {
  tentativa: Syringe,
  avaliacao: ScanHeart,
  parto: Baby,
  situacao: ClipboardList,
  restricao: ShieldAlert,
  protocolo: CalendarPlus,
  aptidao: Target,
  gestacao: HeartPulse,
  reversao: Undo2,
  revisarReversao: ListChecks,
  gestacaoRevertida: CircleCheck,
} satisfies Record<AcaoReprodutiva | "protocolo" | "aptidao" | "gestacao" | "reversao" | "revisarReversao" | "gestacaoRevertida", typeof Syringe>;

export function ModalRegistroReprodutivo({
  acao, titulo, animal, contexto, onFechar, bloqueado = false, rodape, children,
  elevado = false, retornoFoco, etapa,
}: {
  acao: keyof typeof icones;
  titulo: string;
  animal?: string;
  contexto?: string;
  onFechar: () => void;
  bloqueado?: boolean;
  rodape: ReactNode;
  children: ReactNode;
  elevado?: boolean;
  retornoFoco?: HTMLElement | null;
  etapa?: string;
}) {
  const Icone = icones[acao];
  const consulta = acao === "aptidao" || acao === "gestacao" || acao === "reversao" || acao === "revisarReversao" || acao === "gestacaoRevertida";
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const etapaAnterior = useRef(etapa);
  const posicoes = useRef(new Map<string | undefined, number>());

  useLayoutEffect(() => {
    if (!corpo.current || etapaAnterior.current === etapa) return;
    etapaAnterior.current = etapa;
    tituloRef.current?.focus({ preventScroll: true });
    corpo.current.scrollTop = posicoes.current.get(etapa) ?? 0;
  }, [etapa]);

  return <Dialog open onOpenChange={aberto => { if (!aberto && !bloqueado) onFechar(); }}>
    <DialogContent
      className={cn("repro-modal-registro", consulta && "repro-consulta", elevado ? "z-[1300]" : "z-[1200]")}
      data-acao={acao}
      showCloseButton={false}
      overlayClassName={elevado ? "z-[1290]" : "z-[1190]"}
      onInteractOutside={evento => evento.preventDefault()}
      onEscapeKeyDown={evento => { if (bloqueado) evento.preventDefault(); }}
      onOpenAutoFocus={evento => {
        evento.preventDefault();
        tituloRef.current?.focus({ preventScroll: true });
      }}
      onCloseAutoFocus={evento => {
        if (!retornoFoco?.isConnected) return;
        evento.preventDefault();
        requestAnimationFrame(() => retornoFoco.focus({ preventScroll: true }));
      }}
    >
      <DialogHeader className="repro-modal-cabecalho">
        <span className="repro-modal-icone"><Icone aria-hidden="true" /></span>
        <div className="min-w-0">
          <DialogTitle ref={tituloRef} tabIndex={-1}>{titulo}</DialogTitle>
          <DialogDescription className={animal || contexto ? "repro-modal-identificacao" : "sr-only"}>
            {animal || contexto ? <>{animal && <span>{animal}</span>}{contexto && <span>{contexto}</span>}</> : titulo}
          </DialogDescription>
        </div>
        <DialogClose asChild>
          <Button type="button" variant="ghost" size="icon" className="repro-modal-fechar" aria-label="Fechar" disabled={bloqueado}>
            <X aria-hidden="true" />
          </Button>
        </DialogClose>
      </DialogHeader>
      <div className="repro-modal-corpo" ref={corpo} onScroll={evento => {
        posicoes.current.set(etapa, evento.currentTarget.scrollTop);
      }}>{children}</div>
      {rodape && <div className="repro-modal-rodape">{rodape}</div>}
    </DialogContent>
  </Dialog>;
}
