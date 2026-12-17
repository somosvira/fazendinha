import { ContextoFiltroColuna } from "@/components/ContextoFiltroColuna";
import { useContext, useRef, type ReactNode, type RefObject } from "react";
import { Settings2 } from "lucide-react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { DialogClose } from "@/components/ui/dialog";
import "./painel-filtros.css";
import { Button } from "@/components/ui/button";

/** Campos e intervalos seguem a mesma grade, inclusive nos popovers das colunas. */
export function CampoFiltro({ rotulo, children, inteiro = false }: { rotulo: string; children: ReactNode; inteiro?: boolean }) {
  const naColuna = useContext(ContextoFiltroColuna);
  if (naColuna) return <div className="filtros-campo" data-inteiro={inteiro || undefined}><span>{rotulo}</span>{children}</div>;
  return <label className="filtros-campo" data-inteiro={inteiro || undefined}>{rotulo}{children}</label>;
}
export function GrupoCamposFiltro({ children, titulo, emLinha = false }: { children: ReactNode; titulo?: string; /** Um campo só na grade: título em cima e as duas pontas lado a lado. */ emLinha?: boolean }) {
  return <div className="filtros-grupo-campos" data-linha={emLinha || undefined} role={titulo ? "group" : undefined} aria-label={titulo}>
    {titulo && <span className="filtros-grupo-titulo">{titulo}</span>}{children}
  </div>;
}

/** O domínio mantém o rascunho e confirma a consulta por onAplicar quando fornecido. */
export function PainelFiltros({ aberto, onAbertoChange, children, onLimpar, temFiltros, onAplicar, amplo = false, compacto = false, retornoFoco, erro }: {
  erro?: string | null;
  aberto: boolean;
  onAbertoChange: (aberto: boolean) => void;
  children: ReactNode;
  onLimpar: () => void;
  temFiltros: boolean;
  onAplicar?: () => void;
  amplo?: boolean;
  compacto?: boolean;
  retornoFoco?: RefObject<HTMLButtonElement>;
}) {
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const conteudoRef = useRef<HTMLDivElement>(null);
  const validarCampos = () => {
    const campos = conteudoRef.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea");
    for (const campo of campos ?? []) if (!campo.reportValidity()) { campo.focus(); return false; }
    return true;
  };
  return <ModalTerrano aberto={aberto} titulo="Filtros" icone={Settings2} largura={amplo ? "ampla" : compacto ? "compacta" : "padrao"} onFechar={() => onAbertoChange(false)}
    refTitulo={tituloRef} refConteudo={conteudoRef} onOpenAutoFocus={evento => { evento.preventDefault(); tituloRef.current?.focus({ preventScroll: true }); }}
    onCloseAutoFocus={evento => {
      if (retornoFoco?.current?.isConnected) { evento.preventDefault(); retornoFoco.current.focus({ preventScroll: true }); }
    }}
    overlayClassName="z-[1090]" className="financeiro-colorido filtros-modal z-[1100]"
    rodape={<>
      <Button type="button" variant="ghost" className="mr-auto" disabled={!temFiltros} onClick={onLimpar} aria-label="Limpar filtros">Limpar</Button>
      {onAplicar ? <Button type="button" disabled={!!erro} onClick={() => { if (validarCampos()) onAplicar(); }}>Aplicar filtros</Button> : <DialogClose asChild><Button type="button" onClick={e => { if (!validarCampos()) e.preventDefault(); }}>Ver resultados</Button></DialogClose>}
    </>}>
    <div className="filtros-modal-campos">{children}{erro && <p role="alert" className="col-span-full text-sm text-destructive">{erro}</p>}</div>
  </ModalTerrano>;
}
