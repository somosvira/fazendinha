import { un } from "./quantidades";
import { CalendarDays, Clock3, ExternalLink } from "lucide-react";
import { LinkNutricional } from "./componentes";
import { rotaFechamento } from "./navegacao";
import { SecaoFicha } from "../components/SecaoRecolhivel";
import "./nutricao-animal.css";
import { Pill, TabelaFinanceira } from "../../../financeiro/financeiro-ui";
import { fmtMoneyExact } from "../../../components/charts";
import { formatarDataBR } from "../lib/rotulos";
import type { ConsumoAnimal } from "./api";

const quantidade = (valor: string | number) => Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: 6 });

export function ConsumoAnimalCard({ consumo: i, verValores }: { consumo: ConsumoAnimal; verValores: boolean }) {
  return <article className="consumo-animal-card" aria-label={`Consumo de ${formatarDataBR(i.inicio)} a ${formatarDataBR(i.fim)}`}>
    <SecaoFicha titulo={<span>{i.dieta.nome}{i.origem!=="DIARIO"&&` · versão ${i.dieta.versao}`}<span className="consumo-animal-lote">Lote {i.lote.nome}</span></span>} resumo={`Lote ${i.lote.nome}`} acoes={<><Pill tone={i.status === "CONFIRMADO" ? "green" : "amber"}>{i.status === "CONFIRMADO" ? "Confirmado" : "Estornado"}</Pill><LinkNutricional className="consumo-animal-link" href={i.origem==="DIARIO"?`/pecuaria/nutricao?aba=fechamentos&mesId=${i.mesId}`:rotaFechamento(i.id)}><ExternalLink size={17} aria-hidden />Abrir fechamento do lote</LinkNutricional></>}>
    <dl className="consumo-animal-periodo"><div><CalendarDays size={24} aria-hidden /><div><dt className="text-sm text-ink-3">{i.origem==="DIARIO"?"Data do consumo":"Período do fechamento"}</dt><dd className="mt-1 font-medium">{formatarDataBR(i.inicio)} – {formatarDataBR(i.fim)}</dd></div></div><div><Clock3 size={24} aria-hidden /><div><dt className="text-sm text-ink-3">Dias atribuídos</dt><dd className="mt-1 font-medium">{i.dias} dias</dd></div></div></dl>
    {i.status !== "CONFIRMADO" && <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">Estornado — fora do consumo atual. Preservado para consulta do histórico.</p>}
    <div className="consumo-animal-tabela overflow-x-auto"><TabelaFinanceira compacta rotulo="Produtos atribuídos por permanência no lote" itens={i.itens} chaveDe={item => item.produtoId} colunas={[
      { chave: "produto", titulo: "Produto", principal: true, larguraMinima: 180, celula: item => item.nome },
      { chave: "quantidade", titulo: "Quantidade atribuída", alinhamento: "direita", celula: item => <span className="whitespace-nowrap">{quantidade(item.quantidadeAtribuida)} {un(item.unidade)}</span> },
      { chave: "media", titulo: "Média por dia", alinhamento: "direita", resumo: true, celula: item => <span className="whitespace-nowrap">≈ {quantidade(item.quantidadePorDia)} {un(item.unidade)}/dia</span> },
      ...(verValores ? [{ chave: "custo", titulo: "Custo conhecido", alinhamento: "direita" as const, celula: (item: (typeof i.itens)[number]) => item.custoConhecido == null ? "Não apurado" : fmtMoneyExact(Number(item.custoConhecido)) }] : []),
    ]} /></div>
    {verValores && <div className="mt-4 flex flex-wrap gap-4"><p>Custo conhecido: <strong>{i.custoConhecido == null ? "não apurado" : fmtMoneyExact(Number(i.custoConhecido))}</strong>{!i.coberturaCustoCompleta && " · cobertura incompleta"}</p>{i.custoConhecidoPorDia != null && <p>≈ {fmtMoneyExact(Number(i.custoConhecidoPorDia))}/animal-dia, sobre o custo conhecido</p>}</div>}
    </SecaoFicha>
  </article>;
}
