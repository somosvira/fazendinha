/* Sininho do topo do app do celular: mostra quantos avisos novos chegaram e
 * abre a lista deles. Abrir a lista marca tudo como visto. A configuração dos
 * avisos (ligar no aparelho, escolher os tipos) fica no rodapé da lista. */

import { useCallback, useEffect, useState } from "react";
import { Bell, ChevronRight, Settings } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "./ui/sheet";
import { NotificacoesApp } from "./NotificacoesApp";
import { navegarPara } from "../router";
import { EVENTO_CAIXA, marcarCaixaLida, obterCaixa, type ItemCaixaNotificacoes } from "../lib/notificacoesPush";

const INTERVALO_MS = 60_000;

/** "agora", "há 5 min", "há 3 h", "ontem, 14:30" ou "05/12, 09:10". */
export function quandoChegou(iso: string, agora = new Date()): string {
  const data = new Date(iso);
  const minutos = Math.floor((agora.getTime() - data.getTime()) / 60_000);
  if (minutos < 1) return "agora";
  if (minutos < 60) return `há ${minutos} min`;
  const hora = data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const dia = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
  if (minutos < 12 * 60 && dia(data) === dia(agora)) return `há ${Math.floor(minutos / 60)} h`;
  const ontem = new Date(agora.getTime() - 24 * 3600_000);
  if (dia(data) === dia(ontem)) return `ontem, ${hora}`;
  return dia(data) === dia(agora) ? `hoje, ${hora}` : `${dia(data)}, ${hora}`;
}

export function SininhoApp() {
  const [novas, setNovas] = useState(0);
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<ItemCaixaNotificacoes[] | null>(null);
  const [erro, setErro] = useState(false);
  const [configurando, setConfigurando] = useState(false);

  const atualizarNumero = useCallback(() => {
    void obterCaixa().then((c) => setNovas(c.novas)).catch(() => undefined);
  }, []);

  useEffect(() => {
    atualizarNumero();
    const relogio = window.setInterval(() => { if (document.visibilityState === "visible") atualizarNumero(); }, INTERVALO_MS);
    const aoVoltar = () => { if (document.visibilityState === "visible") atualizarNumero(); };
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener(EVENTO_CAIXA, atualizarNumero);
    return () => {
      window.clearInterval(relogio);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener(EVENTO_CAIXA, atualizarNumero);
    };
  }, [atualizarNumero]);

  function abrir() {
    setAberto(true);
    setErro(false);
    setItens(null);
    void obterCaixa()
      .then((c) => {
        setItens(c.itens);
        if (c.novas > 0) void marcarCaixaLida().then(() => setNovas(0)).catch(() => undefined);
        else setNovas(0);
      })
      .catch(() => setErro(true));
  }

  const rotulo = novas > 0 ? `Notificações: ${novas} ${novas === 1 ? "nova" : "novas"}` : "Notificações";
  return (
    <>
      <button type="button" className="app-movel-icone app-movel-sininho" aria-label={rotulo} aria-haspopup="dialog" aria-expanded={aberto} onClick={abrir}>
        <Bell size={20} aria-hidden />
        {novas > 0 && <span className="app-movel-sininho-numero" aria-hidden>{novas > 99 ? "99+" : novas}</span>}
      </button>
      <Sheet open={aberto} onOpenChange={setAberto}>
        <SheetContent side="bottom" className="app-movel-mais app-movel-caixa gap-0 rounded-t-[16px] p-0">
          <SheetTitle className="app-movel-mais-titulo">Notificações</SheetTitle>
          <SheetDescription className="sr-only">Avisos dos últimos 30 dias do Financeiro e do Estoque</SheetDescription>
          <div className="app-movel-caixa-lista">
            {erro ? <p className="app-movel-caixa-vazia">Não foi possível carregar as notificações. Feche e abra de novo.</p>
              : itens == null ? <p className="app-movel-caixa-vazia" role="status">Carregando…</p>
              : itens.length === 0 ? <p className="app-movel-caixa-vazia">Nenhuma notificação nos últimos 30 dias.</p>
              : <ul>
                {itens.map((item) => (
                  <li key={item.id}>
                    <button type="button" data-nova={!item.lida || undefined} onClick={() => { setAberto(false); navegarPara(item.url); }}>
                      <span className="app-movel-caixa-texto">
                        <strong>{item.titulo}</strong>
                        {item.corpo && <span>{item.corpo}</span>}
                        <small>{!item.lida && <span className="sr-only">Nova. </span>}{quandoChegou(item.createdAt)}</small>
                      </span>
                      <ChevronRight size={18} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>}
          </div>
          <ul className="app-movel-caixa-rodape">
            <li>
              <button type="button" onClick={() => { setAberto(false); setConfigurando(true); }}>
                <Settings size={20} aria-hidden />
                <span>Configurar avisos</span>
                <ChevronRight size={18} aria-hidden />
              </button>
            </li>
          </ul>
        </SheetContent>
      </Sheet>
      <NotificacoesApp aberto={configurando} onFechar={() => setConfigurando(false)} />
    </>
  );
}
