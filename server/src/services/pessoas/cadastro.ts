import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "../../db.js";
import { transacaoValidada } from "../../lib/transacao-validada.js";
import { normalizarNomeCatalogo } from "../estoque/catalogos.js";
import { hashConfirmacao } from "../financeiro/idempotencia.js";
import { travarFinanceiroFolha } from "../financeiro/folha.regras.js";
import { apresentarRecorrenciaVinculo } from "../financeiro/folha-recorrencia.regras.js";
import { criarParceiroTx } from "../financeiro/parceiros.js";
import { exigirPositivo, FinanceiroError, traduzirConflitoUnico } from "../financeiro/regras.js";
import type { consultaPessoas, criarPessoaSchema, editarVinculoSchema, entradaVinculo, remuneracaoSchema } from "./schemas.js";
import { dataBanco, diaISO, PessoasError } from "./entrada.js";
export { PessoasError } from "./entrada.js";

type Tx = Prisma.TransactionClient;
export type EscritaPessoas = { propriedadeId: number; autorId: number };

export const normalizarPessoa = normalizarNomeCatalogo;
const propriedade = (propriedadeId: number | null) => propriedadeId == null ? {} : { propriedadeId };

function vinculosDaPessoa(propriedadeId: number | null, podeVerSalarios: boolean, podeVerRecorrencia: boolean, somenteVigenteEm?: Date) {
  return {
    select: {
      id: true, nome: true, parceiroId: true,
      vinculos: {
        where: propriedade(propriedadeId),
        orderBy: [{ admissao: "desc" }, { id: "asc" }],
        select: {
          id: true, propriedadeId: true, propriedade: { select: { nome: true } },
          funcao: true, admissao: true, saida: true,
          remuneracoes: podeVerSalarios && !somenteVigenteEm ? {
            select: { id: true, inicio: true, fim: true, valor: true, unidade: true },
            orderBy: { inicio: "desc" },
          } : false,
          recorrenciasFolha: podeVerRecorrencia ? {
            select: { habilitada: true, valorLiquido: true, vigencia: true },
            orderBy: { vigencia: "desc" },
            ...(somenteVigenteEm ? { where: { vigencia: { lte: somenteVigenteEm } }, take: 1 } : {}),
          } : false,
        },
      },
    },
  } satisfies Prisma.FuncionarioFindManyArgs;
}

type PessoaRegistro = Prisma.FuncionarioGetPayload<ReturnType<typeof vinculosDaPessoa>>;
function apresentarPessoa(pessoa: PessoaRegistro, podeVerSalarios: boolean, podeVerRecorrencia: boolean, somenteVigenteEm?: Date) {
  const hoje = somenteVigenteEm ?? dataBanco(formatoDiaLocal.format(new Date()));
  return {
    id: pessoa.id, nome: pessoa.nome, parceiroId: pessoa.parceiroId,
    vinculos: pessoa.vinculos.map(vinculo => ({
      id: vinculo.id, propriedadeId: vinculo.propriedadeId, propriedadeNome: vinculo.propriedade.nome,
      funcao: vinculo.funcao, admissao: diaISO(vinculo.admissao), saida: vinculo.saida ? diaISO(vinculo.saida) : null,
      ...(podeVerRecorrencia ? {
        ...(!somenteVigenteEm ? { recorrenciaFolha: apresentarRecorrenciaVinculo(vinculo.recorrenciasFolha?.[0]) } : {}),
        recorrenciaFolhaAtual: vinculo.admissao <= hoje && (!vinculo.saida || vinculo.saida >= hoje)
          ? apresentarRecorrenciaVinculo(vinculo.recorrenciasFolha?.find(r => r.vigencia <= hoje)) : null,
      } : {}),
      remuneracoes: podeVerSalarios && !somenteVigenteEm ? (vinculo.remuneracoes ?? []).map(versao => ({
        id: versao.id, inicio: diaISO(versao.inicio), fim: versao.fim ? diaISO(versao.fim) : null,
        valor: versao.valor.toFixed(2), unidade: versao.unidade,
      })) : null,
    })),
  };
}

