/* App do celular — topo compacto e barra de abas no lugar da sidebar.
 *
 * Só aparece em modo app (ver lib/modoApp.ts). As telas continuam as mesmas do
 * sistema; aqui muda apenas como se navega entre elas no celular. */

import { useState } from "react";
import { useContagensAvisos } from "../avisos/useContagensAvisos";
import { ArrowLeftRight, PanelsTopLeft, Boxes, CalendarClock, ChevronRight, FileText, Home, MoreHorizontal, Search, Sparkles, Wallet, Users, Banknote, type LucideIcon } from "lucide-react";
import type { Tab } from "./Shell";
import { AppFarmPicker } from "./FarmPicker";
import { UserPicker } from "./Header";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "./ui/sheet";
import type { User } from "../data/acessos";
import { SininhoApp } from "./SininhoApp";
import { desvincularAoSair } from "../lib/notificacoesPush";
import "../styles/app-movel.css";

type ItemApp = { id: Tab; label: string; icone: LucideIcon; ativoEm?: Tab[] };

const ABAS_PRINCIPAIS: ItemApp[] = [
  { id: "dashboard", label: "Início", icone: Home },
  { id: "lancar", label: "Operações", icone: ArrowLeftRight },
  { id: "estoque", label: "Estoque", icone: Boxes, ativoEm: ["estoque-avisos"] },
  { id: "assistente", label: "Assistente", icone: Sparkles },
];

const ITENS_MAIS: ItemApp[] = [
  { id: "avisos", label: "Avisos gerais", icone: PanelsTopLeft },
  { id: "financeiro-avisos", label: "Avisos financeiros", icone: PanelsTopLeft },
  { id: "gastos", label: "Compromissos", icone: CalendarClock },
  { id: "recorrentes", label: "Folha de pagamento", icone: Banknote },
  { id: "pessoas", label: "Pessoas", icone: Users },
  { id: "caixinha", label: "Contas e extratos", icone: Wallet },
  { id: "balanco", label: "Balanço", icone: Wallet },
  { id: "relatorio", label: "Relatórios", icone: FileText },
];

export function TopoApp({ user, propAtiva, onTrocarProp, onAbrirBusca, onSair }: {
  user: User;
  propAtiva: number | null;
  onTrocarProp: (id: number | null) => void;
  onAbrirBusca: () => void;
  onSair?: () => void;
}) {
  return (
    <header className="app-movel-topo print:hidden">
      <AppFarmPicker propAtiva={propAtiva} onTrocarProp={onTrocarProp} />
      <button type="button" className="app-movel-icone" aria-label="Buscar no Terrano" aria-haspopup="dialog" onClick={onAbrirBusca}>
        <Search size={20} aria-hidden />
      </button>
      <SininhoApp />
      <UserPicker user={user} onSair={onSair && (() => { void desvincularAoSair().finally(onSair); })} />
    </header>
  );
}

export function AbasApp({ atual, podeVer, onNav }: {
  atual: Tab;
  podeVer: (tab: Tab) => boolean;
  onNav: (tab: Tab) => void;
}) {
  const [maisAberto, setMaisAberto] = useState(false);
  const contagem = useContagensAvisos(atual);
  const principais = ABAS_PRINCIPAIS.filter((item) => podeVer(item.id));
  const mais = ITENS_MAIS.filter((item) => podeVer(item.id));
  const noMais = mais.some((item) => item.id === atual || item.ativoEm?.includes(atual));
  const ir = (tab: Tab) => { setMaisAberto(false); onNav(tab); };

  return (
    <>
      <nav className="app-movel-abas print:hidden" aria-label="Navegação principal">
        {principais.map(({ id, label, icone: Icone, ativoEm }) => (
          <button key={id} type="button" className="app-movel-aba" aria-current={atual === id || ativoEm?.includes(atual) ? "page" : undefined} onClick={() => ir(id)}>
            <Icone size={22} aria-hidden />
            <span>{label}</span>
          </button>
        ))}
        <button type="button" className="app-movel-aba" aria-current={noMais ? "page" : undefined} aria-haspopup="dialog" aria-expanded={maisAberto} onClick={() => setMaisAberto(true)}>
          <MoreHorizontal size={22} aria-hidden />
          <span>Mais</span>
        </button>
      </nav>
      <Sheet open={maisAberto} onOpenChange={setMaisAberto}>
        <SheetContent side="bottom" className="app-movel-mais gap-0 rounded-t-[16px] p-0">
          <SheetTitle className="app-movel-mais-titulo">Mais</SheetTitle>
          <SheetDescription className="sr-only">Avisos e outras telas disponíveis</SheetDescription>
          <ul>
            {mais.map(({ id, label, icone: Icone, ativoEm }) => (
              <li key={id}>
                <button type="button" aria-current={atual === id || ativoEm?.includes(atual) ? "page" : undefined} onClick={() => ir(id)}>
                  <Icone size={20} aria-hidden />
                  <span>{label}{contagem(id) != null && <span className="ml-2 tabular-nums">{contagem(id)}</span>}</span>
                  <ChevronRight size={18} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </>
  );
}
