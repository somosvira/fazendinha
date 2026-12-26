import { useContext, useEffect, useRef } from "react";
import { executarComGuardaNavegacao, registrarGuardaNavegacao } from "@/navegacaoGuardada";
import { HistoricoManejo } from "./HistoricoManejo";

export function useSaidaPlanilha(naPagina: boolean, protegerEdicao: boolean, operacao: { current: boolean }, setDescartar: (ativo: boolean) => void) {
  const guarda = useContext(HistoricoManejo);
  const titulo = useRef<HTMLHeadingElement>(null);
  const resolverSaida = useRef<((sair: boolean) => void) | null>(null);
  useEffect(() => {
    if (!naPagina) return;
    titulo.current?.focus({ preventScroll: true });
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  }, [naPagina]);
  useEffect(() => {
    if (!protegerEdicao) return;
    const remover = registrarGuardaNavegacao(() => {
      if (operacao.current || resolverSaida.current) return Promise.resolve(false);
      return new Promise<boolean>(resolver => {
        // Uma aba ainda inativa voltaria a disparar a navegação ao receber o foco do diálogo.
        if (document.activeElement?.matches('[role="tab"][aria-selected="false"]')) {
          titulo.current?.focus({ preventScroll: true });
        }
        resolverSaida.current = resolver;
        setDescartar(true);
      });
    });
    const proteger = (evento: BeforeUnloadEvent) => {
      evento.preventDefault();
      evento.returnValue = "";
    };
    // Voltar e Avançar mudam a URL antes de o roteador receber popstate.
    // Só repassa a troca de rotina se a saída for aceita.
    const origem = window.location.href;
    const estado = window.history.state;
    const indice = () => (window as Window & { navigation?: { currentEntry?: { index: number } } }).navigation?.currentEntry?.index;
    const inicial = indice();
    let retornando = false;
    let liberado: PopStateEvent | undefined;
    const historico = (evento: PopStateEvent) => {
      if (evento === liberado) return;
      evento.stopImmediatePropagation();
      if (retornando && window.location.href === origem) {
        retornando = false;
        return;
      }
      const destino = window.location.href;
      const atual = indice();
      const autorizacao = executarComGuardaNavegacao(() => {
        if (window.location.href !== destino) return;
        liberado = new PopStateEvent("popstate", { state: evento.state });
        window.dispatchEvent(liberado);
        liberado = undefined;
      });
      if (autorizacao) void autorizacao.then(aceitou => {
        if (aceitou || window.location.href !== destino) return;
        if (inicial != null && atual != null && inicial !== atual) {
          retornando = true;
          window.history.go(inicial - atual);
        } else if (destino !== origem) window.history.pushState(estado, "", origem);
      });
    };
    window.addEventListener("beforeunload", proteger);
    if (guarda) guarda.current = historico;
    else window.addEventListener("popstate", historico, true);
    return () => {
      remover();
      window.removeEventListener("beforeunload", proteger);
      if (guarda) guarda.current = null;
      else window.removeEventListener("popstate", historico, true);
      resolverSaida.current?.(false);
      resolverSaida.current = null;
    };
  }, [protegerEdicao, operacao, setDescartar, guarda]);
  function responderSaida(sair: boolean) {
    resolverSaida.current?.(sair);
    resolverSaida.current = null;
    setDescartar(false);
  }
  return { titulo, responderSaida };
}
