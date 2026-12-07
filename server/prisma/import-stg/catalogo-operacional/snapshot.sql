-- Executar uma vez antes da expansão, em leitura, no destino STG explicitamente selecionado.
SELECT jsonb_build_object(
  'alvo', jsonb_build_object(
    'database', current_database(),
    'projectId', current_setting('neon.project_id', true),
    'branchId', current_setting('neon.branch_id', true),
    'timelineId', current_setting('neon.timeline_id', true)),
  'catalogo', (
    SELECT jsonb_agg(jsonb_build_object(
      'fonte', c.fonte, 'codigoOrigem', c."codigoOrigem", 'id', c.id, 'nome', c.nome,
      'apresentacao', c.apresentacao, 'unidadeSugerida', c."unidadeSugerida",
      'usoSanitario', c."usoSanitario", 'usoNutricional', c."usoNutricional", 'usoGenetico', c."usoGenetico",
      'versaoCatalogo', c."versaoCatalogo", 'impressao', md5((to_jsonb(c)-'servico')::text))
      ORDER BY c.fonte,c."codigoOrigem")
    FROM public."ProdutoCatalogo" c WHERE c.ativo),
  'produtos', (
    SELECT jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'unidade',p.unidade,'ativo',p.ativo,
      'codigoReferencia', p."codigoReferencia", 'produtoCatalogoId',p."produtoCatalogoId",'categoriaId',p."categoriaId",
      'impressao', md5((to_jsonb(p)-'servico'-'produtoCatalogoId'-'nomeAlterado'-'updatedAt')::text)) ORDER BY p.id)
    FROM public."Produto" p),
  'vinculos', (
    SELECT jsonb_agg(to_jsonb(v) ORDER BY v."chaveOrigem")
    FROM pecuaria."VinculoImportacaoPecuaria" v
    WHERE "bancoOrigem"='IDEAGRI:FAZENDA:777' AND "tabelaOrigem"='PRODUTO' AND "entidadeDestino"='Produto'),
  'categorias', (
    SELECT jsonb_agg(jsonb_build_object('id',c.id,'nome',c.nome,'ativo',c.ativo,'usoSanitario',c."usoSanitario",
      'usoNutricional',c."usoNutricional",'usoGenetico',c."usoGenetico",'grupo',g.nome,'grupoAtivo',g.ativo,'grupoId',g.id)
      ORDER BY c.nome)
    FROM public."Categoria" c LEFT JOIN public."GrupoCategoria" g ON g.id=c."grupoId"),
  'centros', (SELECT jsonb_agg(jsonb_build_object('id',id,'nome',nome,'ativo',ativo) ORDER BY id) FROM public."CentroCusto"),
  'usuarios', (SELECT jsonb_agg(jsonb_build_object('id',id,'papel',papel,'status',status) ORDER BY id) FROM public."Usuario" WHERE status='ATIVO'),
  'assinaturas', jsonb_build_object(
    'catalogo',(SELECT count(*) FROM public."ProdutoCatalogo" WHERE ativo),
    'movimentos',(SELECT count(*) FROM public."MovimentoEstoque"),
    'itens',(SELECT count(*) FROM public."ItemOperacao"),
    'partidas',(SELECT count(*) FROM public."PartidaProduto"),
    'compromissos',(SELECT count(*) FROM public."CompromissoFinanceiro")))
AS snapshot;
