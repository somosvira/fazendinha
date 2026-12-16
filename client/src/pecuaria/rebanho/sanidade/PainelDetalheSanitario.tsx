import { Activity, CalendarDays, ClipboardList, FlaskConical, Syringe } from "lucide-react";
import "./detalhe-sanitario.css";
import { useRef, type ReactNode } from "react";
import { ModalTerrano } from "@/components/ModalTerrano";

export function PainelDetalheSanitario({ onFechar, children, tipo, acaoRodape, aberto = true }: { onFechar: () => void; children: ReactNode; tipo?: string; acaoRodape?: ReactNode; aberto?: boolean }) {
  const titulo = ({ ocorrencia: "Ocorrência sanitária", aplicacao: "Aplicação sanitária", exame: "Exame do animal", protocolo: "Execução de protocolo", tarefa: "Tarefa sanitária", rodada: "Ciclo sanitário" } as Record<string, string>)[tipo ?? ""] ?? "Detalhe sanitário";
  const Icone = tipo === "exame" ? FlaskConical : tipo === "aplicacao" ? Syringe : tipo === "rodada" || tipo === "tarefa" ? CalendarDays : tipo === "protocolo" ? ClipboardList : Activity;
  const origem = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  return <ModalTerrano aberto={aberto} titulo={titulo} icone={Icone} onFechar={onFechar}
    overlayClassName="z-[1100]" className="painel-detalhe-sanitario z-[1100]"
    onCloseAutoFocus={(evento) => {
      if (origem.current?.isConnected) { evento.preventDefault(); origem.current.focus(); }
    }}
    rodape={<>{acaoRodape}</>}>{children}</ModalTerrano>;
}
