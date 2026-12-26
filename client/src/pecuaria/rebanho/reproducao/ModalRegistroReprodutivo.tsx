import { Baby, CalendarPlus, CircleCheck, ClipboardList, CircleDollarSign, Clock, HeartPulse, LayoutGrid, Link2, HeartCrack, ListChecks, ScanHeart, ShieldAlert, Syringe, Target, Undo2 } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ModalTerrano, type LarguraModal, type TomModal } from "@/components/ModalTerrano";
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
  tentativas: Syringe,
  partos: Baby,
  intervalos: Clock,
  custos: CircleDollarSign,
  protocolos: ClipboardList,
  menu: LayoutGrid,
  previsao: CalendarPlus,
  vinculo: Link2,
  perda: HeartCrack,
  identificacao: Baby,
  gestacao: HeartPulse,
  reversao: Undo2,
  revisarReversao: ListChecks,
  gestacaoRevertida: CircleCheck,
} satisfies Record<AcaoReprodutiva, typeof Syringe> & Record<string, typeof Syringe>;

const tons: Partial<Record<keyof typeof icones, TomModal>> = {
  tentativa: "azul", avaliacao: "violeta", parto: "ambar", restricao: "ambar", partos: "ambar",
};

export function ModalRegistroReprodutivo({
  acao, titulo, animal, contexto, onFechar, bloqueado = false, rodape, children,
  elevado = false, retornoFoco, etapa, largura, className,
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
  largura?: LarguraModal;
  className?: string;
}) {
  const consulta = ["aptidao", "gestacao", "reversao", "revisarReversao", "gestacaoRevertida",
    "tentativas", "partos", "intervalos", "custos", "protocolos", "menu"].includes(acao);
  const origem = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const tituloRef = useRef<HTMLHeadingElement>(null);

  return <ModalTerrano
    titulo={titulo} largura={largura} icone={icones[acao]} tom={tons[acao]} etapa={etapa} bloqueado={bloqueado}
    contexto={animal || contexto ? <>{animal && <span>{animal}</span>}{contexto && <span>{contexto}</span>}</> : undefined}
    onFechar={onFechar} rodape={rodape} refTitulo={tituloRef}
    className={cn("repro-modal-registro", className, consulta && "repro-consulta", elevado ? "z-[1300]" : "z-[1200]")}
    overlayClassName={elevado ? "z-[1290]" : "z-[1190]"}
    data-acao={acao}
    onInteractOutside={evento => evento.preventDefault()}
    onOpenAutoFocus={evento => {
      evento.preventDefault();
      tituloRef.current?.focus({ preventScroll: true });
    }}
    onCloseAutoFocus={evento => {
      const destino = retornoFoco?.isConnected ? retornoFoco : origem.current;
      if (!destino?.isConnected) return;
      evento.preventDefault();
      requestAnimationFrame(() => {
        const ativo = document.activeElement?.closest('[role="dialog"]');
        if (destino.isConnected && (!ativo || ativo === destino.closest('[role="dialog"]'))) destino.focus({ preventScroll: true });
      });
    }}
  >{children}</ModalTerrano>;
}
