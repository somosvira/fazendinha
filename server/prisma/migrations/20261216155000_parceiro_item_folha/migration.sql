BEGIN;

ALTER TABLE public."ItemFolhaSalarial"
  ADD COLUMN "parceiroId" text REFERENCES public."Parceiro"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "ItemFolhaSalarial_parceiroId_idx" ON public."ItemFolhaSalarial" ("parceiroId");

-- A referência de um compromisso anterior já era o retrato financeiro da pessoa.
ALTER TABLE public."ItemFolhaSalarial" DISABLE TRIGGER "ItemFolhaSalarial_origem";
UPDATE public."ItemFolhaSalarial" i
SET "parceiroId" = CASE WHEN c."folhaAgrupadaId" IS NULL THEN c."parceiroId" ELSE pessoa."parceiroId" END
FROM public."CompromissoFinanceiro" c, public."VinculoFuncionario" v
JOIN public."Funcionario" pessoa ON pessoa.id = v."funcionarioId"
WHERE i."vinculoId" = v.id AND c.id = COALESCE(i."compromissoId", i."compromissoRetiradoId");
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE public."ItemFolhaSalarial" ENABLE TRIGGER "ItemFolhaSalarial_origem";

COMMIT;
