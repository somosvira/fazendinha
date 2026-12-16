ALTER TABLE public."Produto"
  DROP CONSTRAINT "Produto_conteudo_embalagem_coerente_check",
  ADD CONSTRAINT "Produto_conteudo_embalagem_coerente_check" CHECK (
    ("conteudoEmbalagem" IS NULL AND "unidadeConteudoEmbalagem" IS NULL)
    OR (
      "conteudoEmbalagem" IS NOT NULL AND "conteudoEmbalagem" > 0 AND "conteudoEmbalagem" <> 'NaN'::numeric
      AND "unidadeConteudoEmbalagem" IS NOT NULL
      AND ("unidadeConteudoEmbalagem" IN ('ML', 'L', 'G', 'KG', 'DOSE', 'T') OR "unidadeConteudoEmbalagem" = "unidade")
      AND ("unidadeConteudoEmbalagem" <> 'UN' OR trunc("conteudoEmbalagem") = "conteudoEmbalagem")
    )
  ),
  ADD COLUMN "unidadePrincipal" TEXT,
  ADD COLUMN "permiteFracionamento" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "unidadeContagem" TEXT,
  ADD CONSTRAINT "Produto_unidade_principal_valida" CHECK (
    "unidadePrincipal" IN ('BASE', 'EMBALAGEM')
    AND ("unidadePrincipal" <> 'EMBALAGEM' OR "controlePorCaixa")
  ),
  ADD CONSTRAINT "Produto_fracionamento_valido" CHECK (
    NOT "permiteFracionamento" OR ("controlePorCaixa" AND "unidadeContagem" IS NULL)
  ),
  ADD CONSTRAINT "Produto_unidade_contagem_valida" CHECK (
    "unidadeContagem" IS NULL OR (
      NOT "servico" AND "unidade" IN ('UN', 'CX', 'SC')
      AND "conteudoEmbalagem" IS NULL AND "unidadeConteudoEmbalagem" IS NULL
      AND char_length(btrim("unidadeContagem")) BETWEEN 1 AND 80
    )
  );

ALTER TABLE public."RetiradaCaixaEstoque"
  ALTER COLUMN "quantidadeCaixas" DROP NOT NULL,
  ADD COLUMN "quantidadeBase" DECIMAL(12,3),
  ADD COLUMN "rotuloEmbalagem" TEXT,
  DROP CONSTRAINT "RetiradaCaixaEstoque_quantidades_validas",
  ADD CONSTRAINT "RetiradaCaixaEstoque_quantidades_validas" CHECK (
    num_nonnulls("quantidadeCaixas", "quantidadeBase") = 1
    AND COALESCE("quantidadeCaixas" > 0, "quantidadeBase" > 0)
    AND "fatorCaixa" > 0
    AND "saldoAnterior" >= COALESCE("quantidadeBase", "quantidadeCaixas" * "fatorCaixa")
  );

CREATE OR REPLACE FUNCTION public.conferir_retirada_caixa_estoque() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  id_movimento TEXT;
  movimento public."MovimentoEstoque"%ROWTYPE;
  retirada public."RetiradaCaixaEstoque"%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'MovimentoEstoque' THEN
    id_movimento := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    id_movimento := OLD."movimentoId";
  ELSE
    id_movimento := NEW."movimentoId";
  END IF;
  SELECT * INTO movimento FROM public."MovimentoEstoque" WHERE "id" = id_movimento;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT * INTO retirada FROM public."RetiradaCaixaEstoque" WHERE "movimentoId" = id_movimento;
  IF movimento."origem"::text = 'RETIRADA_CAIXA' THEN
    IF retirada."movimentoId" IS NULL OR movimento."tipo" <> 'SAIDA'
      OR movimento."operacaoId" IS NOT NULL OR movimento."reversaoDeId" IS NOT NULL
      OR movimento."metodoValorizacao" NOT IN ('FIFO_AQUISICAO_V1', 'MEDIA_SALDO_V1')
      OR movimento."quantidade" <> COALESCE(retirada."quantidadeBase", retirada."quantidadeCaixas" * retirada."fatorCaixa")
    THEN RAISE EXCEPTION 'retirada exige saída valorizada com a quantidade de estoque conferida' USING ERRCODE = '23514';
    END IF;
  ELSIF retirada."movimentoId" IS NOT NULL THEN
    RAISE EXCEPTION 'dados de retirada por embalagem exigem um movimento dessa origem' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
