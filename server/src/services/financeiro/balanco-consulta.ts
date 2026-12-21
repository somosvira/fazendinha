import { sqlTransacaoSemFolha } from "./folha.regras.js";
import { Prisma } from "@prisma/client";
import { chaveNomeBanco, operacoesBancarias } from "./configuracao-gastos.js";
import { ROTULO_TIPO } from "./relatorios.calc.js";

export const POR_PAGINA_BALANCO = 15;

export type OpcoesPaginaBalanco = {
  pagina: number;
  busca?: string;
  banco?: string;
  tipo?: "RECEBIMENTO" | "PAGAMENTO" | "REVERSAO";
  ordem?: "data" | "valor" | "operacao";
  direcao?: "asc" | "desc";
  linha?: string;
};

type TotaisBalanco = { entradas: string; saidas: string };

export type ResumoPaginaBalanco = {
  ids: string[];
  total: number;
  pagina: number;
  totalPeriodo: number;
  bancos: string[];
  totais: TotaisBalanco;
  serie: (TotaisBalanco & { data: string })[];
};

const espacos = "\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";
const aparar = (expressao: Prisma.Sql) => Prisma.sql`NULLIF(btrim(${expressao}, ${espacos}), '')`;
const collationPortugues = Prisma.sql`COLLATE pg_catalog."pt-BR-x-icu"`;
const normalizar = (expressao: Prisma.Sql) => Prisma.sql`
  lower(regexp_replace(normalize(${expressao}, NFD), ${"[\u0300-\u036f]"}, '', 'g') ${collationPortugues})`;

const realizado = (transacao: Prisma.Sql) => Prisma.sql`(${transacao}."semMovimentoConta" OR EXISTS (
  SELECT 1 FROM public."MovimentoConta" movimento WHERE movimento."transacaoId" = ${transacao}.id
))`;

const tituloLancamento = Prisma.sql`COALESCE(
  ${aparar(Prisma.sql`periodo.descricao_operacao`)}, ${aparar(Prisma.sql`periodo.descricao`)},
  CASE periodo.tipo_operacao::text ${Prisma.join(Object.entries(ROTULO_TIPO).map(([tipo, rotulo]) =>
    Prisma.sql`WHEN ${tipo} THEN ${rotulo}`), " ")} ELSE 'Operação #' || periodo.numero_operacao END,
  CASE periodo.tipo WHEN 'REVERSAO' THEN 'Estorno' WHEN 'PAGAMENTO' THEN 'Pagamento' ELSE 'Recebimento' END
)`;

const descricaoLancamento = Prisma.sql`concat_ws(' · ',
  CASE
    WHEN periodo.tipo = 'REVERSAO' THEN
      CASE WHEN periodo.entrada THEN 'Estorno de recebimento' ELSE 'Estorno de pagamento' END
    ELSE (CASE WHEN periodo.entrada THEN 'Recebimento' ELSE 'Pagamento' END) ||
      CASE
        WHEN periodo.operacao_id IS NULL AND parcelas.total = 0 THEN ' avulso'
        WHEN parcelas.parcial OR (parcelas.total = 0 AND periodo.valor < periodo.valor_operacao) THEN ' parcial'
        ELSE ''
      END
  END,
  CASE WHEN parcelas.total > 1 THEN parcelas.total || ' parcelas' ELSE parcelas.rotulo END,
  NULLIF(COALESCE(parceiro_origem.nome, parceiro_operacao.nome), ''),
  CASE WHEN periodo.status = 'REVERTIDA' THEN 'Estornado' END
)`;

function filtroDeBusca(palavras: string[]) {
  const texto = normalizar(Prisma.sql`concat_ws(' ', titulo, ${descricaoLancamento}, periodo.descricao,
    CASE WHEN periodo.banco = 'sem-banco' THEN 'Sem banco informado' ELSE substr(periodo.banco, 7) END,
    to_char(periodo.data, 'YYYY-MM-DD'), to_char(periodo.data, 'DD/MM/YYYY'), to_char(periodo.data, 'DD-MM-YYYY'),
    periodo.seq,
    CASE WHEN periodo.numero_operacao IS NOT NULL THEN 'OP-' ||
      lpad(periodo.numero_operacao::text, greatest(4, length(periodo.numero_operacao::text)), '0') END,
    (
      SELECT string_agg('OP-' || lpad(o.numero::text, greatest(4, length(o.numero::text)), '0') || ' ' || o.descricao, ' ')
      FROM public."DebitoFolhaSalarial" d JOIN public."Operacao" o ON o.id = d."pagamentoId"
      WHERE d."transacaoId" = periodo.origem_id AND d."revogadoEm" IS NULL
    )
  )`);
  return Prisma.sql`LEFT JOIN public."Parceiro" parceiro_origem ON parceiro_origem.id = periodo.parceiro_origem_id
    LEFT JOIN public."Parceiro" parceiro_operacao ON parceiro_operacao.id = periodo.parceiro_operacao_id
    CROSS JOIN LATERAL (
      SELECT count(*) AS total, bool_or(l.valor < c."valorOriginal") AS parcial,
        min(CASE
          WHEN c."numeroParcela" IS NULL THEN CASE WHEN c."parcelaImediata" THEN 'Parcela de entrada' ELSE 'Parcela' END
          ELSE 'Parcela ' || c."numeroParcela" ||
            CASE WHEN c."totalParcelas" IS NOT NULL AND c."totalParcelas" <> 0 THEN '/' || c."totalParcelas" ELSE '' END ||
            CASE WHEN c."parcelaImediata" THEN ' (entrada)' ELSE '' END
        END) AS rotulo
      FROM public."Liquidacao" l
      JOIN public."CompromissoFinanceiro" c ON c.id = l."compromissoId"
      WHERE l."transacaoId" = periodo.origem_id AND l."revogadoEm" IS NULL
        AND (c."operacaoId" = periodo.operacao_id OR l."debitoFolhaId" IS NOT NULL)
    ) parcelas
    CROSS JOIN LATERAL (SELECT ${texto} AS texto) pesquisa
    WHERE NOT EXISTS (
      SELECT 1 FROM unnest(${palavras}::text[]) AS termo(palavra) WHERE strpos(pesquisa.texto, termo.palavra) = 0
    )`;
}

