/* Sininho do topo do app do celular: mostra quantos avisos novos chegaram e
 * abre a lista deles. Abrir a lista marca tudo como visto. A configuração dos
 * avisos (ligar no aparelho, escolher os tipos) fica no rodapé da lista. */

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, ChevronRight, Settings } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "./ui/sheet";
import { NotificacoesApp } from "./NotificacoesApp";
import { navegarPara } from "../router";
import { EVENTO_CAIXA, marcarCaixaLida, obterCaixa, obterNumeroNovas, type ItemCaixaNotificacoes } from "../lib/notificacoesPush";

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

  const pedidoLista = useRef(0);
  const pedidoNumero = useRef(0);
  const [erroLeitura, setErroLeitura] = useState(false);

  const atualizarNumero = useCallback(() => {
    const id = ++pedidoNumero.current;
    void obterNumeroNovas().then(c => {
      if (id === pedidoNumero.current) setNovas(c.novas);
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    atualizarNumero();
    const relogio = window.setInterval(() => { if (document.visibilityState === "visible") atualizarNumero(); }, INTERVALO_MS);
    const aoVoltar = () => { if (document.visibilityState === "visible") atualizarNumero(); };
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener(EVENTO_CAIXA, atualizarNumero);
    return () => {
      pedidoLista.current++;
      pedidoNumero.current++;
      window.clearInterval(relogio);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener(EVENTO_CAIXA, atualizarNumero);
    };
  }, [atualizarNumero]);

  function fechar() {
    pedidoLista.current++;
    setAberto(false);
  }

  function abrir() {
    const lista = ++pedidoLista.current;
    const numero = ++pedidoNumero.current;
    setAberto(true);
    setErro(false);
    setErroLeitura(false);
    setItens(null);
    void obterCaixa()
      .then(c => {
        if (lista !== pedidoLista.current) return;
        setItens(c.itens);
        if (numero === pedidoNumero.current) setNovas(c.novas);
        if (c.novas > 0 && c.itens.length) {
          void marcarCaixaLida(c.itens[0].createdAt).then(() => {
            // Um push durante a abertura pode incluir avisos posteriores à lista.
            if (numero === pedidoNumero.current) setNovas(0);
            else atualizarNumero();
          }).catch(() => { if (lista === pedidoLista.current) setErroLeitura(true); });
        }
      })
      .catch(() => { if (lista === pedidoLista.current) setErro(true); });
  }

  const rotulo = novas > 0 ? `Notificações: ${novas} ${novas === 1 ? "nova" : "novas"}` : "Notificações";
  return (
    <>
      <button type="button" className="app-movel-icone app-movel-sininho" aria-label={rotulo} aria-haspopup="dialog" aria-expanded={aberto} onClick={abrir}>
        <Bell size={20} aria-hidden />
        {novas > 0 && <span className="app-movel-sininho-numero" aria-hidden>{novas > 99 ? "99+" : novas}</span>}
      </button>
      <Sheet open={aberto} onOpenChange={v => { if (!v) fechar(); }}>
        <SheetContent side="bottom" className="app-movel-mais app-movel-caixa gap-0 rounded-t-[16px] p-0">
          <SheetTitle className="app-movel-mais-titulo">Notificações</SheetTitle>
          <SheetDescription className="sr-only">Avisos dos últimos 30 dias do Financeiro e do Estoque</SheetDescription>
          <div className="app-movel-caixa-lista">
            {(erro || erroLeitura) && <div className="app-movel-caixa-vazia" role="alert">
              <p>{erro ? "Não foi possível carregar as notificações." : "Não foi possível marcar os avisos como lidos."}</p>
              <button type="button" className="app-movel-botao app-movel-botao-discreto mt-3" onClick={abrir}>Tentar novamente</button>
            </div>}
            {erro ? null
              : itens == null ? <p className="app-movel-caixa-vazia" role="status" aria-busy="true">Carregando notificações…</p>
              : itens.length === 0 ? <p className="app-movel-caixa-vazia">Nenhuma notificação nos últimos 30 dias.</p>
              : <ul>
                {itens.map((item) => (
                  <li key={item.id}>
                    <button type="button" data-nova={!item.lida || undefined} disabled={!item.url}
                      onClick={() => { if (item.url) { fechar(); navegarPara(item.url); } }}>
                      <span className="app-movel-caixa-texto">
                        <strong>{item.titulo}</strong>
                        {item.corpo && <span>{item.corpo}</span>}
                        <small>{!item.lida && <span className="sr-only">Nova. </span>}{quandoChegou(item.createdAt)}</small>
                      </span>
                      {item.url && <ChevronRight size={18} aria-hidden />}
                    </button>
                  </li>
                ))}
              </ul>}
          </div>
          <ul className="app-movel-caixa-rodape">
            <li>
              <button type="button" onClick={() => { fechar(); setConfigurando(true); }}>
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
