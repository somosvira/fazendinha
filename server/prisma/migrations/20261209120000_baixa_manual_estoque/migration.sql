BEGIN;

CREATE TYPE public."UnidadeInformadaBaixaEstoque" AS ENUM ('BASE', 'EMBALAGEM');
CREATE TYPE public."MotivoPerdaEstoque" AS ENUM ('VENCIMENTO', 'AVARIA', 'EXTRAVIO', 'OUTRO');

CREATE TABLE public."BaixaManualEstoque" (
  "movimentoId" TEXT PRIMARY KEY REFERENCES public."MovimentoEstoque"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  chave UUID NOT NULL,
  revisao VARCHAR(64) NOT NULL,
  "quantidadeInformada" DECIMAL(12,3) NOT NULL CHECK ("quantidadeInformada" > 0),
  "unidadeInformada" public."UnidadeInformadaBaixaEstoque" NOT NULL,
  "unidadeEstoque" public."UnidadeMedida" NOT NULL,
  "conteudoEstoque" DECIMAL(12,3),
  "rotuloEmbalagem" TEXT,
  "pessoaVinculada" VARCHAR(160),
  "motivoPerda" public."MotivoPerdaEstoque",
  "registradoPorNome" TEXT NOT NULL,
  "centroCustoNome" TEXT,
  "saldoApos" DECIMAL(24,3) NOT NULL CHECK ("saldoApos" >= 0),
  CONSTRAINT "BaixaManualEstoque_unidade_informada_check" CHECK (
    ("unidadeInformada" = 'BASE' AND "conteudoEstoque" IS NULL AND "rotuloEmbalagem" IS NULL)
    OR ("unidadeInformada" = 'EMBALAGEM' AND "conteudoEstoque" IS NOT NULL
      AND "conteudoEstoque" > 0 AND "quantidadeInformada" = trunc("quantidadeInformada"))
  ),
  CONSTRAINT "BaixaManualEstoque_destino_check" CHECK (
    ("motivoPerda" IS NULL AND "centroCustoNome" IS NOT NULL)
    OR ("motivoPerda" IS NOT NULL AND "centroCustoNome" IS NULL)
  )
);

CREATE UNIQUE INDEX "BaixaManualEstoque_chave_key" ON public."BaixaManualEstoque"(chave);

-- Uma baixa do estoque único pertence à fazenda em qualquer consulta.
CREATE OR REPLACE VIEW ia.movimentos_estoque WITH (security_barrier = true) AS
  SELECT m.data::date AS data, p.nome AS produto, p.unidade::text AS unidade, m.tipo::text AS tipo,
    CASE WHEN baixa."movimentoId" IS NOT NULL AND baixa."motivoPerda" IS NULL THEN 'CONSUMO_INTERNO' ELSE m.origem::text END AS origem,
    CASE WHEN m.tipo = 'SAIDA' THEN -m.quantidade ELSE m.quantidade END::numeric AS quantidade,
    CASE WHEN m.valores THEN CASE WHEN m.tipo = 'SAIDA' THEN -m."valorTotal" ELSE m."valorTotal" END END::numeric AS valor,
    cc.nome AS centro_custo, s.nome AS sitio, m.observacao
  FROM ia_interno.movimentos_no_escopo m
  JOIN public."Produto" p ON p.id = m."produtoId"
  LEFT JOIN public."CentroCusto" cc ON cc.id = m."centroCustoId"
  LEFT JOIN public."BaixaManualEstoque" baixa ON baixa."movimentoId" = m.id
  LEFT JOIN public."Propriedade" s ON s.id = m."propriedadeId" AND NOT (m."estoqueUnico" AND baixa."movimentoId" IS NOT NULL)
  WHERE m.status = 'CONFIRMADO' AND m."reversaoDeId" IS NULL AND m.origem <> 'RECLASSIFICACAO_EMBALAGEM';

COMMIT;
