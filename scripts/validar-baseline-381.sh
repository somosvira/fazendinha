#!/usr/bin/env bash
set -euo pipefail
[[ ${CI:-} == true && ${GITHUB_ACTIONS:-} == true ]] || { echo 'Ensaio permitido somente no GitHub Actions.' >&2; exit 1; }
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=ci PGPASSWORD=ci
base=$(mktemp -d)
trap 'rm -rf "$base"' EXIT
mkdir -p "$base/antiga" "$base/nova/server/prisma/migrations"
cp server/prisma/schema.prisma "$base/nova/server/prisma/schema.prisma"
cp server/prisma/migrations/migration_lock.toml "$base/nova/server/prisma/migrations/"
cp -R server/prisma/migrations/20261124170000_base_unificada server/prisma/migrations/20261124170100_cadastros_padrao "$base/nova/server/prisma/migrations/"
git archive 4271f29952902fa1e4ccb30909b6c11afa35d607 server/prisma | tar -x -C "$base/antiga"
createdb baseline381_antiga
createdb baseline381_nova
url_antiga='postgresql://ci:ci@127.0.0.1:5432/baseline381_antiga'
url_nova='postgresql://ci:ci@127.0.0.1:5432/baseline381_nova'
DATABASE_URL="$url_antiga" DIRECT_URL="$url_antiga" pnpm --filter rionovo-server exec prisma migrate deploy --schema "$base/antiga/server/prisma/schema.prisma"
DATABASE_URL="$url_nova" DIRECT_URL="$url_nova" pnpm --filter rionovo-server exec prisma migrate deploy --schema "$base/nova/server/prisma/schema.prisma"
# A instalação vazia deve receber exatamente os cadastros padrão previstos.
psql "$url_nova" -v ON_ERROR_STOP=1 <<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM public."GrupoCategoria") <> 7
 OR (SELECT count(*) FROM public."Categoria") <> 26
 OR (SELECT count(*) FROM public."Categoria" WHERE "grupoId" IS NOT NULL) <> 26
 OR (SELECT count(*) FROM public."CentroCusto") <> 5
 OR (SELECT count(*) FROM pecuaria."Raca" WHERE ativo) <> 10
 OR (SELECT string_agg(sigla || ':' || base::text, ',' ORDER BY sigla) FROM pecuaria."Raca" WHERE ativo) <> 'AN:true,CR:true,GL:false,GO:true,GU:true,HO:true,JE:true,NE:true,PS:true,SD:true'
 OR (SELECT count(*) FROM pecuaria."Doenca") <> 28
 OR (SELECT count(*) FROM pecuaria."Doenca" WHERE ativo) <> 28
 OR (SELECT array_agg(nome ORDER BY nome COLLATE "C") FROM pecuaria."Doenca") <> ARRAY['Anaplasmose','Artrite','Babesiose','Botulismo','Brucelose','Carcinoma ocular','Deslocamento de abomaso','Diarreia','Gangrena','Insuficiência cardíaca','Leucose','Mastite','Metrite','Neoplasia','Outros','Pericardite','Peritonite','Pleuropneumonia','Pneumonia','Pododermatite','Raiva','Retenção de placenta','Rompimento de útero','Septicemia','Timpanismo','Traumatismo','Tristeza parasitária','Tuberculose']::text[]
 OR (SELECT count(*) FROM public."ProdutoCatalogo" WHERE fonte='IDEAGRI_DADOS000') <> 2576
 OR (SELECT count(*) FROM public."ProdutoCatalogo" WHERE fonte='IDEAGRI_DADOS777') <> 7
 THEN RAISE EXCEPTION 'Cadastros padrão incompletos ou divergentes'; END IF;
