import type { CoberturaModosFinanceiros } from "./novo-api";
import "./financeiro-theme.css";
import type { Tab } from "../components/Shell";
import Balanco from "./Balanco";
import { CompromissosFinanceiros } from "./CompromissosFinanceiros";
import { ConfiguracoesFinanceiras } from "./ConfiguracoesFinanceiras";
import { ContasFinanceiras } from "./ContasFinanceiras";
import { OperacoesFinanceiras } from "./OperacoesFinanceiras";
import { RelatoriosFinanceiros } from "./RelatoriosFinanceiros";
import { VisaoGeralFinanceira } from "./VisaoGeralFinanceira";
import { Button, PageHeader, PaginaFinanceira, PaginaSemDados } from "./financeiro-ui";

type Props = {
  tab: Tab;
  onNav: (tab: Tab) => void;
  propriedadeId?: number | null;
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
  tab, onNav, propriedadeId = null, podeEditarCadastros = true, podeLancar = true, podeExportar = true,
  podeVerValores = true, podeConfigurarModo = false, podeAbrirOperacao = false, mostraContas = true,
  mostraBalanco = false, cobertura, erroCobertura, recarregarCobertura,
}: Props) {
  const tituloRestrito = titulosRestritos[tab];
  if (!podeVerValores && tituloRestrito) return <PaginaFinanceira><PageHeader titulo={tituloRestrito} /><section className="mt-5 rounded-xl border border-border bg-card p-6" role="status"><h2 className="text-lg font-semibold">Valores financeiros restritos</h2><p className="mt-2 text-sm text-muted-foreground">Seu perfil não tem permissão para consultar valores financeiros. As consultas operacionais de rebanho, sanidade, nutrição e estoque continuam disponíveis conforme suas áreas.</p></section></PaginaFinanceira>;
  if (tab === "balanco") {
    if (!cobertura) return <PaginaSemDados titulo="Balanço" label="Carregando modo financeiro" erro={erroCobertura ?? ""} onTentarNovamente={recarregarCobertura} />;
    if (!mostraBalanco) return <PaginaFinanceira><PageHeader titulo="Balanço" /><p role="status">Selecione um sítio que usa o modo Gastos para consultar o Balanço.</p></PaginaFinanceira>;
    return <Balanco propriedadeId={propriedadeId} podeAbrirOperacao={podeAbrirOperacao} />;
  }
  if (tab === "dashboard") return <VisaoGeralFinanceira onNav={onNav} podeLancar={podeLancar} mostraContas={mostraContas} cobertura={cobertura ?? undefined} />;
  if (tab === "lancar") return <OperacoesFinanceiras podeLancar={podeLancar} podeVerValores={podeVerValores} cobertura={cobertura} />;
  if (tab === "gastos") return <CompromissosFinanceiros onNav={onNav} podeLancar={podeLancar} />;
  if (tab === "caixinha") return mostraContas
    ? <ContasFinanceiras onNav={onNav} />
    : <PaginaFinanceira><PageHeader titulo="Contas e extratos" /><p role="status">Contas e extratos estão disponíveis nos sítios que usam o modo Contas e extratos.</p>{mostraBalanco && <Button secondary className="mt-3" onClick={() => onNav("balanco")}>Abrir balanço</Button>}</PaginaFinanceira>;
  if (tab === "cadastros" || tab === "plano") return <ConfiguracoesFinanceiras abaInicial={tab === "plano" ? "categorias" : "contas"} podeEditar={podeEditarCadastros} podeConfigurarModo={podeConfigurarModo} />;
  return <RelatoriosFinanceiros podeExportar={podeExportar} />;
}

export function FinanceiroContent(props: Parameters<typeof ConteudoFinanceiro>[0]) {
  return <div className="financeiro-content"><ConteudoFinanceiro {...props} /></div>;
}
