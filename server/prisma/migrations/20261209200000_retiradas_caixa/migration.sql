ALTER TYPE public."OrigemMovimentoEstoque" ADD VALUE 'RETIRADA_CAIXA';

ALTER TABLE public."Produto"
  ADD COLUMN "avisoReposicao" DECIMAL(12,2),
  ADD COLUMN "controlePorCaixa" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "Produto_aviso_reposicao_valido" CHECK (
    "avisoReposicao" IS NULL OR (
      NOT "servico" AND "avisoReposicao" >= 0
      AND ("minimoEstoque" IS NULL OR "avisoReposicao" >= "minimoEstoque")
    )
  ),
  ADD CONSTRAINT "Produto_caixa_fisica" CHECK (NOT "controlePorCaixa" OR NOT "servico");

CREATE TABLE public."RetiradaCaixaEstoque" (
  "chaveIdempotencia" UUID NOT NULL,
  "movimentoId" TEXT NOT NULL,
  "hashIntencao" CHAR(64) NOT NULL,
  "quantidadeCaixas" INTEGER NOT NULL,
  "fatorCaixa" DECIMAL(12,3) NOT NULL,
  "saldoAnterior" DECIMAL(18,3) NOT NULL,
  CONSTRAINT "RetiradaCaixaEstoque_pkey" PRIMARY KEY ("chaveIdempotencia"),
  CONSTRAINT "RetiradaCaixaEstoque_quantidades_validas" CHECK (
    "quantidadeCaixas" > 0 AND "fatorCaixa" > 0
    AND "saldoAnterior" >= "quantidadeCaixas" * "fatorCaixa"
  ),
  CONSTRAINT "RetiradaCaixaEstoque_movimentoId_fkey" FOREIGN KEY ("movimentoId")
    REFERENCES public."MovimentoEstoque"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RetiradaCaixaEstoque_movimentoId_key" ON public."RetiradaCaixaEstoque"("movimentoId");

CREATE FUNCTION public.conferir_retirada_caixa_estoque() RETURNS trigger LANGUAGE plpgsql AS $$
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
      OR movimento."quantidade" <> retirada."quantidadeCaixas" * retirada."fatorCaixa"
    THEN RAISE EXCEPTION 'retirada exige saída valorizada com quantidade inteira de caixas' USING ERRCODE = '23514';
    END IF;
  ELSIF retirada."movimentoId" IS NOT NULL THEN
    RAISE EXCEPTION 'dados de retirada por caixa exigem um movimento dessa origem' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER "MovimentoEstoque_conferir_retirada_caixa"
  AFTER INSERT OR UPDATE ON public."MovimentoEstoque"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW."origem"::text = 'RETIRADA_CAIXA')
  EXECUTE FUNCTION public.conferir_retirada_caixa_estoque();

CREATE CONSTRAINT TRIGGER "RetiradaCaixaEstoque_conferir_movimento"
  AFTER INSERT OR DELETE ON public."RetiradaCaixaEstoque"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.conferir_retirada_caixa_estoque();

CREATE TRIGGER "RetiradaCaixaEstoque_imutavel"
  BEFORE UPDATE ON public."RetiradaCaixaEstoque"
  FOR EACH ROW EXECUTE FUNCTION public.impedir_edicao_valorizacao_estoque();
