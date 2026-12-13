WITH entrada AS (SELECT __LOTE__ dados),
solicitadas AS (
  SELECT linha->>'chave' chave, linha->>'acao' acao, linha->>'motivo' motivo,
    linha->>'hashLinha' hash_linha, (linha->>'usado')::boolean usado,
    CASE WHEN linha->'meta'->>'fonte' = 'IDEAGRI_DADOS777' THEN linha->'meta'->>'codigo'
      ELSE linha->'meta'->>'codigoDADOS777' END codigo_777,
    linha->'meta' meta, linha->'destino' dest,
    dados->>'autor' autor_esperado, (dados->>'usuarioId')::int usuario_esperado,
    md5('fazendinha:carga-catalogo-operacional-v1:' || (linha->>'chave'))::uuid::text audit_id,
    current_database() IS NOT DISTINCT FROM dados->'alvo'->>'database'
      AND current_setting('neon.project_id', true) IS NOT DISTINCT FROM dados->'alvo'->>'projectId'
      AND current_setting('neon.branch_id', true) IS NOT DISTINCT FROM dados->'alvo'->>'branchId'
      AND current_setting('neon.timeline_id', true) IS NOT DISTINCT FROM dados->'alvo'->>'timelineId' AS alvo_ok
  FROM entrada CROSS JOIN LATERAL jsonb_array_elements(dados->'linhas') AS lista(linha)
),
estado AS (
  SELECT s.*, cat.id AS referencia_id, cat.ativo AS referencia_ativa, cat.id IS NOT NULL
      AND md5((to_jsonb(cat)-'servico')::text) = s.dest->>'impressaoReferencia' AS referencia_confere,
    audit.id AS recibo_id, audit."estadoPosterior"->>'hashLinha' hash_recibo, audit."usuarioId" autor_id,
    audit."estadoPosterior"->>'autor' autor_recebido,
    vinc."destinoId" vinculo_id, vinc."hashOrigem" hash_vinculo,
    p.id produto_id, p.ativo, p.unidade, p.nome, p."produtoCatalogoId", p."categoriaId",
    p."codigoReferencia", p."usoGenetico", p."usoSanitario", p."usoNutricional", p."materialGeneticoId",
    EXISTS (SELECT 1 FROM public."Categoria" c WHERE c.id=p."categoriaId" AND c.ativo) categoria_atual_ativa,
    EXISTS (SELECT 1 FROM public."Produto" pr
      WHERE pr."codigoReferencia"=s.chave OR (s.acao='HISTORICO' AND pr.nome=s.meta->>'nomeOrigem')) origem_em_produto,
    coalesce((to_jsonb(p)->>'servico')::boolean, false) produto_servico,
    md5((to_jsonb(p)-'servico'-'produtoCatalogoId'-'nomeAlterado'-'updatedAt')::text) AS campos_preservados,
    candidato.id homonimo_id,
    (EXISTS (SELECT 1 FROM public."Categoria" c LEFT JOIN public."GrupoCategoria" g ON g.id=c."grupoId"
      WHERE c.ativo AND c.id=s.dest->>'categoriaId' AND c.nome=s.dest->>'categoriaNome'
        AND ((g.ativo AND g.id=s.dest->>'categoriaGrupoId')
          OR ((s.dest->>'categoriaProvisoria')::boolean AND c."grupoId" IS NULL
            AND NOT (c."usoSanitario" OR c."usoNutricional" OR c."usoGenetico"))))
    OR ((s.dest->>'categoriaProvisoria')::boolean AND NOT EXISTS (SELECT 1 FROM public."Categoria" c
      WHERE c.id=s.dest->>'categoriaId' OR c.nome=s.dest->>'categoriaNome'))) categoria_confere
  FROM solicitadas s
  LEFT JOIN public."ProdutoCatalogo" cat ON cat.fonte=s.meta->>'fonte' AND cat."codigoOrigem"=s.meta->>'codigo'
  LEFT JOIN public."AuditoriaFinanceira" audit ON audit.id=s.audit_id AND audit.entidade='Produto'
  LEFT JOIN pecuaria."VinculoImportacaoPecuaria" vinc ON vinc."bancoOrigem"='IDEAGRI:FAZENDA:777'
    AND vinc."tabelaOrigem"='PRODUTO' AND vinc."chaveOrigem"=s.codigo_777 AND vinc."entidadeDestino"='Produto'
  LEFT JOIN public."Produto" adotado ON adotado."produtoCatalogoId"=cat.id AND s.acao='ADOTAR'
  LEFT JOIN public."Produto" p ON p.id=coalesce(audit."entidadeId",s.dest->>'produtoId',vinc."destinoId",adotado.id)
  LEFT JOIN public."Produto" candidato ON candidato.nome=s.dest->>'nome'
)
SELECT chave, usado, acao, motivo, produto_id "produtoId", referencia_id "referenciaId", recibo_id "reciboId",
  autor_id "usuarioId", autor_recebido AS autor, nome, unidade::text, "categoriaId", produto_servico "servico",
  CASE
    WHEN NOT alvo_ok THEN 'DESTINO_DIVERGENTE'
    WHEN acao='PENDENTE' THEN 'PENDENTE'
    WHEN acao='HISTORICO' AND (vinculo_id IS NOT NULL OR origem_em_produto) THEN 'SENTINELA_COM_CADASTRO'
    WHEN acao='HISTORICO' THEN 'APENAS_REFERENCIA_HISTORICA'
    WHEN acao='GENETICA' AND produto_id IS NULL THEN 'PENDENTE_GENETICA'
    WHEN acao='GENETICA' AND ativo AND vinculo_id=produto_id THEN 'RESOLVIDO_PELA_GENETICA'
    WHEN acao='GENETICA' THEN 'DIVERGENCIA_GENETICA'
    WHEN dest->>'referenciaId' IS NOT NULL
      AND (referencia_id IS DISTINCT FROM (dest->>'referenciaId')::uuid OR NOT referencia_ativa OR NOT referencia_confere)
      THEN 'REFERENCIA_DIVERGENTE'
    WHEN acao IN ('ADOTAR','CADASTRAR','ASSOCIAR') AND recibo_id IS NULL AND categoria_confere IS DISTINCT FROM true THEN 'CATEGORIA_DIVERGENTE'
    WHEN acao IN ('ASSOCIAR','PRESERVAR') AND (produto_id IS DISTINCT FROM dest->>'produtoId'
      OR NOT ativo OR campos_preservados IS DISTINCT FROM dest->>'impressaoProduto'
      OR hash_vinculo IS DISTINCT FROM dest->>'vinculoOrigemHash' OR vinculo_id IS DISTINCT FROM produto_id)
      THEN 'HISTORICO_DIVERGENTE'
    WHEN recibo_id IS NOT NULL AND (hash_recibo IS DISTINCT FROM hash_linha OR NOT ativo OR produto_id IS NULL
      OR autor_recebido IS DISTINCT FROM autor_esperado OR autor_id IS DISTINCT FROM usuario_esperado
      OR unidade::text IS DISTINCT FROM dest->>'unidade'
      OR (acao='PRESERVAR' AND "produtoCatalogoId" IS DISTINCT FROM (dest->>'vinculoAnterior')::uuid)
      OR (dest->>'referenciaId' IS NOT NULL AND "produtoCatalogoId" IS DISTINCT FROM referencia_id)
      OR (codigo_777 IS NOT NULL AND vinculo_id IS DISTINCT FROM produto_id)
      OR (acao='CADASTRAR' AND (hash_vinculo IS DISTINCT FROM hash_linha OR "codigoReferencia" IS DISTINCT FROM chave
        OR produto_servico IS DISTINCT FROM (dest->>'servico')::boolean OR "usoGenetico" OR "usoSanitario" OR "usoNutricional"
        OR "materialGeneticoId" IS NOT NULL)))
      THEN 'RECIBO_DIVERGENTE'
    WHEN recibo_id IS NOT NULL AND acao IN ('ADOTAR','CADASTRAR') AND "categoriaId" IS DISTINCT FROM dest->>'categoriaId'
      THEN CASE WHEN (dest->>'categoriaProvisoria')::boolean AND categoria_atual_ativa
        THEN 'RECLASSIFICADO' ELSE 'CATEGORIA_ALTERADA' END
    WHEN recibo_id IS NOT NULL THEN 'CONFIRMADO'
    WHEN acao='CADASTRAR' AND (produto_id IS NOT NULL OR homonimo_id IS NOT NULL) THEN 'CADASTRO_A_CONCILIAR'
    WHEN acao='ADOTAR' AND produto_id IS NULL AND homonimo_id IS NOT NULL THEN 'CONFLITO_DE_NOME'
    ELSE 'APTO'
  END situacao
FROM estado ORDER BY chave;
