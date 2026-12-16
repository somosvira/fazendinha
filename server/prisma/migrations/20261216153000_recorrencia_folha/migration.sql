CREATE TABLE public."ConfiguracaoRecorrenciaFolha" (
    "propriedadeId" INTEGER PRIMARY KEY REFERENCES public."Propriedade"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    "habilitada" BOOLEAN NOT NULL,
    "diaVencimento" INTEGER NOT NULL CHECK ("diaVencimento" BETWEEN 1 AND 31),
    "antecedenciaDias" INTEGER NOT NULL CHECK ("antecedenciaDias" BETWEEN 0 AND 30),
    "competenciaInicio" DATE,
    "proximaCompetencia" DATE,
    "proximaExecucao" DATE,
    CONSTRAINT "ConfiguracaoRecorrenciaFolha_cron_ck" CHECK (
        ("habilitada" AND "competenciaInicio" IS NOT NULL AND "proximaCompetencia" IS NOT NULL AND "proximaExecucao" IS NOT NULL
            AND EXTRACT(DAY FROM "competenciaInicio") = 1 AND EXTRACT(DAY FROM "proximaCompetencia") = 1
            AND "proximaCompetencia" >= "competenciaInicio" AND "proximaExecucao" >= "proximaCompetencia")
        OR (NOT "habilitada" AND "competenciaInicio" IS NULL AND "proximaCompetencia" IS NULL AND "proximaExecucao" IS NULL)
    )
);

CREATE INDEX "ConfiguracaoRecorrenciaFolha_proximaExecucao_idx"
    ON public."ConfiguracaoRecorrenciaFolha"("proximaExecucao");

CREATE TABLE public."RecorrenciaFolhaVinculo" (
    "vinculoId" TEXT NOT NULL REFERENCES public."VinculoFuncionario"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    "vigencia" DATE NOT NULL,
    "habilitada" BOOLEAN NOT NULL,
    "valorLiquido" DECIMAL(14,2),
    CONSTRAINT "RecorrenciaFolhaVinculo_pkey" PRIMARY KEY ("vinculoId", "vigencia"),
    CONSTRAINT "RecorrenciaFolhaVinculo_valor_ck" CHECK (
        "valorLiquido" IS NULL OR ("habilitada" AND "valorLiquido" > 0)
    )
);

CREATE TYPE public."MotivoPendenciaRecorrenciaFolha" AS ENUM (
    'VALOR_NAO_CONFIRMADO', 'VIGENCIA_PARCIAL', 'VINCULO_ENCERRADO', 'PERIODO_FECHADO', 'OBRIGACAO_EXISTENTE'
);

CREATE TABLE public."PendenciaRecorrenciaFolha" (
    "vinculoId" TEXT NOT NULL REFERENCES public."VinculoFuncionario"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    "competencia" DATE NOT NULL CHECK (EXTRACT(DAY FROM "competencia") = 1),
    "vencimento" DATE NOT NULL CHECK ("vencimento" > "competencia"),
    "motivo" public."MotivoPendenciaRecorrenciaFolha" NOT NULL,
    CONSTRAINT "PendenciaRecorrenciaFolha_pkey" PRIMARY KEY ("vinculoId", "competencia")
);

CREATE INDEX "PendenciaRecorrenciaFolha_competencia_idx" ON public."PendenciaRecorrenciaFolha"("competencia");