END $$;
SQL
# O ledger fica preservado, mas não participa da comparação estrutural.
dump_schema() {
  pg_dump --schema-only --no-owner --no-privileges --schema=public --schema=pecuaria --exclude-table=public._prisma_migrations "$1" | sed '/^\\restrict /d; /^\\unrestrict /d'
}
dump_dados() {
  pg_dump --data-only --inserts --no-owner --no-privileges --schema=public --schema=pecuaria --exclude-table=public._prisma_migrations "$1" | sed '/^\\restrict /d; /^\\unrestrict /d'
}
dump_schema "$url_antiga" > "$base/antiga.sql"
dump_schema "$url_nova" > "$base/nova.sql"
diff -u "$base/antiga.sql" "$base/nova.sql"
# Compara os cinco catálogos históricos, ignorando apenas o relógio da carga
# entre instalações independentes. Na reconciliação, conserva também timestamps.
snapshot_catalogo() {
  local url="$1" expressao="$2" tabela
  for tabela in FabricanteProduto ClassificacaoTecnicaProduto PrincipioAtivo ProdutoCatalogo ProdutoCatalogoPrincipioAtivo; do
    echo "$tabela"
    psql "$url" -XAt -v ON_ERROR_STOP=1 -c "SELECT $expressao FROM public.\"$tabela\" t ORDER BY 1"
  done
}
snapshot_catalogo "$url_antiga" "(to_jsonb(t) - 'atualizadoEm')::text" > "$base/catalogo-historico"
snapshot_catalogo "$url_nova" "(to_jsonb(t) - 'atualizadoEm')::text" > "$base/catalogo-novo"
diff -u "$base/catalogo-historico" "$base/catalogo-novo"
snapshot_catalogo "$url_antiga" 'to_jsonb(t)::text' > "$base/catalogo-antes-upgrade"
# Fixtures representam referências e cadastros que já pertencem à fazenda.
psql "$url_antiga" -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public."Produto" (id,nome,"categoriaId","updatedAt") SELECT 'fixture-produto','Produto preservado',id,'2020-01-01' FROM public."Categoria" WHERE nome='Sanidade';
INSERT INTO public."Produto" (id,nome,"categoriaId","updatedAt") SELECT 'fixture-produto-' || n, 'Produto ' || n, c.id, '2020-01-01' FROM public."Categoria" c CROSS JOIN generate_series(1,35) n WHERE c.nome='Sanidade';
INSERT INTO pecuaria."Raca" (id,nome,sigla,base,"atualizadoEm") VALUES
 ('fixture-ho','Holandês','HO',true,'2020-01-01'),
 ('fixture-gl','Girolando','GL',false,'2020-01-01'),
 ('fixture-si','Sindi','SI',true,'2020-01-01'),
 ('fixture-custom','Raça particular','XX',true,'2020-01-01'),
 ('fixture-gi','Grauvieh','GI',true,'2020-01-01');
-- Genitor e animal reais no ensaio, com relação de filiação e composições
-- apontando às identidades raciais existentes antes da reconciliação.
INSERT INTO pecuaria."GenitorExterno" (id,sexo,nome,"atualizadoEm") VALUES
 ('fixture-genitor','M','Genitor de teste','2020-01-01');
INSERT INTO pecuaria."ComposicaoGenitorExterno" (id,"genitorId","racaId",fracao64) VALUES
 ('fixture-composicao-genitor','fixture-genitor','fixture-ho',64);
INSERT INTO pecuaria."Animal" (id,brinco,sexo,"dataNascimento",origem,"dataEntrada","paiExternoId","atualizadoEm") VALUES
 ('fixture-animal','CI-381','F','2020-01-01','NASCIDO','2020-01-01','fixture-genitor','2020-01-01');
INSERT INTO pecuaria."Doenca" (id,nome,ativo,"atualizadoEm") VALUES
 ('fixture-doenca','  DIARRÉIA  ',false,'2020-01-01'),
 ('fixture-doenca-propria','CCS',true,'2020-01-01');
INSERT INTO pecuaria."OcorrenciaSanitaria" (id,"animalId","doencaId",inicio,"doencaNomeSnapshot","atualizadoEm") VALUES
 ('fixture-ocorrencia','fixture-animal','fixture-doenca','2020-01-01','Diarréia histórica','2020-01-01');
INSERT INTO pecuaria."ComposicaoRacial" (id,"animalId","racaId",fracao64,origem,"atualizadoEm") VALUES
 ('fixture-composicao-animal','fixture-animal','fixture-ho',64,'INFORMADA','2020-01-01');
