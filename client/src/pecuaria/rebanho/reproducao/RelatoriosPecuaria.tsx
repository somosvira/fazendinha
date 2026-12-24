import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { PageHeader, PaginaFinanceira } from "../../../financeiro/financeiro-ui";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { navegarPara, tabToPath } from "../../../router";
import { ConsultaPorSitio } from "./ConsultaPorSitio";
import { RelatorioPartos } from "./RelatorioPartos";
import { PartosPosParto } from "./PartosPosParto";
import { IndicadoresReprodutivos } from "./IndicadoresReprodutivos";
import { RelatoriosLeite } from "../leite/RelatoriosLeite";
import { relatoriosDisponiveis, type FonteId } from "../../relatorios/catalogo";
import type { ConsultaPersonalizavel } from "../../relatorios/fontes";
import { CatalogoRelatorios } from "../../relatorios/CatalogoRelatorios";
import { ehFonteCatalogo, type FonteCatalogoId } from "../../relatorios/catalogo-operacional";
import { RelatoriosComplementares } from "../../relatorios/RelatoriosComplementares";
import { ehFonteAcompanhamento, type FonteAcompanhamento } from "../../relatorios/acompanhamento";
import "../../relatorios/relatorios.css";
import "../../relatorios/hierarquia-relatorios.css";

function daUrl() {
  const params = new URLSearchParams(window.location.search);
  const tipo = relatoriosDisponiveis.find(item => item.id === params.get("tipo"))?.id ?? "partos";
  const fonte = params.get("relatorio");
  return {
    tipo,
    operacional: fonte && ehFonteCatalogo(fonte) ? fonte : "animais" as const,
    relatorio: fonte && ehFonteAcompanhamento(fonte) ? fonte : "iep" as const,
  };
}

function alterarConsulta(chave: "tipo" | "relatorio", valor: string) {
  const url = new URL(window.location.href);
  url.searchParams.set(chave, valor);
  url.searchParams.delete("animalId");
  url.searchParams.delete("loteId");
  navegarPara(url.pathname + url.search + url.hash);
}

function personalizarConsulta(fonte: FonteId, propriedadeId: number | null, consulta: ConsultaPersonalizavel) {
  // Use o recorte efetivamente aplicado, inclusive quando a URL não traz o período padrão.
  const { inicio, fim, campos, filtros, animalId, loteId, busca } = consulta;
  const params = new URLSearchParams({ fonte, inicio, fim });
  if (propriedadeId != null) params.set("propriedadeId", String(propriedadeId));
  if (animalId) params.set("animalId", animalId);
  if (loteId) params.set("loteId", loteId);
  for (const campo of campos) params.append("campo", campo);
  if (Object.keys(filtros).length) {
    params.set("filtroFonte", fonte);
    params.set("filtrosRelatorio", JSON.stringify(filtros));
  }
  // A busca textual pode valer só para a página aberta. Não a converta em filtro global.
  if (busca || !campos.length) params.set("revisar", "1");
  navegarPara(tabToPath("relatorios") + "/novo?" + params);
}

type Props = { podeLancar: boolean; podeExportar?: boolean; podeFinanceiro?: boolean; podePersonalizar?: boolean };

export function RelatoriosPecuaria({ podeLancar, podeExportar = false, podeFinanceiro = false, podePersonalizar = true }: Props) {
  const [{ tipo, relatorio, operacional }, setRota] = useState(daUrl);
  useEffect(() => {
    const sync = () => setRota(daUrl());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  function consulta(propriedadeId: number | null) {
    switch (tipo) {
      case "acompanhamento":
        return <RelatoriosComplementares propriedadeId={propriedadeId} fonte={relatorio} podeExportar={podeExportar}
          selecionar={(id: FonteAcompanhamento) => alterarConsulta("relatorio", id)}
          personalizar={podePersonalizar ? dados => personalizarConsulta(relatorio, propriedadeId, dados) : undefined} />;
      case "catalogo":
        return <CatalogoRelatorios propriedadeId={propriedadeId} fonte={operacional} podeExportar={podeExportar}
          selecionar={(id: FonteCatalogoId) => alterarConsulta("relatorio", id)}
          personalizar={podePersonalizar ? dados => personalizarConsulta(operacional, propriedadeId, dados) : undefined} />;
      case "partos":
        return propriedadeId == null ? <PartosPosParto propriedadeId={null} />
          : <RelatorioPartos propriedadeId={propriedadeId} podeLancar={podeLancar} podeExportar={podeExportar} />;
      case "indicadores":
        return <IndicadoresReprodutivos propriedadeId={propriedadeId} podeLancar={podeLancar} podeExportar={podeExportar}
          modo={propriedadeId == null ? "painel" : "relatorio"} />;
      case "leite":
        return <RelatoriosLeite propriedadeId={propriedadeId ?? undefined} podeExportar={podeExportar} podeFinanceiro={podeFinanceiro} />;
    }
  }

  return <PaginaFinanceira>
    <div className="relatorios-pecuaria">
      <ConsultaPorSitio consolidado={consulta(null)} cabecalho={controle => <>
        <PageHeader titulo="Relatórios da Pecuária" acao={<div className="rel-cabecalho-acoes">
          {controle}
          {podePersonalizar && <Button variant="outline" onClick={() => navegarPara(tabToPath("relatorios"))}>
            <ArrowLeft size={16} aria-hidden />Todos os modelos
          </Button>}
        </div>} />
        <Tabs value={tipo} onValueChange={id => alterarConsulta("tipo", id)}>
          <TabsList variant="line" className="rel-tabs">
            {relatoriosDisponiveis.map(item => <TabsTrigger key={item.id} value={item.id}>{item.label}</TabsTrigger>)}
          </TabsList>
        </Tabs>
      </>}>{consulta}</ConsultaPorSitio>
    </div>
  </PaginaFinanceira>;
}
