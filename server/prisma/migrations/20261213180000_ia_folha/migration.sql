-- A preparação apresenta a obrigação; os pagamentos da folha aparecem no caixa.
-- Substituir as definições conserva os nomes, as colunas e os grants das visões.
CREATE OR REPLACE VIEW ia.lancamentos WITH (security_barrier = true) AS
  SELECT o.id, o.numero, o.data::date AS data, o.tipo::text AS tipo, o.descricao, o."valorTotal"::numeric AS valor,
    o."parceiroId" AS parceiro_id, pa.nome AS parceiro, COALESCE(cat.nome, o."categoriaNome") AS categoria, g.nome AS grupo, cc.nome AS centro_custo, s.nome AS sitio
  FROM public."Operacao" o
  JOIN ia_interno.escopo_atual e ON e.financeiro
  LEFT JOIN public."Parceiro" pa ON pa.id = o."parceiroId"
  LEFT JOIN public."Categoria" cat ON cat.id = o."categoriaId"
  LEFT JOIN public."GrupoCategoria" g ON g.id = cat."grupoId"
  LEFT JOIN public."CentroCusto" cc ON cc.id = o."centroCustoId"
  LEFT JOIN public."Propriedade" s ON s.id = o."propriedadeId"
  WHERE o.status = 'CONFIRMADA'
    AND o.tipo <> 'PAGAMENTO_FOLHA_SALARIAL'
    AND (e.propriedade_id IS NULL OR o."propriedadeId" = e.propriedade_id);

CREATE OR REPLACE VIEW ia.contas_pagar_receber WITH (security_barrier = true) AS
  SELECT c.tipo::text AS tipo, c.status::text AS status, c."dataVencimento"::date AS vencimento,
    c."valorOriginal"::numeric AS valor, COALESCE(liq.pago, 0) AS pago, c."valorOriginal"::numeric - COALESCE(liq.pago, 0) AS em_aberto,
    c."numeroParcela" AS parcela, c."totalParcelas" AS total_parcelas,
    COALESCE(c."parceiroId", l.parceiro_id) AS parceiro_id, COALESCE(pa.nome, l.parceiro) AS parceiro, l.numero AS lancamento, l.descricao, l.categoria, l.sitio
  FROM public."CompromissoFinanceiro" c
  JOIN ia.lancamentos l ON l.id = c."operacaoId"
  LEFT JOIN public."Parceiro" pa ON pa.id = c."parceiroId"
  LEFT JOIN LATERAL (
    SELECT sum(q.valor)::numeric AS pago FROM public."Liquidacao" q JOIN public."TransacaoFinanceira" t ON t.id = q."transacaoId"
    WHERE q."compromissoId" = c.id AND q."revogadoEm" IS NULL AND t.status = 'CONFIRMADA'
  ) liq ON true
  WHERE c.status <> 'CANCELADO';
