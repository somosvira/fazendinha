CREATE TABLE "pecuaria"."AfericaoReferenciaLeite" (
    "id" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "lactacaoId" TEXT,
    "dataOperacional" DATE NOT NULL,
    "litros" DECIMAL(14,3) NOT NULL,
    "contexto" JSONB NOT NULL,
    "versao" INTEGER NOT NULL DEFAULT 1,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criadaPorId" INTEGER,
    "anuladaEm" TIMESTAMP(3),
    "motivoAnulacao" TEXT,
    CONSTRAINT "AfericaoReferenciaLeite_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AfericaoReferenciaLeite_ativa_lactacao_check" CHECK ("anuladaEm" IS NOT NULL OR "lactacaoId" IS NOT NULL),
    CONSTRAINT "AfericaoReferenciaLeite_anulacao_check" CHECK (("anuladaEm" IS NULL) = ("motivoAnulacao" IS NULL)),
    CONSTRAINT "AfericaoReferenciaLeite_litros_check" CHECK ("litros" BETWEEN 0 AND 9999999.999),
    CONSTRAINT "AfericaoReferenciaLeite_versao_check" CHECK ("versao" > 0),
    CONSTRAINT "AfericaoReferenciaLeite_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "pecuaria"."Animal"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AfericaoReferenciaLeite_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "public"."Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AfericaoReferenciaLeite_lactacaoId_fkey" FOREIGN KEY ("lactacaoId") REFERENCES "pecuaria"."LactacaoAnimal"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AfericaoReferenciaLeite_criadaPorId_fkey" FOREIGN KEY ("criadaPorId") REFERENCES "public"."Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "AfericaoReferenciaLeite_historico_idx"
ON "pecuaria"."AfericaoReferenciaLeite"("animalId", "propriedadeId", "dataOperacional", "id");

CREATE INDEX "AfericaoReferenciaLeite_lactacao_idx"
ON "pecuaria"."AfericaoReferenciaLeite"("lactacaoId", "dataOperacional");