const formatoDiaLocal = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const paginaPessoas = 20;
export async function listarPessoas(consulta: z.infer<typeof consultaPessoas>, propriedadeId: number | null, podeVerSalarios: boolean,
  podeVerRecorrencia = podeVerSalarios,
) {
  const escopo = propriedade(propriedadeId);
  const hoje = dataBanco(formatoDiaLocal.format(new Date()));
  const ativo = { ...escopo, admissao: { lte: hoje }, OR: [{ saida: null }, { saida: { gte: hoje } }] };
  const vinculos: Prisma.VinculoFuncionarioListRelationFilter = consulta.situacao === "ATIVOS" ? { some: ativo }
    : consulta.situacao === "SAIDOS" ? { some: { ...escopo, saida: { lt: hoje } }, none: ativo }
    : { some: escopo };
  return prisma.$transaction(async tx => {
    const filtros: Prisma.FuncionarioWhereInput[] = [];
    const termos = normalizarPessoa(consulta.q).split(" ").filter(Boolean);
    if (termos.length) {
      const correspondencias = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT f.id FROM public."Funcionario" f
        WHERE NOT EXISTS (
          SELECT 1 FROM unnest(${termos}::text[]) termo
          WHERE strpos(f."nomeNormalizado", termo) = 0 AND NOT EXISTS (
            SELECT 1 FROM public."VinculoFuncionario" v
            WHERE v."funcionarioId" = f.id AND strpos(public.normalizar_nome_produto_v1(v.funcao), termo) > 0
            ${propriedadeId == null ? Prisma.empty : Prisma.sql`AND v."propriedadeId" = ${propriedadeId}`}
          )
        )
      `);
      filtros.push({ id: { in: correspondencias.map(pessoa => pessoa.id) } });
    }
    if (consulta.participacao && podeVerRecorrencia) {
      const participam = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT DISTINCT v."funcionarioId" id
        FROM public."VinculoFuncionario" v
        JOIN LATERAL (
          SELECT r.habilitada FROM public."RecorrenciaFolhaVinculo" r
          WHERE r."vinculoId" = v.id AND r.vigencia <= ${diaISO(hoje)}::date ORDER BY r.vigencia DESC LIMIT 1
        ) adesao ON adesao.habilitada
        WHERE v.admissao <= ${diaISO(hoje)}::date AND (v.saida IS NULL OR v.saida >= ${diaISO(hoje)}::date)
        ${propriedadeId == null ? Prisma.empty : Prisma.sql`AND v."propriedadeId" = ${propriedadeId}`}
      `);
      const ids = participam.map(pessoa => pessoa.id);
      filtros.push({ id: consulta.participacao === "NA_FOLHA" ? { in: ids } : { notIn: ids } });
    }
    const where = { vinculos, AND: filtros } satisfies Prisma.FuncionarioWhereInput;
    const total = await tx.funcionario.count({ where });
    // A lista só mostra a adesão vigente. A ficha conserva as versões futuras
    // e o histórico de remunerações para consulta e edição.
    const somenteVigenteEm = consulta.historico === "nenhum" ? hoje : undefined;
    const pessoas = await tx.funcionario.findMany({
      ...vinculosDaPessoa(propriedadeId, podeVerSalarios, podeVerRecorrencia, somenteVigenteEm), where, orderBy: [{ nomeNormalizado: "asc" }, { id: "asc" }],
      skip: (consulta.pagina - 1) * paginaPessoas, take: paginaPessoas,
    });
    return { itens: pessoas.map(pessoa => apresentarPessoa(pessoa, podeVerSalarios, podeVerRecorrencia, somenteVigenteEm)), total, pagina: consulta.pagina, porPagina: paginaPessoas };
  }, { isolationLevel: "RepeatableRead" });
}

export async function buscarPessoa(id: string, propriedadeId: number | null, podeVerSalarios: boolean, podeVerRecorrencia = podeVerSalarios, verCadastro = false) {
  const pessoa = await prisma.funcionario.findFirst({
    select: {
      ...vinculosDaPessoa(propriedadeId, podeVerSalarios, podeVerRecorrencia).select,
      parceiro: verCadastro ? { select: {
        documento: true, nomeFantasia: true, pessoaContato: true, telefone: true, telefoneWhatsapp: true, email: true,
        cep: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, uf: true, referencia: true,
        formaPagamentoPreferida: true, condicaoPagamentoPreferida: true, intervaloPagamentoDias: true, observacoes: true,
      } } : false,
    },
    where: { id, vinculos: { some: propriedade(propriedadeId) } },
  });
  if (!pessoa) throw new PessoasError("NAO_ENCONTRADO", "Pessoa não encontrada neste sítio");
  return {
    ...apresentarPessoa(pessoa, podeVerSalarios, podeVerRecorrencia),
    ...(verCadastro ? { cadastro: pessoa.parceiro } : {}),
  };
}

