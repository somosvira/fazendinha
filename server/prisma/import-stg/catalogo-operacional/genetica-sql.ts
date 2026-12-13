import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { manifestoGeneticaSchema, type ManifestoGenetica } from "./genetica-manifesto.js";

const modeloPrevia = readFileSync(new URL("./genetica-previa.sql", import.meta.url), "utf8").trim();
const aplicarDose = readFileSync(new URL("./genetica-executar.sql", import.meta.url), "utf8").trim();

function sha256(texto: string) {
  return createHash("sha256").update(texto).digest("hex");
}

function literalSql(texto: string) {
  const marcador = `$genetica_${sha256(texto).slice(0, 16)}$`;
  if (texto.includes(marcador)) throw new Error("Marcador SQL presente no conteúdo");
  return marcador + texto + marcador;
}

const evidenciaOperacional = `
  (SELECT count(*)::int FROM public."MovimentoEstoque" x WHERE x."produtoId" = r.produto_id) AS movimentos,
  (SELECT count(*)::int FROM public."ItemOperacao" x WHERE x."produtoId" = r.produto_id) AS itens_financeiros,
  (SELECT count(*)::int FROM public."PartidaProduto" x WHERE x."produtoId" = r.produto_id) AS partidas
`;

export function gerarSqlGenetica(entrada: ManifestoGenetica, ambiente: "STG" | "CI" = "STG") {
  const manifesto = manifestoGeneticaSchema.parse(entrada);
  const { destino, ...origem } = manifesto;
  const linhas = manifesto.linhas.slice().sort((a, b) => Number(a.codigo) - Number(b.codigo)).map(linha => ({
    ...linha,
    assinatura: sha256(JSON.stringify({
      fonte: origem.fonte, versao: origem.versao, hashOrigem: origem.hashOrigem,
      hashPrevia: origem.hashPrevia, categoriaId: destino.categoriaId, linha,
    })),
  }));
  const guarda = ambiente === "CI"
    ? "current_database() = 'fazendinha_test' AND nullif(current_setting('neon.endpoint_id', true), '') IS NULL"
    : `current_database() = dados #>> '{destino,banco}'
         AND current_setting('neon.endpoint_id', true) IS NOT DISTINCT FROM dados #>> '{destino,endpoint}'
         AND current_setting('neon.tenant_id', true) IS NOT DISTINCT FROM dados #>> '{destino,tenant}'
         AND current_setting('neon.timeline_id', true) IS NOT DISTINCT FROM dados #>> '{destino,timeline}'`;
  const dados = `${literalSql(JSON.stringify({ ...manifesto, linhas }))}::jsonb`;
  const avaliar = modeloPrevia.replace("__GUARDA_DESTINO__", () => `(${guarda})`);
  const avaliarLeitura = avaliar.replace("__MANIFESTO__", () => dados);
  const avaliarTransacao = avaliar.replace(
    "SELECT __MANIFESTO__ AS dados",
    "SELECT dados FROM pg_temp.manifesto_carga_genetica",
  );
  const mostrar = `
    SELECT codigo, decisao, estado, bloqueios, cdanimal, genitor_id, material_id, produto_id,
           genitor_aprovado_id, material_aprovado_id,
           candidatos_externos, candidatos_animais, candidatos_materiais, conflitos_produtos,
           recibo->>'assinatura' AS assinatura_recibo,
           CASE WHEN decisao = 'HISTORICO' THEN ia_historicas END AS ia_historicas,
           ${evidenciaOperacional}
    FROM avaliacao r
    ORDER BY codigo::int`;
  const previa = `WITH avaliacao AS (${avaliarLeitura}) ${mostrar}`;
  const recibo = `WITH avaliacao AS (${avaliarLeitura})
    SELECT codigo, estado, bloqueios, cdanimal, genitor_id, material_id, produto_id,
           recibo, CASE WHEN decisao = 'HISTORICO' THEN ia_historicas END AS ia_historicas,
           ${evidenciaOperacional}
    FROM avaliacao r ORDER BY codigo::int`;
  const guardaAntesDasTravas = `DO $validar_stg$
    DECLARE dados jsonb := ${literalSql(JSON.stringify({ destino }))}::jsonb;
    BEGIN
      IF (${guarda}) IS NOT TRUE THEN
        RAISE EXCEPTION 'Conexão diferente do destino autorizado para a carga genética';
      END IF;
    END;
    $validar_stg$`;
  const verificarAntesDeConfirmar = `DO $verificar_genetica$
    DECLARE falhas jsonb;
    BEGIN
      SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'bloqueios', bloqueios) ORDER BY codigo)
      INTO falhas
      FROM (${avaliarTransacao}) r
      WHERE (decisao = 'DOSE' AND estado IS DISTINCT FROM 'JA_APLICADO')
         OR (decisao = 'HISTORICO' AND estado IS DISTINCT FROM 'HISTORICO_PRESERVADO');
      IF falhas IS NOT NULL THEN
        RAISE EXCEPTION 'A verificação genética falhou. A transação deve ser revertida: %', falhas;
      END IF;
    END;
    $verificar_genetica$`;
  const aplicacao = [
    guardaAntesDasTravas,
    "SET LOCAL lock_timeout = '7s'",
    "LOCK TABLE pecuaria.\"GenitorExterno\" IN ACCESS EXCLUSIVE MODE",
    `LOCK TABLE public."Produto", pecuaria."MaterialGenetico", pecuaria."VinculoImportacaoPecuaria"
       IN SHARE ROW EXCLUSIVE MODE`,
    `LOCK TABLE public."Categoria", pecuaria."Raca", pecuaria."ComposicaoGenitorExterno", public."Usuario",
       pecuaria."Animal", pecuaria."TentativaReprodutiva" IN SHARE MODE`,
    `CREATE TEMP TABLE manifesto_carga_genetica ON COMMIT DROP AS SELECT ${dados} AS dados`,
    `CREATE TEMP TABLE previa_carga_genetica ON COMMIT DROP AS ${avaliarTransacao}`,
    aplicarDose,
    verificarAntesDeConfirmar,
    `SELECT p.codigo, p.estado AS estado_antes, p.bloqueios, p.cdanimal,
       coalesce(a.depois->>'genitorId', p.genitor_id) AS genitor_id,
       coalesce(a.depois->>'materialId', p.material_id) AS material_id,
       coalesce(a.depois->>'produtoId', p.produto_id) AS produto_id,
       a.depois->>'assinatura' AS assinatura_recibo
     FROM pg_temp.previa_carga_genetica p
     LEFT JOIN pecuaria."AuditoriaPecuaria" a ON a.entidade = 'ImportacaoCatalogoGenetico'
       AND a."entidadeId" = p.chave AND a.acao = 'CONCILIADO'
     ORDER BY p.codigo::int`,
  ];
  return { previa, aplicacao, recibo };
}
