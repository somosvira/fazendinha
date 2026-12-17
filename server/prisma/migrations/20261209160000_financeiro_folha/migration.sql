ALTER TYPE public."TipoOperacaoFinanceira" ADD VALUE 'FOLHA_SALARIAL';
ALTER TYPE public."TipoOperacaoFinanceira" ADD VALUE 'PAGAMENTO_FOLHA_SALARIAL';

CREATE TABLE public."FolhaSalarial" (
  id text PRIMARY KEY,
  "propriedadeId" integer NOT NULL REFERENCES public."Propriedade"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  competencia date NOT NULL CHECK (EXTRACT(DAY FROM competencia) = 1),
  "operacaoId" text NOT NULL UNIQUE REFERENCES public."Operacao"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("propriedadeId", competencia)
);

CREATE TABLE public."ItemFolhaSalarial" (
  id text PRIMARY KEY,
  "folhaId" text NOT NULL REFERENCES public."FolhaSalarial"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "vinculoId" text NOT NULL REFERENCES public."VinculoFuncionario"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "compromissoId" text NOT NULL UNIQUE REFERENCES public."CompromissoFinanceiro"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  nome text NOT NULL,
  funcao text,
  UNIQUE ("folhaId", "vinculoId")
);
CREATE INDEX "ItemFolhaSalarial_vinculoId_folhaId_idx" ON public."ItemFolhaSalarial" ("vinculoId", "folhaId");

CREATE TABLE public."PagamentoFolhaSalarial" (
  "operacaoId" text PRIMARY KEY REFERENCES public."Operacao"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "folhaId" text NOT NULL REFERENCES public."FolhaSalarial"(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "PagamentoFolhaSalarial_folhaId_idx" ON public."PagamentoFolhaSalarial" ("folhaId");

CREATE TABLE public."DebitoFolhaSalarial" (
  id text PRIMARY KEY,
  "pagamentoId" text NOT NULL REFERENCES public."PagamentoFolhaSalarial"("operacaoId") ON DELETE RESTRICT ON UPDATE CASCADE,
  "transacaoId" text NOT NULL REFERENCES public."TransacaoFinanceira"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  valor numeric(14, 2) NOT NULL CHECK (valor > 0),
  conciliado boolean NOT NULL,
  "revogadoEm" timestamp(3),
  UNIQUE ("pagamentoId", "transacaoId"),
  CHECK (conciliado OR "revogadoEm" IS NULL)
);
CREATE INDEX "DebitoFolhaSalarial_transacaoId_idx" ON public."DebitoFolhaSalarial" ("transacaoId");

ALTER TABLE public."Liquidacao"
  ADD COLUMN "revogadoEm" timestamp(3),
  ADD COLUMN "debitoFolhaId" text REFERENCES public."DebitoFolhaSalarial"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Liquidacao_folha_revogacao_check" CHECK ("revogadoEm" IS NULL OR "debitoFolhaId" IS NOT NULL);
DROP INDEX public."Liquidacao_compromissoId_transacaoId_key";
CREATE UNIQUE INDEX "Liquidacao_compromissoId_transacaoId_legacy_key"
  ON public."Liquidacao" ("compromissoId", "transacaoId") WHERE "debitoFolhaId" IS NULL;
CREATE UNIQUE INDEX "Liquidacao_compromissoId_debitoFolhaId_key" ON public."Liquidacao" ("compromissoId", "debitoFolhaId");
CREATE INDEX "Liquidacao_compromissoId_transacaoId_idx" ON public."Liquidacao" ("compromissoId", "transacaoId");
CREATE INDEX "Liquidacao_debitoFolhaId_idx" ON public."Liquidacao" ("debitoFolhaId");

CREATE FUNCTION public.conferir_origem_folha() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'FolhaSalarial' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public."Operacao" o
      WHERE o.id = NEW."operacaoId" AND o."propriedadeId" = NEW."propriedadeId"
        AND o.tipo::text = 'FOLHA_SALARIAL' AND o.data = NEW.competencia
    ) THEN RAISE EXCEPTION 'A folha exige uma operação de origem da sua competência e sítio' USING ERRCODE = '23514'; END IF;
  ELSE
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

CREATE CONSTRAINT TRIGGER "FolhaSalarial_origem" AFTER INSERT OR UPDATE ON public."FolhaSalarial"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conferir_origem_folha();
CREATE CONSTRAINT TRIGGER "ItemFolhaSalarial_origem" AFTER INSERT OR UPDATE ON public."ItemFolhaSalarial"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conferir_origem_folha();

CREATE FUNCTION public.conferir_pagamento_folha(id_pagamento text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."PagamentoFolhaSalarial" p
    JOIN public."FolhaSalarial" f ON f.id = p."folhaId"
    JOIN public."Operacao" o ON o.id = p."operacaoId"
    WHERE p."operacaoId" = id_pagamento AND o."propriedadeId" = f."propriedadeId"
      AND o.tipo::text = 'PAGAMENTO_FOLHA_SALARIAL'
      AND o."valorTotal" > 0 AND o."valorTotal" = (
        SELECT SUM(d.valor) FROM public."DebitoFolhaSalarial" d WHERE d."pagamentoId" = id_pagamento
      )
  ) THEN RAISE EXCEPTION 'Os débitos devem fechar a operação de pagamento da folha' USING ERRCODE = '23514'; END IF;
END;
$$;

CREATE FUNCTION public.conferir_alocacoes_folha() RETURNS trigger LANGUAGE plpgsql AS $$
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
      LEFT JOIN public."ItemFolhaSalarial" i ON i."compromissoId" = l."compromissoId" AND i."folhaId" = f.id
      WHERE l."debitoFolhaId" = d.id AND (i.id IS NULL OR l."transacaoId" <> t.id
        OR l.valor <= 0 OR (l."revogadoEm" IS NULL) <> (d."revogadoEm" IS NULL))
    )
  ) THEN RAISE EXCEPTION 'As liquidações devem fechar o débito e pertencer à folha do pagamento' USING ERRCODE = '23514'; END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "PagamentoFolhaSalarial_valor" AFTER INSERT OR UPDATE ON public."PagamentoFolhaSalarial"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conferir_alocacoes_folha();
CREATE CONSTRAINT TRIGGER "DebitoFolhaSalarial_alocacoes" AFTER INSERT OR UPDATE ON public."DebitoFolhaSalarial"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conferir_alocacoes_folha();
CREATE CONSTRAINT TRIGGER "Liquidacao_folha_alocacoes" AFTER INSERT OR UPDATE ON public."Liquidacao"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conferir_alocacoes_folha();

INSERT INTO public."Categoria" (id, nome)
VALUES ('7357b7af-930b-4e56-b49e-fff39987849d', 'Salários')
ON CONFLICT (nome) DO NOTHING;

ALTER TABLE public."RelatorioFinanceiro" ADD COLUMN "contemDadosSalariais" boolean NOT NULL DEFAULT false;