SQL
snapshot_protegido() {
  psql "$url_antiga" -XAt -v ON_ERROR_STOP=1 -c "SELECT row_to_json(t) FROM (SELECT * FROM public.\"Produto\" WHERE id LIKE 'fixture-produto%' ORDER BY id) t UNION ALL SELECT row_to_json(t) FROM (SELECT id,nome,ativo,ordem FROM public.\"Categoria\" WHERE nome='Sanidade') t UNION ALL SELECT row_to_json(t) FROM (SELECT * FROM pecuaria.\"Raca\" WHERE id LIKE 'fixture-%' ORDER BY id) t UNION ALL SELECT row_to_json(t) FROM (SELECT * FROM pecuaria.\"GenitorExterno\" WHERE id='fixture-genitor') t UNION ALL SELECT row_to_json(t) FROM (SELECT * FROM pecuaria.\"ComposicaoGenitorExterno\" WHERE id='fixture-composicao-genitor') t UNION ALL SELECT row_to_json(t) FROM (SELECT * FROM pecuaria.\"Doenca\" WHERE id LIKE 'fixture-%' ORDER BY id) t UNION ALL SELECT row_to_json(t) FROM (SELECT * FROM pecuaria.\"OcorrenciaSanitaria\" WHERE id='fixture-ocorrencia') t UNION ALL SELECT row_to_json(t) FROM (SELECT * FROM pecuaria.\"Animal\" WHERE id='fixture-animal') t UNION ALL SELECT row_to_json(t) FROM (SELECT * FROM pecuaria.\"ComposicaoRacial\" WHERE id='fixture-composicao-animal') t;"
}
test "$(psql "$url_antiga" -XAt -c "SELECT count(*) FROM public.\"Produto\" WHERE id LIKE 'fixture-produto%'")" = 36
test "$(psql "$url_antiga" -XAt -c "SELECT count(*) FROM pecuaria.\"Raca\" WHERE id LIKE 'fixture-%'")" = 5
test "$(psql "$url_antiga" -XAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pecuaria.\"Animal\" a JOIN pecuaria.\"GenitorExterno\" g ON g.id=a.\"paiExternoId\" JOIN pecuaria.\"ComposicaoGenitorExterno\" cg ON cg.\"genitorId\"=g.id JOIN pecuaria.\"ComposicaoRacial\" ca ON ca.\"animalId\"=a.id WHERE a.id='fixture-animal' AND cg.\"racaId\"='fixture-ho' AND ca.\"racaId\"='fixture-ho'")" = 1
snapshot_protegido > "$base/protegido-antes"
DATABASE_URL="$url_antiga" DIRECT_URL="$url_antiga" pnpm --filter rionovo-server exec prisma migrate resolve --applied 20261124170000_base_unificada --schema "$base/nova/server/prisma/schema.prisma"
DATABASE_URL="$url_antiga" DIRECT_URL="$url_antiga" pnpm --filter rionovo-server exec prisma migrate deploy --schema "$base/nova/server/prisma/schema.prisma"
test "$(psql "$url_antiga" -XAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pecuaria.\"Doenca\" WHERE public.normalizar_nome_produto_v1(normalize(nome, NFC))='diarreia'")" = 1
test "$(psql "$url_antiga" -XAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pecuaria.\"OcorrenciaSanitaria\" o JOIN pecuaria.\"Doenca\" d ON d.id=o.\"doencaId\" WHERE o.id='fixture-ocorrencia' AND d.id='fixture-doenca' AND NOT d.ativo")" = 1
test "$(psql "$url_antiga" -XAt -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM pecuaria."Doenca"')" = 29
snapshot_protegido > "$base/protegido-depois"
diff -u "$base/protegido-antes" "$base/protegido-depois"
snapshot_catalogo "$url_antiga" 'to_jsonb(t)::text' > "$base/catalogo-depois-upgrade"
diff -u "$base/catalogo-antes-upgrade" "$base/catalogo-depois-upgrade"
test "$(psql "$url_antiga" -XAt -c "SELECT count(*) FROM public.\"Categoria\" c JOIN public.\"GrupoCategoria\" g ON g.id=c.\"grupoId\" WHERE c.nome='Sanidade' AND c.\"usoSanitario\" AND g.nome='Saúde do rebanho'")" = 1
dump_dados "$url_antiga" > "$base/antes-repeticao.sql"
psql "$url_antiga" -v ON_ERROR_STOP=1 -f server/prisma/migrations/20261124170100_cadastros_padrao/migration.sql > /dev/null
dump_dados "$url_antiga" > "$base/depois-repeticao.sql"
diff -u "$base/antes-repeticao.sql" "$base/depois-repeticao.sql"
dump_schema "$url_antiga" > "$base/upgrade.sql"
diff -u "$base/nova.sql" "$base/upgrade.sql"
# Uma identidade de raça inconsistente deve abortar a transação inteira.
psql "$url_antiga" -v ON_ERROR_STOP=1 -c 'UPDATE pecuaria."Raca" SET sigla = '\''ZZ'\'' WHERE id = '\''fixture-ho'\'';' > /dev/null
dump_dados "$url_antiga" > "$base/antes-conflito.sql"
if psql "$url_antiga" -v ON_ERROR_STOP=1 -f server/prisma/migrations/20261124170100_cadastros_padrao/migration.sql > "$base/conflito.log" 2>&1; then
  echo 'A colisão de raça deveria rejeitar a carga.' >&2
  exit 1
