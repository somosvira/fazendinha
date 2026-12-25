import { Check } from "lucide-react";
import { RevisaoManejo } from "../manejo/RevisaoManejo";
import { Button } from "@/components/ui/button";
import { usePropriedadesConhecidas } from "../../../api/propriedadesConhecidas";
import type { Lote } from "../types";
import { AvisoDataParto, avisoDataParto } from "./AvisoDataParto";
import { referenciaParto } from "./IdentificarParto";
import { ConferenciaRegistroParto } from "./PartoCampos";
import { dataBR, nomeMatriz } from "./rascunhoPartoManejo";
import type { PartoParaRevisao } from "./prepararRevisaoPartos";

type Props = {
  itens: PartoParaRevisao[];
  lotes: Lote[];
  sitio?: string;
  ignoradas: number;
  ocupado: boolean;
  onVoltar: () => void;
  onConfirmar: () => void;
};

function resumoDesfecho({ input }: PartoParaRevisao) {
  if (input.desfecho === "ABORTO") return "Aborto";
  if (input.crias.length === 1) {
    const cria = input.crias[0];
    return cria.sexo === "F" ? (cria.viva ? "Fêmea viva" : "Fêmea natimorta")
      : (cria.viva ? "Macho vivo" : "Macho natimorto");
  }
  const vivas = input.crias.filter(c => c.viva).length;
  return `${input.crias.length} crias · ${vivas} ${vivas === 1 ? "viva" : "vivas"}`;
}

function VinculosParto({ item, sitios }: { item: PartoParaRevisao; sitios: ReturnType<typeof usePropriedadesConhecidas> }) {
  const { input, matriz, rascunho: r } = item;
  const tentativa = r.contexto?.tentativas.find(t => t.id === input.tentativaConfirmadaId);
  const vinculo = tentativa ? [tentativa.tipo, dataBR(tentativa.data), tentativa.tarefa?.execucao?.protocolo?.nome].filter(Boolean).join(" · ")
    : input.semTentativa ? "Sem tentativa" : "Tentativa de outro sítio";
  const genetica = tentativa?.geneticaSnapshot;
  const material = genetica?.material;
  const usouEstoque = tentativa?.origemMaterial === "ESTOQUE" || !!tentativa?.movimentoEstoqueId;
  const nomeMaterial = material?.nome ?? (!usouEstoque ? material?.nomeProduto : null);
  const maeGenetica = genetica?.mae?.nome || genetica?.mae?.brinco || genetica?.mae?.codigo;
  const paiGenetico = genetica?.pai?.nome || genetica?.pai?.brinco || genetica?.pai?.codigo;
  const declaracao = r.declaracoes?.find(d => d.id === input.declaracaoId);
  const anterior = input.lactacaoAnterior;
  const impacto = input.ocorrenciaRetencao?.acao === "CRIAR" && input.ocorrenciaRetencao.impacto;
  return <dl className="repro-dados-grade">
    <div><dt>Tentativa</dt><dd>{vinculo}</dd></div>
    {tentativa && <>
      <div><dt>Mãe genética</dt><dd>{maeGenetica || (tentativa.tipo === "TE" ? "Não informada" : nomeMatriz(matriz))}</dd></div>
      <div><dt>Pai genético</dt><dd>{paiGenetico || "Não informado"}</dd></div>
      {tentativa.tipo === "TE" && <div><dt>Receptora</dt><dd>{nomeMatriz(matriz)}</dd></div>}
      {(nomeMaterial || material) && <div><dt>Material do catálogo</dt><dd>{nomeMaterial || "Não informado"}</dd></div>}
      {usouEstoque && material?.nomeProduto && <div><dt>Produto utilizado</dt><dd>{[material.nomeProduto, material.partida?.codigo || material.partida?.numero].filter(Boolean).join(" · ")}</dd></div>}
    </>}
    {input.previsaoPartoConferida && <div><dt>Parto previsto</dt><dd>{dataBR(input.previsaoPartoConferida)}</dd></div>}
    {declaracao && <div><dt>Declaração conciliada</dt><dd>{referenciaParto(declaracao.referencia)}</dd></div>}
    {anterior && <div><dt>Lactação anterior</dt><dd>
      {anterior.decisao === "SECAGEM_REAL"
        ? ["Secagem em " + dataBR(anterior.data), anterior.horario, sitios.find(s => s.id === anterior.propriedadeId)?.nome].filter(Boolean).join(" · ")
        : anterior.decisao === "SEM_PERIODO_SECO" ? "Sem período seco" : "Data de secagem desconhecida"}
    </dd></div>}
    {anterior && anterior.decisao !== "DATA_DESCONHECIDA" && <div><dt>Motivo</dt><dd>{anterior.motivo}</dd></div>}
    {impacto && <><div><dt>Protocolos afetados</dt><dd>{r.previa?.itens.map(i => i.protocolo.nome).join(", ")}</dd></div>
      <div><dt>Motivo da confirmação</dt><dd>{impacto.motivo}</dd></div></>}
  </dl>;
}

export function RevisaoPartos({ itens, lotes, sitio, ignoradas, ocupado, onVoltar, onConfirmar }: Props) {
  const sitios = usePropriedadesConhecidas();
  const unico = itens.length === 1;
  const total = unico ? "1 parto" : itens.length + " partos";
  const crias = itens.reduce((n, i) => n + i.input.crias.length, 0);
  const contexto = [sitio, total, crias === 1 ? "1 cria" : crias + " crias"].filter(Boolean).join(" · ");
  const conferencias = itens.map(item => {
    const { matriz, input, rascunho: r } = item;
    const aviso = r.contexto && avisoDataParto(r.contexto, input.data);
    // A identificação da cria conciliada é exibida aqui. O envio leva apenas o vínculo.
    const criasExibidas = input.crias.map((c, i) => c.animalExistenteId
      ? { ...c, brinco: r.crias[i].brinco, nome: r.crias[i].nome } : c);
    return {
      id: matriz.animalId, animal: nomeMatriz(matriz), data: dataBR(input.data),
      resumo: resumoDesfecho(item), alerta: aviso ? "Conferir data" : undefined,
      detalhes: <>
        {aviso && <AvisoDataParto aviso={aviso} propriedadeId={input.propriedadeId} brinco={matriz.brinco}/>}
        <ConferenciaRegistroParto parto={{ ...input, crias: criasExibidas }} valor={r.dados} lotes={lotes}/>
        <VinculosParto item={item} sitios={sitios}/>
      </>,
    };
  });
  return <RevisaoManejo titulo="Revisar partos" contexto={contexto} itens={conferencias} ocupado={ocupado} onVoltar={onVoltar}
    rodape={<>
      <div role="status"><strong>{total} para confirmar</strong>
        {ignoradas > 0 && <p>{ignoradas === 1 ? "1 linha em branco será ignorada." : ignoradas + " linhas em branco serão ignoradas."}</p>}
      </div>
      <Button type="button" onClick={onConfirmar} disabled={ocupado}><Check aria-hidden/>{ocupado ? "Salvando…" : "Salvar " + total}</Button>
    </>}/>;
}
