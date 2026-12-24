import { useLayoutEffect, useRef, useState, type ClipboardEvent, type MouseEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { bloco, coluna, controle, destinosArraste, editavel, montarGrade, repetir, textoCelula, type Celula } from "./celulasPlanilha";
import type { Edicao } from "./celulasPlanilha";
import { copiarPlanilha, lerPlanilha } from "./textoPlanilha";
import { navegarGrade } from "./navegarGrade";

export type OperacoesGrade = {
  aplicar: (edicoes: Edicao[]) => void;
  desfazer?: () => void;
};

function celula(alvo: EventTarget) {
  return alvo instanceof Element ? alvo.closest<HTMLTableCellElement>("tr[data-matriz] > td:not(.pm-acoes, .pm-status)") ?? undefined : undefined;
}

function selecaoTexto(el: EventTarget) {
  return (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
    && el.selectionStart != null && el.selectionEnd != null && el.selectionStart !== el.selectionEnd
    && el.selectionEnd - el.selectionStart < el.value.length;
}

export function useSelecaoPlanilha({ aplicar, desfazer }: OperacoesGrade) {
  const [ativa, setAtiva] = useState<Celula>();
  const [fim, setFim] = useState<Celula>();
  const [previa, setPrevia] = useState<Celula[]>();
  const [aviso, setAviso] = useState("");
  const arraste = useRef<{ y: number; valor: string } | undefined>(undefined);
  const tabela = ativa?.closest("table");
  const faixa = ativa && tabela && fim && tabela.contains(fim) ? montarGrade(tabela).intervalo(ativa, fim) : undefined;
  const selecionadas = previa ?? faixa?.flat().filter(Boolean);

  useLayoutEffect(() => {
    selecionadas?.forEach(td => td.setAttribute("data-selecionada", ""));
    return () => selecionadas?.forEach(td => td.removeAttribute("data-selecionada"));
  }, [selecionadas]);

  function focar(td?: Celula) {
    setAtiva(td);
    setFim(undefined);
    if (td) setAviso("");
    if (!td || td.classList.contains("pm-acoes")) return;
    td.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  function selecionar(e: MouseEvent<HTMLTableElement>) {
    const td = celula(e.target);
    if (!td) return;
    if (e.shiftKey && ativa && ativa !== td && tabela?.contains(td)) {
      e.preventDefault();
      setFim(td);
    } else setFim(undefined);
  }

  function executar(obter: () => Edicao[]) {
    try {
      const edicoes = obter();
      if (!edicoes.length) { setAviso("Nenhuma célula compatível para preencher."); return; }
      aplicar(edicoes);
      setFim(undefined);
      setAviso("");
    } catch (erro) {
      setAviso(erro instanceof Error ? erro.message : "Confira os dados antes de colar.");
    }
  }

  function copiar(e: ClipboardEvent<HTMLTableElement>) {
    const td = celula(e.target);
    if (!td || (!faixa && selecaoTexto(e.target))) return;
    const valores = (faixa ?? [[td]]).map(linha => linha.map(textoCelula));
    e.clipboardData.setData("text/plain", copiarPlanilha(valores));
    e.preventDefault();
  }

  function colar(e: ClipboardEvent<HTMLTableElement>) {
    const td = celula(e.target);
    if (!td) return;
    const texto = e.clipboardData.getData("text/plain");
    if (!texto) return;
    // Preserva a edição nativa quando o usuário marcou um trecho de um texto.
    if (!faixa && selecaoTexto(e.target) && !/[\n\r\t]/.test(texto)) return;
    e.preventDefault();
    executar(() => {
      const valores = !faixa && e.target instanceof HTMLTextAreaElement && !texto.includes("\t") && !texto.startsWith('"')
        ? [[texto]] : lerPlanilha(texto);
      // Uma célula indica a origem. Com Shift, o operador delimitou os destinos.
      if (faixa && (valores.length > faixa.length || valores.some(linha => linha.length > faixa[0].length))) {
        throw new Error("O bloco ultrapassa a seleção. Amplie a seleção ou clique apenas na primeira célula.");
      }
      if (faixa && valores.length === 1 && valores[0]?.length === 1 && valores[0][0].trim()) {
        const alvos = faixa.flat();
        if (alvos.some(c => !editavel(c) || c.dataset.campo !== td.dataset.campo)) {
          throw new Error("Para repetir um valor, selecione células editáveis da mesma coluna.");
        }
        return repetir(alvos, valores[0][0]);
      }
      return bloco(montarGrade(e.currentTarget), faixa?.[0]?.[0] ?? td, valores);
    });
  }

  function iniciar(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || !ativa) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    arraste.current = { y: e.clientY, valor: textoCelula(ativa) };
    setAviso("");
    setFim(undefined);
    setPrevia([]);
  }

  function cancelar() {
    arraste.current = undefined;
    setPrevia(undefined);
  }

  function mover(e: PointerEvent<HTMLButtonElement>) {
    if (!arraste.current || !ativa || !tabela || Math.abs(e.clientY - arraste.current.y) < 4) return [];
    const grade = montarGrade(tabela);
    const painel = tabela.parentElement!;
    const area = painel.getBoundingClientRect();
    if (e.clientY > area.bottom - 16) painel.scrollTop += 14;
    if (e.clientY < area.top + (tabela.tHead?.offsetHeight ?? 0) + 16) painel.scrollTop -= 14;
    const linha = grade.linhas.findIndex(tr => tr.getBoundingClientRect().bottom >= e.clientY);
    return destinosArraste(grade, ativa, linha < 0 ? grade.linhas.length - 1 : linha);
  }

  function soltar(e: PointerEvent<HTMLButtonElement>) {
    const origem = arraste.current;
    if (!origem || !tabela) return;
    const alvos = mover(e);
    cancelar();
    if (alvos.length) executar(() => repetir(alvos, origem.valor));
  }

  const [temValor, setTemValor] = useState(false);
  useLayoutEffect(() => {
    setTemValor(!!ativa && editavel(ativa) && !!textoCelula(ativa).trim());
  });
  const alca = ativa && tabela && temValor && !fim
    && tabela.querySelectorAll("tr[data-matriz]").length > 1
    ? createPortal(<button type="button" tabIndex={-1} aria-label="Arrastar para preencher"
        title="Arraste para repetir este valor na coluna" className="pm-alca"
        onPointerDown={iniciar} onPointerMove={e => { if (arraste.current) setPrevia(mover(e)); }}
        onPointerUp={soltar} onLostPointerCapture={cancelar} onPointerCancel={cancelar}/>, ativa)
    : null;

  const dica = previa ? previa.length ? "Preencher " + previa.length + (previa.length === 1 ? " célula" : " células") : "Arraste até a última linha"
    : faixa ? faixa.flat().length + " células selecionadas" : undefined;
  return {
    alca, dica, aviso, coluna: ativa && tabela ? coluna(ativa) : undefined,
    eventos: {
      // O gatilho do Select cancela o pointerdown e, portanto, o mousedown seguinte.
      onPointerDownCapture: (e: PointerEvent<HTMLTableElement>) => {
        if (e.shiftKey && e.target instanceof Element && e.target.closest("button.pm-campo")) selecionar(e);
      },
      onMouseDownCapture: selecionar, onCopy: copiar, onPaste: colar,
      onClick: (e: MouseEvent<HTMLTableElement>) => {
        if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
        const td = celula(e.target);
        // A linha pode ser mais alta que o campo. Não intercepte os outros botões da célula.
        if (td && e.target === td) td.querySelector<HTMLInputElement>('input[aria-haspopup="dialog"]:enabled')?.click();
      },
      onFocus: (e: React.FocusEvent<HTMLTableElement>) => focar(celula(e.target)),
      onBlur: () => { if (!arraste.current) focar(); },
      onChange: () => { setAviso(""); setFim(undefined); },
      onKeyDownCapture: (e: React.KeyboardEvent<HTMLTableElement>) => {
        // O campo de busca fica em um portal e conserva seus próprios atalhos de edição.
        if (!e.currentTarget.contains(e.target as Node)) return;
        if (e.target instanceof HTMLButtonElement && e.target.matches("button.pm-campo")) navegarGrade(e);
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && desfazer) {
          e.preventDefault();
          desfazer();
          setAviso("");
        }
        if (e.key === "Escape" && (fim || arraste.current)) {
          e.preventDefault();
          e.stopPropagation();
          cancelar();
          setFim(undefined);
          if (ativa) controle(ativa)?.focus();
        }
      },
    },
  };
}
