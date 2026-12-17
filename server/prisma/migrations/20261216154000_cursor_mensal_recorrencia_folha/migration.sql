ALTER TABLE public."ConfiguracaoRecorrenciaFolha"
    DROP CONSTRAINT "ConfiguracaoRecorrenciaFolha_cron_ck",
    DROP COLUMN "proximaExecucao",
    ADD CONSTRAINT "ConfiguracaoRecorrenciaFolha_cron_ck" CHECK (
        ("habilitada" AND "competenciaInicio" IS NOT NULL AND "proximaCompetencia" IS NOT NULL
            AND EXTRACT(DAY FROM "competenciaInicio") = 1 AND EXTRACT(DAY FROM "proximaCompetencia") = 1
            AND "proximaCompetencia" >= "competenciaInicio")
        OR (NOT "habilitada" AND "competenciaInicio" IS NULL AND "proximaCompetencia" IS NULL)
    );

CREATE INDEX "ConfiguracaoRecorrenciaFolha_proximaCompetencia_idx"
    ON public."ConfiguracaoRecorrenciaFolha"("proximaCompetencia");
