"""Ensaia o executor com fixtures isoladas e rollback no PostgreSQL local autorizado."""
import argparse
import os
import subprocess
import time
import uuid
from manifesto import SQL

FIXTURES = r"""
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
DO $teste$
BEGIN
  IF current_database() <> 'fazendinha_seedatev3'
    OR current_setting('neon.project_id', true) IS NOT NULL THEN
    RAISE EXCEPTION 'Apenas PostgreSQL local fazendinha_seedatev3';
  END IF;
END $teste$;
ALTER TABLE public."Produto" ADD COLUMN IF NOT EXISTS servico boolean NOT NULL DEFAULT false;

CREATE TEMP TABLE carga_teste_dados ON COMMIT DROP AS
SELECT 'teste-carga-' || gen_random_uuid()::text prefixo,
       (SELECT min(id) FROM public."Usuario" WHERE status='ATIVO') autor,
       (SELECT count(*) FROM public."MovimentoEstoque") movimentos,
       (SELECT count(*) FROM public."ItemOperacao") itens,
       (SELECT count(*) FROM public."PartidaProduto") partidas;

INSERT INTO public."GrupoCategoria" (id,nome) SELECT prefixo, prefixo FROM carga_teste_dados;
INSERT INTO public."Categoria" (id,nome,"grupoId","usoSanitario","usoNutricional")
SELECT prefixo,prefixo,prefixo,true,true FROM carga_teste_dados;
INSERT INTO public."ProdutoCatalogo"
  (id,fonte,"codigoOrigem",nome,"nomeNormalizado",apresentacao,"unidadeSugerida","usoSanitario","usoNutricional","versaoCatalogo")
SELECT gen_random_uuid(),'IDEAGRI_DADOS000',prefixo || '-adotar', prefixo || '-adotar',prefixo || '-adotar','Frasco 2 ml','ML'::public."UnidadeMedida",true,true,1
FROM carga_teste_dados
UNION ALL
SELECT gen_random_uuid(),'IDEAGRI_DADOS777',prefixo || '-associar', prefixo || '-associar',prefixo || '-associar',null,'ML'::public."UnidadeMedida",true,true,1
FROM carga_teste_dados;
INSERT INTO public."Produto" (id,nome,"categoriaId","updatedAt")
SELECT prefixo,prefixo || '-nome historico',prefixo,now() FROM carga_teste_dados;
INSERT INTO pecuaria."VinculoImportacaoPecuaria"
  (id,"bancoOrigem","tabelaOrigem","chaveOrigem","entidadeDestino","destinoId","hashOrigem")
SELECT prefixo,'IDEAGRI:FAZENDA:777','PRODUTO',prefixo || '-associar','Produto',prefixo,'hash-historico'
FROM carga_teste_dados;

CREATE TEMP TABLE carga_teste_linhas ON COMMIT DROP AS
SELECT jsonb_build_object('chave',c.fonte || '/' || c."codigoOrigem",
  'acao', CASE WHEN c.fonte='IDEAGRI_DADOS000' THEN 'ADOTAR' ELSE 'ASSOCIAR' END,
  'motivo','teste','hashLinha',prefixo || c.fonte,'meta',jsonb_build_object('codigo',c."codigoOrigem",'fonte',c.fonte),
  'destino',jsonb_build_object(
    'nome',CASE WHEN c.fonte='IDEAGRI_DADOS000' THEN c.nome || ' (' || c.apresentacao || ')' ELSE p.nome END,
    'unidade',CASE WHEN c.fonte='IDEAGRI_DADOS000' THEN 'ML' ELSE 'UN' END,
    'categoriaId',prefixo,'categoriaNome',prefixo,'categoriaGrupoId',prefixo,
    'usoSanitario',true,'usoNutricional',true,'usoGenetico',false,
    'referenciaId',c.id,'impressaoReferencia',md5((to_jsonb(c)-'servico')::text),
    'produtoId',p.id,'vinculoOrigemId',p.id,
    'vinculoOrigemHash',CASE WHEN p.id IS NOT NULL THEN 'hash-historico' END,
    'impressaoProduto',md5((to_jsonb(p)-'servico'-'produtoCatalogoId'-'nomeAlterado'-'updatedAt')::text))) AS linha
FROM carga_teste_dados
JOIN public."ProdutoCatalogo" c ON c."codigoOrigem" LIKE prefixo || '%'
LEFT JOIN public."Produto" p ON p.id=prefixo AND c.fonte='IDEAGRI_DADOS777'
UNION ALL
SELECT jsonb_build_object('chave','IDEAGRI_DADOS777/' || prefixo || '-servico','acao','CADASTRAR',
  'motivo','teste','hashLinha',prefixo || '-servico','meta',jsonb_build_object('codigo',prefixo || '-servico','fonte','IDEAGRI_DADOS777'),
  'destino',jsonb_build_object('nome',prefixo || '-servico','unidade','UN','codigoReferencia','IDEAGRI_DADOS777/' || prefixo || '-servico',
    'categoriaId',prefixo || '-provisoria','categoriaNome',prefixo || '-provisoria','categoriaProvisoria',true,'servico',true,
    'usoSanitario',false,'usoNutricional',false,'usoGenetico',false))
FROM carga_teste_dados;

SELECT set_config('carga_teste.lote', jsonb_build_object(
  'alvo',jsonb_build_object('database','fazendinha_seedatev3'), 'autor','teste operacional','usuarioId',autor,'numero',99,
  'esperadasDados000',(SELECT count(*) FROM public."ProdutoCatalogo" WHERE ativo AND fonte='IDEAGRI_DADOS000'),
  'esperadasDados777',(SELECT count(*) FROM public."ProdutoCatalogo" WHERE ativo AND fonte='IDEAGRI_DADOS777'),
  'linhas',(SELECT jsonb_agg(linha ORDER BY linha->>'acao') FROM carga_teste_linhas)
)::text, true) IS NOT NULL AS preparado FROM carga_teste_dados;
"""