// Codifica o comprimento antes dos dígitos para que 2, 10 e 100 sigam a ordem numérica.
// A collation de português conserva os pesos de acentos e caixa no restante do título.
const chaveTitulo = Prisma.sql`(
  SELECT string_agg(
    CASE WHEN trecho[1] ~ '^[0-9]' THEN lpad(length(digitos)::text, 10, '0') || digitos ELSE trecho[1] END,
    '' ORDER BY posicao
  )
  FROM regexp_matches(normalize(titulo, NFC), '[0-9]+|[^0-9]+', 'g') WITH ORDINALITY parte(trecho, posicao)
  CROSS JOIN LATERAL (SELECT COALESCE(NULLIF(ltrim(trecho[1], '0'), ''), '0') AS digitos) numero
) ${collationPortugues}`;

export function sqlPaginaBalanco(propriedadeId: number | null, inicio: Date, fim: Date, opcoes: OpcoesPaginaBalanco, verSalarios = true) {
  const palavras = opcoes.busca?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").split(/\s+/).filter(Boolean) ?? [];
  // PostgreSQL não armazena NUL em texto, portanto uma consulta que o contém não tem correspondências.
  const filtroImpossivel = palavras.some(palavra => palavra.includes("\0")) || opcoes.banco?.includes("\0");
  // A chave de filtro segue o cadastro. O nome gravado na baixa conserva sua grafia.
  const chaveBanco = opcoes.banco && chaveNomeBanco(opcoes.banco);
  const bancoComparavel = Prisma.sql`lower(regexp_replace(normalize(periodo.banco, NFC), ${"[" + espacos + "]+"}, ' ', 'g') ${collationPortugues})`;
  const buscaAtiva = palavras.length > 0 && !filtroImpossivel;
  const ordenarPorTitulo = opcoes.ordem === "operacao";
  const direcao = opcoes.direcao === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  const ordem = ordenarPorTitulo ? Prisma.sql`chave_titulo ${direcao}, data DESC, seq DESC` : opcoes.ordem === "valor"
    ? Prisma.sql`CASE WHEN entrada THEN valor ELSE -valor END ${direcao}, data DESC, seq DESC`
    : Prisma.sql`data ${direcao}, seq DESC`;
  const dataInicio = inicio.toISOString().slice(0, 10);
  const dataFim = fim.toISOString().slice(0, 10);
  const agrupamento = dataInicio.slice(0, 7) === dataFim.slice(0, 7) ? Prisma.sql`data` : Prisma.sql`date_trunc('month', data::timestamp)::date`;
  const camposTitulo = buscaAtiva || ordenarPorTitulo ? Prisma.sql`,
    COALESCE(t.descricao, original.descricao, operacao.descricao) AS descricao,
    operacao.descricao AS descricao_operacao, operacao.tipo AS tipo_operacao, operacao.numero AS numero_operacao` : Prisma.empty;
  const camposBusca = buscaAtiva ? Prisma.sql`, t.status,
    COALESCE(original.id, t.id) AS origem_id,
    CASE WHEN original.id IS NULL THEN t."parceiroId" ELSE original."parceiroId" END AS parceiro_origem_id,
    operacao."parceiroId" AS parceiro_operacao_id, operacao.id AS operacao_id, operacao."valorTotal" AS valor_operacao` : Prisma.empty;
  const paginaFoco = opcoes.linha ? Prisma.sql`(
    SELECT (posicao - 1) / ${POR_PAGINA_BALANCO} + 1
    FROM (SELECT id, row_number() OVER (ORDER BY ${ordem}) AS posicao FROM filtrados) ordenados
    WHERE id = ${opcoes.linha}
  ),` : Prisma.empty;

  return Prisma.sql`
    WITH periodo AS (
      SELECT t.id, t.seq, t.data, t.tipo,
        COALESCE(original.tipo, t.tipo) = 'RECEBIMENTO' AS entrada,
        CASE WHEN t.tipo = 'REVERSAO' THEN -t."valorTotal" ELSE t."valorTotal" END AS valor,
        COALESCE('banco:' || ${aparar(Prisma.sql`CASE WHEN original.id IS NULL THEN t."bancoReferencia" ELSE original."bancoReferencia" END`)}, 'sem-banco') AS banco
        ${camposTitulo} ${camposBusca}
      FROM public."TransacaoFinanceira" t
      JOIN public."Propriedade" p ON p.id = t."propriedadeId" AND p.ativo AND p."modoFinanceiro" = 'GASTOS'
      LEFT JOIN public."TransacaoFinanceira" original ON original.id = t."reversaoDeId"
      LEFT JOIN public."Operacao" vinculada ON vinculada.id = CASE WHEN original.id IS NULL THEN t."operacaoId" ELSE original."operacaoId" END
      ${(buscaAtiva || ordenarPorTitulo) ? Prisma.sql`LEFT JOIN LATERAL (
        SELECT vinculada.id, vinculada.numero, vinculada.tipo, vinculada.descricao, vinculada."valorTotal", vinculada."parceiroId"
        WHERE vinculada."propriedadeId" = t."propriedadeId"
      ) operacao ON true` : Prisma.empty}
      WHERE ${verSalarios ? Prisma.sql`true` : Prisma.sql`${sqlTransacaoSemFolha(Prisma.sql`t`)}
          AND (original.id IS NULL OR ${sqlTransacaoSemFolha(Prisma.sql`original`)})`}
        AND t.data BETWEEN ${dataInicio}::date AND ${dataFim}::date
        ${propriedadeId == null ? Prisma.empty : Prisma.sql`AND t."propriedadeId" = ${propriedadeId}`}
        AND t.status IN ('CONFIRMADA', 'REVERTIDA')
        AND ${realizado(Prisma.sql`t`)}
        AND (original.id IS NULL OR original."propriedadeId" = t."propriedadeId")
        AND COALESCE(original.tipo, t.tipo) IN ('PAGAMENTO', 'RECEBIMENTO')
        AND (t.tipo IN ('PAGAMENTO', 'RECEBIMENTO') OR (t.tipo = 'REVERSAO' AND ${realizado(Prisma.sql`original`)}))
        AND (vinculada.id IS NULL OR vinculada.tipo NOT IN (${Prisma.join(Array.from(operacoesBancarias, tipo => Prisma.sql`${tipo}::public."TipoOperacaoFinanceira"`))}))
    ), resumo_periodo AS (
      SELECT count(*)::int AS total, COALESCE(array_agg(DISTINCT banco), ARRAY[]::text[]) AS bancos
      FROM periodo
    ), filtrados AS (
      SELECT periodo.id, periodo.data, periodo.seq, periodo.entrada, periodo.valor
        ${ordenarPorTitulo ? Prisma.sql`, ${chaveTitulo} AS chave_titulo` : Prisma.empty}
      FROM periodo
      ${buscaAtiva || ordenarPorTitulo ? Prisma.sql`CROSS JOIN LATERAL (SELECT ${tituloLancamento} AS titulo) dados` : Prisma.empty}
      ${buscaAtiva ? filtroDeBusca(palavras) : filtroImpossivel ? Prisma.sql`WHERE false` : Prisma.sql`WHERE true`}
        ${opcoes.tipo ? Prisma.sql`AND periodo.tipo = ${opcoes.tipo}::public."TipoTransacaoFinanceira"` : Prisma.empty}
        ${opcoes.banco && !filtroImpossivel ? Prisma.sql`AND ${bancoComparavel} = ${chaveBanco}` : Prisma.empty}
    ), agregados AS (
      SELECT ${agrupamento} AS data, count(*) AS total,
        COALESCE(sum(valor) FILTER (WHERE entrada), 0)::text AS entradas,
        COALESCE(sum(valor) FILTER (WHERE NOT entrada), 0)::text AS saidas
      FROM filtrados
      GROUP BY GROUPING SETS ((), (${agrupamento}))
    ), resumo AS (
      SELECT total, entradas, saidas,
        COALESCE(${paginaFoco} LEAST(${Math.max(1, opcoes.pagina)}::bigint,
          greatest(1, (total + ${POR_PAGINA_BALANCO - 1}) / ${POR_PAGINA_BALANCO}))) AS pagina
      FROM agregados WHERE data IS NULL
    )
    SELECT resumo.total::int AS total, resumo.pagina::int AS pagina,
      resumo_periodo.total AS "totalPeriodo", resumo_periodo.bancos,
      jsonb_build_object('entradas', resumo.entradas, 'saidas', resumo.saidas) AS totais,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'data', to_char(data, 'YYYY-MM-DD'), 'entradas', entradas, 'saidas', saidas
      ) ORDER BY data) FROM agregados WHERE data IS NOT NULL), '[]'::jsonb) AS serie,
      ARRAY(SELECT id FROM filtrados ORDER BY ${ordem}
        LIMIT ${POR_PAGINA_BALANCO} OFFSET ((SELECT pagina FROM resumo) - 1) * ${POR_PAGINA_BALANCO}) AS ids
    FROM resumo CROSS JOIN resumo_periodo`;
}