fi
grep -F "Identidade de raça conflitante" "$base/conflito.log" > /dev/null
dump_dados "$url_antiga" > "$base/depois-conflito.sql"
diff -u "$base/antes-conflito.sql" "$base/depois-conflito.sql"

# A expansão pública deve aceitar o mesmo legado que a carga original e preservar
# integralmente as referências e vínculos já instalados, inclusive os do DADOS777.
natureza=server/prisma/migrations/20261207185000_produto_servico/migration.sql
expansao=server/prisma/migrations/20261207190000_expansao_catalogo_publico/migration.sql
psql "$url_antiga" -v ON_ERROR_STOP=1 -f "$natureza" > /dev/null
psql "$url_antiga" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public."Produto" p
SET "produtoCatalogoId" = c.id, "nomeAlterado" = true
FROM public."ProdutoCatalogo" c
WHERE p.id='fixture-produto' AND c.fonte='IDEAGRI_DADOS000' AND c."codigoOrigem"='1000';
SQL
test "$(psql "$url_antiga" -XAt -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM public."Produto" WHERE id = '\''fixture-produto'\'' AND "produtoCatalogoId" IS NOT NULL')" = 1
snapshot_protegido > "$base/protegido-antes-expansao"
snapshot_catalogo "$url_antiga" "(to_jsonb(t) - 'servico')::text" | LC_ALL=C sort > "$base/catalogo-antes-expansao"

psql "$url_antiga" -v ON_ERROR_STOP=1 -f "$expansao" > /dev/null
psql "$url_antiga" -v ON_ERROR_STOP=1 <<'SQL'
DO $catalogo$
BEGIN
 IF (SELECT count(*) FROM public."ProdutoCatalogo" WHERE fonte='IDEAGRI_DADOS000' AND ativo) <> 10120
 OR (SELECT count(*) FROM public."ProdutoCatalogo" WHERE fonte='IDEAGRI_DADOS777' AND ativo) <> 7
 OR (SELECT count(*) FROM public."ProdutoCatalogo" WHERE fonte='IDEAGRI_DADOS000' AND servico) <> 1
 OR NOT EXISTS (SELECT 1 FROM public."ProdutoCatalogo" WHERE fonte='IDEAGRI_DADOS000'
   AND "codigoOrigem"='11123' AND servico AND nome='Agenda macro' AND "unidadeSugerida"='UN')
 OR (SELECT count(*) FROM public."ProdutoCatalogoPrincipioAtivo" l
     JOIN public."ProdutoCatalogo" p ON p.id=l."produtoCatalogoId"
     WHERE p.fonte='IDEAGRI_DADOS000' AND p."versaoCatalogo"=2) <> 8394
 OR NOT EXISTS (
   SELECT 1 FROM public."ProdutoCatalogo" p
   JOIN public."FabricanteProduto" f ON f.id=p."fabricanteId"
   JOIN public."ClassificacaoTecnicaProduto" c ON c.id=p."classificacaoTecnicaId"
   JOIN public."ProdutoCatalogoPrincipioAtivo" l ON l."produtoCatalogoId"=p.id
   JOIN public."PrincipioAtivo" a ON a.id=l."principioAtivoId"
   WHERE p.fonte='IDEAGRI_DADOS000' AND p."codigoOrigem"='3578' AND p.apresentacao='Balde 20 l'
     AND c.nome='Adjuvantes/Inseticidas' AND a."codigoOrigem"='561'
 )
 THEN RAISE EXCEPTION 'Expansão pública do catálogo incompleta ou divergente'; END IF;
