ALTER TABLE public."Produto"
  ADD COLUMN "conteudoEmbalagem" DECIMAL(12, 3),
  ADD COLUMN "unidadeConteudoEmbalagem" public."UnidadeMedida",
  ADD COLUMN "rotuloEmbalagem" VARCHAR(80),
  ADD COLUMN "produtoAnteriorEmbalagemId" TEXT,
  ADD COLUMN "catalogoOriginalEmbalagemId" UUID,
  ADD CONSTRAINT "Produto_produtoAnteriorEmbalagemId_fkey" FOREIGN KEY ("produtoAnteriorEmbalagemId") REFERENCES public."Produto"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Produto_catalogoOriginalEmbalagemId_fkey" FOREIGN KEY ("catalogoOriginalEmbalagemId") REFERENCES public."ProdutoCatalogo"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Produto_sucessao_embalagem_check" CHECK ("produtoAnteriorEmbalagemId" IS DISTINCT FROM id),
  ADD CONSTRAINT "Produto_conteudo_embalagem_coerente_check" CHECK (
    ("conteudoEmbalagem" IS NULL AND "unidadeConteudoEmbalagem" IS NULL)
    OR (
      "conteudoEmbalagem" IS NOT NULL AND "conteudoEmbalagem" > 0 AND "conteudoEmbalagem" <> 'NaN'::numeric
      AND "unidadeConteudoEmbalagem" IS NOT NULL
      AND "unidadeConteudoEmbalagem" IN ('ML', 'L', 'G', 'KG', 'DOSE')
    )
  );

CREATE UNIQUE INDEX "Produto_produtoAnteriorEmbalagemId_key" ON public."Produto" ("produtoAnteriorEmbalagemId");

ALTER TYPE public."OrigemMovimentoEstoque" ADD VALUE 'RECLASSIFICACAO_EMBALAGEM';
