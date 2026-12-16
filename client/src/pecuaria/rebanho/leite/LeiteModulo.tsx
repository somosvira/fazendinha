import { AcoesRotinaLeite } from "./CabecalhoRotinaLeite";
import { ExigeSitioDoShell } from "../../../components/EscolherSitioSidebar";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { ResumoDestinosLeite } from "./ResumoDestinosLeite";
import { useEffect, useState } from "react";
import { Box, ChartNoAxesCombined, FlaskConical, Milk, Truck, Wallet, Droplets, Settings2, FileText, FileSearch, Wrench, ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PageHeader } from "../../../financeiro/financeiro-ui";
import { SubTabs } from "../../../components/SubTabs";
import { Button } from "../../../components/ui/button";
import { navegarPara } from "../../../router";
import { executarComGuardaNavegacao } from "../../../navegacaoGuardada";
import { PreviaHistoricaLeite } from "./PreviaHistoricaLeite";
import { OrdenhasGerais } from "./OrdenhasGerais";
import { ConfiguracoesProducaoLeite } from "./ConfiguracoesProducaoLeite";
import { Leite } from "./Leite";
import { ControleIndividualConsolidado } from "./ControleIndividualConsolidado";
import { ConsultasComerciaisLeite } from "./ConsultasComerciaisLeite";
import { ConsultasProducaoLeite } from "./ConsultasProducaoLeite";
import { EstoqueLeite } from "./EstoqueLeite";
import { RelatoriosLeite } from "./RelatoriosLeite";
import { QualidadeLeite } from "./QualidadeLeite";
import { VendasLeite } from "./VendasLeite";
import { ProgramacaoRetirada } from "./UIProgramacaoRetirada";
import { DescarteLeite } from "./DescarteLeite";
import { DestinosLeite } from "./UIDestinosLeite";
import "./operacoes.css";
import "./refino-operacional.css";
import "./rotina-leite.css";

