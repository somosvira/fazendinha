import { PaginacaoTerrano } from "@/components/PaginacaoTerrano";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorBox } from "@/financeiro/financeiro-ui";
import { consultarLeite } from "./operacoes-api";
import { ControlesHistoricosLeite } from "./ControlesHistoricosLeite";
import type { ConsultaControlesColetivos } from "./historico-types";

export function HistoricoColetivoLeite({ propriedadeId, inicio, fim }: { propriedadeId: number | null; inicio: string; fim: string }) {
  const [tamanho, setTamanho] = useState(20);
  const [pagina, setPagina] = useState(1), [revisao, setRevisao] = useState(0);
  const [dados, setDados] = useState<ConsultaControlesColetivos | null>(null), [erro, setErro] = useState<string | null>(null);
  useEffect(() => { setPagina(1); }, [propriedadeId, inicio, fim]);
  useEffect(() => {
    let ativo = true; setDados(null); setErro(null);
    if (propriedadeId === null) return;
    const query = new URLSearchParams({ inicio, fim, pagina: String(pagina), tamanho: String(tamanho) });
    void consultarLeite<ConsultaControlesColetivos>(`/controles-historicos/coletivos?${query}`, propriedadeId)
      .then(r => { if (ativo) setDados(r); })
      .catch((e: unknown) => { if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível consultar os agregados históricos"); });
    return () => { ativo = false; };
  }, [propriedadeId, inicio, fim, pagina, tamanho, revisao]);
  if (propriedadeId === null) return <p>Selecione um sítio para consultar os agregados históricos.</p>;
  if (erro) return <div className="grid justify-items-start gap-3"><ErrorBox erro={erro} /><Button variant="outline" onClick={() => setRevisao(r => r + 1)}>Consultar agregados novamente</Button></div>;
  if (!dados) return <p role="status">Consultando agregados históricos…</p>;
  return <>
    <ControlesHistoricosLeite itens={dados.itens} coletivo />
    <PaginacaoTerrano pagina={pagina} totalPaginas={Math.ceil(dados.total / dados.tamanho)} total={dados.total} porPagina={dados.tamanho} rotulo="Páginas dos agregados históricos" substantivo="documentos" onPagina={setPagina} onPorPagina={valor => { setTamanho(valor); setPagina(1); }} />
  </>;
}
