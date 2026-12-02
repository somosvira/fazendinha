import { Prisma } from "@prisma/client";
import { travarUsosProduto } from "../../estoque/usos.js";
import { travarValorizacaoTx } from "../../estoque/valorizacao.js";
import { RebanhoError } from "../rebanho/regras.js";
import { quantidadePadraoTentativa, validarConsumoExcepcionalTentativa } from "./atendimento.calc.js";
import type { TentativaInput } from "./schemas.js";

type Tx = Prisma.TransactionClient;
type OrigemGenetica = Pick<TentativaInput, "origem" | "produtoId" | "materialId">;

function erro(mensagem: string, campo: string): never {
  throw new RebanhoError("VALIDACAO", mensagem, campo);
}

/** Material como único identificador de estoque era aceito quando havia um produto exclusivo. */
export async function produtosEstoqueTentativasTx(tx: Tx, origens: OrigemGenetica[]) {
  const estoque = origens.filter(origem => origem.origem === "ESTOQUE");
  const idsLegados = estoque.flatMap(origem => !origem.produtoId && origem.materialId ? [origem.materialId] : []);
  const legados = idsLegados.length
    ? await tx.materialGenetico.findMany({ where: { id: { in: idsLegados } }, select: { produtoId: true } })
    : [];
  return [...new Set([
    ...estoque.flatMap(origem => origem.produtoId ? [origem.produtoId] : []),
    ...legados.flatMap(material => material.produtoId ? [material.produtoId] : []),
  ])].sort();
}

export async function prepararMaterialTentativaTx(tx: Tx, input: TentativaInput) {
  const { tipo, origem } = input;
  if (tipo === "COBERTURA") {
    if (input.materialId) erro("Cobertura não usa material genético", "materialId");
    if (input.produtoId) erro("Cobertura não usa produto de estoque", "produtoId");
    if (input.quantidade != null) erro("Cobertura não possui quantidade de insumo", "quantidade");
    if (origem === "ESTOQUE") erro("Cobertura não possui baixa de insumo", "origem");
    if (!input.touroId && !input.touroExternoId) erro("Informe o reprodutor", "touroId");
    if (input.touroId && input.touroExternoId) erro("Selecione apenas um reprodutor", "touroId");
  } else if (input.touroId || input.touroExternoId) {
    erro("A filiação da IA ou TE vem do material selecionado", "touroId");
  }
  if (origem !== "ESTOQUE") {
    if (input.produtoId) erro("Selecione produto somente para uso do estoque", "produtoId");
    if (input.partidaId) erro("Selecione lote somente para uso do estoque", "partidaId");
    if (input.cienciaValidadeDesconhecida || input.documentacaoExcepcional || input.motivoDocumentacaoExcepcional)
      erro("Conferência de validade exige lote do estoque", "partidaId");
  }
  if (origem === "DOCUMENTADA" && (input.justificativaSemOrigem?.trim().length ?? 0) < 5)
    erro("Descreva a origem documentada", "justificativaSemOrigem");
  if (origem === "SERVICO" && !input.operacaoServicoId)
    erro("Vincule um Serviço confirmado", "operacaoServicoId");
  if (tipo === "COBERTURA") return { produto: null, material: null, quantidade: null };

  const [produtoId] = await produtosEstoqueTentativasTx(tx, [input]);
  if (origem === "ESTOQUE" && !produtoId) erro("Selecione um produto genético do estoque", "produtoId");
  if (produtoId) {
    // A mesma ordem é usada pelo consumo e pelos executores coletivos.
    await travarValorizacaoTx(tx, [produtoId]);
    await travarUsosProduto(tx, [produtoId]);
  }
  const produto = produtoId ? await tx.produto.findUnique({ where: { id: produtoId } }) : null;
  if (produtoId && (!produto?.ativo || !produto.usoGenetico))
    erro("Selecione um produto ativo para uso genético", "produtoId");
  const materialId = produto?.materialGeneticoId ?? input.materialId;
  const material = materialId
    ? await tx.materialGenetico.findUnique({ where: { id: materialId }, include: { produto: { select: { unidade: true } } } })
    : null;
  if (produto && (
    input.materialId && input.materialId !== materialId ||
    !produto.materialGeneticoId && (input.produtoId || material?.produtoId !== produto.id)
  )) erro("O produto selecionado precisa estar vinculado ao material da tentativa", "produtoId");
  if (!material?.ativo || material.tipo !== (tipo === "IA" ? "SEMEN" : "EMBRIAO"))
    erro("Selecione material genético ativo e compatível com a tentativa", produto ? "produtoId" : "materialId");

  const unidade = produto?.unidade ?? material.produto?.unidade;
  const quantidadeInformada = produto
    ? quantidadePadraoTentativa(tipo, input.quantidade, unidade)
    : input.quantidade ?? null;
  validarConsumoExcepcionalTentativa(tipo, quantidadeInformada, unidade, input.motivoQuantidadeExcepcional);
  const quantidade = quantidadeInformada == null ? null : new Prisma.Decimal(quantidadeInformada);
  if (quantidade && (!quantidade.isFinite() || quantidade.lte(0) || quantidade.decimalPlaces() > 3))
    erro("Informe quantidade positiva com até três casas decimais", "quantidade");
  return { produto, material, quantidade };
}
