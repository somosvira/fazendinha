BEGIN;

CREATE TYPE public."ModoEstoque" AS ENUM ('POR_SITIO', 'UNICO');

CREATE TABLE public."ConfiguracaoEstoque" (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  modo public."ModoEstoque" NOT NULL DEFAULT 'POR_SITIO',
  versao INTEGER NOT NULL DEFAULT 1 CHECK (versao > 0)
);
INSERT INTO public."ConfiguracaoEstoque" DEFAULT VALUES;

CREATE TABLE public."EstadoMinimoEstoqueFazenda" (
  "produtoId" TEXT PRIMARY KEY,
  abaixo BOOLEAN NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EstadoMinimoEstoqueFazenda_produtoId_fkey" FOREIGN KEY ("produtoId")
    REFERENCES public."Produto"(id) ON DELETE CASCADE ON UPDATE CASCADE
);

-- O padrão representa o mesmo saldo por sítio nas instalações existentes.
-- Movimentos legados de sítio nulo, documentos e metadados não são reescritos.
ALTER TABLE public."MovimentoEstoque" ADD COLUMN "estoqueUnico" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public."BaseValorizacaoEstoque" ADD COLUMN "estoqueUnico" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "MovimentoEstoque_estoqueUnico_produtoId_data_idx"
  ON public."MovimentoEstoque" ("estoqueUnico", "produtoId", data);
CREATE INDEX "BaseValorizacaoEstoque_estoqueUnico_produtoId_idx"
  ON public."BaseValorizacaoEstoque" ("estoqueUnico", "produtoId");
DROP INDEX public."BaseValorizacao_grupo_sitio";
CREATE UNIQUE INDEX "BaseValorizacao_grupo_sitio" ON public."BaseValorizacaoEstoque"
  ("produtoId", "propriedadeId", "partidaId") WHERE metodo = 'MEDIA_SALDO_V1' AND NOT "estoqueUnico";
CREATE UNIQUE INDEX "BaseValorizacao_grupo_fazenda" ON public."BaseValorizacaoEstoque"
  ("produtoId", "partidaId") WHERE metodo = 'MEDIA_SALDO_V1' AND "estoqueUnico";

-- A configuração e todas as origens impeditivas usam a mesma trava. Rascunhos
-- exclusivamente financeiros, cadastros e medições sem efeito ficam fora.
CREATE FUNCTION public.impedimentos_configuracao_estoque() RETURNS text[]
LANGUAGE sql STABLE AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN EXISTS (SELECT 1 FROM public."MovimentoEstoque") THEN 'MOVIMENTOS' END,
    CASE WHEN EXISTS (SELECT 1 FROM public."BaseValorizacaoEstoque") THEN 'BASES_VALORIZACAO' END,
    CASE WHEN EXISTS (SELECT 1 FROM public."PartidaProduto") THEN 'PARTIDAS' END,
    CASE WHEN EXISTS (
      SELECT 1 FROM public."RascunhoOperacao" r
      WHERE r.dados->'operacao'->>'tipo' IN ('COMPRA_ESTOQUE','INVENTARIO_INICIAL','AJUSTE_ESTOQUE','TRANSFERENCIA_ESTOQUE','BONIFICACAO','PRODUCAO')
      OR (r.dados->'operacao'->>'tipo' IN ('VENDA','DEVOLUCAO') AND jsonb_path_exists(r.dados,
        '$.operacao.itens[*] ? (@.estocavel == true || @.produtoId.type() == "string" || @.produtoCatalogoId.type() == "string")'))
    ) OR EXISTS (
      SELECT 1 FROM public."Operacao" o JOIN public."ItemOperacao" i ON i."operacaoId"=o.id
      WHERE o.status='RASCUNHO' AND i.estocavel
    ) THEN 'RASCUNHOS_ESTOQUE' END,
    CASE WHEN EXISTS (
      SELECT 1 FROM pecuaria."ItemConsumoDiario" i JOIN pecuaria."ConsumoDiario" d ON d.id=i."diaId"
      JOIN pecuaria."MesNutricao" m ON m.id=d."mesId"
      JOIN pecuaria."ConfiguracaoNutricao" c ON c.id=m."configuracaoId"
      WHERE c.modelo='PROVISORIO' AND m."revisadoEm" IS NULL AND d.situacao<>'EFETIVADO' AND i.prevista>0
    ) THEN 'CONSUMO_NUTRICIONAL_PENDENTE' END,
    CASE WHEN EXISTS (
      SELECT 1 FROM pecuaria."EnvioAplicacoesTablet" WHERE "revisadoEm" IS NULL
    ) THEN 'APLICACOES_PENDENTES' END
  ]::text[], NULL::text)
