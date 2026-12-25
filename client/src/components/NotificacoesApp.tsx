/* Configuração dos avisos do app do celular: liga o aviso neste aparelho e escolhe
 * o que avisar. Abre pelo rodapé da lista do sininho (SininhoApp). */

import { useEffect, useState } from "react";
import { Bell, BellOff, Send } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "./ui/sheet";
import {
  aparelhoInscrito, ativarNesteAparelho, prepararAparelho, desativarNesteAparelho, enviarTeste, obterSituacao,
  permissaoAtual, salvarPreferencias, suportePush, type SituacaoNotificacoes, type TipoNotificacao,
} from "../lib/notificacoesPush";

const DETALHES: Record<TipoNotificacao, string> = {
  financeiro: "Compras, vendas, pagamentos, transferências e estornos feitos por outras pessoas.",
  estoque: "Entradas, saídas e ajustes registrados por outras pessoas fora de uma operação.",
  estoqueMinimo: "Quando o saldo de um produto fica abaixo do mínimo cadastrado.",
};

export function NotificacoesApp({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const [situacao, setSituacao] = useState<SituacaoNotificacoes | null>(null);
  const [inscrito, setInscrito] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const suporte = suportePush();

  useEffect(() => {
    if (!aberto) return;
    setMensagem(null);
    setSituacao(null);
    setInscrito(false);
    if (suporte !== "ok") return;
    let vivo = true;
    void prepararAparelho().catch(() => undefined);
    void Promise.all([obterSituacao(), aparelhoInscrito()])
      .then(([s, i]) => { if (vivo) { setSituacao(s); setInscrito(i); } })
      .catch((erro: unknown) => { if (vivo) setMensagem({ tipo: "erro", texto: erro instanceof Error ? erro.message : "Não foi possível carregar." }); });
    return () => { vivo = false; };
  }, [aberto, tentativa, suporte]);

  async function executar(acao: () => Promise<void>) {
    setOcupado(true);
    setMensagem(null);
    try { await acao(); }
    catch (erro) { setMensagem({ tipo: "erro", texto: erro instanceof Error ? erro.message : "Não foi possível concluir." }); }
    finally { setOcupado(false); }
  }

  const ativar = () => executar(async () => {
    setSituacao(await ativarNesteAparelho(situacao!.chavePublica!));
    setInscrito(true);
    setMensagem({ tipo: "ok", texto: "Notificações ligadas neste aparelho." });
  });
  const desativar = () => executar(async () => {
    setSituacao(await desativarNesteAparelho());
    setInscrito(false);
  });
  const testar = () => executar(async () => {
    const { enviados } = await enviarTeste();
    setMensagem(enviados > 0 ? { tipo: "ok", texto: "Aviso de teste enviado. Ele chega em alguns segundos." } : { tipo: "erro", texto: "Nenhum aparelho recebeu. Desligue e ligue de novo." });
  });
  const alternar = (id: TipoNotificacao, ligar: boolean) => executar(async () => {
    const desligadas = situacao!.tipos.filter((t) => (t.id === id ? !ligar : !t.ligado)).map((t) => t.id);
    setSituacao(await salvarPreferencias(desligadas));
  });

  const bloqueado = !ocupado && permissaoAtual() === "denied";

  return (
    <Sheet open={aberto} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <SheetContent side="bottom" className="app-movel-mais app-movel-notificacoes gap-0 rounded-t-[16px] p-0">
        <SheetTitle className="app-movel-mais-titulo">Notificações</SheetTitle>
        <SheetDescription className="app-movel-notificacoes-texto">
          Avisos no celular quando outra pessoa lança no financeiro ou mexe no estoque.
        </SheetDescription>

        <div className="app-movel-notificacoes-corpo" aria-busy={ocupado}>
          {suporte === "instalar" ? (
            <p className="app-movel-notificacoes-aviso">Para receber notificações no iPhone, adicione o Terrano à Tela de Início e abra pelo ícone.</p>
          ) : suporte === "sem-suporte" ? (
            <p className="app-movel-notificacoes-aviso">Este navegador não recebe notificações.</p>
          ) : situacao && !situacao.disponivel ? (
            <p className="app-movel-notificacoes-aviso">As notificações ainda não foram ligadas neste ambiente.</p>
          ) : situacao ? (
            <>
              {inscrito ? (
                <div className="app-movel-notificacoes-acoes">
                  <button type="button" className="app-movel-botao" disabled={ocupado} onClick={testar}>
                    <Send size={18} aria-hidden /> Enviar um teste
                  </button>
                  <button type="button" className="app-movel-botao app-movel-botao-discreto" disabled={ocupado} onClick={desativar}>
                    <BellOff size={18} aria-hidden /> Desligar neste aparelho
                  </button>
                </div>
              ) : bloqueado ? (
                <p className="app-movel-notificacoes-aviso">As notificações do Terrano estão bloqueadas. Libere em Ajustes › Notificações › Terrano.</p>
              ) : (
                <button type="button" className="app-movel-botao app-movel-botao-principal" disabled={ocupado} onClick={ativar}>
                  <Bell size={18} aria-hidden /> Ligar notificações neste aparelho
                </button>
              )}

              <fieldset className="app-movel-notificacoes-tipos" disabled={ocupado}>
                <legend>O que avisar</legend>
                {situacao.tipos.map((t) => (
                  <label key={t.id}>
                    <span>
                      <strong>{t.rotulo}</strong>
                      <small>{DETALHES[t.id]}</small>
                    </span>
                    <input type="checkbox" role="switch" checked={t.ligado} onChange={(e) => alternar(t.id, e.target.checked)} />
                  </label>
                ))}
              </fieldset>
            </>
          ) : !mensagem ? (
            <p className="app-movel-notificacoes-aviso" role="status" aria-busy="true">Carregando preferências…</p>
          ) : null}

          {ocupado && <p role="status" className="app-movel-notificacoes-aviso">Aguarde…</p>}
          {mensagem && (
            <p role={mensagem.tipo === "erro" ? "alert" : "status"} className={`app-movel-notificacoes-msg ${mensagem.tipo === "erro" ? "is-erro" : ""}`}>
              {mensagem.texto}
            </p>
          )}
          {mensagem?.tipo === "erro" && !situacao && <button type="button" className="app-movel-botao app-movel-botao-discreto" onClick={() => setTentativa(t => t + 1)}>Tentar novamente</button>}
        </div>
      </SheetContent>
    </Sheet>
  );
}
