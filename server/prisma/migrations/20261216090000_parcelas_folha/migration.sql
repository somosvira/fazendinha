BEGIN;

ALTER TABLE public."CompromissoFinanceiro"
  ADD COLUMN "folhaAgrupadaId" text REFERENCES public."FolhaSalarial"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "CompromissoFinanceiro_folhaAgrupadaId_dataVencimento_key"
  ON public."CompromissoFinanceiro" ("folhaAgrupadaId", "dataVencimento");

ALTER TABLE public."ItemFolhaSalarial" ADD COLUMN "valorDevido" numeric(14, 2);
-- Usa o registro vigente ou o valor arquivado na retirada, preservando os IDs históricos.
ALTER TABLE public."ItemFolhaSalarial" DISABLE TRIGGER "ItemFolhaSalarial_origem";
UPDATE public."ItemFolhaSalarial" i
SET "valorDevido" = COALESCE((i."estadoRetirada"->>'devido')::numeric, c."valorOriginal")
FROM public."CompromissoFinanceiro" c
WHERE c.id = COALESCE(i."compromissoId", i."compromissoRetiradoId");
ALTER TABLE public."ItemFolhaSalarial" ENABLE TRIGGER "ItemFolhaSalarial_origem";
ALTER TABLE public."ItemFolhaSalarial"
  ALTER COLUMN "valorDevido" SET NOT NULL,
  ADD CONSTRAINT "ItemFolhaSalarial_valor_devido_positivo" CHECK ("valorDevido" > 0),
  DROP CONSTRAINT "ItemFolhaSalarial_compromissoId_key";
CREATE INDEX "ItemFolhaSalarial_compromissoId_idx" ON public."ItemFolhaSalarial" ("compromissoId");

DROP INDEX public."Liquidacao_compromissoId_debitoFolhaId_key";
CREATE UNIQUE INDEX "Liquidacao_itemFolhaId_debitoFolhaId_key"
  ON public."Liquidacao" ("itemFolhaId", "debitoFolhaId");

