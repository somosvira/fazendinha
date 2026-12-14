-- Opções de tratamento por doença no tablet, a partir do IDEAGRI da fazenda (DADOS777.FDB).
-- Fonte: observações dos 490 casos de DOENCAANIMAL e o rodízio de mastite em TRATAMENTOBASE.
-- Doses só onde a observação as escreve com repetição; demais ficam para o operador.
-- Sítios que já têm opção para a doença são preservados.

-- 1) Medicamentos próprios da fazenda que ainda não estão no catálogo.
INSERT INTO public."ProdutoCatalogo" (id, fonte, "codigoOrigem", nome, "nomeNormalizado", apresentacao, "unidadeSugerida", "conteudoEmbalagem", "rotuloEmbalagem", "usoSanitario", "versaoCatalogo")
SELECT md5(n.fonte || ':' || n.codigo)::uuid, n.fonte, n.codigo, n.nome, public.normalizar_nome_produto_v1(n.nome), n.apresentacao, n.unidade::public."UnidadeMedida", n.conteudo, n.rotulo, true, 1
FROM (VALUES
  ('IDEAGRI_DADOS777', '11196', 'Roflin', NULL, 'ML', NULL::numeric, NULL),
  ('IDEAGRI_DADOS777', '11237', 'Aliv V', 'Frasco 50 ml', 'ML', 50, 'frasco'),
  ('IDEAGRI_DADOS777', '11314', 'Vetimast Plus VL', NULL, 'UN', NULL, NULL),
  ('IDEAGRI_DADOS777', '11315', 'Tylan 200', NULL, 'ML', NULL, NULL),
  ('IDEAGRI_DADOS777', '11346', 'Dexium', NULL, 'ML', NULL, NULL),
  ('IDEAGRI_DADOS777', '11373', 'Sulynox', NULL, 'ML', NULL, NULL),
  -- Usado em dezenas de casos, mas nunca cadastrado como produto no IDEAGRI.
  ('IDEAGRI_OBSERVACAO', 'MEGLUDYNE', 'Megludyne', NULL, 'ML', NULL, NULL)
) AS n(fonte, codigo, nome, apresentacao, unidade, conteudo, rotulo)
ON CONFLICT (fonte, "codigoOrigem") DO NOTHING;

-- 2) Doenças registradas pela fazenda que faltam no cadastro padrão.
LOCK TABLE pecuaria."Doenca" IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO pecuaria."Doenca" (id, nome, "atualizadoEm")
SELECT gen_random_uuid()::text, novo.nome, CURRENT_TIMESTAMP
FROM (VALUES ('Grumo'), ('CCS'), ('Mancando'), ('Prolapso'), ('Febre')) AS novo(nome)
WHERE NOT EXISTS (
  SELECT 1 FROM pecuaria."Doenca" existente
  WHERE public.normalizar_nome_produto_v1(normalize(existente.nome, NFC)) = public.normalizar_nome_produto_v1(normalize(novo.nome, NFC))
);

