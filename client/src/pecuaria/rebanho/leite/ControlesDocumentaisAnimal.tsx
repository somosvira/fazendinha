import { PaginacaoTerrano } from "@/components/PaginacaoTerrano";
import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SecaoGeralAnimal } from "../components/SecaoGeralAnimal";
import { dataSanitaria } from "../sanidade/rotulos";
import { ErrorBox, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { periodoProducao, useHistoricoProdutivo } from "./consulta-producao-animal";
import { DetalheProducao, PeriodoProducao, VazioProducao } from "./ProducaoAnimalUI";
import type { ControleHistoricoLeite } from "./historico-types";
const quantidade = (v: string | number | null) => v == null ? "Não informado" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
export function ControlesDocumentaisAnimal({ animalId, propriedadeId, recarregarToken = 0, periodoDaAba }: { periodoDaAba?: { inicio: string; fim: string }; animalId: string; propriedadeId: number | null; recarregarToken?: number }) {
  const [periodoLocal, setPeriodo] = useState(() => periodoProducao(366));
  const periodo = periodoDaAba ?? periodoLocal;
  const { dados, erro, carregando, tentarNovamente } = useHistoricoProdutivo(animalId, propriedadeId, periodo, recarregarToken, false);
  const [detalhe, setDetalhe] = useState<ControleHistoricoLeite | null>(null);
  const [porPagina, setPorPagina] = useState(10);
  const [pagina, setPagina] = useState(1);
  useEffect(() => { setPagina(1); setDetalhe(null); }, [animalId, propriedadeId, periodo, recarregarToken]);
  const itens = dados?.controlesDocumentais ?? [];
  const paginaAtual = Math.min(pagina, Math.max(1, Math.ceil(itens.length / porPagina)));
  return <SecaoGeralAnimal id="controles-documentais-animal" titulo="Controles históricos" icon={FileText} className="producao-documentos">
    <div className="producao-barra"><strong>Controles documentais</strong>{!periodoDaAba && <PeriodoProducao periodo={periodo} onChange={setPeriodo} rotulo="Período dos controles históricos"/>}</div>
    {propriedadeId == null ? <p>Selecione o sítio autorizado para consultar os controles históricos.</p> : <><ErrorBox erro={erro}/>{erro && <Button variant="outline" onClick={tentarNovamente}>Tentar novamente</Button>}{carregando && <p role="status">Consultando controles históricos…</p>}
    {!erro && !carregando && (itens.length ? <><TabelaFinanceira compacta rotulo="Controles documentais" itens={itens.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina)} chaveDe={i => i.id} onAbrir={setDetalhe} colunas={[
      { chave: "data", titulo: "Data", principal: true, celula: i => <>{dataSanitaria(i.inicio)}{i.fim !== i.inicio && <> a {dataSanitaria(i.fim)}</>}</> },
      { chave: "total", titulo: "Total declarado", alinhamento: "direita", celula: i => `${quantidade(i.total)} ${i.unidade === "KG" ? "kg" : "L"}` },
      { chave: "origem", titulo: "Origem", resumo: true, celula: i => i.origem.banco ?? "Não informada" },
      { chave: "acoes", titulo: "Ações", acoes: true, celula: i => <Button onClick={() => setDetalhe(i)}>Ver origem</Button> },
    ]} />
    <PaginacaoTerrano pagina={paginaAtual} totalPaginas={Math.max(1, Math.ceil(itens.length / porPagina))} total={itens.length} porPagina={porPagina} rotulo="Páginas dos controles documentais" substantivo="registros" onPagina={setPagina} onPorPagina={valor => { setPorPagina(valor); setPagina(1); }} /></> : <VazioProducao>Nenhum controle histórico no período</VazioProducao>)}</>}
    {detalhe && <DetalheProducao titulo="Origem e conferência" fechar={() => setDetalhe(null)}><dl className="producao-dados">
      <div><dt>Animal</dt><dd>{dados?.animal.brinco}{dados?.animal.nome ? ` · ${dados.animal.nome}` : ""}</dd></div>
      <div><dt>Período</dt><dd>{dataSanitaria(detalhe.inicio)} a {dataSanitaria(detalhe.fim)}</dd></div>
      <div><dt>Total declarado</dt><dd>{quantidade(detalhe.total)} {detalhe.unidade === "KG" ? "kg" : "L"}</dd></div>
      <div><dt>Unidade original</dt><dd>{detalhe.referenciaUnidade}</dd></div>
      <div><dt>Fonte</dt><dd>{detalhe.origem.banco ?? "Não informada"}</dd></div><div><dt>Referência de origem</dt><dd>{detalhe.origem.chave ?? "Não informada"}</dd></div>
      <div><dt>Evidência do documento</dt><dd>{detalhe.origem.evidencia ?? "Não informada"}</dd></div><div><dt>Lactação</dt><dd>{detalhe.lactacaoId ? "Vínculo conferido no período" : "Sem lactação comprovada"}</dd></div>
      <div><dt>Versão do documento</dt><dd>{detalhe.versao}</dd></div>
    </dl><section><h3>Parcelas conhecidas</h3>{detalhe.parcelas.length ? <TabelaFinanceira compacta rotulo="Parcelas conhecidas" itens={detalhe.parcelas.map((p, i) => ({ ...p, i }))} chaveDe={p => p.i} colunas={[
      { chave: "parcela", titulo: "Parcela", principal: true, celula: p => p.rotulo ?? "Não informado" },
      { chave: "quantidade", titulo: "Quantidade", alinhamento: "direita", celula: p => `${quantidade(p.quantidade)} ${detalhe.unidade === "KG" ? "kg" : "L"}` },
      { chave: "hora", titulo: "Horário", celula: p => p.hora ?? "Não informado" },
    ]} /> : <p>Parcelas não informadas</p>}</section></DetalheProducao>}
  </SecaoGeralAnimal>;
}
