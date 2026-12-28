-- Leilões: caixa de arremates (docs/pecuaria/planos/leiloes-caixa-arremates.md).
-- Documentos enviados ou recebidos por e-mail e propostas "Para conferir"; sem efeito financeiro.

CREATE TYPE "pecuaria"."SituacaoPropostaArremate" AS ENUM ('PARA_CONFERIR', 'REGISTRADA', 'DESCARTADA', 'ILEGIVEL');

CREATE TYPE "pecuaria"."OrigemDocumentoArremate" AS ENUM ('UPLOAD', 'EMAIL');

CREATE TABLE "pecuaria"."ConfiguracaoLeiloes" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "documentosComprador" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "atualizadoPorId" INTEGER,

    CONSTRAINT "ConfiguracaoLeiloes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pecuaria"."PropostaArremate" (
    "id" TEXT NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "situacao" "pecuaria"."SituacaoPropostaArremate" NOT NULL DEFAULT 'PARA_CONFERIR',
    "chaveDedupe" TEXT,
    "campos" JSONB NOT NULL,
    "motivo" TEXT,
    "arremateId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criadoPorId" INTEGER,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "resolvidoEm" TIMESTAMP(3),
    "resolvidoPorId" INTEGER,

    CONSTRAINT "PropostaArremate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pecuaria"."DocumentoArremate" (
    "id" TEXT NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "origem" "pecuaria"."OrigemDocumentoArremate" NOT NULL,
    "nome" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "tamanhoBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "bucket" TEXT,
    "tipoDetectado" TEXT,
    "extracao" JSONB,
    "erroLeitura" TEXT,
    "propostaId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criadoPorId" INTEGER,

    CONSTRAINT "DocumentoArremate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PropostaArremate_arremateId_key" ON "pecuaria"."PropostaArremate"("arremateId");

CREATE INDEX "PropostaArremate_propriedadeId_situacao_idx" ON "pecuaria"."PropostaArremate"("propriedadeId", "situacao");

CREATE UNIQUE INDEX "DocumentoArremate_sha256_key" ON "pecuaria"."DocumentoArremate"("sha256");

CREATE UNIQUE INDEX "DocumentoArremate_storageKey_key" ON "pecuaria"."DocumentoArremate"("storageKey");

CREATE INDEX "DocumentoArremate_propostaId_idx" ON "pecuaria"."DocumentoArremate"("propostaId");

ALTER TABLE "pecuaria"."PropostaArremate" ADD CONSTRAINT "PropostaArremate_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES public."Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."PropostaArremate" ADD CONSTRAINT "PropostaArremate_arremateId_fkey" FOREIGN KEY ("arremateId") REFERENCES "pecuaria"."ArremateLeilao"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."DocumentoArremate" ADD CONSTRAINT "DocumentoArremate_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES public."Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pecuaria"."DocumentoArremate" ADD CONSTRAINT "DocumentoArremate_propostaId_fkey" FOREIGN KEY ("propostaId") REFERENCES "pecuaria"."PropostaArremate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Uma proposta aberta por arremate (leiloeira + data + lote) em cada sítio: documentos do mesmo arremate se juntam nela.
CREATE UNIQUE INDEX "PropostaArremate_dedupe_aberta" ON pecuaria."PropostaArremate"("propriedadeId", "chaveDedupe") WHERE "situacao" = 'PARA_CONFERIR' AND "chaveDedupe" IS NOT NULL;
-- Proposta registrada sempre aponta o arremate; descartada sempre tem motivo.
ALTER TABLE pecuaria."PropostaArremate" ADD CONSTRAINT "PropostaArremate_registrada_com_arremate" CHECK ("situacao" <> 'REGISTRADA' OR "arremateId" IS NOT NULL);
ALTER TABLE pecuaria."PropostaArremate" ADD CONSTRAINT "PropostaArremate_descartada_com_motivo" CHECK ("situacao" <> 'DESCARTADA' OR length(btrim(coalesce("motivo", ''))) >= 3);
-- Configuração é linha única.
ALTER TABLE pecuaria."ConfiguracaoLeiloes" ADD CONSTRAINT "ConfiguracaoLeiloes_unica" CHECK ("id" = 1);
ALTER TABLE pecuaria."DocumentoArremate" ADD CONSTRAINT "DocumentoArremate_tamanho" CHECK ("tamanhoBytes" > 0);