export async function listarParceirosPessoa(q: string) {
  const termos = normalizarPessoa(q).split(" ").filter(Boolean);
  if (termos.join("").length < 2) return [];
  return prisma.$queryRaw<{ id: string; nome: string }[]>`
    SELECT p.id, p.nome
    FROM public."Parceiro" p
    WHERE p.ativo
      AND ${Prisma.join(termos.map(termo => Prisma.sql`strpos(public.normalizar_nome_produto_v1(p.nome), ${termo}) > 0`), " AND ")}
    ORDER BY p.nome, p.id LIMIT 20
  `;
}

export async function escritaPessoas<R>(contexto: EscritaPessoas, executar: (tx: Tx) => Promise<R>) {
  try {
    return await transacaoValidada(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pessoas:sitio:${contexto.propriedadeId}`}))`;
      const sitios = await tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM public."Propriedade" WHERE id = ${contexto.propriedadeId} AND ativo FOR SHARE
      `;
      if (!sitios.length) throw new PessoasError("VALIDACAO", "Selecione um sítio ativo para continuar");
      return executar(tx);
    }, { timeout: 45_000 });
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      throw new PessoasError("CONFLITO", "Outra alteração já registrou essa identidade ou vigência. Confira os dados atuais.");
    }
    throw erro;
  }
}

export function auditarPessoa(tx: Tx, contexto: EscritaPessoas, registro: {
  acao: string; entidadeId?: string; chave?: string; hash?: string; detalhes?: Prisma.InputJsonObject;
}) {
  return tx.registroPessoas.create({ data: { ...contexto, ...registro } });
}

export async function comReenvio<R extends Prisma.InputJsonObject, I extends { chave: string }>(tx: Tx, contexto: EscritaPessoas, acao: string,
  input: I, executar: () => Promise<R>,
) {
  const hash = hashConfirmacao(input);
  const existente = await tx.registroPessoas.findUnique({
    where: { propriedadeId_autorId_chave: { ...contexto, chave: input.chave } },
  });
  if (existente) {
    if (existente.hash !== hash || existente.acao !== acao) {
      throw new PessoasError("CONFLITO", "Chave de reenvio usada com outros dados. Confira e confirme novamente.");
    }
    return existente.detalhes as R;
  }
  const resposta = await executar();
  await auditarPessoa(tx, contexto, { acao, chave: input.chave, hash, detalhes: resposta });
  return resposta;
}

export async function criarIdentidadeTx(tx: Tx, nome: string, parceiroId?: string | null) {
  if (parceiroId) {
    const parceiro = await tx.parceiro.findFirst({ where: { id: parceiroId, ativo: true }, select: { id: true, funcionario: { select: { id: true } } } });
    if (!parceiro) throw new PessoasError("NAO_ENCONTRADO", "Parceiro não encontrado ou inativo", "parceiroId");
    if (parceiro.funcionario) return parceiro.funcionario;
  }
  return tx.funcionario.create({ data: { nome, nomeNormalizado: normalizarPessoa(nome), parceiroId }, select: { id: true } });
}

async function exigirVinculoSemSobreposicao(tx: Tx, propriedadeId: number, funcionarioId: string,
  admissao: Date, saida: Date | null, ignorarId?: string,
) {
  if (saida && saida < admissao) throw new PessoasError("VALIDACAO", "A saída deve ser na admissão ou depois dela", "saida");
  const existente = await tx.vinculoFuncionario.findFirst({
    where: {
      propriedadeId, funcionarioId, id: ignorarId ? { not: ignorarId } : undefined,
      admissao: saida ? { lte: saida } : undefined, OR: [{ saida: null }, { saida: { gte: admissao } }],
    },
    select: { id: true },
  });
  if (existente) throw new PessoasError("CONFLITO", "Já existe um vínculo desta pessoa no sítio durante o período informado");
}

type Entrada = Omit<z.infer<typeof entradaVinculo>, "chave">;
export async function criarVinculoTx(tx: Tx, contexto: EscritaPessoas, funcionarioId: string, input: Entrada) {
  const admissao = dataBanco(input.admissao);
  const saida = input.saida ? dataBanco(input.saida) : null;
  await exigirVinculoSemSobreposicao(tx, contexto.propriedadeId, funcionarioId, admissao, saida);
  const vinculo = await tx.vinculoFuncionario.create({ data: {
    funcionarioId, propriedadeId: contexto.propriedadeId, admissao, saida, funcao: input.funcao,
    remuneracoes: input.valor && input.unidade ? {
      create: { inicio: admissao, valor: exigirPositivo(input.valor), unidade: input.unidade },
    } : undefined,
  }, select: { id: true } });
  await auditarPessoa(tx, contexto, { acao: "VINCULO_CRIADO", entidadeId: vinculo.id, detalhes: { funcionarioId } });
  return vinculo;
}

export async function cadastrarPessoa(contexto: EscritaPessoas, input: z.infer<typeof criarPessoaSchema>,
  podeVerSalarios: boolean, podeVerRecorrencia = podeVerSalarios,
) {
  const { id } = await escritaPessoas(contexto, tx => comReenvio(tx, contexto, "CADASTRO_CONFIRMADO", input, async () => {
    let parceiroId = input.parceiroId;
    if (input.cadastro) {
      if (parceiroId) throw new PessoasError("VALIDACAO", "Escolha apenas um cadastro.");
      try {
        const parceiro = await criarParceiroTx(tx, {
          ...input.cadastro, nome: input.nome, papeis: ["FUNCIONARIO"], usuarioId: contexto.autorId,
        }).catch(erro => traduzirConflitoUnico(erro, {
          documento: "CPF/CNPJ já cadastrado. Confira o documento e o cadastro existente antes de continuar.",
        }));
        parceiroId = parceiro.id;
      } catch (erro) {
        if (erro instanceof FinanceiroError && (erro.code === "CONFLITO" || erro.code === "VALIDACAO")) {
          throw new PessoasError(erro.code, erro.message, erro.campo);
        }
        throw erro;
      }
    }
    const pessoa = await criarIdentidadeTx(tx, input.nome, parceiroId);
    await criarVinculoTx(tx, contexto, pessoa.id, input);
    return { id: pessoa.id };
  }));
  return buscarPessoa(id, contexto.propriedadeId, podeVerSalarios, podeVerRecorrencia);
}

export async function adicionarVinculo(contexto: EscritaPessoas, funcionarioId: string,
  input: z.infer<typeof entradaVinculo>, podeVerSalarios: boolean, podeVerRecorrencia = podeVerSalarios,
) {
  await escritaPessoas(contexto, tx => comReenvio(tx, contexto, "ENTRADA_CONFIRMADA", { ...input, funcionarioId }, async () => {
    const pessoa = await tx.funcionario.findFirst({
      where: { id: funcionarioId, vinculos: { some: { propriedadeId: contexto.propriedadeId } } }, select: { id: true },
    });
    if (!pessoa) throw new PessoasError("NAO_ENCONTRADO", "Pessoa não encontrada neste sítio");
    return criarVinculoTx(tx, contexto, pessoa.id, input);
  }));
  return buscarPessoa(funcionarioId, contexto.propriedadeId, podeVerSalarios, podeVerRecorrencia);
}

async function obterVinculoTx(tx: Tx, contexto: EscritaPessoas, funcionarioId: string, id: string) {
  const vinculo = await tx.vinculoFuncionario.findFirst({
    where: { id, funcionarioId, propriedadeId: contexto.propriedadeId },
    select: { id: true, admissao: true, saida: true, funcao: true },
  });
  if (!vinculo) throw new PessoasError("NAO_ENCONTRADO", "Vínculo não encontrado neste sítio");
  return vinculo;
}

export async function editarVinculo(contexto: EscritaPessoas, funcionarioId: string, id: string,
  input: z.infer<typeof editarVinculoSchema>, podeVerSalarios: boolean, podeVerRecorrencia = podeVerSalarios,
) {
  await escritaPessoas(contexto, async tx => {
    if (input.saida !== undefined) await travarFinanceiroFolha(tx, contexto.propriedadeId);
    const vinculo = await obterVinculoTx(tx, contexto, funcionarioId, id);
    const saidaAnterior = vinculo.saida ? diaISO(vinculo.saida) : null;
    if ((input.funcao !== undefined && input.anterior.funcao !== vinculo.funcao)
      || (input.saida !== undefined && input.anterior.saida !== saidaAnterior)) {
      throw new PessoasError("CONFLITO", "O vínculo mudou enquanto você editava. Feche e reabra a edição para conferir os dados.");
    }
    const funcao = input.funcao === undefined ? vinculo.funcao : input.funcao;
    const diaSaida = input.saida === undefined ? saidaAnterior : input.saida;
    if (funcao === vinculo.funcao && diaSaida === saidaAnterior) return;
    const saida = diaSaida ? dataBanco(diaSaida) : null;
    if (diaSaida !== saidaAnterior) {
      await exigirVinculoSemSobreposicao(tx, contexto.propriedadeId, funcionarioId, vinculo.admissao, saida, id);
      if (saida && await tx.remuneracaoFuncionario.count({ where: { vinculoId: id, inicio: { gt: saida } } })) {
        throw new PessoasError("CONFLITO", "A saída informada é anterior a uma vigência já cadastrada. Confira as datas.", "saida");
      }
      if (saida && await tx.itemFolhaSalarial.findFirst({
        where: { vinculoId: id, retiradoEm: null, folha: { competencia: { gt: saida } } }, select: { id: true },
      })) {
        throw new PessoasError("CONFLITO", "A saída informada é anterior a uma competência com item ativo na folha.", "saida");
      }
    }
    await tx.vinculoFuncionario.update({ where: { id }, data: {
      ...(funcao !== vinculo.funcao ? { funcao } : {}),
      ...(diaSaida !== saidaAnterior ? { saida } : {}),
    } });
    await auditarPessoa(tx, contexto, {
      acao: "VINCULO_EDITADO", entidadeId: id,
      detalhes: { anterior: { funcao: vinculo.funcao, saida: saidaAnterior }, atual: { funcao, saida: diaSaida } },
    });
  });
  return buscarPessoa(funcionarioId, contexto.propriedadeId, podeVerSalarios, podeVerRecorrencia);
}

function diaAnterior(data: Date) {
  const anterior = new Date(data);
  anterior.setUTCDate(anterior.getUTCDate() - 1);
  return anterior;
}

type Remuneracao = Omit<z.infer<typeof remuneracaoSchema>, "chave">;
export async function novaRemuneracaoTx(tx: Tx, contexto: EscritaPessoas,
  vinculo: { id: string; admissao: Date; saida: Date | null }, input: Remuneracao,
) {
  const inicio = dataBanco(input.inicio);
  if (inicio < vinculo.admissao || (vinculo.saida && inicio > vinculo.saida)) {
    throw new PessoasError("VALIDACAO", "A vigência precisa começar dentro do vínculo", "inicio");
  }
  const remuneracoes = await tx.remuneracaoFuncionario.findMany({
    where: { vinculoId: vinculo.id }, select: { id: true, inicio: true, fim: true }, orderBy: { inicio: "asc" },
  });
  if (remuneracoes.some(v => v.inicio.getTime() === inicio.getTime())) {
    throw new PessoasError("CONFLITO", "Já existe uma remuneração com esta data de início", "inicio");
  }
  const anterior = remuneracoes.filter(v => v.inicio < inicio).at(-1);
  const seguinte = remuneracoes.find(v => v.inicio > inicio);
  if (anterior && (!anterior.fim || anterior.fim >= inicio)) {
    await tx.remuneracaoFuncionario.update({ where: { id: anterior.id }, data: { fim: diaAnterior(inicio) } });
  }
  const versao = await tx.remuneracaoFuncionario.create({ data: {
    vinculoId: vinculo.id, inicio, fim: seguinte ? diaAnterior(seguinte.inicio) : null,
    valor: exigirPositivo(input.valor), unidade: input.unidade,
  }, select: { id: true } });
  await auditarPessoa(tx, contexto, { acao: "REMUNERACAO_REGISTRADA", entidadeId: vinculo.id, detalhes: { remuneracaoId: versao.id } });
  return versao;
}

export async function adicionarRemuneracao(contexto: EscritaPessoas, funcionarioId: string, vinculoId: string,
  input: z.infer<typeof remuneracaoSchema>, podeVerRecorrencia = true,
) {
  await escritaPessoas(contexto, tx => comReenvio(tx, contexto, "REMUNERACAO_CONFIRMADA", { ...input, funcionarioId, vinculoId },
    async () => novaRemuneracaoTx(tx, contexto, await obterVinculoTx(tx, contexto, funcionarioId, vinculoId), input),
  ));
  return buscarPessoa(funcionarioId, contexto.propriedadeId, true, podeVerRecorrencia);
}
