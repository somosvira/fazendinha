import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "../../db.js";
import { assinarConfirmacao, conferirAssinaturaConfirmacao } from "../financeiro/idempotencia.js";
import {
  PessoasError, comReenvio, criarIdentidadeTx, criarVinculoTx, escritaPessoas, normalizarPessoa,
  novaRemuneracaoTx, type EscritaPessoas,
} from "./cadastro.js";
import { lerPlanilhaPessoas, origemLinha, type LinhaPlanilha } from "./planilha.js";
import { dataBanco, diaISO, type confirmarImportacaoSchema } from "./schemas.js";

function palavras(nome: string) {
  return normalizarPessoa(nome).replace(/[^\p{L}\p{N} ]/gu, " ").split(" ").filter(Boolean);
}

function termosDeBusca(nome: string) {
  return palavras(nome).filter(parte => parte.length >= 2).sort((a, b) => b.length - a.length);
}

export function correspondeNome(existente: string, planilha: string) {
  const completo = palavras(existente);
  const procurado = palavras(planilha);
  if (completo.join(" ") === procurado.join(" ")) return true;
  if (procurado.length < 2 || completo.length < procurado.length || !procurado.some(p => p.length >= 2)) return false;
  let posicao = 0;
  for (const parte of completo) {
    const alvo = procurado[posicao];
    if (alvo === parte || (alvo.length === 1 && parte.startsWith(alvo))) posicao++;
    if (posicao === procurado.length) return true;
  }
  return false;
}

type Sugestao = {
  funcionarioId: string | null;
  parceiroId: string | null;
  nome: string;
  vinculoId: string | null;
  admissao: string | null;
  valor: string | null;
};
function assinaturaLinha(contexto: EscritaPessoas, linha: Parameters<typeof origemLinha>[0]) {
  return assinarConfirmacao("pessoas-planilha", { contexto, linha: origemLinha(linha) });
}

async function localizarSugestoes(linhas: LinhaPlanilha[], propriedadeId: number) {
  const termos = [...new Set(linhas.filter(l => !l.erros.length).flatMap(linha => termosDeBusca(linha.nome).slice(0, 1)))];
  if (!termos.length) return { funcionarios: [], parceiros: [] };
  const [funcionarios, parceiros] = await Promise.all([
    prisma.funcionario.findMany({
      where: { vinculos: { some: { propriedadeId } }, OR: termos.map(termo => ({ nomeNormalizado: { contains: termo } })) },
      select: { id: true, nome: true, parceiroId: true, vinculos: {
        where: { propriedadeId }, orderBy: { admissao: "desc" }, select: {
          id: true, admissao: true, saida: true,
          remuneracoes: { orderBy: { inicio: "asc" }, take: 1, select: { inicio: true, valor: true } },
        },
      }},
      orderBy: [{ nomeNormalizado: "asc" }, { id: "asc" }],
    }),
    prisma.$queryRaw<{ id: string; nome: string }[]>`
      SELECT p.id, p.nome FROM public."Parceiro" p
      WHERE p.ativo AND NOT EXISTS (
        SELECT 1 FROM public."Funcionario" f
        JOIN public."VinculoFuncionario" v ON v."funcionarioId" = f.id
        WHERE f."parceiroId" = p.id AND v."propriedadeId" = ${propriedadeId}
      )
      AND (${Prisma.join(termos.map(termo => Prisma.sql`strpos(public.normalizar_nome_produto_v1(p.nome), ${termo}) > 0`), " OR ")})
      ORDER BY p.nome, p.id
    `,
  ]);
  return { funcionarios, parceiros };
}

export async function preverImportacao(contexto: EscritaPessoas, arquivo: Uint8Array) {
  const { linhas, ignoradas } = lerPlanilhaPessoas(arquivo);
  const { funcionarios, parceiros } = await localizarSugestoes(linhas, contexto.propriedadeId);
  const ocorrencias = new Map<string, number>();
  const chaveIdentidade = (linha: LinhaPlanilha) => `${normalizarPessoa(linha.nome)}:${linha.admissao}`;
  for (const linha of linhas) {
    const chave = chaveIdentidade(linha);
    ocorrencias.set(chave, (ocorrencias.get(chave) ?? 0) + 1);
  }
  return { ignoradas, linhas: linhas.map(linha => {
    const token = assinaturaLinha(contexto, linha);
    const sugestoes: Sugestao[] = [];
    const avisos: string[] = [];
    if (linha.erros.length) return { ...linha, token, sugestoes, avisos, decisaoSugerida: "IGNORAR" as const };
    for (const pessoa of funcionarios.filter(p => correspondeNome(p.nome, linha.nome))) {
      const vinculo = pessoa.vinculos.find(v => diaISO(v.admissao) === linha.admissao) ?? pessoa.vinculos[0];
      const remuneracao = vinculo?.remuneracoes[0];
      const admissao = vinculo ? diaISO(vinculo.admissao) : null;
      const valor = remuneracao ? remuneracao.valor.toFixed(2) : null;
      if (admissao === linha.admissao && remuneracao && diaISO(remuneracao.inicio) === admissao && valor !== linha.valor) {
        avisos.push("O salário-base já registrado será preservado. Use uma nova vigência na ficha se precisar atualizá-lo.");
      }
      sugestoes.push({ funcionarioId: pessoa.id, nome: pessoa.nome, parceiroId: pessoa.parceiroId, vinculoId: vinculo?.id ?? null, admissao, valor });
    }
    for (const parceiro of parceiros.filter(p => correspondeNome(p.nome, linha.nome))) {
      sugestoes.push({ funcionarioId: null, parceiroId: parceiro.id, nome: parceiro.nome, vinculoId: null, admissao: null, valor: null });
    }
    const repetida = (ocorrencias.get(chaveIdentidade(linha)) ?? 0) > 1;
    if (repetida) avisos.push("A planilha repete este nome e data de admissão. Confira a identidade de cada linha.");
    if (sugestoes.length > 1) avisos.push("Há mais de uma pessoa ou parceiro com nome compatível. Confira a identidade.");
    const correspondencia = sugestoes.length === 1 && normalizarPessoa(sugestoes[0].nome) === normalizarPessoa(linha.nome);
    const decisaoSugerida = repetida ? null : !sugestoes.length ? "CRIAR" as const : correspondencia ? "VINCULAR" as const : null;
    return { ...linha, token, sugestoes: sugestoes.slice(0, 30), avisos: [...new Set(avisos)], decisaoSugerida };
  }) };
}

