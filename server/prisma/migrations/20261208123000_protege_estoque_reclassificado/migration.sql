BEGIN;

CREATE FUNCTION public.produto_tem_sucessor_embalagem_v1(produto_id text) RETURNS boolean
LANGUAGE plpgsql VOLATILE
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('valorizacao-estoque:' || produto_id));
  -- A reclassificação altera esta linha antes de criar o sucessor. Se uma
  -- transação com snapshot fixo começou antes do corte, o lock impede o uso
  -- da versão anterior e o PostgreSQL pede nova tentativa.
  PERFORM 1 FROM public."Produto" WHERE id = produto_id FOR SHARE;
  RETURN EXISTS (
    SELECT 1 FROM public."Produto" WHERE "produtoAnteriorEmbalagemId" = produto_id
  );
END;
$$;

CREATE FUNCTION public.proteger_entrada_estoque_reclassificado_v1() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."produtoId" IS NOT DISTINCT FROM OLD."produtoId"
    AND NEW.tipo IS NOT DISTINCT FROM OLD.tipo AND NEW.quantidade IS NOT DISTINCT FROM OLD.quantidade
    AND NEW."reversaoDeId" IS NOT DISTINCT FROM OLD."reversaoDeId" THEN
    RETURN NEW;
  END IF;
  IF (NEW."reversaoDeId" IS NOT NULL OR NEW.tipo IN ('ENTRADA', 'AJUSTE') AND NEW.quantidade > 0)
    AND public.produto_tem_sucessor_embalagem_v1(NEW."produtoId") THEN
    RAISE EXCEPTION 'O cadastro anterior já teve seu estoque reclassificado. Regularize a entrada pelo cadastro sucessor.'
      USING ERRCODE = '23514', CONSTRAINT = 'MovimentoEstoque_entrada_predecessor_embalagem';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "MovimentoEstoque_entrada_predecessor_embalagem"
BEFORE INSERT OR UPDATE OF "produtoId", tipo, quantidade, "reversaoDeId" ON public."MovimentoEstoque"
FOR EACH ROW EXECUTE FUNCTION public.proteger_entrada_estoque_reclassificado_v1();

CREATE FUNCTION public.proteger_reativacao_produto_reclassificado_v1() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.ativo AND NOT OLD.ativo OR NEW.unidade IS DISTINCT FROM OLD.unidade) AND EXISTS (
    SELECT 1 FROM public."Produto" WHERE "produtoAnteriorEmbalagemId" = NEW.id
  ) THEN
    RAISE EXCEPTION 'O cadastro anterior conserva sua unidade e situação histórica. Use o produto que recebeu seu saldo.'
      USING ERRCODE = '23514', CONSTRAINT = 'Produto_reativacao_predecessor_embalagem';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Produto_reativacao_predecessor_embalagem"
BEFORE UPDATE OF ativo, unidade ON public."Produto"
FOR EACH ROW EXECUTE FUNCTION public.proteger_reativacao_produto_reclassificado_v1();

COMMIT;
