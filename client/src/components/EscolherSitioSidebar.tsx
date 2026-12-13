import "./escolher-sitio-sidebar.css";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { House, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePropriedadesConhecidas } from "../api/propriedadesConhecidas";
import { listarPropriedades, type PropriedadeDTO } from "../api/propriedades";
import { getPropriedadeAtiva, pedirTrocaSitio } from "../propriedadeScope";
import { ErrorBox, Empty } from "../financeiro/financeiro-ui";
import { EsqueletoCampo } from "./Esqueleto";

const SELETOR_SITIO = "button.app-header-escopo";
const visivel = (el: HTMLElement | null | undefined): el is HTMLElement => !!el && el.getClientRects().length > 0;

/** Abre o seletor de sítio do topo (Radix abre no pointerdown). */
function abrirSeletorDeSitio() {
  const gatilho = [...document.querySelectorAll<HTMLElement>(SELETOR_SITIO)].find(el => visivel(el));
  if (!gatilho) return;
  gatilho.focus();
  gatilho.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerType: "mouse" }));
}

/** Aviso padrão quando a área exige um sítio e a visão está em Todos os sítios.
 *  A escolha acontece aqui mesmo (um botão por sítio); com muitos sítios, abre o seletor. */
export function AvisoEscolherSitio({ sitios }: { sitios?: PropriedadeDTO[] } = {}) {
  const conhecidos = usePropriedadesConhecidas();
  const ativos = (sitios ?? conhecidos).filter(p => p.ativo !== false);
  return <section className="escolher-sitio-sidebar" aria-label="Escolha do sítio">
    <span className="escolher-sitio-simbolo"><MapPin size={24} aria-hidden /></span>
    <h2>Escolha um sítio</h2>
    <p>Esta área mostra um sítio por vez.</p>
    {ativos.length >= 2 && ativos.length <= 6
      ? <div className="escolher-sitio-opcoes" role="group" aria-label="Sítios">
        {ativos.map(p => <Button key={p.id} variant="outline" onClick={() => pedirTrocaSitio(p.id)}><House size={16} aria-hidden />{p.nome}</Button>)}
      </div>
      : <Button variant="outline" onClick={abrirSeletorDeSitio}>Escolher sítio</Button>}
  </section>;
}

function useSitiosAtivos(habilitado: boolean) {
  const [sitios, setSitios] = useState<PropriedadeDTO[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [revisao, setRevisao] = useState(0);
  useEffect(() => {
    if (!habilitado) return;
    let ativo = true;
    setErro(null); setSitios(null);
    void listarPropriedades()
      .then(lista => { if (ativo) setSitios(lista.filter(p => p.ativo !== false)); })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível carregar os sítios."); });
    return () => { ativo = false; };
  }, [habilitado, revisao]);
  return { sitios, erro, tentarNovamente: () => setRevisao(v => v + 1) };
}

function EstadoSitios({ erro, tentarNovamente }: { erro: string | null; tentarNovamente: () => void }) {
  return erro
    ? <div className="grid justify-items-start gap-3"><ErrorBox erro={erro} /><Button variant="outline" onClick={tentarNovamente}>Tentar novamente</Button></div>
    : <EsqueletoCampo label="Carregando sítios" />;
}

/**
 * Área que exige um sítio e é controlada pelo shell (Leite, Bezerreiro).
 * Com um único sítio ativo não há escolha a fazer: o shell recebe esse sítio.
 * Com vários, a escolha fica na sidebar; nada é assumido.
 */
export function ExigeSitioDoShell({ onSelecionar, consolidado }: { onSelecionar?: (id: number) => void; /** Com 2+ sítios ativos, mostra esta visão consolidada em vez do aviso. */ consolidado?: ReactNode }) {
  const { sitios, erro, tentarNovamente } = useSitiosAtivos(true);
  const unico = sitios?.length === 1 ? sitios[0] : null;
  useEffect(() => { if (unico) onSelecionar?.(unico.id); }, [unico, onSelecionar]);
  if (sitios === null || unico) return <EstadoSitios erro={erro} tentarNovamente={tentarNovamente} />;
  if (!sitios.length) return <Empty>Nenhum sítio ativo disponível para esta conta.</Empty>;
  return consolidado ? <>{consolidado}</> : <AvisoEscolherSitio sitios={sitios} />;
}

/**
 * Consulta que exige um sítio, lendo sempre o escopo da sidebar.
 * Com um único sítio ativo, consulta esse sítio; com vários em Consolidado, orienta a escolha na sidebar.
 */
/** `cabecalhoAviso` só aparece junto do aviso: a página sem sítio ainda diz onde a pessoa está e como voltar. */
export function ConsultaDoSitio({ children, cabecalho, cabecalhoAviso, consolidado }: { children: (sitioId: number) => ReactNode; cabecalho?: ReactNode; cabecalhoAviso?: ReactNode; /** Com 2+ sítios em Consolidado, mostra esta visão em vez do aviso. */ consolidado?: ReactNode }) {
  const global = getPropriedadeAtiva();
  const { sitios, erro, tentarNovamente } = useSitiosAtivos(global == null);
  // Trocar o sítio na sidebar remonta a área: rascunhos e conferências do sítio anterior não sobrevivem.
  if (global != null) return <>{cabecalho}<Fragment key={global}>{children(global)}</Fragment></>;
  const unico = sitios?.length === 1 ? sitios[0] : null;
  return <div className="consulta-por-sitio">
    {cabecalho}
    {sitios === null ? <EstadoSitios erro={erro} tentarNovamente={tentarNovamente} />
      : unico ? <div key={unico.id}>{children(unico.id)}</div>
      : !sitios.length ? <Empty>Nenhum sítio disponível para consulta.</Empty>
      : consolidado ?? <>{cabecalhoAviso}<AvisoEscolherSitio sitios={sitios} /></>}
  </div>;
}
