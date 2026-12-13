-- As colunas e a proteção são publicadas juntas, antes das referências de serviço.
BEGIN;

ALTER TABLE public."ProdutoCatalogo" ADD COLUMN servico boolean NOT NULL DEFAULT false;
ALTER TABLE public."Produto" ADD COLUMN servico boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.impedir_alteracao_natureza_catalogo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'A natureza da referência do catálogo é imutável' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER produto_catalogo_natureza_imutavel
BEFORE UPDATE OF servico ON public."ProdutoCatalogo"
FOR EACH ROW WHEN (OLD.servico IS DISTINCT FROM NEW.servico)
EXECUTE FUNCTION public.impedir_alteracao_natureza_catalogo();

CREATE FUNCTION public.fixar_natureza_produto() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  natureza_catalogo boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."produtoCatalogoId" IS NOT DISTINCT FROM OLD."produtoCatalogoId"
     AND NEW.servico IS NOT DISTINCT FROM OLD.servico THEN
    RETURN NEW;
  END IF;

  IF NEW."produtoCatalogoId" IS NOT NULL THEN
    SELECT servico INTO natureza_catalogo
    FROM public."ProdutoCatalogo"
    WHERE id = NEW."produtoCatalogoId";

    IF FOUND THEN
      IF TG_OP = 'INSERT' OR NEW."produtoCatalogoId" IS DISTINCT FROM OLD."produtoCatalogoId" THEN
        -- Versões anteriores do Worker gravam o vínculo sem informar a natureza.
        NEW.servico := natureza_catalogo;
      ELSIF NEW.servico IS DISTINCT FROM natureza_catalogo THEN
        RAISE EXCEPTION 'A natureza do produto deve acompanhar a referência do catálogo' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.servico AND NOT NEW.servico THEN
      RAISE EXCEPTION 'Um serviço não pode virar produto de estoque' USING ERRCODE = '23514';
    END IF;

    IF NEW.servico AND NOT OLD.servico AND (
      EXISTS (SELECT 1 FROM public."MovimentoEstoque" WHERE "produtoId" = OLD.id)
      OR EXISTS (SELECT 1 FROM public."ItemOperacao" WHERE "produtoId" = OLD.id AND estocavel)
    ) THEN
      RAISE EXCEPTION 'Produto com histórico de estoque não pode virar serviço' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER produto_natureza_catalogo
BEFORE INSERT OR UPDATE OF "produtoCatalogoId", servico ON public."Produto"
FOR EACH ROW EXECUTE FUNCTION public.fixar_natureza_produto();

CREATE FUNCTION public.impedir_estoque_de_servico() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  natureza_servico boolean;
BEGIN
  SELECT servico INTO natureza_servico
  FROM public."Produto"
  WHERE id = NEW."produtoId"
  FOR NO KEY UPDATE;

  IF natureza_servico THEN
    RAISE EXCEPTION 'Serviço não movimenta estoque físico' USING ERRCODE = '23514';
  END IF;

  -- A primeira ocorrência física deixa uma versão nova na linha do produto. Uma
  -- alteração de natureza concorrente sob snapshot antigo recebe conflito de
  -- serialização em vez de ignorar esse histórico.
  IF FOUND AND NOT EXISTS (
    SELECT 1 FROM public."MovimentoEstoque" WHERE "produtoId" = NEW."produtoId"
  ) AND NOT EXISTS (
    SELECT 1 FROM public."ItemOperacao" WHERE "produtoId" = NEW."produtoId" AND estocavel
  ) THEN
    UPDATE public."Produto" SET servico = false WHERE id = NEW."produtoId";
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER movimento_estoque_sem_servico
BEFORE INSERT OR UPDATE OF "produtoId" ON public."MovimentoEstoque"
FOR EACH ROW EXECUTE FUNCTION public.impedir_estoque_de_servico();

CREATE TRIGGER item_estocavel_sem_servico
BEFORE INSERT OR UPDATE OF "produtoId", estocavel ON public."ItemOperacao"
FOR EACH ROW WHEN (NEW."produtoId" IS NOT NULL AND NEW.estocavel)
EXECUTE FUNCTION public.impedir_estoque_de_servico();

COMMIT;
