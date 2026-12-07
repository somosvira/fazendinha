ALTER TABLE public."Produto" ADD COLUMN "servico" boolean NOT NULL DEFAULT false;

-- Inclui os caminhos de escrita de todos os domínios, mesmo fora do Financeiro.
CREATE FUNCTION public.impedir_estoque_de_servico() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public."Produto" WHERE id = NEW."produtoId" AND servico) THEN
    RAISE EXCEPTION 'Serviço não movimenta estoque físico' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER movimento_estoque_sem_servico
BEFORE INSERT OR UPDATE OF "produtoId" ON public."MovimentoEstoque"
FOR EACH ROW EXECUTE FUNCTION public.impedir_estoque_de_servico();
