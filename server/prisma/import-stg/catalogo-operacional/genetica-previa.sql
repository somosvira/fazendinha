WITH parametros AS (
  SELECT __MANIFESTO__ AS dados
), destino AS (
  SELECT dados,
         __GUARDA_DESTINO__ AS destino_ok,
         EXISTS (
           SELECT 1 FROM public."Categoria" c
           WHERE c.id = dados #>> '{destino,categoriaId}'
             AND c.nome = dados #>> '{destino,categoriaNome}' AND c.ativo
         ) AS categoria_ok,
         ((dados->>'usuarioId') IS NULL OR EXISTS (
           SELECT 1 FROM public."Usuario" u
           WHERE u.id = (dados->>'usuarioId')::int AND u.status = 'ATIVO'
         )) AS autor_ok
  FROM parametros
), entrada AS (
  SELECT d.destino_ok, d.categoria_ok, d.autor_ok,
         d.dados->>'fonte' AS fonte, d.dados->>'autor' AS autor,
         (d.dados->>'versao')::int AS versao,
         (d.dados->>'usuarioId')::int AS usuario_id,
         d.dados->>'hashOrigem' AS hash_origem,
         d.dados->>'hashPrevia' AS hash_previa,
         d.dados #>> '{destino,categoriaId}' AS categoria_id,
         j.linha, j.linha->>'codigo' AS codigo, j.linha->>'decisao' AS decisao,
         j.linha->>'assinatura' AS assinatura,
         coalesce(j.linha #>> '{genitor,cdanimal}',
           CASE WHEN j.linha->>'decisao' = 'HISTORICO' THEN j.linha #>> '{evidencias,cdanimal}' END
         )::int AS cdanimal,
         j.linha #>> '{genitor,id}' AS genitor_aprovado_id,
         j.linha->>'materialId' AS material_aprovado_id,
         j.linha->>'nome' AS nome_produto,
         public.normalizar_nome_produto_v1(coalesce(
           j.linha->>'nome',
           CASE WHEN j.linha->>'decisao' = 'HISTORICO' THEN j.linha #>> '{evidencias,nomeOrigem}' END
         )) AS nome_produto_normalizado,
         d.dados->>'fonte' || '/' || (j.linha->>'codigo') AS chave,
         ARRAY(
           SELECT regexp_replace(public.normalizar_nome_produto_v1(i), '[^[:alnum:]]', '', 'g')
           FROM jsonb_array_elements_text(j.linha #> '{genitor,identificadores}') AS i
         ) AS identificadores
  FROM destino d CROSS JOIN LATERAL jsonb_array_elements(d.dados->'linhas') AS j(linha)
), cruzamentos AS (
  SELECT e.*,
         g.id AS genitor_id, g.nome AS genitor_nome, g.codigo AS genitor_codigo,
         g.ativo AS genitor_ativo, g.sexo AS genitor_sexo,
         m.id AS material_id, m.nome AS material_nome, m.ativo AS material_ativo,
         m."touroExternoId" AS material_genitor_id, m."touroId" AS material_touro_id,
         m.tipo AS material_tipo, m."tipoSemen" AS material_tipo_semen,
         m."produtoId" AS material_produto_legado_id,
         p.id AS produto_id, p.nome AS produto_nome, p.ativo AS produto_ativo,
         p.unidade AS produto_unidade, p."categoriaId" AS produto_categoria_id,
         p."materialGeneticoId" AS produto_material_id, p."usoGenetico" AS produto_genetico,
         p."usoSanitario" AS produto_sanitario, p."usoNutricional" AS produto_nutricional,
         p."produtoCatalogoId" AS produto_catalogo_id,
         auditoria.recibo, auditoria.quantidade AS quantidade_recibos,
         vg."destinoId" AS vinculo_genitor_id, vg."entidadeDestino" AS vinculo_genitor_entidade,
         vg."hashOrigem" AS vinculo_genitor_hash,
         vp."destinoId" AS vinculo_produto_id, vp."entidadeDestino" AS vinculo_produto_entidade,
         vp."hashOrigem" AS vinculo_produto_hash,
         vm."destinoId" AS vinculo_material_id, vm."entidadeDestino" AS vinculo_material_entidade,
         vm."hashOrigem" AS vinculo_material_hash,
         historico.ia AS ia_historicas, historico.vinculadas AS ia_historicas_operacionais,
         historico.tentativas_ids, pedigree.pedigree_ids,
         cp.ids AS ids_produtos,
         cp.conflitos AS conflitos_produtos,
         cr.fracoes AS racas_propostas, cr.validas AS racas_validas,
         cg.fracoes AS racas_atuais,
         ARRAY(
           SELECT candidato.id FROM pecuaria."GenitorExterno" candidato
           WHERE candidato.sexo = 'M' AND candidato.id IS DISTINCT FROM g.id
             AND (
               regexp_replace(public.normalizar_nome_produto_v1(candidato.nome), '[^[:alnum:]]', '', 'g') = ANY(e.identificadores)
               OR regexp_replace(public.normalizar_nome_produto_v1(candidato.codigo), '[^[:alnum:]]', '', 'g') = ANY(e.identificadores)
             )
           ORDER BY candidato.id
         ) AS candidatos_externos,
         ARRAY(
           SELECT animal.id FROM pecuaria."Animal" animal
           WHERE animal."ideagriId" = e.cdanimal OR (animal.sexo = 'M' AND (
             regexp_replace(public.normalizar_nome_produto_v1(animal.nome), '[^[:alnum:]]', '', 'g') = ANY (e.identificadores)
             OR regexp_replace(public.normalizar_nome_produto_v1(animal.brinco), '[^[:alnum:]]', '', 'g') = ANY (e.identificadores)
           ))
           ORDER BY animal.id
         ) AS candidatos_animais,
         ARRAY(
           SELECT candidato.id FROM pecuaria."MaterialGenetico" candidato
           WHERE candidato.id IS DISTINCT FROM m.id AND (
             public.normalizar_nome_produto_v1(candidato.nome) = e.nome_produto_normalizado
             OR (
               candidato."touroExternoId" = g.id AND candidato.tipo = 'SEMEN'
               AND candidato."tipoSemen"::text = e.linha->>'tipoSemen'
             )
             OR (e.decisao = 'HISTORICO' AND (candidato."touroExternoId" = g.id OR candidato."doadoraExternaId" = g.id))
           )
           ORDER BY candidato.id
         ) AS candidatos_materiais
  FROM entrada e
  LEFT JOIN pecuaria."GenitorExterno" g ON g."ideagriId" = e.cdanimal
  LEFT JOIN pecuaria."VinculoImportacaoPecuaria" vg ON vg."bancoOrigem" = 'IDEAGRI:FAZENDA:777'
    AND vg."tabelaOrigem" = 'ANIMAL' AND vg."chaveOrigem" = e.cdanimal::text
  LEFT JOIN pecuaria."VinculoImportacaoPecuaria" vp ON vp."bancoOrigem" = 'IDEAGRI:FAZENDA:777'
    AND vp."tabelaOrigem" = 'PRODUTO' AND vp."chaveOrigem" = e.codigo
  LEFT JOIN pecuaria."VinculoImportacaoPecuaria" vm ON vm."bancoOrigem" = 'IDEAGRI:FAZENDA:777'
    AND vm."tabelaOrigem" = 'PRODUTO:MATERIAL_GENETICO' AND vm."chaveOrigem" = e.codigo
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS ia, count(*) FILTER (
      WHERE t."touroExternoId" IS NOT NULL OR t."touroId" IS NOT NULL
        OR t."materialId" IS NOT NULL OR t."movimentoEstoqueId" IS NOT NULL
    )::int AS vinculadas, coalesce(jsonb_agg(t.id ORDER BY t.id), '[]'::jsonb) AS tentativas_ids
    FROM pecuaria."TentativaReprodutiva" t
    WHERE e.decisao = 'HISTORICO'
      AND t."geneticaSnapshot" #>> '{materialLegado,produto}' = e.codigo
      AND t."geneticaSnapshot" #>> '{referenciasLegadas,CDREPRODUTOR}' = e.cdanimal::text
  ) historico ON true
  LEFT JOIN LATERAL (
    SELECT coalesce(jsonb_agg(a.id ORDER BY a.id), '[]'::jsonb) AS pedigree_ids
    FROM pecuaria."Animal" a WHERE e.decisao = 'HISTORICO' AND a."paiExternoId" = g.id
  ) pedigree ON true
  LEFT JOIN LATERAL (
    SELECT count(*) AS quantidade, (array_agg(a.depois ORDER BY a.id))[1] AS recibo
    FROM pecuaria."AuditoriaPecuaria" a
    WHERE a.entidade = 'ImportacaoCatalogoGenetico' AND a."entidadeId" = e.chave AND a.acao = 'CONCILIADO'
  ) auditoria ON true
  LEFT JOIN LATERAL (
    SELECT ARRAY(
      SELECT produto.id FROM public."Produto" produto
      WHERE produto."codigoReferencia" = e.chave ORDER BY produto.id
    ) AS ids,
    ARRAY(
      SELECT produto.id FROM public."Produto" produto
      LEFT JOIN public."ProdutoCatalogo" ref ON ref.id = produto."produtoCatalogoId"
      WHERE produto."codigoReferencia" IS DISTINCT FROM e.chave
        AND (
          produto."codigoReferencia" = e.codigo
          OR public.normalizar_nome_produto_v1(produto.nome) = e.nome_produto_normalizado
          OR (ref.fonte = e.fonte AND ref."codigoOrigem" = e.codigo)
        )
      ORDER BY produto.id
    ) AS conflitos
  ) cp ON true
  LEFT JOIN public."Produto" p ON p.id = cp.ids[1]
  LEFT JOIN pecuaria."MaterialGenetico" m ON m.id = coalesce(e.material_aprovado_id, auditoria.recibo->>'materialId')
  LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(x.raca->>'id', (x.raca->>'fracao64')::int) AS fracoes,
           bool_and(coalesce(r.ativo AND r."ideagriId" = (x.raca->>'ideagriId')::int, false)) AS validas
    FROM jsonb_array_elements(e.linha #> '{genitor,racas}') x(raca)
    LEFT JOIN pecuaria."Raca" r ON r.id = x.raca->>'id'
  ) cr ON true
  LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(c."racaId", c.fracao64) AS fracoes
    FROM pecuaria."ComposicaoGenitorExterno" c WHERE c."genitorId" = g.id
  ) cg ON true
), validacao AS (
  SELECT c.*, ARRAY(
    SELECT conflito FROM unnest(ARRAY[
      CASE WHEN NOT destino_ok THEN 'DESTINO_DIVERGENTE' END,
      CASE WHEN NOT categoria_ok THEN 'CATEGORIA_DIVERGENTE' END,
      CASE WHEN NOT autor_ok THEN 'AUTOR_INATIVO' END,
      CASE WHEN decisao = 'DOSE' AND NOT racas_validas THEN 'RACAS_DIVERGENTES' END,
      CASE WHEN decisao = 'DOSE' AND cardinality(ids_produtos) > 1 THEN 'CHAVE_PRODUTO_DUPLICADA' END,
      CASE WHEN decisao = 'DOSE' AND cardinality(conflitos_produtos) > 0 THEN 'PRODUTO_CANDIDATO_SEM_VINCULO' END,
      CASE WHEN decisao = 'DOSE' AND quantidade_recibos > 1 THEN 'RECIBO_DUPLICADO' END,
      CASE WHEN decisao = 'DOSE' AND (
        (genitor_id IS NULL AND vinculo_genitor_id IS NOT NULL) OR
        (genitor_id IS NOT NULL AND (vinculo_genitor_id IS DISTINCT FROM genitor_id
         OR vinculo_genitor_entidade IS DISTINCT FROM 'GenitorExterno'))
      ) THEN 'VINCULO_ORIGEM_GENITOR_DIVERGENTE' END,
      CASE WHEN decisao = 'DOSE' AND (
        (quantidade_recibos = 0 AND (vinculo_produto_id IS NOT NULL OR vinculo_material_id IS NOT NULL)) OR
        (quantidade_recibos = 1 AND (vinculo_produto_id IS DISTINCT FROM produto_id
         OR vinculo_produto_entidade IS DISTINCT FROM 'Produto'
         OR vinculo_produto_hash IS DISTINCT FROM assinatura
         OR vinculo_material_id IS DISTINCT FROM material_id
         OR vinculo_material_entidade IS DISTINCT FROM 'MaterialGenetico'
         OR vinculo_material_hash IS DISTINCT FROM assinatura))
      ) THEN 'VINCULO_ORIGEM_PRODUTO_DIVERGENTE' END,
      CASE WHEN decisao = 'DOSE' AND quantidade_recibos = 1 AND (
        recibo->>'assinatura' IS DISTINCT FROM assinatura
        OR recibo->>'genitorId' IS DISTINCT FROM genitor_id
        OR recibo->>'produtoId' IS DISTINCT FROM produto_id
        OR recibo->>'materialId' IS DISTINCT FROM material_id
        OR produto_id IS NULL OR genitor_id IS NULL OR material_id IS NULL
      ) THEN 'RECIBO_DIVERGENTE' END,
      CASE WHEN decisao = 'DOSE' AND genitor_aprovado_id IS NOT NULL
           AND genitor_aprovado_id IS DISTINCT FROM genitor_id THEN 'GENITOR_APROVADO_DIVERGENTE' END,
      CASE WHEN decisao = 'DOSE' AND genitor_id IS NOT NULL AND (
        genitor_ativo IS NOT TRUE OR genitor_sexo <> 'M'
        OR racas_atuais IS DISTINCT FROM racas_propostas
        OR genitor_codigo IS DISTINCT FROM linha #>> '{genitor,codigo}'
        OR NOT (coalesce(public.normalizar_nome_produto_v1(genitor_nome) =
                     public.normalizar_nome_produto_v1(linha #>> '{genitor,nome}'), false)
           AND (
             public.normalizar_nome_produto_v1(genitor_nome) NOT IN ('nao informado', 'desconhecido', 'indefinido', '0')
             OR (genitor_codigo IS NOT NULL AND
                 genitor_codigo = linha #>> '{genitor,codigo}')
           ))
      ) THEN 'IDENTIDADE_GENITOR_DIVERGENTE' END,
      CASE WHEN decisao = 'DOSE' AND genitor_aprovado_id IS NULL AND
        ((genitor_id IS NOT NULL AND quantidade_recibos = 0)
          OR cardinality(candidatos_externos) > 0 OR cardinality(candidatos_animais) > 0)
        THEN 'GENITOR_CANDIDATO_REQUER_REVISAO' END,
      CASE WHEN decisao = 'DOSE' AND quantidade_recibos = 0 AND material_aprovado_id IS NULL
           AND cardinality(candidatos_materiais) > 0 THEN 'MATERIAL_CANDIDATO_REQUER_REVISAO' END,
      CASE WHEN decisao = 'DOSE' AND (material_aprovado_id IS NOT NULL OR quantidade_recibos = 1) AND (
        material_ativo IS NOT TRUE OR genitor_id IS NULL OR material_genitor_id IS DISTINCT FROM genitor_id OR material_touro_id IS NOT NULL
        OR material_tipo IS DISTINCT FROM 'SEMEN'::pecuaria."TipoMaterialGenetico"
        OR material_tipo_semen::text IS DISTINCT FROM linha->>'tipoSemen'
        OR (quantidade_recibos = 1 AND recibo->>'criacaoMaterial' = 'true'
            AND material_produto_legado_id IS DISTINCT FROM produto_id)
      ) THEN 'MATERIAL_DIVERGENTE' END,
      CASE WHEN decisao = 'DOSE' AND produto_id IS NOT NULL AND (
        quantidade_recibos = 0 OR produto_ativo IS NOT TRUE OR produto_genetico IS NOT TRUE
        OR produto_sanitario OR produto_nutricional OR produto_catalogo_id IS NOT NULL
        OR produto_unidade IS DISTINCT FROM 'DOSE'::public."UnidadeMedida"
        OR produto_categoria_id IS DISTINCT FROM categoria_id
        OR produto_material_id IS DISTINCT FROM material_id
      ) THEN 'PRODUTO_DIVERGENTE' END,
      CASE WHEN decisao = 'HISTORICO' AND (
        produto_id IS NOT NULL OR vinculo_produto_id IS NOT NULL OR vinculo_material_id IS NOT NULL
        OR material_id IS NOT NULL OR cardinality(candidatos_materiais) > 0 OR cardinality(conflitos_produtos) > 0
        OR quantidade_recibos <> 0
      ) THEN 'HISTORICO_COM_CADASTRO_OPERACIONAL' END,
      CASE WHEN decisao = 'HISTORICO' AND (
        genitor_id IS DISTINCT FROM linha #>> '{legado,id}' OR genitor_nome IS DISTINCT FROM linha #>> '{legado,nome}'
        OR genitor_codigo IS DISTINCT FROM linha #>> '{legado,codigo}'
        OR genitor_ativo IS DISTINCT FROM (linha #>> '{legado,ativo}')::boolean
        OR genitor_sexo::text IS DISTINCT FROM linha #>> '{legado,sexo}'
        OR vinculo_genitor_id IS DISTINCT FROM genitor_id OR vinculo_genitor_entidade IS DISTINCT FROM 'GenitorExterno'
        OR vinculo_genitor_hash IS DISTINCT FROM linha #>> '{legado,hashVinculo}'
        OR pedigree_ids IS DISTINCT FROM linha #> '{legado,pedigrees}'
      ) THEN 'GENITOR_LEGADO_DIVERGENTE' END,
      CASE WHEN decisao = 'HISTORICO' AND (
        ia_historicas_operacionais <> 0 OR tentativas_ids IS DISTINCT FROM linha #> '{legado,tentativas}'
      ) THEN 'IA_HISTORICAS_DIVERGENTES' END,
      CASE WHEN decisao = 'COMERCIAL_UN' AND (cardinality(ids_produtos) > 1 OR (
        produto_id IS NOT NULL AND (produto_ativo IS NOT TRUE OR produto_unidade <> 'UN'
          OR produto_genetico OR produto_sanitario OR produto_nutricional OR produto_material_id IS NOT NULL
          OR vinculo_produto_id IS DISTINCT FROM produto_id OR vinculo_produto_entidade IS DISTINCT FROM 'Produto')
      )) THEN 'COMERCIAL_DIVERGENTE' END
    ]::text[]) AS conflito WHERE conflito IS NOT NULL
  ) AS bloqueios
  FROM cruzamentos c
)
SELECT v.*,
       CASE WHEN cardinality(bloqueios) > 0 THEN 'BLOQUEADO'
            WHEN decisao = 'REVISAO' THEN 'REVISAO'
            WHEN decisao = 'HISTORICO' THEN 'HISTORICO_PRESERVADO'
            WHEN decisao = 'COMERCIAL_UN' THEN
              CASE WHEN produto_id IS NOT NULL THEN 'COMERCIAL_VALIDADO' ELSE 'COMERCIAL_PENDENTE' END
            WHEN quantidade_recibos = 1 THEN 'JA_APLICADO'
            ELSE 'PRONTO'
       END AS estado
FROM validacao v
