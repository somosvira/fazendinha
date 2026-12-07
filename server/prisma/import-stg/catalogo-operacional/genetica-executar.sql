DO $aplicar_genetica$
DECLARE
  item record;
  genitor text;
  material text;
  produto text;
  recibo jsonb;
  produto_snapshot jsonb;
  inconsistencias jsonb;
BEGIN
  SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'bloqueios', bloqueios) ORDER BY codigo)
  INTO inconsistencias
  FROM pg_temp.previa_carga_genetica
  WHERE NOT (destino_ok AND categoria_ok AND autor_ok)
     OR (decisao IN ('DOSE', 'HISTORICO') AND estado = 'BLOQUEADO');

  IF inconsistencias IS NOT NULL THEN
    RAISE EXCEPTION 'A prévia genética mudou ou contém bloqueios: %', inconsistencias;
  END IF;

  FOR item IN
    SELECT * FROM pg_temp.previa_carga_genetica WHERE estado = 'PRONTO' ORDER BY codigo::int
  LOOP
    genitor := coalesce(item.genitor_id, gen_random_uuid()::text);
    material := coalesce(item.material_id, gen_random_uuid()::text);
    produto := gen_random_uuid()::text;

    recibo := jsonb_build_object(
      'fonte', item.fonte, 'versao', item.versao, 'codigo', item.codigo, 'chave', item.chave,
      'hashOrigem', item.hash_origem, 'hashPrevia', item.hash_previa, 'assinatura', item.assinatura,
      'autor', item.autor, 'cdanimal', item.cdanimal, 'genitorId', genitor,
      'materialId', material, 'produtoId', produto, 'unidade', 'DOSE', 'decisao', 'DOSE',
      'criacaoGenitor', item.genitor_id IS NULL, 'criacaoMaterial', item.material_id IS NULL,
      'motivo', item.linha->>'motivo', 'evidencias', item.linha->'evidencias'
    );

    IF item.genitor_id IS NULL THEN
      INSERT INTO pecuaria."GenitorExterno"
        (id, "ideagriId", sexo, nome, codigo, fornecedor, "criadoPorId", "atualizadoEm")
      VALUES (
        genitor, item.cdanimal, 'M', item.linha #>> '{genitor,nome}',
        item.linha #>> '{genitor,codigo}', item.linha #>> '{genitor,fornecedor}',
        item.usuario_id, now()
      );

      INSERT INTO pecuaria."ComposicaoGenitorExterno" (id, "genitorId", "racaId", fracao64)
      SELECT gen_random_uuid()::text, genitor, r.key, r.value::int
      FROM jsonb_each_text(item.racas_propostas) r;

      INSERT INTO pecuaria."VinculoImportacaoPecuaria"
        (id, "bancoOrigem", "tabelaOrigem", "chaveOrigem", "entidadeDestino", "destinoId", "hashOrigem")
      VALUES
        (gen_random_uuid()::text, 'IDEAGRI:FAZENDA:777', 'ANIMAL', item.cdanimal::text, 'GenitorExterno', genitor, item.assinatura);

      INSERT INTO pecuaria."AuditoriaPecuaria"
        (id, entidade, "entidadeId", acao, depois, "usuarioId", "atualizadoEm")
      SELECT gen_random_uuid()::text, 'GenitorExterno', genitor, 'CADASTRO',
             to_jsonb(g) || jsonb_build_object('composicao', item.linha #> '{genitor,racas}', 'importacao', recibo),
             item.usuario_id, now()
      FROM pecuaria."GenitorExterno" g WHERE g.id = genitor;
    END IF;

    IF item.material_id IS NULL THEN
      INSERT INTO pecuaria."MaterialGenetico"
        (id, nome, tipo, "tipoSemen", "touroExternoId", "criadoPorId", "atualizadoEm")
      VALUES (
        material, item.nome_produto, 'SEMEN', (item.linha->>'tipoSemen')::pecuaria."TipoSemen",
        genitor, item.usuario_id, now()
      );
    END IF;

    INSERT INTO public."Produto" AS p
      (id, nome, unidade, "categoriaId", "usoGenetico", "materialGeneticoId", "codigoReferencia", "updatedAt")
    VALUES (
      produto, item.nome_produto, 'DOSE', item.categoria_id, true, material, item.chave, now()
    )
    RETURNING to_jsonb(p) INTO produto_snapshot;

    IF item.material_id IS NULL THEN
      UPDATE pecuaria."MaterialGenetico"
      SET "produtoId" = produto
      WHERE id = material;

      INSERT INTO pecuaria."AuditoriaPecuaria"
        (id, entidade, "entidadeId", acao, depois, "usuarioId", "atualizadoEm")
      SELECT gen_random_uuid()::text, 'MaterialGenetico', material, 'CADASTRO',
             to_jsonb(m) || jsonb_build_object('importacao', recibo), item.usuario_id, now()
      FROM pecuaria."MaterialGenetico" m WHERE m.id = material;
    END IF;

    INSERT INTO public."AuditoriaFinanceira"
      (id, entidade, "entidadeId", acao, motivo, "estadoPosterior", "usuarioId")
    VALUES (gen_random_uuid()::text, 'Produto', produto, 'CRIADO', item.linha->>'motivo',
            produto_snapshot || jsonb_build_object('importacao', recibo), item.usuario_id);

    INSERT INTO pecuaria."VinculoImportacaoPecuaria"
      (id, "bancoOrigem", "tabelaOrigem", "chaveOrigem", "entidadeDestino", "destinoId", "hashOrigem")
    VALUES
      (gen_random_uuid()::text, 'IDEAGRI:FAZENDA:777', 'PRODUTO', item.codigo, 'Produto', produto, item.assinatura),
      (gen_random_uuid()::text, 'IDEAGRI:FAZENDA:777', 'PRODUTO:MATERIAL_GENETICO', item.codigo, 'MaterialGenetico', material, item.assinatura);

    INSERT INTO pecuaria."AuditoriaPecuaria"
      (id, entidade, "entidadeId", acao, depois, "usuarioId", "atualizadoEm")
    VALUES (gen_random_uuid()::text, 'ImportacaoCatalogoGenetico', item.chave, 'CONCILIADO', recibo, item.usuario_id, now());
  END LOOP;
END;
$aplicar_genetica$
