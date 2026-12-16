import { un } from "./quantidades";
import { ExternalLink } from "lucide-react";
import { LinkNutricional } from "./componentes";
import { rotaFechamento } from "./navegacao";
import "./nutricao-animal.css";
import { TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { fmtMoneyExact } from "../../../components/charts";
import type { ConsumoAnimal } from "./api";

const quantidade = (valor: string | number) => Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: 6 });

export const linkFechamento = (i: ConsumoAnimal) => i.origem === "DIARIO" ? `/pecuaria/nutricao?aba=fechamentos&mesId=${i.mesId}` : rotaFechamento(i.id);

/** Produtos e custo de um fechamento, abertos a partir da linha do histórico. */
export function DetalheConsumoAnimal({ consumo: i, verValores }: { consumo: ConsumoAnimal; verValores: boolean }) {
  return <div className="consumo-animal-detalhe">
    <div className="consumo-animal-tabela overflow-x-auto"><TabelaFinanceira compacta rotulo="Produtos atribuídos por permanência no lote" itens={i.itens} chaveDe={item => item.produtoId} colunas={[
      { chave: "produto", titulo: "Produto", principal: true, larguraMinima: 180, celula: item => item.nome },
      { chave: "quantidade", titulo: "Quantidade atribuída", alinhamento: "direita", celula: item => <span className="whitespace-nowrap">{quantidade(item.quantidadeAtribuida)} {un(item.unidade)}</span> },
      { chave: "media", titulo: "Média por dia", alinhamento: "direita", resumo: true, celula: item => <span className="whitespace-nowrap">≈ {quantidade(item.quantidadePorDia)} {un(item.unidade)}/dia</span> },
      ...(verValores ? [{ chave: "custo", titulo: "Custo conhecido", alinhamento: "direita" as const, celula: (item: (typeof i.itens)[number]) => item.custoConhecido == null ? "Não apurado" : fmtMoneyExact(Number(item.custoConhecido)) }] : []),
    ]} /></div>
    {verValores && <div className="mt-4 flex flex-wrap gap-4"><p>Custo conhecido: <strong>{i.custoConhecido == null ? "não apurado" : fmtMoneyExact(Number(i.custoConhecido))}</strong>{!i.coberturaCustoCompleta && " · cobertura incompleta"}</p>{i.custoConhecidoPorDia != null && <p>≈ {fmtMoneyExact(Number(i.custoConhecidoPorDia))} por dia</p>}</div>}
    <LinkNutricional className="consumo-animal-link mt-4" href={linkFechamento(i)}><ExternalLink size={17} aria-hidden />Abrir fechamento do lote</LinkNutricional>
  </div>;
}