END
$catalogo$;
SQL
# O Worker anterior ainda pode estar ativo quando a expansão termina.
psql "$url_antiga" -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
DO $rollout$
DECLARE
 referencia uuid;
 sitio integer;
BEGIN
 SELECT id INTO STRICT referencia FROM public."ProdutoCatalogo"
 WHERE fonte='IDEAGRI_DADOS000' AND "codigoOrigem"='11123';
 INSERT INTO public."Propriedade" (nome, "updatedAt") VALUES ('CI rollout catálogo', now()) RETURNING id INTO sitio;
 INSERT INTO public."Operacao" (id, tipo, data, "valorTotal", "propriedadeId", "updatedAt")
 VALUES ('fixture-rollout-operacao', 'COMPRA_ESTOQUE', CURRENT_DATE, 10, sitio, now());

 -- O INSERT antigo só informa o vínculo. A referência determina a natureza.
 INSERT INTO public."Produto" (id, nome, "produtoCatalogoId", "updatedAt")
 VALUES ('fixture-rollout-legado', 'CI Serviço legado', referencia, now());
 IF NOT EXISTS (SELECT 1 FROM public."Produto" WHERE id='fixture-rollout-legado' AND servico) THEN
   RAISE EXCEPTION 'O vínculo da adoção legada deve determinar a natureza do serviço';
 END IF;

 BEGIN
   INSERT INTO public."ItemOperacao" (id, "operacaoId", "produtoId", ordem, descricao, quantidade, unidade, "valorUnitario", "valorTotal", estocavel)
   VALUES ('fixture-rollout-item-fisico', 'fixture-rollout-operacao', 'fixture-rollout-legado', 1, 'CI Serviço', 1, 'un', 10, 10, true);
   RAISE EXCEPTION 'Um item estocável não pode apontar para serviço';
 EXCEPTION WHEN check_violation THEN
   IF SQLERRM <> 'Serviço não movimenta estoque físico' THEN RAISE; END IF;
 END;

 BEGIN
   INSERT INTO public."MovimentoEstoque" (id, "produtoId", tipo, origem, data, quantidade, "custoUnitario", "valorTotal", "propriedadeId", "updatedAt")
   VALUES ('fixture-rollout-entrada-servico', 'fixture-rollout-legado', 'ENTRADA', 'COMPRA', CURRENT_DATE, 1, 10, 10, sitio, now());
   RAISE EXCEPTION 'A entrada de serviço deve ser rejeitada pelo banco';
 EXCEPTION WHEN check_violation THEN
   IF SQLERRM <> 'Serviço não movimenta estoque físico' THEN RAISE; END IF;
 END;

 BEGIN
   UPDATE public."Produto" SET servico=false WHERE id='fixture-rollout-legado';
   RAISE EXCEPTION 'O PATCH não pode desmarcar o serviço herdado';
 EXCEPTION WHEN check_violation THEN
   IF SQLERRM <> 'A natureza do produto deve acompanhar a referência do catálogo' THEN RAISE; END IF;
 END;

 DELETE FROM public."Produto" WHERE id='fixture-rollout-legado';
 INSERT INTO public."Produto" (id, nome, "updatedAt")
 VALUES ('fixture-rollout-vinculo', 'CI Produto sem fatos', now());
 UPDATE public."Produto" SET "produtoCatalogoId"=referencia WHERE id='fixture-rollout-vinculo';
 IF NOT EXISTS (SELECT 1 FROM public."Produto" WHERE id='fixture-rollout-vinculo' AND servico) THEN
   RAISE EXCEPTION 'O vínculo posterior deve herdar a natureza do serviço';
 END IF;
 DELETE FROM public."Produto" WHERE id='fixture-rollout-vinculo';

 INSERT INTO public."Produto" (id, nome, "updatedAt")
 VALUES ('fixture-rollout-historico', 'CI Produto com fatos físicos', now());
 INSERT INTO public."MovimentoEstoque" (id, "produtoId", tipo, origem, data, quantidade, "custoUnitario", "valorTotal", "propriedadeId", "updatedAt")
 VALUES ('fixture-rollout-historico-fisico', 'fixture-rollout-historico', 'ENTRADA', 'COMPRA', CURRENT_DATE, 1, 10, 10, sitio, now());
 BEGIN
   UPDATE public."Produto" SET "produtoCatalogoId"=referencia WHERE id='fixture-rollout-historico';
   RAISE EXCEPTION 'O vínculo não pode reclassificar um produto com histórico físico';
 EXCEPTION WHEN check_violation THEN
   IF SQLERRM <> 'Produto com histórico de estoque não pode virar serviço' THEN RAISE; END IF;
 END;