CREATE OR REPLACE FUNCTION public.conferir_origem_folha() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'FolhaSalarial' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public."Operacao" o
      WHERE o.id = NEW."operacaoId" AND o."propriedadeId" = NEW."propriedadeId"
        AND o.tipo::text = 'FOLHA_SALARIAL' AND o.data = NEW.competencia
    ) THEN RAISE EXCEPTION 'A folha exige uma operação de origem da sua competência e sítio' USING ERRCODE = '23514'; END IF;
  ELSE
    -- As duas escritas disputam a linha mesmo quando a transação usa um snapshot anterior.
    UPDATE public."VinculoFuncionario" SET funcao = funcao WHERE id = NEW."vinculoId";
    IF TG_OP = 'UPDATE' THEN
      IF OLD."retiradoEm" IS NOT NULL OR NEW."folhaId" IS DISTINCT FROM OLD."folhaId"
        OR NEW."vinculoId" IS DISTINCT FROM OLD."vinculoId" THEN
        RAISE EXCEPTION 'A identificação e o histórico do item da folha são permanentes' USING ERRCODE = '23514';
      END IF;
      IF NEW."retiradoEm" IS NOT NULL AND NEW."compromissoRetiradoId" IS DISTINCT FROM OLD."compromissoId" THEN
        RAISE EXCEPTION 'A retirada deve preservar o compromisso original' USING ERRCODE = '23514';
      END IF;
      IF NEW."retiradoEm" IS NULL AND NEW."compromissoId" IS DISTINCT FROM OLD."compromissoId"
        AND (
          NOT EXISTS (SELECT 1 FROM public."CompromissoFinanceiro" c
            WHERE c.id = OLD."compromissoId" AND c."folhaAgrupadaId" = NEW."folhaId")
          OR NOT EXISTS (SELECT 1 FROM public."CompromissoFinanceiro" c
            WHERE c.id = NEW."compromissoId" AND c."folhaAgrupadaId" = NEW."folhaId")
          OR EXISTS (SELECT 1 FROM public."Liquidacao" l WHERE l."itemFolhaId" = NEW.id)
        ) THEN
        RAISE EXCEPTION 'Somente itens sem histórico de baixa podem mudar de parcela' USING ERRCODE = '23514';
      END IF;
    END IF;
    IF NEW."retiradoEm" IS NOT NULL THEN
      IF TG_OP <> 'UPDATE' THEN
        RAISE EXCEPTION 'A retirada exige um item ativo' USING ERRCODE = '23514';
      END IF;
      PERFORM 1 FROM public."CompromissoFinanceiro" WHERE id = NEW."compromissoRetiradoId" FOR NO KEY UPDATE;
      IF EXISTS (
        SELECT 1 FROM public."CompromissoFinanceiro" c
        JOIN public."FolhaSalarial" f ON f.id = NEW."folhaId"
        WHERE c.id = NEW."compromissoRetiradoId" AND (
          (c."folhaAgrupadaId" IS NULL AND c."operacaoId" = f."operacaoId" AND c.status <> 'CANCELADO')
          OR EXISTS (
            SELECT 1 FROM public."Liquidacao" l
            JOIN public."TransacaoFinanceira" t ON t.id = l."transacaoId"
            WHERE l."compromissoId" = c.id AND (l."itemFolhaId" = NEW.id OR (c."folhaAgrupadaId" IS NULL AND c."operacaoId" = f."operacaoId"))
              AND l."revogadoEm" IS NULL AND t.status = 'CONFIRMADA'
          )
        )
      ) THEN
        RAISE EXCEPTION 'A retirada exige estornar as baixas ativas e cancelar compromissos próprios' USING ERRCODE = '23514';
      END IF;
      RETURN NULL;
    END IF;
    -- Um compromisso anterior continua vinculado a um único item ativo.
    UPDATE public."CompromissoFinanceiro" SET "valorOriginal" = "valorOriginal"
      WHERE id = NEW."compromissoId" AND "folhaAgrupadaId" IS NULL;
    IF FOUND AND EXISTS (
      SELECT 1 FROM public."ItemFolhaSalarial" i WHERE i."compromissoId" = NEW."compromissoId" AND i.id <> NEW.id
    ) THEN
      RAISE EXCEPTION 'O compromisso anterior já faz parte da folha' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public."FolhaSalarial" f
      JOIN public."VinculoFuncionario" v ON v.id = NEW."vinculoId"
      JOIN public."Funcionario" pessoa ON pessoa.id = v."funcionarioId"
      JOIN public."CompromissoFinanceiro" c ON c.id = NEW."compromissoId"
      JOIN public."Operacao" o ON o.id = c."operacaoId"
      WHERE f.id = NEW."folhaId" AND f."propriedadeId" = v."propriedadeId"
        AND f."propriedadeId" = o."propriedadeId" AND c.tipo::text = 'PAGAR' AND c."valorOriginal" > 0
        AND v.admissao < f.competencia + INTERVAL '1 month' AND (v.saida IS NULL OR v.saida >= f.competencia)
        AND (c."folhaAgrupadaId" = f.id
          OR (c."folhaAgrupadaId" IS NULL AND c."valorOriginal" = NEW."valorDevido"
            AND (o.id = f."operacaoId" OR (c."parceiroId" IS NOT NULL AND c."parceiroId" = pessoa."parceiroId"))))
    ) THEN RAISE EXCEPTION 'O vínculo e a obrigação devem pertencer ao sítio da folha' USING ERRCODE = '23514'; END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION public.conferir_parcela_folha(id_parcela text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  parcela record;
  devido numeric;
  pago numeric;
BEGIN
  SELECT c.*, f."operacaoId" AS operacao_folha INTO parcela
  FROM public."CompromissoFinanceiro" c JOIN public."FolhaSalarial" f ON f.id = c."folhaAgrupadaId"
  WHERE c.id = id_parcela FOR NO KEY UPDATE OF c;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT COALESCE(SUM(i."valorDevido"), 0) INTO devido
  FROM public."ItemFolhaSalarial" i WHERE i."compromissoId" = id_parcela;
  SELECT COALESCE(SUM(l.valor), 0) INTO pago
  FROM public."Liquidacao" l JOIN public."TransacaoFinanceira" t ON t.id = l."transacaoId"
  WHERE l."compromissoId" = id_parcela AND l."revogadoEm" IS NULL AND t.status = 'CONFIRMADA';

  IF parcela."operacaoId" <> parcela.operacao_folha OR parcela.tipo <> 'PAGAR' OR parcela."parceiroId" IS NOT NULL
    OR parcela."parcelaImediata"
    OR (devido = 0 AND (parcela.status <> 'CANCELADO' OR pago <> 0))
    OR (devido > 0 AND (parcela."valorOriginal" <> devido
      OR parcela.status::text <> CASE WHEN pago = 0 THEN 'PENDENTE' WHEN pago = devido THEN 'LIQUIDADO' ELSE 'PARCIAL' END))
    OR EXISTS (
      SELECT 1 FROM public."ItemFolhaSalarial" i
      LEFT JOIN public."Liquidacao" l ON l."itemFolhaId" = i.id AND l."revogadoEm" IS NULL
      LEFT JOIN public."TransacaoFinanceira" t ON t.id = l."transacaoId" AND t.status = 'CONFIRMADA'
      LEFT JOIN public."DebitoFolhaSalarial" d ON d.id = l."debitoFolhaId"
      WHERE i."compromissoId" = id_parcela
      GROUP BY i.id
      HAVING BOOL_OR(i."folhaId" <> parcela."folhaAgrupadaId")
        OR COALESCE(SUM(l.valor) FILTER (WHERE t.id IS NOT NULL), 0) NOT IN (0, i."valorDevido")
        OR COUNT(DISTINCT d."pagamentoId") FILTER (WHERE t.id IS NOT NULL) > 1
    )
    OR EXISTS (
      SELECT 1 FROM public."Liquidacao" l JOIN public."TransacaoFinanceira" t ON t.id = l."transacaoId"
      LEFT JOIN public."ItemFolhaSalarial" i ON i.id = l."itemFolhaId" AND i."compromissoId" = id_parcela
      WHERE l."compromissoId" = id_parcela AND l."revogadoEm" IS NULL AND t.status = 'CONFIRMADA'
        AND (i.id IS NULL OR l."debitoFolhaId" IS NULL)
    )
  THEN RAISE EXCEPTION 'A parcela deve fechar com os valores e as baixas integrais dos itens da folha' USING ERRCODE = '23514';
  END IF;
END;
$$;

CREATE FUNCTION public.validar_parcela_folha() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parcela_id text;
BEGIN
  IF TG_TABLE_NAME = 'CompromissoFinanceiro' THEN
    IF TG_OP = 'UPDATE' AND OLD."folhaAgrupadaId" IS NOT NULL
      AND (NEW."folhaAgrupadaId" IS DISTINCT FROM OLD."folhaAgrupadaId"
        OR NEW."dataVencimento" IS DISTINCT FROM OLD."dataVencimento") THEN
      RAISE EXCEPTION 'A folha e o vencimento da parcela são permanentes' USING ERRCODE = '23514';
    END IF;
    PERFORM public.conferir_parcela_folha(NEW.id);
  ELSIF TG_TABLE_NAME = 'TransacaoFinanceira' THEN
    FOR parcela_id IN SELECT DISTINCT l."compromissoId" FROM public."Liquidacao" l
      WHERE l."transacaoId" = NEW.id ORDER BY l."compromissoId"
    LOOP
      PERFORM public.conferir_parcela_folha(parcela_id);
    END LOOP;
  ELSE
    IF TG_OP <> 'DELETE' THEN
      PERFORM public.conferir_parcela_folha(NEW."compromissoId");
    END IF;
    IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD."compromissoId" IS DISTINCT FROM NEW."compromissoId") THEN
      PERFORM public.conferir_parcela_folha(OLD."compromissoId");
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "CompromissoFinanceiro_parcela_folha"
AFTER INSERT OR UPDATE ON public."CompromissoFinanceiro"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.validar_parcela_folha();
CREATE CONSTRAINT TRIGGER "ItemFolhaSalarial_parcela_folha"
AFTER INSERT OR UPDATE OR DELETE ON public."ItemFolhaSalarial"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.validar_parcela_folha();
CREATE CONSTRAINT TRIGGER "Liquidacao_parcela_folha"
AFTER INSERT OR UPDATE OR DELETE ON public."Liquidacao"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.validar_parcela_folha();
CREATE CONSTRAINT TRIGGER "TransacaoFinanceira_parcela_folha"
AFTER UPDATE ON public."TransacaoFinanceira"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.validar_parcela_folha();

COMMIT;
