import { AjudaCampo } from "@/components/Dica";
import { dataSanitaria } from "../sanidade/rotulos";
import { formatarLitros } from "./modelo";
import type { DiaHistoricoProdutivo } from "./historico-types";
import { DetalheProducao } from "./ProducaoAnimalUI";
import { TabelaFinanceira } from "../../../financeiro/financeiro-ui";
export function AfericaoAnimalDetalhe({ dia, animal, fechar }: { dia: DiaHistoricoProdutivo; animal: string; fechar: () => void }) {
  return <DetalheProducao titulo={`Aferição de ${dataSanitaria(dia.dataOperacional)}`} fechar={fechar}>
    <section><h3>Detalhes</h3><dl className="producao-dados">
      <div><dt>Animal</dt><dd>{animal}</dd></div><div><dt>Data operacional</dt><dd>{dataSanitaria(dia.dataOperacional)}</dd></div>
      <div><dt>Volume conhecido</dt><dd>{formatarLitros(dia.totais.litros)}</dd></div>
      <div><dt>Situação</dt><dd>{dia.excluidoEm ? "Excluída dos totais" : dia.totais.completa ? "Completa" : "Parcial"}</dd></div>
      <div><dt>Lactação e DEL<AjudaCampo rotulo="Sobre lactação e DEL" texto="Dias em lactação contados a partir do início da lactação (D0)."/></dt>{dia.lactacoesDistintas ? <dd>Consulte o DEL de cada ordenha</dd> : <><dd>{dia.del === null ? "DEL não informado" : `${dia.del} dias em lactação`}</dd><dd>{dia.lactacao ? `Início em ${dataSanitaria(dia.lactacao.inicio)}` : "Lactação não informada"}</dd></>}</div>
      <div><dt>Finalidade na data</dt><dd>{dia.finalidade.estado === "COMPROVADA" ? "Leite comprovada na data" : "Finalidade histórica a conciliar"}</dd>{dia.finalidade.estado !== "COMPROVADA" && <dd>Litros registrados preservados; finalidade ainda não comprovada.</dd>}</div>
    </dl>{dia.excluidoEm && <p>Excluída em {dataSanitaria(dia.excluidoEm)} · {dia.motivoExclusao ?? "Motivo não informado"}</p>}</section>
    <section><h3>Ordenhas</h3><TabelaFinanceira compacta rotulo="Ordenhas registradas" itens={dia.medicoes} chaveDe={m => m.posicaoId} colunas={[
      { chave: "ordenha", titulo: "Ordenha", principal: true, celula: m => dia.lactacoesDistintas && m.estado === "MEDIDO"
        ? m.nomeOrdenha + " · " + (m.del == null ? "DEL não informado" : "DEL " + m.del) : m.nomeOrdenha },
      { chave: "volume", titulo: "Volume", alinhamento: "direita", celula: m => m.estado === "MEDIDO" ? formatarLitros(m.litros) : "—" },
      { chave: "situacao", titulo: "Situação", celula: m => m.estado === "MEDIDO" ? "Medida" : m.estado === "NAO_ORDENHADO" ? "Não ordenhado" : "Medição pendente" },
      { chave: "motivo", titulo: "Motivo", celula: m => m.motivo },
    ]} /></section>
  </DetalheProducao>;
}