$$;

CREATE FUNCTION public.conferir_troca_modo_estoque() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A configuração de estoque da fazenda é obrigatória' USING ERRCODE='23514';
  END IF;
  IF NEW.modo IS DISTINCT FROM OLD.modo AND cardinality(public.impedimentos_configuracao_estoque()) > 0 THEN
    RAISE EXCEPTION 'O estoque já tem histórico ou pendências que impedem a troca de modo' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ConfiguracaoEstoque_conferir_troca"
  BEFORE UPDATE OR DELETE ON public."ConfiguracaoEstoque"
  FOR EACH ROW EXECUTE FUNCTION public.conferir_troca_modo_estoque();

CREATE FUNCTION public.ler_modo_estoque_bloqueado() RETURNS public."ModoEstoque"
LANGUAGE plpgsql AS $$
DECLARE vigente public."ModoEstoque";
BEGIN
  SELECT modo INTO STRICT vigente FROM public."ConfiguracaoEstoque" WHERE id=1 FOR SHARE;
  RETURN vigente;
END $$;

CREATE FUNCTION public.travar_modo_estoque() RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('fazendinha.modo_estoque', public.ler_modo_estoque_bloqueado()::text, true);
END $$;

CREATE FUNCTION public.conferir_escritor_estoque() RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE unico boolean;
BEGIN
  unico := public.ler_modo_estoque_bloqueado()='UNICO';
  IF unico AND current_setting('fazendinha.modo_estoque', true) IS DISTINCT FROM 'UNICO' THEN
    RAISE EXCEPTION 'Atualize o escritor para registrar no estoque único' USING ERRCODE='23514';
  END IF;
  RETURN unico;
END $$;

CREATE FUNCTION public.selar_estoque_movimento() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."estoqueUnico" IS DISTINCT FROM OLD."estoqueUnico" THEN
      RAISE EXCEPTION 'Identidade física de estoque é imutável' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  NEW."estoqueUnico" := public.conferir_escritor_estoque();
  IF NEW."estoqueUnico" AND (NEW."propriedadeId" IS NULL OR NEW.origem='TRANSFERENCIA') THEN
    RAISE EXCEPTION 'O estoque único exige sítio do fato e não recebe transferência entre sítios' USING ERRCODE='23514';
  END IF;
  IF NEW."estoqueUnico" AND NEW."reversaoDeId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."MovimentoEstoque" original WHERE original.id=NEW."reversaoDeId"
      AND original."estoqueUnico" AND original."produtoId"=NEW."produtoId" AND original."propriedadeId"=NEW."propriedadeId"
  ) THEN
    RAISE EXCEPTION 'Estorno exige o estoque e o sítio do fato original' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "MovimentoEstoque_00_selar_estoque"
  BEFORE INSERT OR UPDATE OF "estoqueUnico" ON public."MovimentoEstoque"
  FOR EACH ROW EXECUTE FUNCTION public.selar_estoque_movimento();

CREATE FUNCTION public.selar_estoque_base() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."estoqueUnico" := public.conferir_escritor_estoque();
  RETURN NEW;
END $$;
CREATE TRIGGER "BaseValorizacao_00_selar_estoque"
  BEFORE INSERT ON public."BaseValorizacaoEstoque"
  FOR EACH ROW EXECUTE FUNCTION public.selar_estoque_base();

CREATE FUNCTION public.travar_estoque_partida() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.conferir_escritor_estoque();
  RETURN NEW;
END $$;
CREATE TRIGGER "PartidaProduto_00_travar_estoque" BEFORE INSERT ON public."PartidaProduto"
  FOR EACH ROW EXECUTE FUNCTION public.travar_estoque_partida();
CREATE TRIGGER "AlocacaoPartidaEstoque_00_travar_estoque" BEFORE INSERT ON public."AlocacaoPartidaEstoque"
  FOR EACH ROW EXECUTE FUNCTION public.travar_estoque_partida();

CREATE FUNCTION public.travar_pendencia_estoque() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.ler_modo_estoque_bloqueado();
  RETURN NEW;
END $$;
CREATE TRIGGER "RascunhoOperacao_travar_estoque" BEFORE INSERT OR UPDATE OF dados ON public."RascunhoOperacao"
  FOR EACH ROW EXECUTE FUNCTION public.travar_pendencia_estoque();
