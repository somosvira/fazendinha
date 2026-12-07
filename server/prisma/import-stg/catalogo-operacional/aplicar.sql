DO $carga_catalogo_operacional$
DECLARE
  lote CONSTANT jsonb := __LOTE__;
  alvo CONSTANT jsonb := lote->'alvo';
  autor CONSTANT text := lote->>'autor';
  usuario CONSTANT int := (lote->>'usuarioId')::int;
  linha jsonb;
  dest jsonb;
  meta jsonb;
  chave text;
  codigo_777 text;
  acao text;
  audit_id text;
  hash_linha text;
  produto_id text;
  categoria_contagem int;
  vinculo pecuaria."VinculoImportacaoPecuaria"%ROWTYPE;
  recibo public."AuditoriaFinanceira"%ROWTYPE;
  produto public."Produto"%ROWTYPE;
  referencia public."ProdutoCatalogo"%ROWTYPE;
  anterior jsonb;
  criado int := 0;
  conciliado int := 0;
  retomado int := 0;
  reclassificado int := 0;
BEGIN
  IF current_database() IS DISTINCT FROM alvo->>'database'
    OR current_setting('neon.project_id', true) IS DISTINCT FROM alvo->>'projectId'
    OR current_setting('neon.branch_id', true) IS DISTINCT FROM alvo->>'branchId'
    OR current_setting('neon.timeline_id', true) IS DISTINCT FROM alvo->>'timelineId' THEN
    RAISE EXCEPTION 'Carga operacional: destino diverge do snapshot';
  END IF;

  PERFORM set_config('lock_timeout', '8s', true);
  PERFORM pg_advisory_xact_lock(hashtext('fazendinha:carga-catalogo-operacional-v1'));
  LOCK TABLE public."ProdutoCatalogo", public."GrupoCategoria", public."CentroCusto" IN SHARE MODE;
  LOCK TABLE public."Categoria" IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public."Produto", pecuaria."VinculoImportacaoPecuaria" IN SHARE ROW EXCLUSIVE MODE;

  IF char_length(coalesce(btrim(autor), '')) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Carga operacional: autoria técnica explícita obrigatória';
  END IF;
  IF usuario IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."Usuario" WHERE id = usuario AND status = 'ATIVO' FOR SHARE
  ) THEN
    RAISE EXCEPTION 'Carga operacional: usuário % inativo ou inexistente', usuario;
  END IF;
  IF (SELECT count(*) FROM public."ProdutoCatalogo" WHERE ativo AND fonte = 'IDEAGRI_DADOS000')
       IS DISTINCT FROM (lote->>'esperadasDados000')::int
    OR (SELECT count(*) FROM public."ProdutoCatalogo" WHERE ativo AND fonte = 'IDEAGRI_DADOS777')
       IS DISTINCT FROM (lote->>'esperadasDados777')::int THEN
    RAISE EXCEPTION 'Carga operacional: expansão do catálogo ausente ou universo divergente';
  END IF;

  FOR linha IN SELECT value FROM jsonb_array_elements(lote->'linhas') LOOP
    chave := linha->>'chave';
    dest := linha->'destino';
    meta := linha->'meta';
    acao := linha->>'acao';
    codigo_777 := CASE WHEN meta->>'fonte' = 'IDEAGRI_DADOS777' THEN meta->>'codigo' ELSE meta->>'codigoDADOS777' END;
    audit_id := md5('fazendinha:carga-catalogo-operacional-v1:' || chave)::uuid::text;
    hash_linha := linha->>'hashLinha';
    anterior := NULL;

    SELECT * INTO recibo FROM public."AuditoriaFinanceira" WHERE id = audit_id;
    SELECT * INTO vinculo FROM pecuaria."VinculoImportacaoPecuaria"
    WHERE "bancoOrigem" = 'IDEAGRI:FAZENDA:777' AND "tabelaOrigem" = 'PRODUTO' AND "chaveOrigem" = codigo_777;
    IF acao = 'CADASTRAR' AND (
      codigo_777 IS NULL OR dest->>'codigoReferencia' IS DISTINCT FROM chave
      OR dest->>'usoSanitario' IS DISTINCT FROM 'false' OR dest->>'usoNutricional' IS DISTINCT FROM 'false'
      OR dest->>'usoGenetico' IS DISTINCT FROM 'false'
    ) THEN
      RAISE EXCEPTION '%: cadastro comercial exige origem e usos operacionais desabilitados', chave;
    END IF;
    IF vinculo.id IS NOT NULL AND vinculo."entidadeDestino" <> 'Produto' THEN
      RAISE EXCEPTION '%: origem aponta para outra entidade', chave;
    END IF;
    IF dest->>'vinculoOrigemId' IS NOT NULL AND (
      vinculo.id IS DISTINCT FROM dest->>'vinculoOrigemId'
      OR vinculo."hashOrigem" IS DISTINCT FROM dest->>'vinculoOrigemHash'
      OR vinculo."destinoId" IS DISTINCT FROM dest->>'produtoId'
    ) THEN
      RAISE EXCEPTION '%: vínculo IDEAGRI preexistente mudou', chave;
    END IF;

    IF dest->>'referenciaId' IS NOT NULL THEN
      SELECT * INTO referencia FROM public."ProdutoCatalogo"
      WHERE fonte = meta->>'fonte' AND "codigoOrigem" = meta->>'codigo';
      IF referencia.id IS DISTINCT FROM (dest->>'referenciaId')::uuid
        OR NOT referencia.ativo OR coalesce((to_jsonb(referencia)->>'servico')::boolean, false)
        OR md5((to_jsonb(referencia) - 'servico')::text) IS DISTINCT FROM dest->>'impressaoReferencia' THEN
        RAISE EXCEPTION '%: referência congelada ausente, inativa ou alterada', chave;
      END IF;
    END IF;

    IF recibo.id IS NOT NULL THEN
      SELECT * INTO produto FROM public."Produto" WHERE id = recibo."entidadeId";
      IF recibo.entidade <> 'Produto'
        OR recibo."estadoPosterior"->>'hashLinha' IS DISTINCT FROM hash_linha
        OR recibo."estadoPosterior"->>'autor' IS DISTINCT FROM autor
        OR recibo."usuarioId" IS DISTINCT FROM usuario
        OR produto.id IS NULL OR NOT produto.ativo OR produto.unidade::text IS DISTINCT FROM dest->>'unidade'
        OR (acao IN ('ASSOCIAR', 'PRESERVAR') AND
          md5((to_jsonb(produto) - 'servico' - 'produtoCatalogoId' - 'nomeAlterado' - 'updatedAt')::text)
            IS DISTINCT FROM dest->>'impressaoProduto')
        OR (acao = 'PRESERVAR' AND produto."produtoCatalogoId" IS DISTINCT FROM (dest->>'vinculoAnterior')::uuid)
        OR (dest->>'referenciaId' IS NOT NULL AND produto."produtoCatalogoId" IS DISTINCT FROM (dest->>'referenciaId')::uuid)
        OR (codigo_777 IS NOT NULL AND vinculo."destinoId" IS DISTINCT FROM produto.id)
        OR (acao = 'CADASTRAR' AND (vinculo."hashOrigem" IS DISTINCT FROM hash_linha
            OR produto."codigoReferencia" IS DISTINCT FROM chave
            OR produto.servico IS DISTINCT FROM (dest->>'servico')::boolean
            OR produto."usoSanitario" OR produto."usoNutricional" OR produto."usoGenetico"
            OR produto."materialGeneticoId" IS NOT NULL)) THEN
        RAISE EXCEPTION '%: recibo ou destino diverge, conferir antes de retomar', chave;
      END IF;
      IF acao IN ('ADOTAR', 'CADASTRAR') AND produto."categoriaId" IS DISTINCT FROM dest->>'categoriaId' THEN
        IF (dest->>'categoriaProvisoria')::boolean AND EXISTS (
          SELECT 1 FROM public."Categoria" WHERE id = produto."categoriaId" AND ativo
        ) THEN
          reclassificado := reclassificado + 1;
        ELSE
          RAISE EXCEPTION '%: categoria mudou após a carga; confira o recibo e preserve a edição', chave;
        END IF;
      ELSE
        retomado := retomado + 1;
      END IF;
      CONTINUE;
    END IF;

    IF coalesce((dest->>'categoriaProvisoria')::boolean, false) AND NOT EXISTS (
      SELECT 1 FROM public."Categoria" WHERE id = dest->>'categoriaId'
    ) THEN
      IF EXISTS (SELECT 1 FROM public."Categoria" WHERE nome = dest->>'categoriaNome') THEN
        RAISE EXCEPTION '%: categoria provisória criada com outro ID; refaça a prévia', chave;
      END IF;
      INSERT INTO public."Categoria" (id,nome) VALUES (dest->>'categoriaId',dest->>'categoriaNome');
      INSERT INTO public."AuditoriaFinanceira"
        (id,entidade,"entidadeId",acao,motivo,"estadoPosterior","usuarioId")
      SELECT gen_random_uuid()::text,'Categoria',c.id,'CRIADO',
        'Categoria provisória autorizada para conciliação IDEAGRI',
        to_jsonb(c) || jsonb_build_object('autor',autor,'alvo',alvo),usuario
      FROM public."Categoria" c WHERE c.id = dest->>'categoriaId';
    END IF;
    IF acao IN ('ADOTAR', 'CADASTRAR', 'ASSOCIAR') AND NOT EXISTS (
      SELECT 1 FROM public."Categoria" c LEFT JOIN public."GrupoCategoria" g ON g.id = c."grupoId"
      WHERE c.id = dest->>'categoriaId' AND c.nome = dest->>'categoriaNome' AND c.ativo
        AND ((g.ativo AND g.id = dest->>'categoriaGrupoId') OR
          ((dest->>'categoriaProvisoria')::boolean AND c."grupoId" IS NULL
           AND NOT (c."usoSanitario" OR c."usoNutricional" OR c."usoGenetico")))
    ) THEN
      RAISE EXCEPTION '%: categoria ou grupo mudou desde a prévia', chave;
    END IF;
    IF acao IN ('ADOTAR', 'ASSOCIAR') THEN
      SELECT count(*) INTO categoria_contagem FROM public."Categoria" c
      WHERE c.ativo AND (NOT referencia."usoSanitario" OR c."usoSanitario")
        AND (NOT referencia."usoNutricional" OR c."usoNutricional")
        AND (NOT referencia."usoGenetico" OR c."usoGenetico");
      IF categoria_contagem <> 1 OR NOT EXISTS (
        SELECT 1 FROM public."Categoria" c
        WHERE c.id = dest->>'categoriaId' AND (NOT referencia."usoSanitario" OR c."usoSanitario")
          AND (NOT referencia."usoNutricional" OR c."usoNutricional")
          AND (NOT referencia."usoGenetico" OR c."usoGenetico")
      ) THEN
        RAISE EXCEPTION '%: sugestão de categoria alterada', chave;
      END IF;
    END IF;

    CASE acao
      WHEN 'ASSOCIAR', 'PRESERVAR' THEN
        SELECT * INTO produto FROM public."Produto" WHERE id = dest->>'produtoId' FOR UPDATE;
        IF produto.id IS NULL OR NOT produto.ativo
          OR md5((to_jsonb(produto) - 'servico' - 'produtoCatalogoId' - 'nomeAlterado' - 'updatedAt')::text)
            IS DISTINCT FROM dest->>'impressaoProduto'
          OR coalesce((to_jsonb(produto)->>'servico')::boolean, false)
          OR produto."produtoCatalogoId" IS DISTINCT FROM (dest->>'vinculoAnterior')::uuid THEN
          RAISE EXCEPTION '%: produto histórico mudou desde a prévia', chave;
        END IF;
        produto_id := produto.id;
        anterior := to_jsonb(produto);
        IF acao = 'ASSOCIAR' AND produto."produtoCatalogoId" IS NULL THEN
          IF EXISTS (SELECT 1 FROM public."Produto" WHERE "produtoCatalogoId" = referencia.id) THEN
            RAISE EXCEPTION '%: referência já ligada a outro produto', chave;
          END IF;
          UPDATE public."Produto"
          SET "produtoCatalogoId" = referencia.id,
              "nomeAlterado" = (produto.nome IS DISTINCT FROM btrim(referencia.nome) ||
                CASE WHEN nullif(btrim(referencia.apresentacao), '') IS NULL THEN ''
                  ELSE ' (' || btrim(referencia.apresentacao) || ')' END),
              "updatedAt" = now()
          WHERE id = produto_id;
        END IF;
        conciliado := conciliado + 1;
      WHEN 'ADOTAR', 'CADASTRAR' THEN
        produto_id := NULL;
        IF acao = 'ADOTAR' THEN
          -- Uma adoção normal concorrente pode ter comprometido antes desta carga.
          -- Reuso só pela FK do catálogo e com os mesmos nome, unidade, usos e categoria.
          SELECT * INTO produto FROM public."Produto" WHERE "produtoCatalogoId" = referencia.id;
          IF FOUND THEN
            IF NOT produto.ativo OR coalesce((to_jsonb(produto)->>'servico')::boolean,false) OR produto.nome IS DISTINCT FROM dest->>'nome'
              OR produto.unidade::text IS DISTINCT FROM dest->>'unidade'
              OR produto."categoriaId" IS DISTINCT FROM dest->>'categoriaId'
              OR produto."usoSanitario" IS DISTINCT FROM referencia."usoSanitario"
              OR produto."usoNutricional" IS DISTINCT FROM referencia."usoNutricional"
              OR produto."usoGenetico" IS DISTINCT FROM referencia."usoGenetico" THEN
              RAISE EXCEPTION '%: adoção concorrente diverge da prévia', chave;
            END IF;
            produto_id := produto.id;
            anterior := to_jsonb(produto);
          END IF;
        END IF;
        IF acao = 'CADASTRAR' AND (vinculo.id IS NOT NULL OR EXISTS (
          SELECT 1 FROM public."Produto" WHERE "codigoReferencia" = chave
        )) THEN
          RAISE EXCEPTION '%: cadastro concorrente ou preexistente exige nova conciliação por código', chave;
        END IF;
        IF produto_id IS NULL THEN
          IF EXISTS (SELECT 1 FROM public."Produto" WHERE nome = dest->>'nome') THEN
            RAISE EXCEPTION '%: nome já usado por outro produto; confirme a identidade', chave;
          END IF;
          produto_id := gen_random_uuid()::text;
          INSERT INTO public."Produto"
            (id,nome,unidade,"categoriaId","usoSanitario","usoNutricional","usoGenetico",
             "produtoCatalogoId","codigoReferencia","nomeAlterado","servico","updatedAt")
          VALUES
            (produto_id,dest->>'nome',(dest->>'unidade')::public."UnidadeMedida",dest->>'categoriaId',
             (dest->>'usoSanitario')::boolean,(dest->>'usoNutricional')::boolean,(dest->>'usoGenetico')::boolean,
             (dest->>'referenciaId')::uuid,dest->>'codigoReferencia',false,coalesce((dest->>'servico')::boolean,false),now());
          IF dest->>'centroId' IS NOT NULL THEN
            IF NOT EXISTS (SELECT 1 FROM public."CentroCusto" WHERE id = dest->>'centroId'
              AND nome = dest->>'centroNome' AND ativo) THEN
              RAISE EXCEPTION '%: centro de custo mudou desde a prévia', chave;
            END IF;
            INSERT INTO public."ProdutoCentroCusto" ("produtoId", "centroCustoId")
            VALUES (produto_id, dest->>'centroId');
          END IF;
          IF codigo_777 IS NOT NULL THEN
            INSERT INTO pecuaria."VinculoImportacaoPecuaria"
              (id,"bancoOrigem","tabelaOrigem","chaveOrigem","entidadeDestino","destinoId","hashOrigem")
            VALUES (gen_random_uuid()::text,'IDEAGRI:FAZENDA:777','PRODUTO',codigo_777,'Produto',produto_id,hash_linha);
          END IF;
          criado := criado + 1;
        ELSE
          IF codigo_777 IS NOT NULL AND vinculo."destinoId" IS DISTINCT FROM produto_id THEN
            -- Adoção concorrente em uma referência 777 ainda sem vínculo de origem.
            IF vinculo.id IS NOT NULL THEN
              RAISE EXCEPTION '%: origem ligada a outro produto', chave;
            END IF;
            INSERT INTO pecuaria."VinculoImportacaoPecuaria"
              (id,"bancoOrigem","tabelaOrigem","chaveOrigem","entidadeDestino","destinoId","hashOrigem")
            VALUES (gen_random_uuid()::text,'IDEAGRI:FAZENDA:777','PRODUTO',codigo_777,'Produto',produto_id,hash_linha);
          END IF;
          conciliado := conciliado + 1;
        END IF;
      ELSE
        RAISE EXCEPTION '%: ação de escrita inválida (%)', chave, acao;
    END CASE;

    SELECT * INTO produto FROM public."Produto" WHERE id = produto_id;
    INSERT INTO public."AuditoriaFinanceira"
      (id,entidade,"entidadeId",acao,motivo,"estadoAnterior","estadoPosterior","usuarioId")
    VALUES
      (audit_id,'Produto',produto_id,
       CASE WHEN anterior IS NULL THEN 'CRIADO' WHEN acao = 'ASSOCIAR' THEN 'VINCULO_CATALOGO' ELSE 'CONCILIADO' END,
       'Carga privada do catálogo IDEAGRI. ' || (linha->>'motivo'),
       anterior,
       jsonb_build_object('chave',chave,'decisao',acao,'hashLinha',hash_linha,'fontesSha256',lote->'fontesSha256',
                          'proveniencia',meta,'produto',to_jsonb(produto),'destino',dest,'autor',autor,'alvo',alvo),usuario);
  END LOOP;
  RAISE NOTICE 'Carga operacional lote %: % criado(s), % conciliado(s), % confirmado(s) pelo recibo, % reclassificado(s)',
    lote->>'numero', criado, conciliado, retomado, reclassificado;
END
$carga_catalogo_operacional$;
