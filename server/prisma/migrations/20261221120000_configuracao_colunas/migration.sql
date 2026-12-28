-- CreateTable
CREATE TABLE public."ConfiguracaoColunasTabela" (
    "tabela" TEXT NOT NULL,
    "colunas" TEXT[],
    "alteradoPorId" INTEGER,
    "alteradoPorNome" TEXT NOT NULL,
    "alteradoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConfiguracaoColunasTabela_pkey" PRIMARY KEY ("tabela")
);