-- 3) Opções por doença em todos os sítios ativos.
WITH opcao(doenca, ordem, nome, destaque, itens) AS (VALUES
  ('Mastite', 1, 'Sulynox + Banamine', false, '[["IDEAGRI_DADOS777","11373",null],["IDEAGRI_DADOS777","11268",20]]'),
  ('Mastite', 2, 'Mastijet Forte + Banamine', true, '[["IDEAGRI_DADOS000","2426",1],["IDEAGRI_DADOS777","11268",20]]'),
  ('Mastite', 3, 'Vetimast Plus VL + Tylan 200 + Banamine', false, '[["IDEAGRI_DADOS777","11314",1],["IDEAGRI_DADOS777","11315",null],["IDEAGRI_DADOS777","11268",20]]'),
  ('Tristeza parasitária', 1, 'Kinetomax + Ganaseg + Catosal + D500 + Megludyne', false, '[["IDEAGRI_DADOS777","11357",null],["IDEAGRI_DADOS000","2091",30],["IDEAGRI_DADOS777","11269",25],["IDEAGRI_DADOS000","2766",20],["IDEAGRI_OBSERVACAO","MEGLUDYNE",null]]'),
  ('Tristeza parasitária', 2, 'Terramicina + Ganaseg + Catosal + D500 + Banamine', false, '[["IDEAGRI_DADOS000","1360",40],["IDEAGRI_DADOS000","2091",30],["IDEAGRI_DADOS777","11269",25],["IDEAGRI_DADOS000","2766",20],["IDEAGRI_DADOS777","11268",15]]'),
  ('Pneumonia', 1, 'Micotil + Banamine + Aliv V', false, '[["IDEAGRI_DADOS000","3506",25],["IDEAGRI_DADOS777","11268",15],["IDEAGRI_DADOS777","11237",25]]'),
  ('Pneumonia', 2, 'Kinetomax + Banamine + Aliv V', false, '[["IDEAGRI_DADOS777","11357",null],["IDEAGRI_DADOS777","11268",15],["IDEAGRI_DADOS777","11237",25]]'),
  ('Pneumonia', 3, 'Roflin + Megludyne + Aliv V + D500', false, '[["IDEAGRI_DADOS777","11196",5],["IDEAGRI_OBSERVACAO","MEGLUDYNE",null],["IDEAGRI_DADOS777","11237",25],["IDEAGRI_DADOS000","2766",20]]'),
  ('Diarreia', 1, 'Kinetomax + Megludyne + D500', false, '[["IDEAGRI_DADOS777","11357",null],["IDEAGRI_OBSERVACAO","MEGLUDYNE",null],["IDEAGRI_DADOS000","2766",20]]'),
  ('Diarreia', 2, 'Kinetomax + Banamine + D500', false, '[["IDEAGRI_DADOS777","11357",null],["IDEAGRI_DADOS777","11268",null],["IDEAGRI_DADOS000","2766",20]]'),
  ('Diarreia', 3, 'Borgal + Banamine + D500', false, '[["IDEAGRI_DADOS000","2383",null],["IDEAGRI_DADOS777","11268",null],["IDEAGRI_DADOS000","2766",20]]'),
  ('Metrite', 1, 'Excede', false, '[["IDEAGRI_DADOS777","11294",null]]'),
  ('Metrite', 2, 'Excede + D500', false, '[["IDEAGRI_DADOS777","11294",null],["IDEAGRI_DADOS000","2766",20]]'),
  ('Metrite', 3, 'Metricure', false, '[["IDEAGRI_DADOS000","2489",1]]'),
  ('Retenção de placenta', 1, 'ECP', false, '[["IDEAGRI_DADOS777","11179",null]]'),
  ('Septicemia', 1, 'Pencivet Plus + Banamine', false, '[["IDEAGRI_DADOS777","11203",7],["IDEAGRI_DADOS777","11268",null]]'),
  ('Septicemia', 2, 'Pencivet Plus + Flumax', false, '[["IDEAGRI_DADOS777","11203",7],["IDEAGRI_DADOS777","11199",7]]'),
  ('Grumo', 1, 'Banamine', false, '[["IDEAGRI_DADOS777","11268",20]]'),
  ('Grumo', 2, 'Mastijet Forte + Banamine', false, '[["IDEAGRI_DADOS000","2426",1],["IDEAGRI_DADOS777","11268",20]]'),
  ('CCS', 1, 'Mastijet Forte', false, '[["IDEAGRI_DADOS000","2426",1]]'),
  ('Mancando', 1, 'Megludyne', false, '[["IDEAGRI_OBSERVACAO","MEGLUDYNE",null]]'),
  ('Mancando', 2, 'Dexium + D500', false, '[["IDEAGRI_DADOS777","11346",2],["IDEAGRI_DADOS000","2766",20]]'),
  ('Gangrena', 1, 'Banamine', false, '[["IDEAGRI_DADOS777","11268",null]]'),
  ('Prolapso', 1, 'Pencivet Plus', false, '[["IDEAGRI_DADOS777","11203",null]]'),
  ('Febre', 1, 'D500', false, '[["IDEAGRI_DADOS000","2766",20]]')
),
item AS (
  SELECT o.doenca, o.nome, i.pos, c.id::text AS produto_id, c."unidadeSugerida" AS unidade, (i.valor->>2)::numeric AS quantidade
  FROM opcao o
  CROSS JOIN LATERAL jsonb_array_elements(o.itens::jsonb) WITH ORDINALITY AS i(valor, pos)
  JOIN public."ProdutoCatalogo" c ON c.fonte = i.valor->>0 AND c."codigoOrigem" = i.valor->>1 AND c.ativo AND c."usoSanitario"
),
composta AS (
  SELECT o.doenca, o.ordem, o.nome, o.destaque,
    array_agg(it.produto_id ORDER BY it.pos) AS produto_ids,
    coalesce(jsonb_object_agg(it.produto_id, jsonb_build_object('quantidade', it.quantidade, 'unidade', it.unidade)) FILTER (WHERE it.quantidade IS NOT NULL), '{}'::jsonb) AS quantidades
  FROM opcao o JOIN item it ON it.doenca = o.doenca AND it.nome = o.nome
  GROUP BY o.doenca, o.ordem, o.nome, o.destaque
),
autor AS (SELECT min(id) AS id FROM public."Usuario" WHERE dono)
INSERT INTO pecuaria."TemplateAplicacoesTablet" (id, "propriedadeId", "doencaId", nome, ordem, destaque, "produtoIds", quantidades, "autorId", "atualizadoEm")
SELECT gen_random_uuid()::text, p.id, d.id, c.nome, c.ordem, c.destaque, c.produto_ids, c.quantidades, autor.id, CURRENT_TIMESTAMP
FROM composta c
JOIN pecuaria."Doenca" d ON public.normalizar_nome_produto_v1(normalize(d.nome, NFC)) = public.normalizar_nome_produto_v1(normalize(c.doenca, NFC)) AND d.ativo
CROSS JOIN public."Propriedade" p
CROSS JOIN autor
WHERE p.ativo AND autor.id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM pecuaria."TemplateAplicacoesTablet" t WHERE t."propriedadeId" = p.id AND t."doencaId" = d.id);
