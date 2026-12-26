import { useEffect, useId, useRef, useState } from "react";
import { CircleAlert, CircleCheck, CircleCheckBig, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dica } from "@/components/Dica";
import type { ReactNode } from "react";

type Props = {
  brinco: string;
  iniciado: boolean;
  salvo?: boolean;
  erro?: string;
  aviso?: string;
  estado?: string;
  tituloAviso?: string;
  interativo?: boolean;
  children?: ReactNode;
  repetir?: () => void;
  onRetirar?: () => void;
};

export function StatusManejo({ brinco, iniciado, salvo, erro, aviso, estado, tituloAviso,
  interativo: temAcao, children, repetir, onRetirar }: Props) {
  const descricao = useId();
  const [aberto, setAberto] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const conteudo = useRef<HTMLDivElement>(null);
  const fechar = useRef<ReturnType<typeof setTimeout>>();
  const cancelarFechamento = () => clearTimeout(fechar.current);
  useEffect(() => cancelarFechamento, []);
  const sair = () => {
    cancelarFechamento();
    fechar.current = setTimeout(() => setAberto(false), 200);
  };

  if (salvo) return <CircleCheckBig className="pm-pronto" aria-label="Salvo" size={18}/>;
  if (!erro && !aviso) {
    if (!iniciado) return <span aria-hidden="true" className="pm-vazio">—</span>;
    const texto = estado ?? "Pronto para revisar";
    return <Dica asChild rotulo={`${brinco} · ${texto}`} conteudo={texto}>
      <button type="button" className="pm-pronto"><CircleCheck size={18} aria-hidden/><span className="sr-only">Pronto</span></button>
    </Dica>;
  }

  const retirar = erro ? onRetirar : undefined;
  const interativo = !!(temAcao || repetir || retirar);
  const rotulo = erro ? "Pendência" : "Aviso";
  const mostrar = () => { cancelarFechamento(); setAberto(true); };
  return <Popover open={aberto} onOpenChange={setAberto}>
    <PopoverTrigger asChild>
      <button ref={botao} type="button" className={erro ? "pm-alerta-erro" : "pm-alerta-data"}
        aria-label={`${rotulo} de ${brinco}`} aria-describedby={descricao}
        onPointerEnter={e => { if (e.pointerType === "mouse") mostrar(); }}
        onPointerLeave={e => { if (e.pointerType === "mouse") sair(); }}
        onFocus={e => { if (e.currentTarget.matches(":focus-visible")) mostrar(); }}
        onBlur={sair}
        onClick={e => {
          e.preventDefault();
          mostrar();
          if (interativo && e.detail === 0) {
            requestAnimationFrame(() => conteudo.current?.querySelector<HTMLElement>("a, button")?.focus());
          }
        }}>
        {erro ? <CircleAlert size={18} aria-hidden/> : <TriangleAlert size={18} aria-hidden/>}
      </button>
    </PopoverTrigger>
    <span id={descricao} className="sr-only">{erro || aviso}</span>
    <PopoverContent ref={conteudo} role={interativo ? "dialog" : "tooltip"} aria-label={`${rotulo} de ${brinco}`}
      className="grid w-auto max-w-[min(21rem,90vw)] gap-2 rounded-md px-3 py-2 text-sm"
      side="top" collisionPadding={8}
      onPointerEnter={cancelarFechamento} onPointerLeave={sair}
      onFocus={cancelarFechamento} onBlur={sair}
      onEscapeKeyDown={() => botao.current?.focus({ preventScroll: true })}
      onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()}>
      <strong>{brinco} · {erro ? "Conferir lançamento" : iniciado ? "Pronto com aviso" : tituloAviso ?? "Conferir animal"}</strong>
      {erro && <p>{erro}</p>}
      {repetir && <button type="button" className="justify-self-start font-medium text-primary underline"
        onClick={() => { setAberto(false); repetir(); }}>Repetir consulta</button>}
      {children ?? (aviso && <p>{aviso}</p>)}
      {retirar && <Button type="button" variant="outline" size="sm" className="justify-self-start"
        onClick={() => { setAberto(false); retirar(); }}>
        <X aria-hidden/>Retirar da seleção
      </Button>}
    </PopoverContent>
  </Popover>;
}
