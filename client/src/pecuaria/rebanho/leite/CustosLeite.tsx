import { explicarCustoLeite } from "./motivosCusto";
import { EsqueletoLista } from "@/components/Esqueleto";
import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CabecalhoTabela, Pill } from "../../../financeiro/financeiro-ui";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { consultarLeite } from "./operacoes-api";
import { hojeOperacional } from "./modelo";
import { ICONES_TABELA } from "../../../components/iconesTabela";
interface Custos { totalConhecido: string | null }
interface CustoSitio { propriedadeId: number; nome: string; custoPorLitro: string | null; totalConhecido: string | null; litros: number | null }
interface Relatorio { escopoConsolidado?: boolean; porSitio?: CustoSitio[]; consolidado: { situacao: string; custoPorLitro: string | null; custos: Custos; motivos: string[] }; porClassificacao: { finalidade: string; custos: Custos }[] }
const dinheiro = (v: string | null) => v === null ? "Sem valor" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const nomes: Record<string, string> = { NUTRICAO: "Nutrição", SANIDADE: "Sanidade", REPRODUCAO: "Reprodução", LEITE: "Leite", ROTINA: "Rotina", "null": "Sem classificação" };
export function CustosLeite({ periodo, podeExportar: _podeExportar = false }: { periodo?: { inicio: string; fim: string; natureza?: string }; podeExportar?: boolean }) {
  const hoje = hojeOperacional();
  const inicio = periodo?.inicio ?? new URLSearchParams(location.search).get("inicio") ?? `${hoje.slice(0, 7)}-01`;
  const fim = periodo?.fim ?? new URLSearchParams(location.search).get("fim") ?? hoje;
  const natureza = periodo?.natureza ?? "";
  const sitio = getPropriedadeAtiva();
  const [dados, setDados] = useState<Relatorio | null>(null), [erro, setErro] = useState(""), [revisao, setRevisao] = useState(0);
  useEffect(() => {
    let ativa = true;
    setDados(null);
    setErro("");
    const params = new URLSearchParams({ inicio, fim, formato: "resumo", ...(natureza ? { natureza } : {}) });
    void consultarLeite<Relatorio>(`/custos?${params}`, sitio)
      .then(r => { if (ativa) setDados(r); })
      .catch(e => { if (ativa) setErro(e instanceof Error ? e.message : "Não foi possível consultar os custos."); });
    return () => { ativa = false; };
  }, [inicio, fim, natureza, sitio, revisao]);
  const oculto = dados?.consolidado.situacao === "OCULTO";
  const motivo = !oculto && dados?.consolidado.custoPorLitro === null && explicarCustoLeite(dados.consolidado.motivos);
  return <section className="leite-consulta-custos"><CabecalhoTabela titulo="Custos da produção" rotuloAjuda="Sobre custos da produção" />
    {erro ? <p role="alert">{erro} <Button variant="outline" onClick={() => setRevisao(r => r + 1)}>Tentar novamente</Button></p> : !dados ? <EsqueletoLista label="Consultando custos" itens={2} /> : <>
      {oculto ? <p>Sem acesso a valores.</p> : <>
        <ConsultaOperacional icone={ICONES_TABELA.valor} rotulo="Custos registrados por classificação" itens={dados.porClassificacao ?? []} chaveDe={l => l.finalidade} colunas={[
          { chave: "classificacao", titulo: "Classificação", principal: true, celula: l => nomes[l.finalidade] ?? l.finalidade },
          { chave: "valor", titulo: "Custo registrado", alinhamento: "direita", celula: l => dinheiro(l.custos.totalConhecido) },
        ]} />
        <dl className="leite-custos-resumo">
          <div><dt>Total conhecido</dt><dd>{dinheiro(dados.consolidado.custos.totalConhecido)}</dd></div>
          <div><dt>Custo por litro</dt><dd>{dados.consolidado.custoPorLitro === null ? <Pill tone="amber">Sem valor</Pill> : dinheiro(dados.consolidado.custoPorLitro)}</dd></div>
        </dl>
        {dados.escopoConsolidado && dados.porSitio && <ConsultaOperacional icone={ICONES_TABELA.sitio} rotulo="Custos por sítio" itens={dados.porSitio} chaveDe={s => s.propriedadeId} colunas={[
          { chave: "sitio", titulo: "Sítio", principal: true, celula: s => s.nome },
          { chave: "total", titulo: "Total conhecido", alinhamento: "direita", celula: s => dinheiro(s.totalConhecido) },
          { chave: "litro", titulo: "Custo por litro", alinhamento: "direita", celula: s => s.custoPorLitro === null ? <Pill tone="amber">Sem valor</Pill> : dinheiro(s.custoPorLitro) },
        ]} />}
        {motivo && <p role="status">{motivo}</p>}
      </>}
    </>}
  </section>;
}
