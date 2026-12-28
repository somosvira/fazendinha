BEGIN READ ONLY;
SET LOCAL statement_timeout = '60s';
DO $$
DECLARE
  fk record;
  consultadas int := 0;
  orfas int := 0;
  falha boolean;
BEGIN
  IF to_regclass('pecuaria."ProgramacaoRetiradaLeite_propriedadeId_vigenteDesde_idx"') IS NOT NULL
    OR NOT EXISTS (
      SELECT 1 FROM pg_index
      WHERE indexrelid = to_regclass('pecuaria."ProgramacaoRetiradaLeite_propriedadeId_vigenteDesde_key"')
        AND indisunique AND indisvalid
    ) THEN
    RAISE EXCEPTION 'A vigência da retirada deve manter apenas o índice único válido';
  END IF;
  FOR fk IN
    SELECT c.conname, c.conrelid::regclass AS origem, c.confrelid::regclass AS destino,
      string_agg(format('o.%I IS NOT NULL', a.attname), ' AND ') AS presentes,
      string_agg(format('d.%I = o.%I', b.attname, a.attname), ' AND ') AS igual
    FROM pg_constraint c
    JOIN LATERAL unnest(c.conkey, c.confkey) chaves(k, f) ON true
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = chaves.k
    JOIN pg_attribute b ON b.attrelid = c.confrelid AND b.attnum = chaves.f
    WHERE c.contype = 'f' AND c.connamespace IN ('public'::regnamespace, 'pecuaria'::regnamespace, 'ia_interno'::regnamespace)
    GROUP BY c.oid
  LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s AS o WHERE %s AND NOT EXISTS (SELECT 1 FROM %s AS d WHERE %s))', fk.origem, fk.presentes, fk.destino, fk.igual) INTO falha;
    consultadas := consultadas+1;
    IF falha THEN
      orfas := orfas+1;
      RAISE WARNING 'Referência ausente em % (%)', fk.origem, fk.conname;
    END IF;
  END LOOP;
  RAISE NOTICE 'Verificação de integridade de % chaves estrangeiras. Falhas %', consultadas, orfas;
  IF orfas > 0 THEN RAISE EXCEPTION 'Existem referências sem destino'; END IF;
END $$;
ROLLBACK;