-- Um escritor anterior pode classificar como não estocável uma venda no sítio B
-- mesmo com material adquirido em A. O item deve ser conferido antes do financeiro.
CREATE FUNCTION public.conferir_item_escritor_estoque() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public."Operacao" o WHERE o.id=NEW."operacaoId"
    AND o.status='CONFIRMADA' AND (NEW.estocavel OR o.tipo IN ('VENDA','DEVOLUCAO'))) THEN
    PERFORM public.conferir_escritor_estoque();
  ELSIF NEW.estocavel THEN
    PERFORM public.ler_modo_estoque_bloqueado();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ItemOperacao_travar_estoque" BEFORE INSERT OR UPDATE OF "produtoId", estocavel, "operacaoId" ON public."ItemOperacao"
  FOR EACH ROW WHEN (NEW.estocavel OR NEW."produtoId" IS NOT NULL)
  EXECUTE FUNCTION public.conferir_item_escritor_estoque();
CREATE TRIGGER "Operacao_travar_estoque" BEFORE UPDATE OF status ON public."Operacao"
  FOR EACH ROW WHEN (NEW.status = 'RASCUNHO') EXECUTE FUNCTION public.travar_pendencia_estoque();
CREATE TRIGGER "ItemConsumoDiario_travar_estoque" BEFORE INSERT OR UPDATE ON pecuaria."ItemConsumoDiario"
  FOR EACH ROW WHEN (NEW.prevista > 0) EXECUTE FUNCTION public.travar_pendencia_estoque();
CREATE TRIGGER "ConsumoDiario_travar_estoque" BEFORE UPDATE OF situacao ON pecuaria."ConsumoDiario"
  FOR EACH ROW WHEN (NEW.situacao <> 'EFETIVADO') EXECUTE FUNCTION public.travar_pendencia_estoque();
CREATE TRIGGER "MesNutricao_travar_estoque" BEFORE UPDATE OF "revisadoEm", "configuracaoId" ON pecuaria."MesNutricao"
  FOR EACH ROW WHEN (NEW."revisadoEm" IS NULL) EXECUTE FUNCTION public.travar_pendencia_estoque();
CREATE TRIGGER "EnvioAplicacoesTablet_travar_estoque" BEFORE INSERT OR UPDATE ON pecuaria."EnvioAplicacoesTablet"
  FOR EACH ROW WHEN (NEW."revisadoEm" IS NULL) EXECUTE FUNCTION public.travar_pendencia_estoque();

CREATE OR REPLACE FUNCTION public.conferir_base_valorizacao() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
  IF (NEW."metodo" IN ('MEDIA_SALDO_V1','CAMADAS_AQUISICAO_V2')) IS DISTINCT FROM (SELECT p."rastrearPartidas" FROM public."Produto" p WHERE p."id"=NEW."produtoId") THEN RAISE EXCEPTION 'método incompatível com produto' USING ERRCODE='23514'; END IF;
  IF NEW."partidaId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public."PartidaProduto" pp WHERE pp."id"=NEW."partidaId" AND pp."produtoId"=NEW."produtoId" AND pp."lotePrincipalId" IS NULL) THEN RAISE EXCEPTION 'grupo raiz incompatível' USING ERRCODE='23514'; END IF;
  IF NEW."baseOrigemId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public."BaseValorizacaoEstoque" b WHERE b."id"=NEW."baseOrigemId" AND b."produtoId"=NEW."produtoId" AND b."estoqueUnico"=NEW."estoqueUnico") THEN RAISE EXCEPTION 'base origem incompatível' USING ERRCODE='23514'; END IF;
  IF NEW."origemMovimentoId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public."MovimentoEstoque" m WHERE m."id"=NEW."origemMovimentoId" AND m."produtoId"=NEW."produtoId" AND m."estoqueUnico"=NEW."estoqueUnico" AND m."propriedadeId" IS NOT DISTINCT FROM NEW."propriedadeId" AND (m."tipo"='ENTRADA' OR (m."tipo"='AJUSTE' AND m."quantidade">0))) THEN RAISE EXCEPTION 'origem incompatível' USING ERRCODE='23514'; END IF;
  IF NEW."aberturaDocumentada" IS NOT NULL AND (NEW."corteAbertura" IS NULL OR NEW."disponivelDesde">NEW."corteAbertura" OR NOT (NEW."aberturaDocumentada" ?& ARRAY['chave','corte','referencia','motivo','evidencia','usuarioId','revisao'])) THEN RAISE EXCEPTION 'abertura exige corte e evidência' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.conferir_valorizacao_estoque() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE mid TEXT; m RECORD; base_registro RECORD; q NUMERIC; v NUMERIC; sinal INTEGER;
