CREATE TYPE "public"."UnidadeRemuneracao" AS ENUM ('MES', 'DIARIA');

CREATE TABLE "public"."Funcionario" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "nomeNormalizado" TEXT NOT NULL,
    "parceiroId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Funcionario_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Funcionario_nome_preenchido" CHECK (length(btrim("nome")) > 0 AND length("nomeNormalizado") > 0),
    CONSTRAINT "Funcionario_parceiroId_fkey" FOREIGN KEY ("parceiroId") REFERENCES "public"."Parceiro"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "public"."VinculoFuncionario" (
    "id" TEXT NOT NULL,
    "funcionarioId" TEXT NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "funcao" TEXT,
    "admissao" DATE NOT NULL,
    "saida" DATE,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VinculoFuncionario_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VinculoFuncionario_ordem_datas" CHECK ("saida" IS NULL OR "saida" >= "admissao"),
    CONSTRAINT "VinculoFuncionario_funcionarioId_fkey" FOREIGN KEY ("funcionarioId") REFERENCES "public"."Funcionario"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "VinculoFuncionario_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "public"."Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "VinculoFuncionario_sem_sobreposicao" EXCLUDE USING gist
        ("funcionarioId" WITH =, "propriedadeId" WITH =, daterange("admissao", "saida", '[]') WITH &&)
);

CREATE TABLE "public"."RemuneracaoFuncionario" (
    "id" TEXT NOT NULL,
    "vinculoId" TEXT NOT NULL,
    "inicio" DATE NOT NULL,
    "fim" DATE,
    "valor" DECIMAL(14,2) NOT NULL,
    "unidade" "public"."UnidadeRemuneracao" NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RemuneracaoFuncionario_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RemuneracaoFuncionario_valor_positivo" CHECK ("valor" > 0),
    CONSTRAINT "RemuneracaoFuncionario_ordem_datas" CHECK ("fim" IS NULL OR "fim" >= "inicio"),
    CONSTRAINT "RemuneracaoFuncionario_vinculoId_fkey" FOREIGN KEY ("vinculoId") REFERENCES "public"."VinculoFuncionario"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RemuneracaoFuncionario_sem_sobreposicao" EXCLUDE USING gist
        ("vinculoId" WITH =, daterange("inicio", "fim", '[]') WITH &&)
);

CREATE TABLE "public"."RegistroPessoas" (
    "id" TEXT NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "autorId" INTEGER NOT NULL,
    "acao" TEXT NOT NULL,
    "entidadeId" TEXT,
    "chave" TEXT,
    "hash" TEXT,
    "detalhes" JSONB,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RegistroPessoas_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RegistroPessoas_chave_hash" CHECK (("chave" IS NULL) = ("hash" IS NULL)),
    CONSTRAINT "RegistroPessoas_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "public"."Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RegistroPessoas_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "public"."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Funcionario_parceiroId_key" ON "public"."Funcionario"("parceiroId");
CREATE INDEX "Funcionario_nomeNormalizado_idx" ON "public"."Funcionario"("nomeNormalizado");
CREATE INDEX "VinculoFuncionario_funcionarioId_propriedadeId_admissao_idx" ON "public"."VinculoFuncionario"("funcionarioId", "propriedadeId", "admissao");
CREATE INDEX "VinculoFuncionario_propriedadeId_admissao_saida_idx" ON "public"."VinculoFuncionario"("propriedadeId", "admissao", "saida");
CREATE UNIQUE INDEX "RemuneracaoFuncionario_vinculoId_inicio_key" ON "public"."RemuneracaoFuncionario"("vinculoId", "inicio");
CREATE UNIQUE INDEX "RegistroPessoas_propriedadeId_autorId_chave_key" ON "public"."RegistroPessoas"("propriedadeId", "autorId", "chave");
CREATE INDEX "RegistroPessoas_entidadeId_criadoEm_idx" ON "public"."RegistroPessoas"("entidadeId", "criadoEm");
CREATE INDEX "RegistroPessoas_autorId_idx" ON "public"."RegistroPessoas"("autorId");
