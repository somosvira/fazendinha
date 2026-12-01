BEGIN;

ALTER TABLE pecuaria."MaterialGenetico"
  ADD COLUMN nome TEXT,
  ADD COLUMN ativo BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public."Produto" ADD COLUMN "materialGeneticoId" TEXT;

UPDATE pecuaria."MaterialGenetico" m
SET nome = p.nome, ativo = p.ativo
FROM public."Produto" p
WHERE p.id = m."produtoId";

UPDATE public."Produto" p
SET "materialGeneticoId" = m.id
FROM pecuaria."MaterialGenetico" m
WHERE m."produtoId" = p.id;

DO $$
DECLARE
  materiais_legados BIGINT;
  vinculos_preenchidos BIGINT;
BEGIN
  SELECT count(*) INTO materiais_legados FROM pecuaria."MaterialGenetico";
  SELECT count(*) INTO vinculos_preenchidos FROM public."Produto" WHERE "materialGeneticoId" IS NOT NULL;

  IF materiais_legados <> vinculos_preenchidos OR EXISTS (
    SELECT 1
    FROM pecuaria."MaterialGenetico" m
    LEFT JOIN public."Produto" p ON p.id = m."produtoId"
    WHERE p."materialGeneticoId" IS DISTINCT FROM m.id
       OR m.nome IS DISTINCT FROM p.nome
       OR m.ativo IS DISTINCT FROM p.ativo
  ) THEN
    RAISE EXCEPTION 'O preenchimento do catálogo genético divergiu dos vínculos originais (% materiais, % produtos)', materiais_legados, vinculos_preenchidos;
  END IF;
END
$$;

ALTER TABLE pecuaria."MaterialGenetico"
  ALTER COLUMN nome SET NOT NULL,
  ALTER COLUMN "produtoId" DROP NOT NULL,
  DROP CONSTRAINT "MaterialGenetico_um_touro_chk",
  DROP CONSTRAINT "MaterialGenetico_produtoId_fkey",
  ADD CONSTRAINT "MaterialGenetico_touro_exclusivo_chk" CHECK ("touroId" IS NULL OR "touroExternoId" IS NULL),
  ADD CONSTRAINT "MaterialGenetico_nome_nao_vazio_chk" CHECK (btrim(nome) <> ''),
  ADD CONSTRAINT "MaterialGenetico_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES public."Produto" (id) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE public."Produto"
  ADD CONSTRAINT "Produto_materialGeneticoId_fkey" FOREIGN KEY ("materialGeneticoId") REFERENCES pecuaria."MaterialGenetico" (id) ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "MaterialGenetico_ativo_nome_idx" ON pecuaria."MaterialGenetico" (ativo, nome);
CREATE INDEX "Produto_materialGeneticoId_idx" ON public."Produto" ("materialGeneticoId");

-- Clientes anteriores criam primeiro o produto e enviam somente produtoId.
CREATE FUNCTION pecuaria.completar_material_legado() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  SELECT p.nome, p.ativo INTO STRICT NEW.nome, NEW.ativo
    FROM public."Produto" p WHERE p.id = NEW."produtoId";
  RETURN NEW;
END
$$;
CREATE TRIGGER completar_material_legado
BEFORE INSERT ON pecuaria."MaterialGenetico"
FOR EACH ROW WHEN (NEW.nome IS NULL AND NEW."produtoId" IS NOT NULL)
EXECUTE FUNCTION pecuaria.completar_material_legado();

CREATE FUNCTION pecuaria.vincular_produto_legado() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public."Produto" SET "materialGeneticoId" = NEW.id
   WHERE id = NEW."produtoId" AND ("materialGeneticoId" IS NULL OR "materialGeneticoId" = NEW.id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O produto já possui outra identidade genética';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER vincular_produto_legado
AFTER INSERT OR UPDATE OF "produtoId" ON pecuaria."MaterialGenetico"
FOR EACH ROW WHEN (NEW."produtoId" IS NOT NULL)
EXECUTE FUNCTION pecuaria.vincular_produto_legado();

COMMIT;