CONFERIR = r"""
DO $teste$
DECLARE
  d carga_teste_dados%ROWTYPE;
BEGIN
  SELECT * INTO d FROM carga_teste_dados;
  IF (SELECT count(*) FROM carga_teste_resultado WHERE situacao='CONFIRMADO') <> 3
    OR (SELECT count(*) FROM public."Produto" WHERE nome LIKE d.prefixo || '%') <> 3
    OR (SELECT count(*) FROM public."AuditoriaFinanceira" WHERE "estadoPosterior"->>'hashLinha' LIKE d.prefixo || '%') <> 3
    OR (SELECT count(*) FROM public."AuditoriaFinanceira" WHERE entidade='Categoria' AND "entidadeId"=d.prefixo || '-provisoria') <> 1
    OR (SELECT count(*) FROM pecuaria."VinculoImportacaoPecuaria" WHERE "chaveOrigem" LIKE d.prefixo || '%') <> 2
    OR (SELECT count(*) FROM public."MovimentoEstoque") <> d.movimentos
    OR (SELECT count(*) FROM public."ItemOperacao") <> d.itens
    OR (SELECT count(*) FROM public."PartidaProduto") <> d.partidas THEN
    RAISE EXCEPTION 'Contagens de integração divergentes';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."Produto" WHERE id=d.prefixo AND unidade='UN' AND "nomeAlterado"
       AND nome=d.prefixo || '-nome historico' AND NOT "usoSanitario" AND NOT servico) THEN
    RAISE EXCEPTION 'Associação alterou produto histórico';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."Produto" WHERE nome=d.prefixo || '-servico' AND servico
       AND NOT "usoSanitario" AND NOT "usoGenetico" AND NOT "usoNutricional") THEN
    RAISE EXCEPTION 'Cadastro comercial recebeu um uso indevido';
  END IF;
END
$teste$;
"""

FALHA_ATOMICA = r"""
DO $teste$
DECLARE
  pacote_original jsonb := current_setting('carga_teste.lote')::jsonb;
  d carga_teste_dados%ROWTYPE;
  escrita text := $aplicar_em_teste$ __ESCRITA__ $aplicar_em_teste$;
  falhou boolean := false;
  linha jsonb;
BEGIN
  SELECT * INTO d FROM carga_teste_dados;
  SELECT l.linha INTO linha FROM carga_teste_linhas l WHERE l.linha->>'acao'='CADASTRAR';
  linha := jsonb_set(linha,'{chave}',to_jsonb('IDEAGRI_DADOS777/' || d.prefixo || '-colisao'));
  linha := jsonb_set(linha,'{meta,codigo}',to_jsonb(d.prefixo || '-colisao'));
  linha := jsonb_set(linha,'{destino,codigoReferencia}',to_jsonb('IDEAGRI_DADOS777/' || d.prefixo || '-colisao'));
  -- O primeiro registro de prova grava um novo produto. O segundo colide por nome
  -- com o histórico já existente e deve desfazer também a primeira gravação.
  PERFORM set_config('carga_teste.lote', jsonb_set(pacote_original,'{linhas}',jsonb_build_array(
    jsonb_set(linha,'{destino,nome}',to_jsonb(d.prefixo || '-desfazer')),
    linha || jsonb_build_object(
      'chave','IDEAGRI_DADOS777/' || d.prefixo || '-colisao2',
      'meta',linha->'meta' || jsonb_build_object('codigo',d.prefixo || '-colisao2'),
      'destino',linha->'destino' || jsonb_build_object('nome',d.prefixo || '-nome historico',
        'codigoReferencia','IDEAGRI_DADOS777/' || d.prefixo || '-colisao2'))))::text, true);
  BEGIN
    EXECUTE escrita;
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%nome já usado por outro produto%' THEN
      RAISE;
    END IF;
    falhou := true;
  END;
  IF NOT falhou OR EXISTS (SELECT 1 FROM public."Produto" WHERE nome=d.prefixo || '-desfazer')
    OR EXISTS (SELECT 1 FROM pecuaria."VinculoImportacaoPecuaria" WHERE "chaveOrigem"=d.prefixo || '-colisao') THEN
      RAISE EXCEPTION 'O lote não reverteu os registros que precediam o conflito';
  END IF;
  PERFORM set_config('carga_teste.lote', pacote_original::text, true);
END
$teste$;
"""


