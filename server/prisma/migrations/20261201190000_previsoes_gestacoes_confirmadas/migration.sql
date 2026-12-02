BEGIN;

-- Completa apenas gestações abertas que têm o exame de confirmação e a tentativa comprovados.
WITH bases AS (
  SELECT g.id, t.id AS tentativa, t.data AS base,
    CASE WHEN t.tipo = 'IA' THEN 283 ELSE COALESCE(c."duracaoGestacaoDias", 283) END AS duracao,
    CASE WHEN t.tipo = 'TE' THEN COALESCE(t."idadeEmbriaoDias", c."idadeEmbriaoReferenciaDias", 7) END AS idade,
    CASE WHEN t.tipo = 'TE' THEN
      CASE WHEN t."idadeEmbriaoDias" IS NULL THEN 'SITIO' ELSE 'DOCUMENTADA' END
    END::pecuaria."FonteIdadeEmbriaoPrevisao" AS fonte
  FROM pecuaria."GestacaoAnimal" g
  JOIN pecuaria."TentativaReprodutiva" t ON t.id = g."tentativaId" AND t."animalId" = g."animalId"
    AND t."propriedadeId" = g."propriedadeId" AND t.status = 'VALIDO'
    AND t.tipo IN ('IA', 'TE') AND t.data <= g."confirmadaEm"
  LEFT JOIN pecuaria."ConfiguracaoPrevisaoParto" c ON c."propriedadeId" = g."propriedadeId"
  WHERE g.status = 'VALIDO' AND g."encerradaEm" IS NULL
    AND g."previsaoParto" IS NULL AND g."previsaoPartoOrigem" IS NULL
    AND NOT EXISTS (SELECT 1 FROM pecuaria."HistoricoPrevisaoParto" h WHERE h."gestacaoId" = g.id)
    AND EXISTS (
      SELECT 1 FROM pecuaria."InterpretacaoReprodutiva" i
      JOIN pecuaria."ExameAnimal" e ON e.id = i."exameId"
      WHERE i."gestacaoId" = g.id AND i."gestacaoCriada" AND e.status = 'VALIDO'
        AND e."animalId" = g."animalId" AND e.data = g."confirmadaEm"
        AND (i."tentativaId" IS NULL OR i."tentativaId" = t.id)
    )
)
UPDATE pecuaria."GestacaoAnimal" g
SET "previsaoParto" = b.base + (b.duracao - COALESCE(b.idade, 0)),
    "previsaoPartoOrigem" = 'CALCULADA', "previsaoPartoTentativaId" = b.tentativa,
    "previsaoPartoDataBase" = b.base, "previsaoPartoDuracaoDias" = b.duracao,
    "previsaoPartoIdadeEmbriaoDias" = b.idade, "previsaoPartoFonteIdadeEmbriao" = b.fonte
FROM bases b
WHERE g.id = b.id AND (b.idade IS NULL OR b.idade < b.duracao);

COMMIT;
