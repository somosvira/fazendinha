import { z } from "zod";
import { prisma } from "../../db.js";
import { auditarPessoa, escritaPessoas, type EscritaPessoas } from "../pessoas/cadastro.js";
import { dataPessoa, PessoasError, valorPessoa } from "../pessoas/entrada.js";
import { apresentarRecorrenciaVinculo, diaRecorrenciaFolha } from "./folha-recorrencia.regras.js";
import { dataFolha, diaFolha, travarFinanceiroFolha } from "./folha.regras.js";

export const configuracaoRecorrenciaSchema = z.object({
  habilitada: z.boolean(),
  diaVencimento: z.number().int().min(1).max(31),
  antecedenciaDias: z.number().int().min(0).max(30),
}).strict();

export const recorrenciaVinculoSchema = z.object({
  habilitada: z.boolean(),
  valorLiquido: valorPessoa.nullish(),
  vigencia: dataPessoa,
}).strict().refine(v => v.habilitada || v.valorLiquido == null, {
  path: ["valorLiquido"], message: "O valor líquido é exclusivo da recorrência habilitada",
});

const configuracaoInicial = { habilitada: false, diaVencimento: 5, antecedenciaDias: 5, competenciaInicio: null };

function apresentarConfiguracao(config: (z.infer<typeof configuracaoRecorrenciaSchema> & { competenciaInicio: Date | null }) | null) {
  if (!config) return configuracaoInicial;
  return {
    habilitada: config.habilitada, diaVencimento: config.diaVencimento, antecedenciaDias: config.antecedenciaDias,
    competenciaInicio: config.competenciaInicio ? diaFolha(config.competenciaInicio).slice(0, 7) : null,
  };
}

export async function consultarConfiguracaoRecorrencia(propriedadeId: number) {
  return apresentarConfiguracao(await prisma.configuracaoRecorrenciaFolha.findUnique({ where: { propriedadeId } }));
}

export async function salvarConfiguracaoRecorrencia(contexto: EscritaPessoas, input: z.infer<typeof configuracaoRecorrenciaSchema>, agora = new Date()) {
  return escritaPessoas(contexto, async tx => {
    const { propriedadeId } = contexto;
    await travarFinanceiroFolha(tx, propriedadeId);
    const where = { propriedadeId };
    const anterior = await tx.configuracaoRecorrenciaFolha.findUnique({ where });
    const atual = apresentarConfiguracao(anterior);
    if (atual.habilitada === input.habilitada && atual.diaVencimento === input.diaVencimento
      && atual.antecedenciaDias === input.antecedenciaDias) return atual;
    const competenciaAtual = dataFolha(`${diaRecorrenciaFolha(agora).slice(0, 7)}-01`);
    const competenciaInicio = input.habilitada ? anterior?.competenciaInicio ?? competenciaAtual : null;
    const proximaCompetencia = input.habilitada ? anterior?.proximaCompetencia ?? competenciaAtual : null;
    const dados = { ...input, competenciaInicio, proximaCompetencia };
    const configuracao = await tx.configuracaoRecorrenciaFolha.upsert({ where, create: { ...dados, propriedadeId }, update: dados });
    const resposta = apresentarConfiguracao(configuracao);
    await auditarPessoa(tx, contexto, { acao: "CONFIGURACAO_RECORRENCIA_FOLHA_ALTERADA", detalhes: { anterior: atual, atual: resposta } });
    return resposta;
  });
}

export async function salvarRecorrenciaVinculo(contexto: EscritaPessoas, funcionarioId: string, vinculoId: string,
  input: z.infer<typeof recorrenciaVinculoSchema>, agora = new Date(),
) {
  const hoje = diaRecorrenciaFolha(agora);
  if (input.vigencia < `${hoje.slice(0, 7)}-01`) {
    throw new PessoasError("VALIDACAO", "Informe uma vigência na competência atual ou posterior", "vigencia");
  }
  return escritaPessoas(contexto, async tx => {
    await travarFinanceiroFolha(tx, contexto.propriedadeId);
    const vinculo = await tx.vinculoFuncionario.findFirst({ where: { id: vinculoId, funcionarioId, propriedadeId: contexto.propriedadeId } });
    if (!vinculo) throw new PessoasError("NAO_ENCONTRADO", "Vínculo não encontrado neste sítio");
    const vigencia = dataFolha(input.vigencia);
    if (input.habilitada && (vigencia < vinculo.admissao || (vinculo.saida && (vigencia > vinculo.saida || diaFolha(vinculo.saida) < hoje)))) {
      throw new PessoasError("VALIDACAO", "A vigência deve estar dentro de um vínculo ativo ou com início futuro", "vigencia");
    }
    const anteriores = await tx.recorrenciaFolhaVinculo.findMany({ where: { vinculoId, vigencia: { gte: vigencia } }, orderBy: { vigencia: "asc" } });
    // Ao desativar, também cancela habilitações agendadas para depois da vigência informada.
    if (!input.habilitada) await tx.recorrenciaFolhaVinculo.deleteMany({ where: { vinculoId, vigencia: { gt: vigencia } } });
    const dados = { habilitada: input.habilitada, valorLiquido: input.valorLiquido ?? null };
    const versao = await tx.recorrenciaFolhaVinculo.upsert({
      where: { vinculoId_vigencia: { vinculoId, vigencia } }, create: { ...dados, vinculoId, vigencia }, update: dados,
    });
    const competenciaAtual = dataFolha(`${hoje.slice(0, 7)}-01`);
    if (input.vigencia.slice(0, 7) === hoje.slice(0, 7)) {
      // Uma confirmação feita depois da rodada do dia 1 pode complementar a competência.
      await tx.configuracaoRecorrenciaFolha.updateMany({
        where: { propriedadeId: contexto.propriedadeId, habilitada: true, proximaCompetencia: { gt: competenciaAtual } },
        data: { proximaCompetencia: competenciaAtual },
      });
    }
    await auditarPessoa(tx, contexto, { acao: "RECORRENCIA_FOLHA_VINCULO_ALTERADA", entidadeId: vinculoId,
      detalhes: { anteriores: anteriores.filter(v => !input.habilitada || v.vigencia.getTime() === vigencia.getTime()).map(apresentarRecorrenciaVinculo),
        atual: apresentarRecorrenciaVinculo(versao) },
    });
    return apresentarRecorrenciaVinculo(versao)!;
  });
}
