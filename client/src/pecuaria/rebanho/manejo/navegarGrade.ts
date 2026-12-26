import type { KeyboardEvent } from "react";

const editavel = 'textarea:enabled,input:enabled:not([readonly]):not([type="hidden"]), select:enabled:not([aria-hidden]), button.pm-campo:enabled';

// As setas movem a seleção. Durante a edição de um texto, preservam o cursor.
export function navegarGrade(e: KeyboardEvent<HTMLTableElement>) {
  const alvo = e.target;
  const pesquisavel = alvo instanceof HTMLButtonElement && alvo.matches("button.pm-campo");
  if (e.defaultPrevented || !(alvo instanceof HTMLInputElement || alvo instanceof HTMLSelectElement || alvo instanceof HTMLTextAreaElement || pesquisavel) ||
      e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
  const td = alvo.closest("td");
  const linha = td?.closest("tr");
  if (!td || !linha?.hasAttribute("data-matriz")) return;
  const tecla = e.key;
  // Os segmentos de hora e minuto dependem das setas nativas do navegador.
  if (alvo instanceof HTMLInputElement && alvo.type === "time" && tecla.startsWith("Arrow")) return;
  if (pesquisavel && !tecla.startsWith("Arrow")) return;
  if (alvo instanceof HTMLTextAreaElement && e.shiftKey && tecla === "Enter") return;
  if (alvo instanceof HTMLSelectElement) {
    // A lista aberta recebe Enter para confirmar a opção e as setas para navegar.
    const detectaAbertura = globalThis.CSS?.supports?.("selector(select:open)");
    if (detectaAbertura && alvo.matches(":open")) return;
    if (tecla === "Enter" || tecla === "F2") {
      if (!alvo.showPicker || alvo.matches(":disabled")) return;
      try {
        alvo.showPicker();
        e.preventDefault();
      } catch {
        // Se o navegador restringir showPicker, mantenha o atalho nativo.
      }
      return;
    }
    if (!detectaAbertura) return;
  }
  const horizontal = tecla === "ArrowRight" || tecla === "ArrowLeft";
  if (horizontal && (alvo instanceof HTMLInputElement || alvo instanceof HTMLTextAreaElement) && alvo.value && alvo.selectionStart === alvo.selectionEnd) {
    const limite = tecla === "ArrowLeft" ? 0 : alvo.value.length;
    if (alvo.selectionStart !== limite) return;
  }
  if (!horizontal && !["ArrowUp", "ArrowDown", "Enter"].includes(tecla)) return;
  e.preventDefault();
  const direcao = tecla === "ArrowLeft" || tecla === "ArrowUp" || tecla === "Enter" && e.shiftKey ? -1 : 1;
  const linhas = e.currentTarget.rows;
  const indice = horizontal ? td.cellIndex : linha.rowIndex;
  for (let i = indice + direcao; i >= 0 && i < (horizontal ? linha.cells.length : linhas.length); i += direcao) {
    const outra = horizontal ? linha : linhas[i];
    if (!outra.hasAttribute("data-matriz")) continue;
    const campo = horizontal ? linha.cells[i].querySelector<HTMLElement>(editavel)
      : Array.from(outra.querySelectorAll<HTMLElement>(editavel)).find(c => c.getAttribute("aria-label") === alvo.getAttribute("aria-label"));
    if (campo) {
      campo.focus();
      if (campo instanceof HTMLTextAreaElement || campo instanceof HTMLInputElement && campo.type === "text") campo.select();
      return;
    }
  }
}
