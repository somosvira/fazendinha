-- Caixa de notificações do app (sininho do topo): os avisos que o vigia montou
-- para cada pessoa, com a data em que ela leu. Ver docs/app-celular.md.

-- CreateTable
CREATE TABLE "NotificacaoUsuario" (
    "id" TEXT NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "titulo" TEXT NOT NULL,
    "corpo" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lidaEm" TIMESTAMP(3),

    CONSTRAINT "NotificacaoUsuario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NotificacaoUsuario_usuarioId_createdAt_idx" ON "NotificacaoUsuario"("usuarioId", "createdAt");

-- AddForeignKey
ALTER TABLE "NotificacaoUsuario" ADD CONSTRAINT "NotificacaoUsuario_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

