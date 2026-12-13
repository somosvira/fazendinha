BEGIN;

ALTER TABLE public."ItemFolhaSalarial"
  ALTER COLUMN "compromissoId" DROP NOT NULL,
  DROP CONSTRAINT "ItemFolhaSalarial_folhaId_vinculoId_key",
  ADD COLUMN "compromissoRetiradoId" text REFERENCES public."CompromissoFinanceiro"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "retiradoEm" timestamp(3),
  ADD COLUMN "estadoRetirada" jsonb,
  ADD CONSTRAINT "ItemFolhaSalarial_estado_retirada" CHECK (
    ("retiradoEm" IS NULL AND "compromissoId" IS NOT NULL AND "compromissoRetiradoId" IS NULL AND "estadoRetirada" IS NULL)
    OR
    ("retiradoEm" IS NOT NULL AND "compromissoId" IS NULL AND "compromissoRetiradoId" IS NOT NULL AND "estadoRetirada" IS NOT NULL
      AND jsonb_typeof("estadoRetirada") = 'object'
      AND "estadoRetirada" ?& ARRAY['devido', 'pago', 'emAberto', 'vencimento', 'operacoes', 'motivo'])
  );

CREATE UNIQUE INDEX "ItemFolhaSalarial_folhaId_vinculoId_ativo_key"
  ON public."ItemFolhaSalarial" ("folhaId", "vinculoId") WHERE "retiradoEm" IS NULL;
CREATE INDEX "ItemFolhaSalarial_compromissoRetiradoId_idx"
  ON public."ItemFolhaSalarial" ("compromissoRetiradoId");

ALTER TABLE public."Liquidacao" ADD COLUMN "itemFolhaId" text;
UPDATE public."Liquidacao" l SET "itemFolhaId" = i.id
FROM public."DebitoFolhaSalarial" d
JOIN public."PagamentoFolhaSalarial" p ON p."operacaoId" = d."pagamentoId"
JOIN public."ItemFolhaSalarial" i ON i."folhaId" = p."folhaId"
WHERE l."debitoFolhaId" = d.id AND l."compromissoId" = i."compromissoId";

-- A atualização acima aciona o gatilho diferido já instalado em Liquidacao.
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE public."Liquidacao"
  ADD CONSTRAINT "Liquidacao_itemFolhaId_fkey" FOREIGN KEY ("itemFolhaId")
    REFERENCES public."ItemFolhaSalarial"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Liquidacao_item_debito_folha_check" CHECK (("debitoFolhaId" IS NULL) = ("itemFolhaId" IS NULL));
CREATE INDEX "Liquidacao_itemFolhaId_idx" ON public."Liquidacao" ("itemFolhaId");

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
      IF NEW."retiradoEm" IS NULL AND NEW."compromissoId" IS DISTINCT FROM OLD."compromissoId" THEN
        RAISE EXCEPTION 'Retire o item antes de vincular outro compromisso' USING ERRCODE = '23514';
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
          (c."operacaoId" = f."operacaoId" AND c.status <> 'CANCELADO')
          OR EXISTS (
            SELECT 1 FROM public."Liquidacao" l
            JOIN public."TransacaoFinanceira" t ON t.id = l."transacaoId"
            WHERE l."compromissoId" = c.id AND (c."operacaoId" = f."operacaoId" OR l."itemFolhaId" = NEW.id)
              AND l."revogadoEm" IS NULL AND t.status = 'CONFIRMADA'
          )
        )
      ) THEN
        RAISE EXCEPTION 'A retirada exige estornar as baixas ativas e cancelar compromissos próprios' USING ERRCODE = '23514';
      END IF;
      RETURN NULL;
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
        AND (o.id = f."operacaoId" OR (c."parceiroId" IS NOT NULL AND c."parceiroId" = pessoa."parceiroId"))
    ) THEN RAISE EXCEPTION 'O vínculo e a obrigação devem pertencer ao sítio da folha' USING ERRCODE = '23514'; END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.conferir_alocacoes_folha() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  id_debito text;
  id_transacao text;
