import { aplicacaoComConsumoOuAtribuicao } from "../reproducao/atribuicoes-servico.js";
import { emRevisaoAvulsaTx } from "./regularizacao-avulsa.js";
import { calcularPrazoCarencia } from "./carencia.calc.js";
import { custoAplicacao } from "./custo-aplicacao.js";
import { situacaoTarefaComum } from "../protocolos/situacao.js";
import { CAMPOS_CUSTO_OPERACIONAL } from "../custos/permissoes.js";
import { prisma } from "../../../db.js";
import { Prisma } from "@prisma/client";
import { RebanhoError } from "../rebanho/regras.js";
import { nomeExameHistorico } from "./exames.js";
import { alocacaoLoteSanitario, loteAplicacaoDTO } from "./lotes.js";

const animal = { select: { id: true, brinco: true, nome: true } } as const;
const propriedade = { select: { id: true, nome: true } } as const;
const ocorrencia = { select: { id: true, doencaNomeSnapshot: true, inicio: true, fim: true, status: true } } as const;
const tarefa = { select: { id: true, previstaPara: true, dispensadaEm: true, execucaoId: true, parametros: true } } as const;
const escopo = (id: string, propriedadeId: number | null) => ({ id, ...(propriedadeId == null ? {} : { propriedadeId }) });

export async function obterOcorrencia(id: string, propriedadeId: number | null) {
  const fato = await prisma.ocorrenciaSanitaria.findFirst({ where: escopo(id, propriedadeId), include: {
    animal, propriedade, doenca: { select: { id: true, nome: true } },
    aplicacoes: { where: propriedadeId == null ? {} : { propriedadeId }, orderBy: { data: "desc" }, include: { movimentoEstoque: { select: { alocacaoPartidaEstoques: alocacaoLoteSanitario } } } },
    exames: { where: propriedadeId == null ? {} : { propriedadeId }, orderBy: { data: "desc" }, include: { tipoExame: { select: { nome: true } } } },
    execucoes: { where: propriedadeId == null ? {} : { propriedadeId }, include: { protocolo: { select: { nome: true, versao: true } } } },
  } });
  if (!fato) throw new RebanhoError("NAO_ENCONTRADO", "Ocorrência não encontrada neste sítio");
  return { ...fato, doenca: { ...fato.doenca, nome: fato.doencaNomeSnapshot ?? fato.doenca.nome },
    aplicacoes: fato.aplicacoes.map((a) => ({ ...a, ...loteAplicacaoDTO(a) })),
    exames: fato.exames.map((e) => ({ ...e, tipoExame: { nome: nomeExameHistorico(e.formatoSnapshot, e.tipoExame.nome) } })) };
}

export async function obterAplicacao(id: string, propriedadeId: number | null) {
  const fato = await prisma.aplicacaoProduto.findFirst({ where: escopo(id, propriedadeId), include: {
    animal, propriedade, ocorrencia, tarefa, classificacaoCusto: true,
    operacaoServico: { select: { id: true, numero: true, descricao: true } },
    produto: { select: { id: true, nome: true, unidade: true } },
    itemCompraDireta: { select: { id: true, quantidade: true, unidade: true, valorTotal: true,
      operacao: { select: { id: true, numero: true, descricao: true, data: true } } } },
    movimentoEstoque: { select: { id: true, data: true, origem: true, status: true, operacaoId: true, itemOperacaoId: true, revertidoPor: { select: { id: true } },
      alocacaoPartidaEstoques: { select: { partidaId: true, quantidade: true, partida: { select: { nome: true, codigo: true, validade: true, lotePrincipalId: true, lotePrincipal: { select: { nome: true } } } } } } } },
  } });
  if (!fato) throw new RebanhoError("NAO_ENCONTRADO", "Aplicação não encontrada neste sítio");
  const { itemCompraDireta, classificacaoCusto: _classificacao, ...historico } = fato;
  const soma = itemCompraDireta ? await prisma.aplicacaoProduto.aggregate({ where: { itemCompraDiretaId: itemCompraDireta.id, ...aplicacaoComConsumoOuAtribuicao }, _sum: { quantidadeCompraDireta: true } }) : null;
  const quantidadeDestinada = soma?._sum.quantidadeCompraDireta ?? new Prisma.Decimal(0);
  return { ...historico, emRevisaoAvulsa: await emRevisaoAvulsaTx(prisma, fato), prazosRegistrados: { leite: calcularPrazoCarencia([fato], "LEITE"), carne: calcularPrazoCarencia([fato], "CARNE") }, resumoCusto: custoAplicacao(fato), ...loteAplicacaoDTO(fato), estorno: fato.movimentoEstoque?.revertidoPor ?? null, compraDireta: itemCompraDireta ? {
    ...itemCompraDireta, quantidade: itemCompraDireta.quantidade.toString(),
    quantidadeDestinada: quantidadeDestinada.toString(), quantidadeDisponivel: itemCompraDireta.quantidade.minus(quantidadeDestinada).toString(),
  } : null };
}

