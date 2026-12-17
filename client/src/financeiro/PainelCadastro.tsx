import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ModalTerrano, type LarguraModal, type TomModal } from "@/components/ModalTerrano";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert, ClipboardList, type LucideIcon } from "lucide-react";
import { AjudaCampo } from "@/components/Dica";

export function PainelCadastro({ aberto, titulo, subtitulo, onFechar, children, rodape, largura, compacto = false, bloqueado = false, alteracoesExternas = false, detectarAlteracoes = true, rascunhoPersistido = false, camada = "padrao", erroRodape, mostrarFechar = true, className = "", onOpenAutoFocus, icon = ClipboardList, tom }: {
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
  /** Só ações próprias do conteúdo: fechar já é o X. */
  rodape?: ReactNode | ((fechar: () => void) => ReactNode);
  /** Mais largo para conteúdo com tabela (ex.: seletor de animais). */
  largura?: LarguraModal;
  compacto?: boolean;
  bloqueado?: boolean;
  alteracoesExternas?: boolean;
  /** Desative quando o chamador controla o rascunho completo, inclusive os valores preenchidos pela consulta. */
  detectarAlteracoes?: boolean;
  rascunhoPersistido?: boolean;
  icon?: LucideIcon;
  tom?: TomModal;
}) {
  const sobreDetalhe = camada === "sobreDetalhe";
  const alterado = useRef(false);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  useEffect(() => {
    if (!aberto) {
      alterado.current = false;
      setConfirmarSaida(false);
    }
  }, [aberto]);
  const fechar = () => { if (bloqueado) return; if (!rascunhoPersistido && (alterado.current || alteracoesExternas)) setConfirmarSaida(true); else onFechar(); };
  function descartar() {
    if (bloqueado) return;
    // O chamador pode permanecer montado e voltar à consulta na mesma janela.
    alterado.current = false;
    setConfirmarSaida(false);
    onFechar();
  }
  const acoes = typeof rodape === "function" ? rodape(fechar) : rodape;
  return <><ModalTerrano aberto={aberto} titulo={titulo} contexto={subtitulo} icone={icon} tom={tom} largura={compacto ? "compacta" : largura}
    onFechar={fechar} bloqueado={bloqueado} mostrarFechar={mostrarFechar} onOpenAutoFocus={onOpenAutoFocus}
    className={`financeiro-colorido ${sobreDetalhe ? "z-[1300]" : "z-[1100]"} ${className}`} overlayClassName={sobreDetalhe ? "z-[1290]" : "z-[1090]"}
    onChangeCapture={evento => {
      // Eventos de uma janela filha atravessam o portal do React, mas não alteram este formulário.
      if (!detectarAlteracoes || !(evento.target instanceof Element) || !evento.currentTarget.contains(evento.target)) return;
      if (!evento.target.closest("[data-controle-de-exibicao], .modal-terrano-rodape")) alterado.current = true;
    }}
    rodape={(erroRodape || acoes) && <>
      {/* Posição fixa: o erro aparece sem remontar os botões, que podem estar com o foco. */}
      {erroRodape && <p role="alert" className="modal-terrano-erro"><CircleAlert size={16} aria-hidden />{erroRodape}</p>}
      {acoes}
    </>}>{children}</ModalTerrano>
    <ConfirmDialog camada={camada} open={aberto && confirmarSaida} contexto={typeof subtitulo === "string" ? subtitulo : undefined} title="Descartar alterações?" message="Os dados preenchidos não serão salvos." confirmLabel="Descartar alterações" cancelLabel="Continuar editando" tone="danger" processando={bloqueado} onConfirm={descartar} onCancel={() => setConfirmarSaida(false)} />
  </>;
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
