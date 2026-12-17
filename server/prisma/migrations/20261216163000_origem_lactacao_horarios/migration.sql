-- O gatilho é compartilhado por tabelas diferentes. Tipar as linhas apenas no ramo da lactação.
CREATE OR REPLACE FUNCTION pecuaria.proteger_historico_origem_geral() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE ids text[]; animal_id text; inicio date; fim date; atual pecuaria."LactacaoAnimal"%ROWTYPE; anterior pecuaria."LactacaoAnimal"%ROWTYPE;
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
  anterior := OLD;
  SELECT * INTO atual FROM pecuaria."LactacaoAnimal" WHERE id=OLD.id;
  -- Uma aferição antes coberta por esta lactação não pode perder sua origem,
  -- mesmo quando ainda não há entrada confirmada nem participante individual.
  IF EXISTS (SELECT 1 FROM pecuaria."MedicaoGeralLeite" g JOIN pecuaria."SessaoOrdenha" s ON s.id=g."sessaoId"
   JOIN pecuaria."DiaProducaoLeite" d ON d.id=s."diaId"
   WHERE g."animaisOrigem" @> jsonb_build_array(OLD."animalId") AND pecuaria.ordenha_na_lactacao(anterior,d."dataOperacional",s.horario)
    AND (atual.id IS NULL OR atual."animalId"<>OLD."animalId" OR NOT pecuaria.ordenha_na_lactacao(atual,d."dataOperacional",s.horario))) THEN
   RAISE EXCEPTION 'Alteração retira lactação de origem geral guardada; regularize a aferição antes' USING ERRCODE='23514';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
