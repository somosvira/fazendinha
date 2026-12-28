-- Configuração inicial (#412)
ALTER TABLE "public"."Usuario" ADD COLUMN "configuracaoInicialDispensadaEm" TIMESTAMP(3);

CREATE TABLE "public"."ConferenciaConfiguracaoInicial" (
    "id" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "escopo" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "usuarioId" INTEGER,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConferenciaConfiguracaoInicial_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ConferenciaConfiguracaoInicial_item_escopo_key" ON "public"."ConferenciaConfiguracaoInicial"("item", "escopo");
