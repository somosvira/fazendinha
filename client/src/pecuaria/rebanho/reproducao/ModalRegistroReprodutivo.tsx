import { Baby, CalendarPlus, CircleCheck, ClipboardList, HeartPulse, ListChecks, ScanHeart, ShieldAlert, Syringe, Target, Undo2 } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ModalTerrano, type TomModal } from "@/components/ModalTerrano";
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

const tons: Partial<Record<keyof typeof icones, TomModal>> = {
  tentativa: "azul", avaliacao: "violeta", parto: "ambar", restricao: "ambar",
};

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
  const consulta = acao === "aptidao" || acao === "gestacao" || acao === "reversao" || acao === "revisarReversao" || acao === "gestacaoRevertida";
  const tituloRef = useRef<HTMLHeadingElement>(null);

  return <ModalTerrano
    titulo={titulo} icone={icones[acao]} tom={tons[acao]} etapa={etapa} bloqueado={bloqueado}
    contexto={animal || contexto ? <>{animal && <span>{animal}</span>}{contexto && <span>{contexto}</span>}</> : undefined}
    onFechar={onFechar} rodape={rodape} refTitulo={tituloRef}
    className={cn("repro-modal-registro", consulta && "repro-consulta", elevado ? "z-[1300]" : "z-[1200]")}
    overlayClassName={elevado ? "z-[1290]" : "z-[1190]"}
    data-acao={acao}
    onInteractOutside={evento => evento.preventDefault()}
    onOpenAutoFocus={evento => {
      evento.preventDefault();
      tituloRef.current?.focus({ preventScroll: true });
    }}
    onCloseAutoFocus={evento => {
      if (!retornoFoco?.isConnected) return;
      evento.preventDefault();
      requestAnimationFrame(() => retornoFoco.focus({ preventScroll: true }));
    }}
  >{children}</ModalTerrano>;
}
