-- Contato de parceiros (telefone, e-mail, pessoa de contato) só para quem tem o
-- Financeiro, como no cadastro de parceiros. Nome e tipo seguem visíveis.
CREATE OR REPLACE VIEW ia.parceiros WITH (security_barrier = true) AS
  SELECT p.id, p.nome, p."nomeFantasia" AS nome_fantasia, p.tipo::text AS tipo,
    CASE WHEN e.financeiro THEN p.telefone END AS telefone, CASE WHEN e.financeiro THEN p.email END AS email,
    CASE WHEN e.financeiro THEN p."pessoaContato" END AS contato,
    p.cidade, p.uf, p.ativo
  FROM public."Parceiro" p JOIN ia_interno.escopo_atual e ON (e.estoque OR e.financeiro OR e.pecuaria);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'terrano_ia') THEN
    EXECUTE 'GRANT SELECT ON ia.parceiros TO terrano_ia';
  END IF;
END $$;