END;
$rollout$;
ROLLBACK;
SQL
snapshot_protegido > "$base/protegido-depois-expansao"
diff -u "$base/protegido-antes-expansao" "$base/protegido-depois-expansao"
snapshot_catalogo "$url_antiga" "(to_jsonb(t) - 'servico')::text" | LC_ALL=C sort > "$base/catalogo-depois-expansao"
LC_ALL=C comm -23 "$base/catalogo-antes-expansao" "$base/catalogo-depois-expansao" > "$base/catalogo-alterado"
test ! -s "$base/catalogo-alterado"
# Uma revisão documental posterior permanece intacta na reaplicação.
psql "$url_antiga" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public."ProdutoCatalogo"
SET "conferenciaBula" = '{"fixtureCi":"curadoria posterior"}', "orientacaoBula" = '{"fixtureCi":"orientação posterior"}'
WHERE fonte='IDEAGRI_DADOS000' AND "codigoOrigem"='3578';
SQL
snapshot_catalogo "$url_antiga" 'to_jsonb(t)::text' > "$base/catalogo-expansao-antes-repeticao"
psql "$url_antiga" -v ON_ERROR_STOP=1 -f "$expansao" > /dev/null
snapshot_catalogo "$url_antiga" 'to_jsonb(t)::text' > "$base/catalogo-expansao-depois-repeticao"
diff -u "$base/catalogo-expansao-antes-repeticao" "$base/catalogo-expansao-depois-repeticao"


rejeitar_expansao_divergente() {
  snapshot_catalogo "$url_antiga" 'to_jsonb(t)::text' > "$base/catalogo-antes-conflito-expansao"
  if psql "$url_antiga" -v ON_ERROR_STOP=1 -f "$expansao" > "$base/conflito-expansao.log" 2>&1; then
    echo 'A expansão deveria rejeitar a referência pública divergente.' >&2
    exit 1
  fi
  grep -F "Referência pública DADOS000 divergente: 3578" "$base/conflito-expansao.log" > /dev/null
  snapshot_catalogo "$url_antiga" 'to_jsonb(t)::text' > "$base/catalogo-depois-conflito-expansao"
  diff -u "$base/catalogo-antes-conflito-expansao" "$base/catalogo-depois-conflito-expansao"
}

# Uma referência inativa deve abortar a reaplicação mesmo com outra chave ausente.
psql "$url_antiga" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public."ProdutoCatalogo" SET ativo=false
WHERE fonte='IDEAGRI_DADOS000' AND "codigoOrigem"='3578';
DELETE FROM public."ProdutoCatalogo"
WHERE fonte='IDEAGRI_DADOS000' AND "codigoOrigem"='3579';
SQL
rejeitar_expansao_divergente

# Com os valores do produto íntegros, uma ordem de princípio divergente também aborta.
psql "$url_antiga" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE public."ProdutoCatalogo" SET ativo=true
WHERE fonte='IDEAGRI_DADOS000' AND "codigoOrigem"='3578';
UPDATE public."ProdutoCatalogoPrincipioAtivo" l SET ordem=2
FROM public."ProdutoCatalogo" p
WHERE p.id=l."produtoCatalogoId" AND p.fonte='IDEAGRI_DADOS000' AND p."codigoOrigem"='3578' AND l.ordem=1;
SQL
rejeitar_expansao_divergente