BEGIN
  -- Cada tabela tem um formato de registro próprio. Um CASE na mesma expressão
  -- resolve também os campos do ramo não escolhido e falha para MovimentoEstoque.
  IF TG_TABLE_NAME = 'MovimentoEstoque' THEN
    mid := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    mid := OLD."movimentoEstoqueId";
  ELSE
    mid := NEW."movimentoEstoqueId";
  END IF;
  SELECT * INTO m FROM public."MovimentoEstoque" WHERE "id"=mid;
  IF NOT FOUND OR m."metodoValorizacao"='LEGADO' THEN RETURN NULL; END IF;
  IF m."metodoValorizacao"='LEITE_FIFO_V1' THEN PERFORM pecuaria.conferir_movimento_leite(mid); RETURN NULL; END IF;
  IF m."propriedadeId" IS NULL THEN RAISE EXCEPTION 'movimento valorizado exige sítio' USING ERRCODE='23514'; END IF;
  IF m."metodoValorizacao" NOT IN ('MEDIA_SALDO_V1','FIFO_AQUISICAO_V1') THEN RAISE EXCEPTION 'método de valorização inválido'; END IF;
  sinal := CASE WHEN m."tipo"='SAIDA' THEN -1 ELSE 1 END;
  SELECT COALESCE(sum("quantidade"),0),COALESCE(sum("valorTotal"),0) INTO q,v FROM public."ParcelaValorizacaoEstoque" WHERE "movimentoEstoqueId"=mid;
  IF q<>sinal*m."quantidade" OR v<>sinal*m."valorTotal" THEN RAISE EXCEPTION 'parcelas não conciliam quantidade/valor do movimento %', mid USING ERRCODE='23514'; END IF;
  FOR base_registro IN SELECT DISTINCT base.* FROM public."BaseValorizacaoEstoque" base JOIN public."ParcelaValorizacaoEstoque" p ON p."baseId"=base."id" WHERE p."movimentoEstoqueId"=mid LOOP
    IF base_registro."produtoId"<>m."produtoId" OR base_registro."estoqueUnico" IS DISTINCT FROM m."estoqueUnico" OR (NOT m."estoqueUnico" AND base_registro."propriedadeId" IS DISTINCT FROM m."propriedadeId") OR base_registro."metodo"<>m."metodoValorizacao" OR base_registro."disponivelDesde">m."data" OR base_registro."corteAbertura">m."data" THEN RAISE EXCEPTION 'base incompatível com movimento %',mid USING ERRCODE='23514'; END IF;
    SELECT base_registro."quantidadeAbertura"+COALESCE(sum("quantidade"),0),base_registro."valorAbertura"+COALESCE(sum("valorTotal"),0) INTO q,v FROM public."ParcelaValorizacaoEstoque" WHERE "baseId"=base_registro."id";
    IF q<0 OR v<0 OR (q=0 AND v<>0) THEN RAISE EXCEPTION 'saldo residual de quantidade/valor inválido' USING ERRCODE='23514'; END IF;
    IF base_registro."partidaId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public."PartidaProduto" pp WHERE pp."id"=base_registro."partidaId" AND pp."produtoId"=base_registro."produtoId" AND pp."lotePrincipalId" IS NULL) THEN RAISE EXCEPTION 'base exige grupo raiz do produto' USING ERRCODE='23514'; END IF;
  END LOOP;
  IF m."metodoValorizacao"='MEDIA_SALDO_V1' AND EXISTS (
    SELECT 1 FROM public."ParcelaValorizacaoEstoque" p JOIN public."BaseValorizacaoEstoque" b ON b."id"=p."baseId"
    WHERE p."movimentoEstoqueId"=mid AND p."quantidade" <> sinal*COALESCE((SELECT sum(a."quantidade") FROM public."AlocacaoPartidaEstoque" a JOIN public."PartidaProduto" pp ON pp."id"=a."partidaId" WHERE a."movimentoEstoqueId"=mid AND COALESCE(pp."lotePrincipalId",pp."id")=b."partidaId"),0)
  ) THEN RAISE EXCEPTION 'parcelas monetárias divergem dos grupos físicos' USING ERRCODE='23514'; END IF;
  RETURN NULL;
END $$;

COMMIT;