BEGIN
  IF TG_TABLE_NAME = 'PagamentoFolhaSalarial' THEN
    PERFORM public.conferir_pagamento_folha(NEW."operacaoId");
    RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'DebitoFolhaSalarial' THEN
    id_debito := NEW.id;
    id_transacao := NEW."transacaoId";
  ELSE
    id_debito := NEW."debitoFolhaId";
    id_transacao := NEW."transacaoId";
  END IF;

  -- Débitos reaproveitados concorrem pelo valor ainda disponível da mesma transação.
  PERFORM 1 FROM public."TransacaoFinanceira" WHERE id = id_transacao FOR NO KEY UPDATE;
  IF EXISTS (SELECT 1 FROM public."DebitoFolhaSalarial" WHERE "transacaoId" = id_transacao) AND EXISTS (
    SELECT 1 FROM public."TransacaoFinanceira" t WHERE t.id = id_transacao AND t."valorTotal" < (
      SELECT SUM(l.valor) FROM public."Liquidacao" l WHERE l."transacaoId" = t.id AND l."revogadoEm" IS NULL
    )
  ) THEN RAISE EXCEPTION 'As alocações excedem o valor do débito' USING ERRCODE = '23514'; END IF;

  IF TG_TABLE_NAME = 'Liquidacao' THEN
    PERFORM 1 FROM public."CompromissoFinanceiro" c
    JOIN public."ItemFolhaSalarial" i ON i."compromissoId" = c.id
    WHERE c.id = NEW."compromissoId" FOR NO KEY UPDATE OF c;
    IF FOUND AND EXISTS (
      SELECT 1 FROM public."CompromissoFinanceiro" c
      WHERE c.id = NEW."compromissoId" AND c."valorOriginal" < (
        SELECT SUM(l.valor) FROM public."Liquidacao" l
        JOIN public."TransacaoFinanceira" t ON t.id = l."transacaoId" AND t.status::text = 'CONFIRMADA'
        WHERE l."compromissoId" = c.id AND l."revogadoEm" IS NULL
      )
    ) THEN RAISE EXCEPTION 'As liquidações excedem a obrigação da folha' USING ERRCODE = '23514'; END IF;
  END IF;

  IF id_debito IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public."DebitoFolhaSalarial" d
    JOIN public."PagamentoFolhaSalarial" p ON p."operacaoId" = d."pagamentoId"
    JOIN public."FolhaSalarial" f ON f.id = p."folhaId"
    JOIN public."TransacaoFinanceira" t ON t.id = d."transacaoId"
    WHERE d.id = id_debito AND t.id = id_transacao AND t."propriedadeId" = f."propriedadeId"
    AND t.tipo::text = 'PAGAMENTO'
    AND (d.conciliado OR (t."operacaoId" = p."operacaoId" AND t."valorTotal" = d.valor))
    AND d.valor = (SELECT SUM(l.valor) FROM public."Liquidacao" l WHERE l."debitoFolhaId" = d.id)
    AND NOT EXISTS (
      SELECT 1 FROM public."Liquidacao" l
      LEFT JOIN public."ItemFolhaSalarial" i ON i.id = l."itemFolhaId" AND i."folhaId" = f.id
        AND COALESCE(i."compromissoId", i."compromissoRetiradoId") = l."compromissoId"
      WHERE l."debitoFolhaId" = d.id AND (i.id IS NULL OR l."transacaoId" <> t.id
        OR l.valor <= 0 OR (l."revogadoEm" IS NULL) <> (d."revogadoEm" IS NULL)
        OR (i."retiradoEm" IS NOT NULL AND t.status = 'CONFIRMADA' AND l."revogadoEm" IS NULL))
    )
  ) THEN RAISE EXCEPTION 'As liquidações devem fechar o débito e pertencer à folha do pagamento' USING ERRCODE = '23514'; END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION public.conferir_vigencia_vinculo_folha() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public."ItemFolhaSalarial" i JOIN public."FolhaSalarial" f ON f.id = i."folhaId"
    WHERE i."vinculoId" = NEW.id AND i."retiradoEm" IS NULL
      AND (f."propriedadeId" <> NEW."propriedadeId"
        OR NEW.admissao >= f.competencia + INTERVAL '1 month'
        OR NEW.saida < f.competencia)
  ) THEN
    RAISE EXCEPTION 'O vínculo precisa cobrir a competência de todos os seus itens ativos da folha' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "VinculoFuncionario_competencia_folha"
AFTER UPDATE ON public."VinculoFuncionario"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
WHEN (OLD.admissao IS DISTINCT FROM NEW.admissao OR OLD.saida IS DISTINCT FROM NEW.saida
  OR OLD."propriedadeId" IS DISTINCT FROM NEW."propriedadeId")
EXECUTE FUNCTION public.conferir_vigencia_vinculo_folha();

COMMIT;
