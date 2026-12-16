import { Empty, TabelaFinanceira } from "@/financeiro/financeiro-ui";
import { useId } from "react";
import { dataSanitaria } from "../sanidade/rotulos";
import type { ControleHistoricoLeite } from "./historico-types";
import "./controles-historicos.css";

const quantidade = (valor: string | number | null, unidade: "L" | "KG") => valor === null
  ? "Não informado" : `${Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${unidade === "KG" ? "kg" : "L"}`;

const periodoDe = (item: ControleHistoricoLeite) => item.inicio === item.fim ? dataSanitaria(item.inicio) : `${dataSanitaria(item.inicio)} a ${dataSanitaria(item.fim)}`;

export function ControlesHistoricosLeite({ itens, coletivo = false, consolidado = false }: { itens: (ControleHistoricoLeite & { sitio?: string | null })[]; coletivo?: boolean; consolidado?: boolean }) {
  const id = useId();
  const titulo = coletivo ? (consolidado ? "Agregados históricos dos sítios" : "Agregados históricos do sítio") : "Controles históricos do animal";
  return <section className="controles-historicos-leite" data-vazio={!itens.length || undefined} aria-labelledby={id}>
    <header><h3 id={id}>{titulo}</h3></header>
    {itens.length === 0 ? <Empty>{coletivo ? "Nenhum agregado histórico no período." : "Nenhum controle histórico no período."}</Empty> : <>
      <TabelaFinanceira compacta rotulo={`${titulo}, separados das aferições operacionais`} itens={itens} chaveDe={item => item.id}
        detalhe={{ conteudo: item => <dl className="controles-historicos-origem">
            <div><dt>Fonte</dt><dd>{item.origem.banco ?? "Não informada"}</dd></div>
            <div><dt>Referência de origem</dt><dd>{item.origem.chave ?? "Não informada"}</dd></div>
            {item.origem.evidencia && <div><dt>Evidência do documento</dt><dd>{item.origem.evidencia}</dd></div>}
            {!coletivo && <div><dt>Lactação</dt><dd>{item.lactacaoId ? "Vínculo conferido no período" : "Sem lactação comprovada"}</dd></div>}
            <div><dt>Versão do documento</dt><dd>{item.versao}</dd></div>
          </dl>, rotulo: item => `Ver origem e conferência de ${periodoDe(item)}` }}
        colunas={[
          { chave: "periodo", titulo: coletivo ? "Período e origem coletiva" : "Data do controle", principal: true, larguraMinima: 180, celula: item => <><time dateTime={item.inicio}>{periodoDe(item)}</time>{coletivo && <p>{item.origemColetiva ?? "Origem não informada"}</p>}</> },
          ...(consolidado ? [{ chave: "sitio", titulo: "Sítio", larguraMinima: 130, celula: (item: ControleHistoricoLeite & { sitio?: string | null }) => item.sitio ?? "—" }] : []),
          { chave: "total", titulo: "Total registrado", alinhamento: "direita", larguraMinima: 140, celula: item => <span className="controles-historicos-total">{quantidade(item.total, item.unidade)}</span> },
          { chave: "parcelas", titulo: "Parcelas conhecidas", larguraFlexivel: true, larguraMinima: 220, celula: item => item.parcelas.length ? <ul aria-label={`Parcelas de ${periodoDe(item)}`}>{item.parcelas.map((parcela, i) => <li key={i}>
            <span>{parcela.rotulo ?? "Parcela sem rótulo"}: {quantidade(parcela.quantidade, item.unidade)}</span>
            <small>{parcela.hora ?? "Horário não informado"}</small>
          </li>)}</ul> : "Parcelas não informadas" },
          { chave: "unidade", titulo: "Unidade", larguraMinima: 180, celula: item => <>{item.unidade === "L" ? "Litros" : "Quilogramas"}<p className="controles-historicos-referencia">{item.referenciaUnidade}</p></> },
        ]} />
      <p className="controles-historicos-nota">Documentos históricos separados das aferições operacionais. Não geram saldo de estoque. {coletivo ? "O agregado mensal não é distribuído pelos dias ou animais." : "Controles periódicos não preenchem os dias sem medição na curva."}</p>
    </>}
  </section>;
}