const consultas = [
  { id: "ordenhas", nome: "Ordenhas", Icon: Milk },
  { id: "producao", nome: "Produção", Icon: ChartNoAxesCombined },
  { id: "estoque", nome: "Estoque", Icon: Box },
  { id: "coletas", nome: "Coletas", Icon: Truck },
  { id: "qualidade", nome: "Qualidade", Icon: FlaskConical },
  { id: "vendas", nome: "Vendas", Icon: Wallet },
  { id: "destinos", nome: "Alimentação e descarte", Icon: Droplets },
];
const lerSecao = () => {
  const atual = new URLSearchParams(location.search).get("leiteSecao") ?? "ordenhas";
  return atual === "operacoes" || atual === "comercial" ? "vendas" : atual === "custos" ? "producao" : atual;
};
const lerAbaDestinos = () => { const aba=new URLSearchParams(location.search).get("destinosAba");return aba&&["fornecimentos","retiradas","descarte"].includes(aba)?aba:"fornecimentos"; };
export function LeiteModulo({ podeLancar, podeFinanceiro, podeExportar = false, onSelecionarSitio }: {
  podeLancar: boolean; podeFinanceiro: boolean; podeExportar?: boolean; onSelecionarSitio?: (id: number) => void;
}) {
  const sitio = getPropriedadeAtiva();
  const [destinosAba,setDestinosAba] = useState(lerAbaDestinos);
  const [revisaoDestinos, setRevisaoDestinos] = useState(0);
  const [modo, setModo] = useState(() => new URLSearchParams(location.search).get("leiteModo") ?? "geral");
  const [secao, setSecao] = useState(lerSecao);
  const [acoesContainer, setAcoesContainer] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const atualizar = () => { setModo(new URLSearchParams(location.search).get("leiteModo") ?? "geral"); setSecao(lerSecao()); setDestinosAba(lerAbaDestinos); };
    window.addEventListener("popstate", atualizar);
    return () => window.removeEventListener("popstate", atualizar);
  }, []);
  function selecionar(valor: string, forma?: string) {
    const url = new URL(location.href);
    url.searchParams.set("leiteSecao", valor);
    if (forma) url.searchParams.set("leiteModo", forma);
    void executarComGuardaNavegacao(() => navegarPara(url.pathname + url.search + url.hash));
  }
  const operacional = consultas.some(c => c.id === secao);
  const seletorModos = <SubTabs variant="financeiro" aparencia="segmentado" className="leite-modos" ariaLabel="Forma de aferição" tabs={[{ id: "geral", label: "Ordenhas registradas" }, { id: "individual", label: "Controle individual" }]} active={modo} onSelect={id => selecionar("ordenhas", id)} />;
  return <div className="leite-modulo leite-rotina-reformulada">
    <PageHeader titulo={secao === "configuracoes" ? "Configurações de produção" : secao === "relatorios" ? "Relatórios do leite" : secao === "historico" ? "Conferir importação" : "Leite"} acao={<div className="leite-cabecalho-acoes" data-rotina={secao}><div ref={setAcoesContainer} className="leite-modulo-acoes" />{operacional && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" aria-label="Ferramentas do leite"><Wrench size={16} aria-hidden /><span>Ferramentas</span><ChevronDown size={14} aria-hidden /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => selecionar("relatorios")}><FileText size={16} aria-hidden />Relatórios</DropdownMenuItem><DropdownMenuItem onSelect={() => selecionar("historico")}><FileSearch size={16} aria-hidden />Conferir importação</DropdownMenuItem></DropdownMenuContent></DropdownMenu>}<Button aria-current={secao === "configuracoes" ? "page" : undefined} className="leite-configuracoes-acao" variant="outline" onClick={() => selecionar("configuracoes")} aria-label="Configurações de produção" title="Configurações de produção"><Settings2 size={16} aria-hidden /><span>Configurações</span></Button></div>} />
    <nav aria-label="Produção de leite" className="leite-navegacao leite-sete-rotinas">
      <SubTabs variant="financeiro" ariaLabel="Rotinas do leite" tabs={consultas.map(({ id, nome, Icon }) => ({ id, label: nome, icon: Icon }))} active={secao} onSelect={id => selecionar(id)} />
    </nav>
    <AcoesRotinaLeite.Provider value={acoesContainer}><div className="leite-superficie" data-rotina={secao}>
      {secao === "producao" ? <ConsultasProducaoLeite podeExportar={podeExportar} /> : secao === "estoque" ? <EstoqueLeite podeLancar={podeLancar} podeFinanceiro={podeFinanceiro} />
        : secao === "coletas" ? <ConsultasComerciaisLeite tipo="coletas" podeLancar={podeLancar} />
        : secao === "vendas" ? <VendasLeite podeLancar={podeLancar} podeFinanceiro={podeFinanceiro} />
        : secao === "qualidade" ? <QualidadeLeite podeLancar={podeLancar} />
        : secao === "destinos" ? <><ResumoDestinosLeite revisao={revisaoDestinos}/><div className="leite-historicos-destinos"><SubTabs aparencia="segmentado" variant="financeiro" ariaLabel="Históricos dos destinos" tabs={[{id:"fornecimentos",label:"Fornecimentos"},{id:"retiradas",label:"Casa e Funcionários"},{id:"descarte",label:"Descarte físico"}]} active={destinosAba} onSelect={id=>{setDestinosAba(id);const url=new URL(location.href);url.searchParams.set("destinosAba",id);history.replaceState(history.state,"",url);}}/>
          <div hidden={destinosAba!=="fornecimentos"}><DestinosLeite podeLancar={podeLancar} aoMudou={()=>setRevisaoDestinos(v=>v+1)}/></div>
          <div hidden={destinosAba!=="retiradas"}><DescarteLeite modo="retirada" podeLancar={podeLancar} aoMudou={()=>setRevisaoDestinos(v=>v+1)}/></div>
          <div hidden={destinosAba!=="descarte"}><DescarteLeite podeLancar={podeLancar} aoMudou={()=>setRevisaoDestinos(v=>v+1)}/></div>
        </div></>
        : secao === "relatorios" ? <RelatoriosLeite podeExportar={podeExportar} podeFinanceiro={podeFinanceiro} />
        : sitio == null && (secao === "historico" || secao === "configuracoes" || modo === "registro") ? <>
          <ExigeSitioDoShell onSelecionar={onSelecionarSitio}/>
        </>
        : secao === "historico" ? <PreviaHistoricaLeite podeLancar={podeLancar} />
        : secao === "programacao" ? <ProgramacaoRetirada podeLancar={podeLancar} />
        : secao === "configuracoes" ? <><ConfiguracoesProducaoLeite podeLancar={podeLancar} /><ProgramacaoRetirada podeLancar={podeLancar} /></>
        : sitio == null ? <ExigeSitioDoShell onSelecionar={onSelecionarSitio} consolidado={<>{seletorModos}{modo === "individual" ? <ControleIndividualConsolidado acoesContainer={acoesContainer} /> : <OrdenhasGerais podeLancar={podeLancar} acoesContainer={acoesContainer} />}</>}/>
        : <>
          {modo !== "registro" && seletorModos}
          {modo === "individual" ? <Leite podeLancar={podeLancar} acoesContainer={acoesContainer} /> : <OrdenhasGerais podeLancar={podeLancar} acoesContainer={acoesContainer} />}
        </>}
    </div>
    </AcoesRotinaLeite.Provider>
  </div>;
}
