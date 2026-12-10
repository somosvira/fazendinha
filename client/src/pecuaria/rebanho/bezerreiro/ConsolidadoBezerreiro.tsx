import { History, Milk, PackageOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/DatePicker";
import { CabecalhoTabela, Empty, Panel, TabelaFinanceira } from "@/financeiro/financeiro-ui";
import { ICONES_TABELA } from "../../../components/iconesTabela";
import { pedirTrocaSitio } from "../../../propriedadeScope";
import { formatarDataBR } from "../lib/rotulos";
import { hojeOperacional } from "../leite/modelo";
import { consultaBezerreiro } from "./api";
import { ListaColostro } from "./ListaColostro";
import { dinheiro, litros, numero, textoFisico } from "./modelo";
import { EstadoConsulta, PaginacaoBezerreiro, useConsultaBezerreiro } from "./ui";
import type { Oferta, OrigemColostro, Pagina, RetiradaColostro } from "./types";

type ComSitio<T> = T & { propriedadeId?: number; sitio?: string | null };
type Props = { params: URLSearchParams; mudar: (v: Record<string, string>) => void; revisao: number };

const abrirNoSitio = (id?: number) => <Button variant="outline" size="sm" disabled={id == null} onClick={() => id != null && pedirTrocaSitio(id)}>Abrir no sítio</Button>;

/** Alimentação em Todos os sítios: os fornecimentos do dia de cada sítio, só para consulta.
 *  Previsão e registro do fornecimento continuam no sítio. */
export function AlimentacaoConsolidada({ params, mudar, revisao }: Props) {
  const data = params.get("data") ?? hojeOperacional(), pagina = Math.max(1, Number(params.get("pagina")) || 1);
  const ofertas = useConsultaBezerreiro<Pagina<ComSitio<Oferta>>>(`/ofertas${consultaBezerreiro({ de: data, ate: data, pagina })}`, null, revisao, true);
  const custo = (o: Oferta) => o.grupos.every(g => g.custoProducao != null) ? dinheiro(o.grupos.reduce((n, g) => n + Number(g.custoProducao), 0)) : "Sem valor / oculto";
  return <div className="bez-painel-operacional">
    <div className="bez-barra-contexto"><div className="bez-barra-contexto-filtros">
      <div className="bez-campo-contexto"><span>Data</span><DatePicker value={data} aria-label="Data da alimentação" onChange={v => mudar({ data: v, pagina: "" })} /></div>
    </div></div>
    <Panel className="bez-painel-secao overflow-hidden"><CabecalhoTabela titulo="Fornecimentos do dia" icon={History} />
      <EstadoConsulta {...ofertas} carregando={!ofertas.dados}>{ofertas.dados && (ofertas.dados.itens.length ? <>
        <TabelaFinanceira icone={ICONES_TABELA.leite} rotulo="Fornecimentos do dia dos sítios" itens={ofertas.dados.itens} chaveDe={o => o.id} colunas={[
          { chave: "sitio", titulo: "Sítio", principal: true, celula: o => o.sitio ?? "—" },
          { chave: "horario", titulo: "Horário realizado", celula: o => o.ocorridoEm ? new Date(o.ocorridoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "Não informado" },
          { chave: "volume", titulo: "Fornecido", alinhamento: "direita", celula: o => litros(o.grupos.reduce((n, g) => n + Number(g.quantidadeLitros), 0)) },
          { chave: "custo", titulo: "Custo", alinhamento: "direita", celula: custo },
          { chave: "status", titulo: "Situação", celula: o => o.status === "CONFIRMADO" ? "Confirmado" : "Estornado" },
          { chave: "acao", titulo: "Ação", acoes: true, celula: o => abrirNoSitio(o.propriedadeId) },
        ]} />
        <PaginacaoBezerreiro pagina={pagina} total={ofertas.dados.total} mudar={v => mudar({ pagina: String(v) })} />
      </> : <Empty icone={Milk}>Nenhum fornecimento registrado nesta data.</Empty>)}</EstadoConsulta>
    </Panel>
  </div>;
}

/** Colostragem em Todos os sítios: origens e retiradas de cada sítio, só para consulta.
 *  Brix, destinação, confirmação e estorno continuam no sítio. */
export function ColostragemConsolidada({ params, mudar, revisao }: Props) {
  const pagina = Math.max(1, Number(params.get("pagina")) || 1), paginaLancamentos = Math.max(1, Number(params.get("paginaLancamentos")) || 1);
  const origens = useConsultaBezerreiro<Pagina<ComSitio<OrigemColostro>>>(`/colostro/origens${consultaBezerreiro({ pagina, inicio: params.get("de"), fim: params.get("ate") })}`, null, revisao, true);
  const retiradas = useConsultaBezerreiro<Pagina<ComSitio<RetiradaColostro>>>(`/colostro/retiradas${consultaBezerreiro({ pagina: paginaLancamentos, inicio: params.get("de"), fim: params.get("ate") })}`, null, revisao, true);
  return <>
    <h2 className="sr-only">Colostragem</h2>
    <EstadoConsulta {...origens} carregando={!origens.dados}>{origens.dados && <>
      <ListaColostro rotulo="Origens de colostro" itens={origens.dados.itens} chaveDe={o => o.id} colunas={[
        { chave: "sitio", titulo: "Sítio", principal: true, celula: o => <><strong>{o.sitio ?? "—"}</strong><span className="bez-subtexto">{formatarDataBR(o.data)}</span></> },
        { chave: "tipo", titulo: "Tipo", celula: o => o.tipo === "ENRIQUECIDO" ? "Enriquecido" : "Não enriquecido" },
        { chave: "brix", titulo: "Brix", celula: o => o.brix.resultado == null ? "Não aferido" : `${numero(o.brix.resultado)}%` },
        { chave: "fisica", titulo: "Armazenamento físico", celula: o => textoFisico(o.origemFisica) },
        { chave: "livre", titulo: "Volume livre", alinhamento: "direita", celula: o => litros(o.livreLitros) },
        { chave: "acao", titulo: "Ação", acoes: true, celula: o => abrirNoSitio(o.propriedadeId) },
      ]} />
      {!origens.dados.total && <Empty icone={Milk}>Nenhuma origem confirmada nos sítios.</Empty>}
      <PaginacaoBezerreiro pagina={pagina} total={origens.dados.total} tamanho={origens.dados.tamanho ?? 30} mudar={p => mudar({ pagina: String(p) })} />
    </>}</EstadoConsulta>
    <section className="bez-secao scroll-mt-6" id="retiradas-colostro">
      <h3>Retiradas de colostro</h3>
      <EstadoConsulta {...retiradas} carregando={!retiradas.dados}>{retiradas.dados && <>
        <ListaColostro rotulo="Retiradas de colostro" itens={retiradas.dados.itens} chaveDe={r => r.id} colunas={[
          { chave: "data", titulo: "Data", principal: true, celula: r => formatarDataBR(r.data) },
          { chave: "sitio", titulo: "Sítio", celula: r => r.sitio ?? "—" },
          { chave: "tipo", titulo: "Retirada", celula: r => r.primeiraRetirada ? "Primeira retirada" : "Retirada seguinte" },
          { chave: "volume", titulo: "Volume", celula: r => litros(r.quantidadeLitros) },
          { chave: "fisica", titulo: "Armazenamento", celula: r => textoFisico(r.origemFisica) },
          { chave: "status", titulo: "Situação", celula: r => ["RASCUNHO", "PENDENTE"].includes(r.status) ? "Entrada pendente" : r.status === "CONFIRMADO" ? "Confirmado" : r.status },
          { chave: "acao", titulo: "Ação", acoes: true, celula: r => abrirNoSitio(r.propriedadeId) },
        ]} />
        {!retiradas.dados.total && <Empty icone={PackageOpen}>Nenhuma retirada registrada.</Empty>}
        <PaginacaoBezerreiro pagina={paginaLancamentos} total={retiradas.dados.total} tamanho={retiradas.dados.tamanho ?? 30} mudar={p => mudar({ paginaLancamentos: String(p) })} />
      </>}</EstadoConsulta>
    </section>
  </>;
}
