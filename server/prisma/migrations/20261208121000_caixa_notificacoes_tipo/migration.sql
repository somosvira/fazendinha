-- Tipo do aviso na caixa do sininho: a leitura filtra pelas permissões atuais
-- da pessoa. Linhas antigas ficam como "financeiro", o tipo mais restrito.

-- AlterTable
ALTER TABLE "NotificacaoUsuario" ADD COLUMN     "tipo" TEXT NOT NULL DEFAULT 'financeiro';

