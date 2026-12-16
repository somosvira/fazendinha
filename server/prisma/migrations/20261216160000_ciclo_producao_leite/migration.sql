BEGIN;
-- AlterTable
ALTER TABLE "pecuaria"."LactacaoAnimal" ADD COLUMN     "encerramentoHorario" TEXT,
ADD COLUMN     "encerramentoPorPartoId" TEXT,
ADD COLUMN     "encerramentoPropriedadeId" INTEGER,
ADD COLUMN     "inicioHorario" TEXT;

-- AlterTable
ALTER TABLE "pecuaria"."ConfiguracaoOrdenha" ADD COLUMN     "referenciaIndividualQuantidade" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "pecuaria"."ConfiguracaoAvisoSecagem" (
    "versao" INTEGER NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "antecedenciaDias" INTEGER NOT NULL DEFAULT 60,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criadoPorId" INTEGER NOT NULL,

    CONSTRAINT "ConfiguracaoAvisoSecagem_pkey" PRIMARY KEY ("versao")
);

-- CreateTable
CREATE TABLE "pecuaria"."TotalDiarioLeite" (
    "id" TEXT NOT NULL,
    "propriedadeId" INTEGER NOT NULL,
    "data" DATE NOT NULL,
    "litros" DECIMAL(14,3) NOT NULL,
    "litrosBezerreiro" DECIMAL(14,3),
    "referencia" TEXT,
    "versao" INTEGER NOT NULL DEFAULT 1,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "atualizadoPorId" INTEGER NOT NULL,

    CONSTRAINT "TotalDiarioLeite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TotalDiarioLeite_propriedadeId_data_key" ON "pecuaria"."TotalDiarioLeite"("propriedadeId", "data");

-- CreateIndex
CREATE UNIQUE INDEX "LactacaoAnimal_encerramentoPorPartoId_key" ON "pecuaria"."LactacaoAnimal"("encerramentoPorPartoId");

-- AddForeignKey
ALTER TABLE "pecuaria"."LactacaoAnimal" ADD CONSTRAINT "LactacaoAnimal_encerramentoPorPartoId_fkey" FOREIGN KEY ("encerramentoPorPartoId") REFERENCES "pecuaria"."PartoAnimal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."LactacaoAnimal" ADD CONSTRAINT "LactacaoAnimal_encerramentoPropriedadeId_fkey" FOREIGN KEY ("encerramentoPropriedadeId") REFERENCES public."Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."ConfiguracaoAvisoSecagem" ADD CONSTRAINT "ConfiguracaoAvisoSecagem_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES public."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."TotalDiarioLeite" ADD CONSTRAINT "TotalDiarioLeite_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES public."Propriedade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pecuaria"."TotalDiarioLeite" ADD CONSTRAINT "TotalDiarioLeite_atualizadoPorId_fkey" FOREIGN KEY ("atualizadoPorId") REFERENCES public."Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE pecuaria."LactacaoAnimal" ADD CONSTRAINT "LactacaoAnimal_horarios" CHECK (
  ("inicioHorario" IS NULL OR "inicioHorario" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') AND
  ("encerramentoHorario" IS NULL OR "encerramentoHorario" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') AND
  ("encerradaEm" IS NOT NULL OR ("encerramentoHorario" IS NULL AND "encerramentoPropriedadeId" IS NULL AND "encerramentoPorPartoId" IS NULL)) AND
  ("encerradaEm" IS DISTINCT FROM inicio OR "encerramentoHorario" IS NULL OR "inicioHorario" IS NULL OR "encerramentoHorario" >= "inicioHorario")
);
ALTER TABLE pecuaria."ConfiguracaoOrdenha" ADD CONSTRAINT "ConfiguracaoOrdenha_referencia_check"
  CHECK ("referenciaIndividualQuantidade" > 0);
ALTER TABLE pecuaria."ConfiguracaoAvisoSecagem" ADD CONSTRAINT "ConfiguracaoAvisoSecagem_valores"
  CHECK (versao > 0 AND "antecedenciaDias" BETWEEN 1 AND 365);
ALTER TABLE pecuaria."TotalDiarioLeite" ADD CONSTRAINT "TotalDiarioLeite_medidas"
  CHECK (versao > 0 AND litros >= 0 AND ("litrosBezerreiro" IS NULL OR "litrosBezerreiro" BETWEEN 0 AND litros));
ALTER TABLE pecuaria."NecessidadeReprodutiva" DROP CONSTRAINT "NecessidadeReprodutiva_tipo_check",
  ADD CONSTRAINT "NecessidadeReprodutiva_tipo_check" CHECK (tipo IN (
   'DISPOSITIVO_SEM_RETIRADA','ETAPA_VENCIDA','TENTATIVA_APOS_PREPARO','AGENDAMENTO_INCOMPLETO',
   'DG_VENCIDO','RECONFIRMACAO_VENCIDA','RETORNO_VENCIDO','APTA_SEM_ENCAMINHAMENTO',
   'AVALIACAO_NECESSARIA','AVALIACAO_DESATUALIZADA','SECAGEM_PREVISTA'));

-- O corte de meio-dia vale apenas para a média. Uma ordenha anterior à
-- secagem no mesmo dia continua válida. Sem hora, preservar o corte pela data.
CREATE FUNCTION pecuaria.ordenha_na_lactacao(l pecuaria."LactacaoAnimal", dia date, hora text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(
    (l.inicio < dia OR (l.inicio = dia AND (hora IS NULL OR l."inicioHorario" IS NULL OR hora >= l."inicioHorario")))
    AND (l."encerradaEm" IS NULL OR l."encerradaEm" > dia OR
         (l."encerradaEm" = dia AND hora IS NOT NULL AND hora < l."encerramentoHorario")), false)
$$;

CREATE OR REPLACE FUNCTION pecuaria.conferir_historico_origem_geral(animal_id text, inicio date DEFAULT NULL::date, fim date DEFAULT NULL::date) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE fato record; animal record; local_id text; finalidade_id text; n integer; evidencia jsonb;
BEGIN
 FOR fato IN SELECT g.id,d."propriedadeId",d."dataOperacional" dia,s.horario
  FROM pecuaria."MedicaoGeralLeite" g JOIN pecuaria."SessaoOrdenha" s ON s.id=g."sessaoId"
  JOIN pecuaria."DiaProducaoLeite" d ON d.id=s."diaId"
  WHERE g."animaisOrigem" @> jsonb_build_array(animal_id)
   AND (inicio IS NULL OR d."dataOperacional">=inicio) AND (fim IS NULL OR d."dataOperacional"<fim)
 LOOP
  SELECT * INTO animal FROM pecuaria."Animal" WHERE id=animal_id;
  IF NOT FOUND OR animal.sexo<>'F' OR animal."dataNascimento">fato.dia OR animal."dataEntrada">fato.dia
   OR EXISTS (SELECT 1 FROM pecuaria."BaixaAnimal" b WHERE b."animalId"=animal_id AND b."estornadaEm" IS NULL AND b.data<fato.dia) THEN
   RAISE EXCEPTION 'Alteração invalida animal ou data de origem geral; regularize a aferição e suas confirmações' USING ERRCODE='23514';
  END IF;
  SELECT count(*),min(l.id) INTO n,local_id FROM pecuaria."LocalizacaoAnimal" l
   WHERE l."animalId"=animal_id AND l.desde<=fato.dia AND (l.ate IS NULL OR l.ate>fato.dia OR EXISTS (
    SELECT 1 FROM pecuaria."BaixaAnimal" b WHERE b."animalId"=animal_id AND b."estornadaEm" IS NULL AND b.data=fato.dia AND b."localizacaoFechadaId"=l.id));
  IF n<>1 OR NOT EXISTS (SELECT 1 FROM pecuaria."LocalizacaoAnimal" WHERE id=local_id AND "propriedadeId"=fato."propriedadeId") THEN
   RAISE EXCEPTION 'Alteração invalida sítio de origem geral; regularize a aferição e suas confirmações' USING ERRCODE='23514';
  END IF;
  SELECT count(*),min(f.id) INTO n,finalidade_id FROM pecuaria."finalidades_producao_na_data"(animal_id,fato.dia) f;
  IF n<>1 OR NOT EXISTS (SELECT 1 FROM pecuaria."finalidades_producao_na_data"(animal_id,fato.dia) f WHERE f.aptidao='LEITE') THEN
   RAISE EXCEPTION 'Alteração invalida finalidade Leite de origem geral; regularize a aferição e suas confirmações' USING ERRCODE='23514';
  END IF;
  SELECT count(*) INTO n FROM pecuaria."LactacaoAnimal" l WHERE l."animalId"=animal_id AND pecuaria.ordenha_na_lactacao(l,fato.dia,fato.horario);
  IF n>1 OR n=0 AND EXISTS (SELECT 1 FROM pecuaria."LactacaoAnimal" l WHERE l."animalId"=animal_id AND l."encerradaEm"<=fato.dia) THEN
   RAISE EXCEPTION 'Alteração invalida lactação de origem geral; regularize a aferição e suas confirmações' USING ERRCODE='23514';
  END IF;
  -- Somente entradas ainda confirmadas exigem a identidade da evidência congelada.
  FOR evidencia IN SELECT a FROM pecuaria."EntradaProducaoLeite" e
   CROSS JOIN LATERAL jsonb_array_elements(e.snapshot->'animaisOrigem') a
   WHERE e."medicaoGeralId"=fato.id AND e.status='CONFIRMADA' AND a->>'animalId'=animal_id
  LOOP
   IF evidencia->>'finalidadeId' IS DISTINCT FROM finalidade_id OR evidencia->>'localizacaoId' IS DISTINCT FROM local_id
    OR evidencia->>'lactacaoId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pecuaria."LactacaoAnimal" l
     WHERE l.id=evidencia->>'lactacaoId' AND l."animalId"=animal_id AND pecuaria.ordenha_na_lactacao(l,fato.dia,fato.horario)) THEN
    RAISE EXCEPTION 'Alteração retira evidência de origem geral confirmada; regularize a entrada antes' USING ERRCODE='23514';
   END IF;
  END LOOP;
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION pecuaria.proteger_historico_origem_geral() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE ids text[]; animal_id text; inicio date; fim date; atual record;
BEGIN
 IF TG_TABLE_NAME='Animal' THEN
  IF TG_OP='UPDATE' AND ROW(NEW.id,NEW.sexo,NEW."dataNascimento",NEW."dataEntrada") IS NOT DISTINCT FROM ROW(OLD.id,OLD.sexo,OLD."dataNascimento",OLD."dataEntrada") THEN RETURN NEW; END IF;
  IF TG_OP='DELETE' THEN ids:=ARRAY[OLD.id]; ELSE ids:=ARRAY[OLD.id,NEW.id]; END IF;
 ELSE
  IF TG_OP='INSERT' THEN ids:=ARRAY[NEW."animalId"];
  ELSIF TG_OP='DELETE' THEN ids:=ARRAY[OLD."animalId"]; ELSE ids:=ARRAY[OLD."animalId",NEW."animalId"]; END IF;
 END IF;
 IF TG_TABLE_NAME='FinalidadeAnimal' THEN
  inicio:=CASE WHEN TG_OP='INSERT' THEN NEW.desde WHEN TG_OP='DELETE' THEN OLD.desde ELSE LEAST(OLD.desde,NEW.desde) END;
  fim:=CASE WHEN TG_OP='INSERT' THEN NEW.ate WHEN TG_OP='DELETE' THEN OLD.ate WHEN OLD.ate IS NULL OR NEW.ate IS NULL THEN NULL ELSE GREATEST(OLD.ate,NEW.ate) END;
  IF TG_OP='UPDATE' AND ROW(OLD."animalId",OLD.aptidao,OLD.desde) IS NOT DISTINCT FROM ROW(NEW."animalId",NEW.aptidao,NEW.desde) THEN
   inicio:=LEAST(COALESCE(OLD.ate,'infinity'::date),COALESCE(NEW.ate,'infinity'::date));
   fim:=GREATEST(COALESCE(OLD.ate,'infinity'::date),COALESCE(NEW.ate,'infinity'::date));
  END IF;
 END IF;
 FOR animal_id IN SELECT DISTINCT unnest(ids) LOOP
  PERFORM pecuaria.conferir_historico_origem_geral(animal_id,inicio,fim);
 END LOOP;
 IF TG_TABLE_NAME='LactacaoAnimal' AND TG_OP<>'INSERT' THEN
  SELECT * INTO atual FROM pecuaria."LactacaoAnimal" WHERE id=OLD.id;
  -- Uma aferição antes coberta por esta lactação não pode perder sua origem,
  -- mesmo quando ainda não há entrada confirmada nem participante individual.
  IF EXISTS (SELECT 1 FROM pecuaria."MedicaoGeralLeite" g JOIN pecuaria."SessaoOrdenha" s ON s.id=g."sessaoId"
   JOIN pecuaria."DiaProducaoLeite" d ON d.id=s."diaId"
   WHERE g."animaisOrigem" @> jsonb_build_array(OLD."animalId") AND pecuaria.ordenha_na_lactacao(OLD::pecuaria."LactacaoAnimal",d."dataOperacional",s.horario)
    AND (atual.id IS NULL OR atual."animalId"<>OLD."animalId" OR NOT pecuaria.ordenha_na_lactacao(atual::pecuaria."LactacaoAnimal",d."dataOperacional",s.horario))) THEN
   RAISE EXCEPTION 'Alteração retira lactação de origem geral guardada; regularize a aferição antes' USING ERRCODE='23514';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION pecuaria.conferir_conjunto_parcelas_leite() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE sid text; g record; contexto record; p jsonb; animal_id text;
BEGIN
 IF TG_TABLE_NAME='EntradaProducaoLeite' THEN
  IF NEW."medicaoGeralId" IS NULL OR NEW.status<>'CONFIRMADA' THEN RETURN NEW; END IF;
  SELECT * INTO g FROM pecuaria."MedicaoGeralLeite" WHERE id=NEW."medicaoGeralId";
  IF g."criterioColostroSnapshot" IS NOT NULL AND (
   NEW.snapshot->'recipiente' IS DISTINCT FROM COALESCE(to_jsonb(g.recipiente),'null'::jsonb)
   OR NEW.snapshot->'tanqueId' IS DISTINCT FROM COALESCE(to_jsonb(g."tanqueId"),'null'::jsonb)
   OR NEW.snapshot->'natureza' IS DISTINCT FROM to_jsonb(g.natureza)
   OR NEW.snapshot->'declaracaoDireta' IS DISTINCT FROM COALESCE(g."declaracaoDireta",'null'::jsonb)
   OR NEW.snapshot->'criterioColostroSnapshot' IS DISTINCT FROM g."criterioColostroSnapshot"
   OR NEW.snapshot->'primeiraOrdenhaColostro' IS DISTINCT FROM COALESCE(to_jsonb(g."primeiraOrdenhaColostro"),'null'::jsonb))
  THEN RAISE EXCEPTION 'origem confirmada deve preservar recipiente, natureza e declaração da parcela' USING ERRCODE='23514'; END IF;
  sid:=g."sessaoId";
 ELSE
  sid:=NEW."sessaoId";
 END IF;
 PERFORM id FROM pecuaria."SessaoOrdenha" WHERE id=sid FOR NO KEY UPDATE;
 IF EXISTS (SELECT 1 FROM pecuaria."MedicaoGeralLeite" a JOIN pecuaria."MedicaoGeralLeite" b ON a."sessaoId"=b."sessaoId" AND a.id<>b.id
  WHERE a."sessaoId"=sid AND ((a."tanqueId" IS NOT NULL AND EXISTS (SELECT 1 FROM pecuaria."TanqueLeite" ta JOIN pecuaria."TanqueLeite" tb ON ta."propriedadeId"=tb."propriedadeId" AND ta."identidadeId"=tb."identidadeId" WHERE ta.id=a."tanqueId" AND tb.id=b."tanqueId")) OR
   (a."tanqueId" IS NULL AND b."tanqueId" IS NULL AND lower(trim(a.recipiente))=lower(trim(b.recipiente)))))
 THEN RAISE EXCEPTION 'cada parcela exige um recipiente físico distinto na ordenha' USING ERRCODE='23514'; END IF;
 FOR g IN SELECT * FROM pecuaria."MedicaoGeralLeite" WHERE "sessaoId"=sid AND "criterioColostroSnapshot" IS NOT NULL LOOP
  SELECT d."propriedadeId",d."dataOperacional",c."criterioColostro",s.horario INTO contexto FROM pecuaria."SessaoOrdenha" s JOIN pecuaria."DiaProducaoLeite" d ON d.id=s."diaId" JOIN pecuaria."ConfiguracaoOrdenha" c ON c.id=d."configuracaoId" WHERE s.id=sid;
  IF g.natureza='COLOSTRO' AND g."primeiraOrdenhaColostro" IS TRUE AND EXISTS (
   SELECT 1 FROM jsonb_array_elements(g."criterioColostroSnapshot"->'partos') atual
    JOIN pecuaria."MedicaoGeralLeite" outra ON outra.id<>g.id AND outra.natureza='COLOSTRO' AND outra."primeiraOrdenhaColostro" IS TRUE
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(outra."criterioColostroSnapshot"->'partos','[]'::jsonb)) anterior
   WHERE atual->>'id'=anterior->>'id' AND atual->>'animalId'=anterior->>'animalId')
  THEN RAISE EXCEPTION 'primeira ordenha do parto já declarada em outra parcela' USING ERRCODE='23514'; END IF;
  FOR p IN SELECT value FROM jsonb_array_elements(g."criterioColostroSnapshot"->'partos') LOOP
   IF NOT EXISTS (SELECT 1 FROM pecuaria."PartoAnimal" pa JOIN pecuaria."LactacaoAnimal" l ON l."partoId"=pa.id AND l."animalId"=pa."animalId"
    WHERE pa.id=p->>'id' AND pa."animalId"=p->>'animalId' AND pa.versao=(p->>'versao')::integer AND pa.data=(p->>'data')::date
     AND pa.status='VALIDO' AND pa."propriedadeId"=contexto."propriedadeId" AND pa.data<=contexto."dataOperacional"
     AND l.inicio=pa.data AND pecuaria.ordenha_na_lactacao(l,contexto."dataOperacional",contexto.horario)
     AND g."animaisOrigem" @> jsonb_build_array(pa."animalId"))
   THEN RAISE EXCEPTION 'contexto de colostro exige parto real e lactação histórica comprovada' USING ERRCODE='23514'; END IF;
  END LOOP;
  IF g.natureza IN ('NAO_COMERCIAL','COLOSTRO') AND g."declaracaoDireta" IS NULL AND jsonb_array_length(g."animaisOrigem")=0 THEN RAISE EXCEPTION 'origens desconhecidas exigem declaração direta justificada' USING ERRCODE='23514'; END IF;
  IF g.natureza='COLOSTRO' AND g."declaracaoDireta" IS NULL THEN
   IF contexto."criterioColostro" IS NULL OR (contexto."criterioColostro"->>'tipo'='PRIMEIRA_ORDENHA' AND g."primeiraOrdenhaColostro" IS DISTINCT FROM true) THEN RAISE EXCEPTION 'colostro exige critério vigente e declaração explícita da primeira ordenha' USING ERRCODE='23514'; END IF;
   FOR animal_id IN SELECT jsonb_array_elements_text(g."animaisOrigem") LOOP
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(g."criterioColostroSnapshot"->'partos') pa WHERE pa->>'animalId'=animal_id
     AND (pa->>'data')::date<=contexto."dataOperacional" AND (contexto."criterioColostro"->>'tipo'='PRIMEIRA_ORDENHA' OR contexto."dataOperacional"<(pa->>'data')::date+(contexto."criterioColostro"->>'dias')::integer))
    THEN RAISE EXCEPTION 'animal sem parto compatível exige declaração direta' USING ERRCODE='23514'; END IF;
   END LOOP;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION pecuaria.proteger_partos_parcelas_leite() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE animal_id text; ids text[]; g record; p jsonb;
BEGIN
 IF TG_OP='DELETE' THEN ids:=ARRAY[OLD."animalId"]; ELSE ids:=ARRAY[OLD."animalId",NEW."animalId"]; END IF;
 FOREACH animal_id IN ARRAY ids LOOP
 FOR g IN SELECT md.*,d."propriedadeId",d."dataOperacional",s.horario FROM pecuaria."MedicaoGeralLeite" md
  JOIN pecuaria."SessaoOrdenha" s ON s.id=md."sessaoId" JOIN pecuaria."DiaProducaoLeite" d ON d.id=s."diaId"
  WHERE md."animaisOrigem" @> jsonb_build_array(animal_id) AND md."criterioColostroSnapshot" IS NOT NULL LOOP
  FOR p IN SELECT value FROM jsonb_array_elements(g."criterioColostroSnapshot"->'partos') WHERE value->>'animalId'=animal_id LOOP
   IF NOT EXISTS (SELECT 1 FROM pecuaria."PartoAnimal" pa JOIN pecuaria."LactacaoAnimal" l ON l."partoId"=pa.id AND l."animalId"=pa."animalId"
    WHERE pa.id=p->>'id' AND pa.versao=(p->>'versao')::integer AND pa."animalId"=animal_id AND pa.data=(p->>'data')::date
     AND pa.status='VALIDO' AND pa."propriedadeId"=g."propriedadeId" AND l.inicio=pa.data
     AND pecuaria.ordenha_na_lactacao(l,g."dataOperacional",g.horario))
   THEN RAISE EXCEPTION 'alteração retira evidência de colostro; regularize a parcela e sua confirmação' USING ERRCODE='23514'; END IF;
  END LOOP;
 END LOOP;
 END LOOP;
 RETURN NULL;
END $$;

COMMIT;
