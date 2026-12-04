CREATE TYPE public."ModoFinanceiro" AS ENUM ('CONTAS', 'GASTOS');

ALTER TABLE public."Propriedade"
  ADD COLUMN "modoFinanceiro" public."ModoFinanceiro" NOT NULL DEFAULT 'CONTAS',
  ADD COLUMN "bancosReferencia" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE public."CompromissoFinanceiro"
  ADD COLUMN "parcelaImediata" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD CONSTRAINT "CompromissoFinanceiro_parcela_imediata_check" CHECK (
    NOT "parcelaImediata" OR ("numeroParcela" IS NOT NULL AND "numeroParcela" = 1 AND "totalParcelas" IS NOT NULL AND "totalParcelas" >= 1)
  );

ALTER TABLE public."TransacaoFinanceira"
  ADD COLUMN "semMovimentoConta" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "bancoReferencia" VARCHAR(120),
  ADD CONSTRAINT "TransacaoFinanceira_banco_referencia_check" CHECK (
    "bancoReferencia" IS NULL OR ("semMovimentoConta" AND length(btrim("bancoReferencia")) > 0)
  ),
  ADD CONSTRAINT "TransacaoFinanceira_sem_conta_tipo_check" CHECK (
    NOT "semMovimentoConta" OR tipo IN ('PAGAMENTO', 'RECEBIMENTO', 'REVERSAO')
  );

CREATE UNIQUE INDEX "AuditoriaFinanceira_liquidacao_chave_unique"
  ON public."AuditoriaFinanceira" (("estadoPosterior" ->> 'chave'))
  WHERE entidade = 'CompromissoFinanceiro' AND acao = 'LIQUIDADO' AND ("estadoPosterior" ? 'chave');

CREATE UNIQUE INDEX "AuditoriaFinanceira_avulsa_chave_unique"
  ON public."AuditoriaFinanceira" (("estadoPosterior" ->> 'chaveAvulsa'))
  WHERE entidade = 'TransacaoFinanceira' AND acao = 'CONFIRMADA' AND ("estadoPosterior" ? 'chaveAvulsa');

CREATE FUNCTION public.conferir_movimento_conta_transacao() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT "semMovimentoConta" FROM public."TransacaoFinanceira" WHERE id = NEW."transacaoId" FOR SHARE) THEN
    RAISE EXCEPTION 'Este fato financeiro não movimenta conta' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "MovimentoConta_conferir_transacao"
BEFORE INSERT OR UPDATE OF "transacaoId" ON public."MovimentoConta"
FOR EACH ROW EXECUTE FUNCTION public.conferir_movimento_conta_transacao();

CREATE FUNCTION public.conferir_transacao_sem_movimento_conta() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."semMovimentoConta" AND EXISTS (SELECT 1 FROM public."MovimentoConta" WHERE "transacaoId" = NEW.id) THEN
    RAISE EXCEPTION 'Uma transação com movimentos de conta deve preservar esse registro' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "TransacaoFinanceira_conferir_movimentos"
BEFORE UPDATE OF "semMovimentoConta" ON public."TransacaoFinanceira"
FOR EACH ROW EXECUTE FUNCTION public.conferir_transacao_sem_movimento_conta();