def conferir_reclassificacao(aplicar, verificar):
    """Confere reclassificação explícita sem regravar o recibo original."""
    return r"""
UPDATE public."Produto" p SET "categoriaId"=d.prefixo FROM carga_teste_dados d
WHERE p.nome=d.prefixo || '-servico';
""" + aplicar + """
CREATE TEMP TABLE carga_teste_reclassificacao ON COMMIT DROP AS """ + verificar + r"""
DO $teste$
BEGIN
  IF (SELECT count(*) FROM carga_teste_reclassificacao WHERE situacao='RECLASSIFICADO') <> 1
     OR (SELECT count(*) FROM carga_teste_reclassificacao WHERE situacao='CONFIRMADO') <> 2 THEN
    RAISE EXCEPTION 'Reclassificação esperada diverge';
  END IF;
END $teste$;
"""


def testar_concorrencia(comando, ambiente, aplicar, verificar):
    """Confere a espera pela adoção já iniciada e a convergência no mesmo ID."""
    codigo = "ci-carga-" + uuid.uuid4().hex
    script_setup = f"""
INSERT INTO public."GrupoCategoria" (id,nome) VALUES ('{codigo}','{codigo}');
INSERT INTO public."Categoria" (id,nome,"grupoId","usoSanitario","usoNutricional","usoGenetico")
VALUES ('{codigo}','{codigo}','{codigo}',true,true,true);
INSERT INTO public."ProdutoCatalogo"
  (id,fonte,"codigoOrigem",nome,"nomeNormalizado","unidadeSugerida","usoSanitario","usoNutricional","usoGenetico","versaoCatalogo")
VALUES (gen_random_uuid(),'IDEAGRI_DADOS000','{codigo}','{codigo}','{codigo}','UN',true,true,true,1);
"""
    normal = rf"""
BEGIN;
INSERT INTO public."Produto"
  (id,nome,unidade,"categoriaId","usoSanitario","usoNutricional","usoGenetico","produtoCatalogoId","nomeAlterado","updatedAt")
SELECT '{codigo}',nome,"unidadeSugerida",'{codigo}',"usoSanitario","usoNutricional","usoGenetico",id,false,now()
FROM public."ProdutoCatalogo" WHERE fonte='IDEAGRI_DADOS000' AND "codigoOrigem"='{codigo}'
ON CONFLICT DO NOTHING;
\echo aguardando
"""
    pacote = f"""
SELECT set_config('carga_teste.lote',jsonb_build_object(
  'alvo',jsonb_build_object('database','fazendinha_seedatev3'),'autor','teste de concorrência operacional',
  'esperadasDados000',(SELECT count(*) FROM public."ProdutoCatalogo" WHERE fonte='IDEAGRI_DADOS000' AND ativo),
  'esperadasDados777',(SELECT count(*) FROM public."ProdutoCatalogo" WHERE fonte='IDEAGRI_DADOS777' AND ativo),
  'linhas', jsonb_build_array(jsonb_build_object(
    'chave', 'IDEAGRI_DADOS000/{codigo}','acao','ADOTAR','motivo','Concorrência com adoção normal','hashLinha','{codigo}',
    'meta',jsonb_build_object('codigo','{codigo}','fonte','IDEAGRI_DADOS000'),
    'destino',jsonb_build_object('nome','{codigo}','unidade','UN','categoriaNome','{codigo}',
      'categoriaGrupoId','{codigo}','categoriaId','{codigo}',
      'referenciaId',id,'impressaoReferencia',md5((to_jsonb(c)-'servico')::text)))
  ))::text,false) IS NOT NULL AS preparado
FROM public."ProdutoCatalogo" c WHERE fonte='IDEAGRI_DADOS000' AND "codigoOrigem"='{codigo}';
"""
    conferir = f"""
CREATE TEMP TABLE carga_teste_corrida AS {verificar}
DO $teste$ BEGIN
  IF (SELECT count(*) FROM carga_teste_corrida WHERE situacao='CONFIRMADO' AND "produtoId"='{codigo}') <> 1
    OR (SELECT count(*) FROM public."Produto" WHERE nome='{codigo}') <> 1 THEN
    RAISE EXCEPTION 'Adoção normal e carga concorrente resolveram para IDs diferentes';
  END IF;
END $teste$;
"""
    apagar = f"""
DELETE FROM public."AuditoriaFinanceira" WHERE entidade='Produto' AND "entidadeId"='{codigo}';
DELETE FROM public."Produto" WHERE id='{codigo}';
DELETE FROM public."ProdutoCatalogo" WHERE fonte='IDEAGRI_DADOS000' AND "codigoOrigem"='{codigo}';
DELETE FROM public."Categoria" WHERE id='{codigo}';
DELETE FROM public."GrupoCategoria" WHERE id='{codigo}';
"""
    subprocess.run(comando, input="BEGIN;\n" + script_setup + "COMMIT;\n",
                   text=True, check=True, env=ambiente)
    try:
        with subprocess.Popen(comando, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              text=True, env=ambiente) as app:
            app.stdin.write(normal)
            app.stdin.flush()
            for linha in app.stdout:
                if linha.strip() == "aguardando":
                    break
            else:
                raise RuntimeError("Adoção concorrente não iniciou")
            # O executor decide enquanto a escrita normal já possui a trava da tabela.
            with subprocess.Popen(comando, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  text=True, env=ambiente) as carga:
                carga.stdin.write(pacote + "\n" + aplicar + conferir)
                carga.stdin.close()
                limite = time.monotonic() + 5
                aguardou = False
                while time.monotonic() < limite:
                    consulta = """SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
                       AND wait_event_type='Lock' AND query LIKE 'DO $carga_catalogo_operacional$%');"""
                    estado = subprocess.run(comando + ["-At"], input=consulta,
                                            capture_output=True,text=True,check=True,env=ambiente)
                    if estado.stdout.strip() == "t":
                        aguardou = True
                        break
                    time.sleep(0.05)
                app.stdin.write("COMMIT;\n")
                app.stdin.close()
                if app.wait(timeout=5) != 0 or carga.wait(timeout=15) != 0 or not aguardou:
                    raise RuntimeError("Adoção concorrente deixou de sincronizar com o executor")
    finally:
        subprocess.run(comando,input=apagar,text=True,check=True,env=ambiente)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ci", action="store_true")
    parser.add_argument("--concorrencia", action="store_true")
    args = parser.parse_args()
    ambiente = os.environ.copy()
    if args.ci:
        if ambiente.get("CI") != "true":
            parser.error("Use --ci somente no ambiente de integração.")
        ambiente |= {"PGHOST": "127.0.0.1", "PGUSER": "ci", "PGPASSWORD": "ci", "PGPORT": "5432"}
    if ambiente.get("PGHOST", "localhost") not in {"localhost", "127.0.0.1", "::1"} and not ambiente["PGHOST"].startswith("/"):
        parser.error("O ensaio exige PostgreSQL local.")
    argumento = "current_setting('carga_teste.lote')::jsonb"
    aplicar = (SQL / "aplicar.sql").read_text().replace("__LOTE__", argumento)
    verificar = (SQL / "verificar.sql").read_text().replace("__LOTE__", argumento)
    script = "\n".join(["BEGIN;", FIXTURES, aplicar, aplicar,
                       "CREATE TEMP TABLE carga_teste_resultado ON COMMIT DROP AS " + verificar,
                       CONFERIR, FALHA_ATOMICA.replace("__ESCRITA__", aplicar),
                       conferir_reclassificacao(aplicar, verificar), "ROLLBACK;"])
    comando = ["psql","-X","-d","fazendinha_seedatev3","-v","ON_ERROR_STOP=1"]
    subprocess.run(comando, input=script, text=True, check=True, env=ambiente)
    if args.ci or args.concorrencia:
        testar_concorrencia(comando, ambiente, aplicar, verificar)


if __name__ == "__main__":
    main()
