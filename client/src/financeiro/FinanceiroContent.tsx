import type { CoberturaModosFinanceiros } from "./novo-api";
import "./financeiro-theme.css";
import type { Tab } from "../components/Shell";
import { PageHeader, PaginaFinanceira, PaginaSemDados } from "./financeiro-ui";
import { lazy } from "react";

const Balanco = lazy(() => import("./Balanco"));
const CompromissosFinanceiros = lazy(() => import("./CompromissosFinanceiros").then(m => ({ default: m.CompromissosFinanceiros })));
const ConfiguracoesFinanceiras = lazy(() => import("./ConfiguracoesFinanceiras").then(m => ({ default: m.ConfiguracoesFinanceiras })));
const ContasFinanceiras = lazy(() => import("./ContasFinanceiras").then(m => ({ default: m.ContasFinanceiras })));
const OperacoesFinanceiras = lazy(() => import("./OperacoesFinanceiras").then(m => ({ default: m.OperacoesFinanceiras })));
const RelatoriosFinanceiros = lazy(() => import("./RelatoriosFinanceiros").then(m => ({ default: m.RelatoriosFinanceiros })));
const VisaoGeralFinanceira = lazy(() => import("./VisaoGeralFinanceira").then(m => ({ default: m.VisaoGeralFinanceira })));

type Props = {
  tab: Tab;
  onNav: (tab: Tab) => void;
  propriedadeId?: number | null;
  centralFinanceira?: boolean;
  podeEditarCadastros?: boolean;
  podeLancar?: boolean;
  podeExportar?: boolean;
  podeVerValores?: boolean;
  podeConfigurarModo?: boolean;
  podeAbrirOperacao?: boolean;
  mostraContas?: boolean;
  mostraBalanco?: boolean;
  cobertura?: CoberturaModosFinanceiros | null;
  erroCobertura?: string;
  recarregarCobertura?: () => void;
};

const titulosRestritos: Partial<Record<Tab, string>> = {
  dashboard: "Visão geral financeira", gastos: "Compromissos", caixinha: "Contas e extratos", balanco: "Balanço", relatorio: "Relatórios",
};

function ConteudoFinanceiro({
  tab, onNav, centralFinanceira, propriedadeId = null, podeEditarCadastros = true, podeLancar = true, podeExportar = true,
  podeVerValores = true, podeConfigurarModo = false, podeAbrirOperacao = false, mostraContas = true,
  mostraBalanco = false, cobertura, erroCobertura, recarregarCobertura,
}: Props) {
  const tituloRestrito = titulosRestritos[tab];
  if (!podeVerValores && tituloRestrito) return <PaginaFinanceira><PageHeader titulo={tituloRestrito} /><section className="mt-5 rounded-xl border border-border bg-card p-6" role="status"><h2 className="text-lg font-semibold">Valores financeiros restritos</h2><p className="mt-2 text-sm text-muted-foreground">Seu perfil não tem permissão para consultar valores financeiros. As consultas operacionais de rebanho, sanidade, nutrição e estoque continuam disponíveis conforme suas áreas.</p></section></PaginaFinanceira>;
  if (tab === "balanco") {
    if (!cobertura) return <PaginaSemDados titulo="Balanço" label="Carregando modo financeiro" erro={erroCobertura ?? ""} onTentarNovamente={recarregarCobertura} />;
    if (!mostraBalanco) return <PaginaFinanceira><PageHeader titulo="Balanço" /><p role="status">{propriedadeId == null ? "Nenhum sítio usa o modo Gastos." : "Este sítio não usa o modo Gastos."}</p></PaginaFinanceira>;
    return <Balanco propriedadeId={propriedadeId} podeAbrirOperacao={podeAbrirOperacao} />;
  }
  if (tab === "dashboard") return <VisaoGeralFinanceira onNav={onNav} podeLancar={podeLancar} mostraContas={mostraContas} cobertura={cobertura ?? undefined} />;
  if (tab === "lancar") return <OperacoesFinanceiras podeLancar={podeLancar} podeVerValores={podeVerValores} cobertura={cobertura} />;
  if (tab === "gastos") return <CompromissosFinanceiros onNav={onNav} podeLancar={podeLancar} />;
  if (tab === "caixinha") return <ContasFinanceiras onNav={onNav} mostraContas={mostraContas} mostraBalanco={mostraBalanco} erroCobertura={erroCobertura} recarregarCobertura={recarregarCobertura} />;
  if (tab === "cadastros" || tab === "plano") return <ConfiguracoesFinanceiras centralFinanceira={centralFinanceira} abaInicial={tab === "plano" ? "categorias" : "contas"} podeEditar={podeEditarCadastros} podeConfigurarModo={podeConfigurarModo} />;
  if (tab === "relatorio") return <RelatoriosFinanceiros podeExportar={podeExportar} />;
  return null;
}

export function FinanceiroContent(props: Parameters<typeof ConteudoFinanceiro>[0]) {
  return <div className="financeiro-content"><ConteudoFinanceiro {...props} /></div>;
}
