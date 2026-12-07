#!/usr/bin/env bash
set -euo pipefail
[[ ${CI:-} == true && ${GITHUB_ACTIONS:-} == true ]] || { echo "Ensaio exclusivo do CI externo." >&2; exit 1; }
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=ci PGPASSWORD=ci
temporario=$(mktemp -d)
trap 'rm -rf "$temporario"' EXIT
esquema="$temporario/prisma"
mkdir -p "$esquema/migrations"
cp server/prisma/schema.prisma "$esquema/"
cp server/prisma/migrations/migration_lock.toml "$esquema/migrations/"
for pasta in server/prisma/migrations/[0-9]*; do
  [[ $(basename "$pasta") < 20261207120000_modo_estoque ]] || break
  cp -R "$pasta" "$esquema/migrations/"
done

# O primeiro banco recebe a nova migration sobre um histórico com dois sítios.
createdb estoque_upgrade_ci
export DATABASE_URL='postgresql://ci:ci@127.0.0.1:5432/estoque_upgrade_ci'
export DIRECT_URL="$DATABASE_URL"
pnpm --filter rionovo-server exec prisma migrate deploy --schema "$esquema/schema.prisma"
psql "$DATABASE_URL" -Xv ON_ERROR_STOP=1 <<'SQL'
BEGIN;
INSERT INTO public."Propriedade" (id,nome,"updatedAt") VALUES (901,'QA A',now()),(902,'QA B',now());
INSERT INTO public."Produto" (id,nome,"rastrearPartidas","updatedAt") VALUES ('qa-insumo','QA insumo',true,now());
INSERT INTO public."PartidaProduto" (id,"produtoId",codigo,validade) VALUES ('qa-lote','qa-insumo','QA','2027-12-31');
INSERT INTO public."MovimentoEstoque" (id,"produtoId","propriedadeId",tipo,origem,data,quantidade,"custoUnitario","valorTotal","metodoValorizacao","updatedAt") VALUES
('qa-a','qa-insumo',901,'ENTRADA','COMPRA','2026-01-01',10,2,20,'MEDIA_SALDO_V1',now()),
('qa-b','qa-insumo',902,'ENTRADA','COMPRA','2026-01-01',5,4,20,'MEDIA_SALDO_V1',now());
INSERT INTO public."AlocacaoPartidaEstoque" (id,"movimentoEstoqueId","partidaId",quantidade) VALUES ('qa-al-a','qa-a','qa-lote',10),('qa-al-b','qa-b','qa-lote',5);
INSERT INTO public."BaseValorizacaoEstoque" (id,"produtoId","propriedadeId","partidaId",metodo,"disponivelDesde") VALUES
('qa-ba','qa-insumo',901,'qa-lote','MEDIA_SALDO_V1','2026-01-01'),('qa-bb','qa-insumo',902,'qa-lote','MEDIA_SALDO_V1','2026-01-01');
INSERT INTO public."ParcelaValorizacaoEstoque" (id,"movimentoEstoqueId","baseId",ordem,quantidade,"valorTotal") VALUES ('qa-pa','qa-a','qa-ba',0,10,20),('qa-pb','qa-b','qa-bb',0,5,20);
INSERT INTO public."MovimentoEstoque" (id,"produtoId","propriedadeId",tipo,origem,data,quantidade,"custoUnitario","valorTotal","metodoValorizacao","updatedAt",status,"reversaoDeId") VALUES
('qa-uso','qa-insumo',902,'SAIDA','AJUSTE_INVENTARIO','2026-01-02',1,4,4,'MEDIA_SALDO_V1',now(),'REVERTIDO',NULL),
('qa-estorno','qa-insumo',902,'ENTRADA','AJUSTE_INVENTARIO','2026-01-03',1,4,4,'MEDIA_SALDO_V1',now(),'CONFIRMADO','qa-uso');
INSERT INTO public."AlocacaoPartidaEstoque" (id,"movimentoEstoqueId","partidaId",quantidade) VALUES ('qa-al-u','qa-uso','qa-lote',1),('qa-al-e','qa-estorno','qa-lote',1);
INSERT INTO public."ParcelaValorizacaoEstoque" (id,"movimentoEstoqueId","baseId",ordem,quantidade,"valorTotal") VALUES ('qa-pu','qa-uso','qa-bb',0,-1,-4),('qa-pe','qa-estorno','qa-bb',0,1,4);
COMMIT;
SQL
historico() {
  psql "$DATABASE_URL" -XAtv ON_ERROR_STOP=1 <<'SQL'
SELECT id,"produtoId","propriedadeId",tipo,quantidade,"valorTotal",status,"reversaoDeId" FROM public."MovimentoEstoque" ORDER BY id;
SELECT id,"produtoId","propriedadeId","partidaId",metodo FROM public."BaseValorizacaoEstoque" ORDER BY id;
SELECT * FROM public."ParcelaValorizacaoEstoque" ORDER BY id;
SELECT * FROM public."AlocacaoPartidaEstoque" ORDER BY id;
SQL
}
historico > "$temporario/antes"
pnpm --filter rionovo-server exec prisma migrate deploy
historico > "$temporario/depois"
diff -u "$temporario/antes" "$temporario/depois"
test "$(psql "$DATABASE_URL" -XAtv ON_ERROR_STOP=1 -c 'SELECT modo FROM public."ConfiguracaoEstoque"')" = POR_SITIO
test "$(psql "$DATABASE_URL" -XAtv ON_ERROR_STOP=1 -c 'SELECT count(*) FROM public."MovimentoEstoque" WHERE "estoqueUnico"')" = 0

# O segundo representa uma instalação que ainda vai receber sua primeira compra.
createdb estoque_unico_ci
export DATABASE_URL='postgresql://ci:ci@127.0.0.1:5432/estoque_unico_ci'
export DIRECT_URL="$DATABASE_URL"
pnpm --filter rionovo-server exec prisma migrate deploy
ESTOQUE_UNICO_CI=1 pnpm --filter rionovo-server exec vitest run src/test/estoque-unico.integration.test.ts
