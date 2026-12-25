type IntencaoNavegacao = "navegacao" | "troca-sitio";
type GuardaNavegacao = (intencao: IntencaoNavegacao) => Promise<boolean>;
type RegistroGuarda = { id: symbol; guarda: GuardaNavegacao };

type GuardaHistorico = (evento: PopStateEvent) => void;
let guardaHistorico: GuardaHistorico | null = null;

// No Chrome, o próprio window é o alvo de popstate e a captura não garante
// prioridade. Instale antes dos efeitos de rota, mesmo sem formulário aberto.
export function instalarGuardaHistorico() {
  const interceptar = (evento: PopStateEvent) => guardaHistorico?.(evento);
  window.addEventListener("popstate", interceptar, true);
  return () => window.removeEventListener("popstate", interceptar, true);
}

export function registrarGuardaHistorico(guarda: GuardaHistorico) {
  guardaHistorico = guarda;
  return () => {
    if (guardaHistorico === guarda) guardaHistorico = null;
  };
}

let registro: RegistroGuarda | null = null;
let registros: RegistroGuarda[] = [];
const execucoesPendentes = new Map<IntencaoNavegacao, { id: symbol; promessa: Promise<boolean> }>();
let execucaoAutorizadaSincrona = 0;
let proximaIntencao = 0;
let intencaoDoLote: IntencaoNavegacao | null = null;

function registrarIntencao(intencao: IntencaoNavegacao): number {
  if (intencaoDoLote !== intencao) {
    const sequencia = ++proximaIntencao;
    intencaoDoLote = intencao;
    queueMicrotask(() => { if (sequencia === proximaIntencao) intencaoDoLote = null; });
  }
  return proximaIntencao;
}

/** Registra a guarda temporária de uma tela com alterações que precisam ser salvas. */
export function registrarGuardaNavegacao(guarda: GuardaNavegacao): () => void {
  const novo = { id: Symbol("guarda-navegacao"), guarda };
  registros.push(novo);
  atualizarRegistro();
  return () => {
    registros = registros.filter(item => item.id !== novo.id);
    atualizarRegistro();
  };
}

/** Uma tela pode conter vários formulários independentes; todos devem liberar a saída. */
function atualizarRegistro() {
  if (!registros.length) { registro = null; return; }
  const atuais = [...registros];
  registro = {
    id: Symbol("conjunto-guardas-navegacao"),
    guarda: async (intencao) => {
      for (const item of atuais) {
        if (!registros.some(ativo => ativo.id === item.id)) return false;
        if (!await item.guarda(intencao)) return false;
      }
      return true;
    },
  };
}

/** Um popstate publicado pelo destino também faz parte da navegação já confirmada. */
export function navegacaoJaAutorizada(): boolean {
  return execucaoAutorizadaSincrona > 0;
}

/** Executa a ação imediatamente quando não há guarda; com guarda, só após confirmação. */
export function executarComGuardaNavegacao(acao: () => void, intencao: IntencaoNavegacao = "navegacao"): void | Promise<boolean> {
  if (navegacaoJaAutorizada()) { acao(); return; }
  const atual = registro;
  if (!atual) { acao(); return; }
  const sequencia = registrarIntencao(intencao);

  const pendente = execucoesPendentes.get(intencao);
  let promessa = pendente?.id === atual.id ? pendente.promessa : null;
  if (!promessa) {
    let retorno: Promise<boolean>;
    try { retorno = Promise.resolve(atual.guarda(intencao)); }
    catch { retorno = Promise.resolve(false); }
    promessa = retorno.catch(() => false).then(Boolean);
    const referencia = promessa;
    execucoesPendentes.set(intencao, { id: atual.id, promessa });
    void promessa.finally(() => {
      if (execucoesPendentes.get(intencao)?.promessa === referencia) execucoesPendentes.delete(intencao);
    });
  }
  return promessa.then(ok => {
    if (!ok || registro?.id !== atual.id) return false;
    // O salvamento foi aceito, mas uma ação mais recente já substituiu este
    // destino. Consome sem executar e sem sinalizar falha para não reverter URL.
    if (sequencia !== proximaIntencao) return true;
    execucaoAutorizadaSincrona++;
    try { acao(); }
    finally { queueMicrotask(() => { execucaoAutorizadaSincrona = Math.max(0, execucaoAutorizadaSincrona - 1); }); }
    return true;
  });
}

/** Protege a edição na rota, no histórico do navegador e ao fechar a aba. */
export function protegerEdicaoNaPagina(guarda: GuardaNavegacao) {
  const liberar = registrarGuardaNavegacao(guarda);
  let ativa = true;
  const indiceAtual = () =>
    (window as Window & { navigation?: { currentEntry?: { index: number } } }).navigation?.currentEntry?.index ??
    -1;
  const local = location.href,
    estado = history.state,
    indice = indiceAtual();
  const proteger = (e: BeforeUnloadEvent) => {
    e.preventDefault();
    e.returnValue = "";
  };
  const historico = (e: PopStateEvent) => {
    if (location.href === local || navegacaoJaAutorizada()) return;
    e.stopImmediatePropagation();
    // O navegador já mudou a URL. Mantenha a edição montada até a confirmação.
    const destino = location.href,
      estadoDestino = history.state,
      indiceDestino = indiceAtual();
    history.replaceState(estado, "", local);
    const navegacao = executarComGuardaNavegacao(() => {
      history.replaceState(estadoDestino, "", destino);
      window.dispatchEvent(new PopStateEvent("popstate", { state: estadoDestino }));
    });
    if (navegacao)
      void navegacao.then((ok) => {
        if (ok || !ativa || location.href !== local) return;
        // Cancelar o Voltar mantém o destino disponível para uma próxima tentativa.
        if (indice >= 0 && indiceDestino >= 0 && indice !== indiceDestino) {
          history.replaceState(estadoDestino, "", destino);
          history.go(indice - indiceDestino);
        } else if (e.isTrusted) {
          history.replaceState(estadoDestino, "", destino);
          history.pushState(estado, "", local);
        }
      });
  };
  window.addEventListener("beforeunload", proteger);
  const removerHistorico = registrarGuardaHistorico(historico);
  return () => {
    ativa = false;
    removerHistorico();
    window.removeEventListener("beforeunload", proteger);
    liberar();
  };
}
