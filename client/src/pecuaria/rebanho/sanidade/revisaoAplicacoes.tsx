import { getUsuario } from "@/lib/auth";
import { nomeResponsavel, podeEscolherResponsavel } from "../components/CampoResponsavel";
import { DadosRevisaoManejo, type ItemRevisaoManejo } from "../manejo/RevisaoManejo";
import { loteDaLinha, responsavelLinha, type CadastrosAplicacao, type ValoresAplicacao } from "./aplicacaoColetiva";
import type { AplicacaoInput, EstadoPrazo } from "./api";
import { dataSanitaria, estadoSanitario, nomeAnimalSanitario, origemSanitaria, unidadeSanitaria } from "./rotulos";

type Identificacao = {
  animais: Array<{ id: string; brinco: string; nome?: string | null }>;
  valores: ValoresAplicacao[];
  cad: CadastrosAplicacao;
  categoria?: string;
};

const carencia = (estado: EstadoPrazo, horas: number | null) =>
  estado === "INFORMADO" && horas !== null ? horas + " h" : estadoSanitario(estado);

export function revisarAplicacoes(entradas: AplicacaoInput[], dados: Identificacao): ItemRevisaoManejo[] {
  const { valores, cad, categoria } = dados;
  const nomes = new Map(dados.animais.map(a => [a.id, nomeAnimalSanitario({ ...a, nome: a.nome ?? null })]));
  return entradas.map((item, i) => {
    const v = valores[i];
    const tipo = cad.tipos.find(t => t.id === item.tipoAplicacaoId)?.nome;
    const pessoa = nomeResponsavel(responsavelLinha(v, cad)) || (!podeEscolherResponsavel() && getUsuario()?.nome) || "Não informado";
    const lote = loteDaLinha(v, cad);
    const servico = cad.servicos.find(s => s.id === item.operacaoServicoId);
    const compra = item.itemCompraDiretaId && cad.compras.get(item.itemCompraDiretaId);
    const quantidade = item.dose.replace(".", ",") + " " + unidadeSanitaria(item.unidadeDose);
    const campos: [string, string][] = [
      ["Tipo de aplicação", tipo || "Não informado"],
      ["Medicamento", item.nomeProdutoAplicado],
      ["Quantidade", quantidade],
      ["Via de aplicação", item.via || "Não informada"],
      ["Hora", v.hora],
      ["Responsável", pessoa],
      ["Origem", origemSanitaria(item.origemInsumo)],
    ];
    if (item.justificativaSemOrigem) campos.push(["Justificativa da origem", item.justificativaSemOrigem]);
    if (item.itemCompraDiretaId && compra) campos.push(["Compra", "#" + compra.operacao.numero + " · " + dataSanitaria(compra.operacao.data)]);
    if (item.operacaoServicoId && servico) campos.push(["Serviço", "#" + servico.numero + " · " + (servico.descricao || servico.parceiro?.nome || "Serviço")]);
    if (item.produtoCatalogoId) campos.push(["Cadastro do produto", categoria || "Adotar do catálogo"]);
    if (item.partidaId && lote) {
      const identificacao = lote.nome || (lote.origemRastreio === "LEGADO_NAO_IDENTIFICADO" ? "Lote sem identificação" : lote.codigo);
      campos.push(["Lote de estoque", identificacao], ["Validade", lote.validade ? dataSanitaria(lote.validade) : "Não informada · ciência confirmada"]);
    }
    if (item.partidaCodigo) campos.push(["Lote do fabricante", item.partidaCodigo]);
    if (item.partidaValidade) campos.push(["Validade", dataSanitaria(item.partidaValidade)]);
    if (item.motivoDocumentacaoExcepcional) campos.push(["Justificativa do uso de lote vencido", item.motivoDocumentacaoExcepcional]);
    campos.push(
      ["Carência do leite", carencia(item.estadoCarenciaLeite, item.carenciaLeiteHoras)],
      ["Carência de abate/carne", carencia(item.estadoCarenciaCarne, item.carenciaCarneHoras)],
    );
    if (item.justificativaCarenciaCarne) campos.push(["Justificativa de abate/carne", item.justificativaCarenciaCarne]);
    return {
      id: item.animalId,
      animal: nomes.get(item.animalId) ?? "Animal não identificado",
      data: dataSanitaria(item.data),
      resumo: [item.nomeProdutoAplicado, quantidade, item.via].filter(Boolean).join(" · "),
      alerta: item.documentacaoExcepcional ? "Lote vencido" : item.cienciaValidadeDesconhecida ? "Validade não informada" : undefined,
      detalhes: <DadosRevisaoManejo campos={campos}/>,
    };
  });
}
