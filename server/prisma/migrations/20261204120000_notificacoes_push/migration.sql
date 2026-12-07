-- Notificações no celular (Web Push do app instalado): inscrições por aparelho,
-- preferências por usuário, fatos já avisados e estado do mínimo de estoque.
-- Ver docs/app-celular.md.

-- CreateTable
CREATE TABLE "InscricaoPush" (
    "id" TEXT NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "userAgent" TEXT,
    "falhas" INTEGER NOT NULL DEFAULT 0,
    "ultimoEnvio" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InscricaoPush_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreferenciaNotificacao" (
    "usuarioId" INTEGER NOT NULL,
    "desligadas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PreferenciaNotificacao_pkey" PRIMARY KEY ("usuarioId")
);

-- CreateTable
CREATE TABLE "AvisoNotificacao" (
    "chave" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AvisoNotificacao_pkey" PRIMARY KEY ("chave")
);

-- CreateTable
CREATE TABLE "EstadoMinimoEstoque" (
    "produtoId" TEXT NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "abaixo" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EstadoMinimoEstoque_pkey" PRIMARY KEY ("produtoId","propriedadeId")
);

-- CreateIndex
CREATE UNIQUE INDEX "InscricaoPush_endpoint_key" ON "InscricaoPush"("endpoint");

-- CreateIndex
CREATE INDEX "InscricaoPush_usuarioId_idx" ON "InscricaoPush"("usuarioId");

-- CreateIndex
CREATE INDEX "AvisoNotificacao_createdAt_idx" ON "AvisoNotificacao"("createdAt");

-- CreateIndex
CREATE INDEX "AuditoriaFinanceira_createdAt_idx" ON "AuditoriaFinanceira"("createdAt");

-- CreateIndex
CREATE INDEX "MovimentoEstoque_createdAt_idx" ON "MovimentoEstoque"("createdAt");

-- AddForeignKey
ALTER TABLE "InscricaoPush" ADD CONSTRAINT "InscricaoPush_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreferenciaNotificacao" ADD CONSTRAINT "PreferenciaNotificacao_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EstadoMinimoEstoque" ADD CONSTRAINT "EstadoMinimoEstoque_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