export async function obterExame(id: string, propriedadeId: number | null) {
  const fato = await prisma.exameAnimal.findFirst({ where: escopo(id, propriedadeId), include: { animal, propriedade, ocorrencia, tarefa, resultados: { where: { vigente: true } }, interpretacao: { select: { id: true, gestacaoId: true } }, tipoExame: { select: { nome: true } } } });
  if (!fato) throw new RebanhoError("NAO_ENCONTRADO", "Exame não encontrado neste sítio");
  return { ...fato, tipoExame: { nome: nomeExameHistorico(fato.formatoSnapshot, fato.tipoExame.nome) } };
}

export async function obterExecucao(id: string, propriedadeId: number | null) {
  const fato = await prisma.participacaoProtocolo.findFirst({ where: escopo(id, propriedadeId), include: {
    animal, propriedade, ocorrencia, protocolo: { include: { etapas: { orderBy: { ordem: "asc" } } } },
    tarefas: { orderBy: { previstaPara: "asc" }, include: {
      aplicacoes: { where: propriedadeId == null ? {} : { propriedadeId }, select: { id: true, data: true, status: true, nomeProdutoAplicado: true } },
      exames: { where: propriedadeId == null ? {} : { propriedadeId }, select: { id: true, data: true, status: true, realizacao: true, formatoSnapshot: true } },
    } },
  } });
  if (!fato) throw new RebanhoError("NAO_ENCONTRADO", "Execução não encontrada neste sítio");
  return { ...fato, tarefas: fato.tarefas.map(t => ({ ...t, situacao: situacaoTarefaComum({ ...t, execucao: fato }) })) };
}

/** Valores podem aparecer também nos fatos vinculados de uma ocorrência. */
export function ocultarCustosDetalhe(valor: unknown, verCustosOperacionais = false): unknown {
  function ocultar(item: unknown, caminho: string[] = []): unknown {
    if (Array.isArray(item)) return item.map(v => ocultar(v, [...caminho, "[]"]));
    if (!item || typeof item !== "object" || item instanceof Date || "toJSON" in item) return item;
    return Object.fromEntries(Object.entries(item).map(([campo, v]) => {
      // ResultadoExame.valor é dado clínico, inclusive nos snapshots antes/depois.
      // Preserve o JSON inteiro; a exceção não se aplica a outros campos "valor".
      if (campo === "valor" && caminho.at(-2) === "resultados" && caminho.at(-1) === "[]") return [campo, v];
      if (campo === "resumoCusto" && !verCustosOperacionais) return [campo, null];
      const financeiro = ["valor", "valorProdutoAtribuido", "valorServicoAtribuido", "valorTotal", "valorUnitario", "custoUnitario", "evidenciaValor"].includes(campo);
      const operacional = verCustosOperacionais && (CAMPOS_CUSTO_OPERACIONAL.has(campo) || campo === "valor" && caminho[0] === "resumoCusto" && caminho.at(-2) === "componentes" && caminho.at(-1) === "[]") && (v == null || ["string", "number"].includes(typeof v) || v instanceof Prisma.Decimal);
      return [campo, financeiro && !operacional ? null : ocultar(v, [...caminho, campo])];
    }));
  }
  return ocultar(valor);
}