type LinhaConfirmada = z.infer<typeof confirmarImportacaoSchema>["linhas"][number];
async function obterPessoaDaLinha(tx: Prisma.TransactionClient, contexto: EscritaPessoas, linha: LinhaConfirmada, admissao: string) {
  if (linha.decisao === "CRIAR") {
    const possivelReenvio = await tx.funcionario.findFirst({
      where: { nomeNormalizado: normalizarPessoa(linha.nome), vinculos: { some: {
        propriedadeId: contexto.propriedadeId, admissao: dataBanco(admissao),
      }}},
      select: { id: true },
    });
    if (possivelReenvio) throw new PessoasError("CONFLITO", "Já há um cadastro com nome e admissão iguais. Gere uma nova prévia e confira a identidade.");
    return criarIdentidadeTx(tx, linha.nome);
  }
  if (linha.parceiroId) {
    const parceiro = await tx.parceiro.findFirst({ where: { id: linha.parceiroId, ativo: true }, select: { nome: true } });
    if (!parceiro || !correspondeNome(parceiro.nome, linha.nome)) {
      throw new PessoasError("CONFLITO", "O parceiro não corresponde mais a esta linha. Gere uma nova prévia e confira a identidade.");
    }
    return criarIdentidadeTx(tx, linha.nome, linha.parceiroId);
  }
  const pessoa = await tx.funcionario.findFirst({
    where: { id: linha.funcionarioId ?? "", vinculos: { some: { propriedadeId: contexto.propriedadeId } } }, select: { id: true, nome: true },
  });
  if (!pessoa) throw new PessoasError("NAO_ENCONTRADO", "Pessoa selecionada não encontrada neste sítio");
  if (!correspondeNome(pessoa.nome, linha.nome)) {
    throw new PessoasError("CONFLITO", "O cadastro não corresponde mais a esta linha. Gere uma nova prévia e confira a identidade.");
  }
  return pessoa;
}

async function importarLinha(tx: Prisma.TransactionClient, contexto: EscritaPessoas, linha: LinhaConfirmada) {
  if (!linha.admissao || !linha.valor) throw new PessoasError("VALIDACAO", "A linha precisa de admissão e salário-base válidos");
  const pessoa = await obterPessoaDaLinha(tx, contexto, linha, linha.admissao);
  const vinculo = await tx.vinculoFuncionario.findFirst({
    where: { funcionarioId: pessoa.id, propriedadeId: contexto.propriedadeId, admissao: dataBanco(linha.admissao) },
    select: { id: true, admissao: true, saida: true, remuneracoes: { where: { inicio: dataBanco(linha.admissao) }, select: { id: true } } },
  });
  if (vinculo) {
    if (!vinculo.remuneracoes.length) {
      await novaRemuneracaoTx(tx, contexto, vinculo, { inicio: linha.admissao, valor: linha.valor, unidade: "MES" });
    }
  } else {
    await criarVinculoTx(tx, contexto, pessoa.id, { admissao: linha.admissao, valor: linha.valor, unidade: "MES" });
  }
}

export async function confirmarImportacao(contexto: EscritaPessoas, input: z.infer<typeof confirmarImportacaoSchema>) {
  for (const linha of input.linhas) {
    if (!conferirAssinaturaConfirmacao(assinaturaLinha(contexto, linha), linha.token)) {
      throw new PessoasError("CONFLITO", "A prévia mudou ou pertence a outro sítio. Gere uma nova prévia da planilha.");
    }
  }
  return escritaPessoas(contexto, tx => comReenvio(tx, contexto, "IMPORTACAO_CONFIRMADA", input, async () => {
    const totais = { criados: 0, vinculados: 0, ignorados: 0 };
    for (const linha of input.linhas) {
      if (linha.decisao === "IGNORAR") {
        totais.ignorados++;
        continue;
      }
      try {
        await importarLinha(tx, contexto, linha);
      } catch (erro) {
        if (!(erro instanceof PessoasError)) throw erro;
        throw new PessoasError(erro.code, `${linha.aba}, linha ${linha.linha}. ${erro.message}`, erro.campo);
      }
      if (linha.decisao === "CRIAR") totais.criados++;
      else totais.vinculados++;
    }
    return totais;
  }));
}
