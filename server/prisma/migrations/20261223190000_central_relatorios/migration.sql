-- CreateTable
CREATE TABLE "ModeloRelatorioCentral" (
    "id" TEXT NOT NULL,
    "autorId" INTEGER NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "compartilhado" BOOLEAN NOT NULL DEFAULT false,
    "versao" INTEGER NOT NULL DEFAULT 1,
    "definicao" JSONB NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModeloRelatorioCentral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmissaoRelatorioCentral" (
    "id" TEXT NOT NULL,
    "autorId" INTEGER NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "solicitacao" TEXT NOT NULL,
    "definicao" JSONB NOT NULL,
    "acesso" JSONB NOT NULL,
    "resultado" JSONB NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmissaoRelatorioCentral_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ModeloRelatorioCentral_propriedadeId_autorId_idx" ON "ModeloRelatorioCentral"("propriedadeId", "autorId");

-- CreateIndex
CREATE INDEX "ModeloRelatorioCentral_propriedadeId_compartilhado_idx" ON "ModeloRelatorioCentral"("propriedadeId", "compartilhado");

-- CreateIndex
CREATE INDEX "EmissaoRelatorioCentral_propriedadeId_autorId_criadoEm_idx" ON "EmissaoRelatorioCentral"("propriedadeId", "autorId", "criadoEm");

-- CreateIndex
CREATE UNIQUE INDEX "EmissaoRelatorioCentral_autorId_propriedadeId_solicitacao_key" ON "EmissaoRelatorioCentral"("autorId", "propriedadeId", "solicitacao");

-- AddForeignKey
ALTER TABLE "ModeloRelatorioCentral" ADD CONSTRAINT "ModeloRelatorioCentral_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModeloRelatorioCentral" ADD CONSTRAINT "ModeloRelatorioCentral_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmissaoRelatorioCentral" ADD CONSTRAINT "EmissaoRelatorioCentral_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmissaoRelatorioCentral" ADD CONSTRAINT "EmissaoRelatorioCentral_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

