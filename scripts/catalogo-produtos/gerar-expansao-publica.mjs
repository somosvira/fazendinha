#!/usr/bin/env node
// Uso: node scripts/catalogo-produtos/gerar-expansao-publica.mjs <ideagri-produtos.json> <migration.sql>
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { curar, FONTE, limparEspacos, mapearUnidade, separarApresentacao } from './curar.mjs';
import { sqlTexto, uuidV5, validarCatalogo } from './gerar-migration.mjs';

const SHA256_FDB = 'f58ea3cd3e4e4a8bfb7d686a51c0123b9def9cc8ae39d3545f8cddcbb0f249b7';
const VERSAO = 2;
const TOTAL_PUBLICO = 10120;
const TOTAL_ANTERIOR = 2576;
const CODIGO_SERVICO = '11123';
// Os dois códigos da fonte têm exatamente o mesmo nome. O destino exige nome normalizado único.
const FABRICANTE_ALIAS = { '1094': '1093' };

function exigir(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
}

function indexar(linhas, campo) {
  return new Map(linhas.map(linha => [linha[campo], linha]));
}

function extrairReferencias(extracao, classes, unidades) {
  const { metadata, records } = extracao;
  exigir(metadata?.database === 'DADOS000.FDB' && metadata.sourceSha256 === SHA256_FDB,
    'Informe a extração pública validada do DADOS000.FDB');
  const porCodigo = indexar(records.PRODUTO, 'CDPRODUTO');
  exigir(porCodigo.size === TOTAL_PUBLICO && records.PRODUTO.length === TOTAL_PUBLICO,
    'A extração deve conter as 10.120 chaves públicas distintas');

  const { catalogo: anterior, excluidos } = curar(extracao, { classes, unidades });
  exigir(anterior.produtos.length === TOTAL_ANTERIOR, 'O recorte público anterior deve conter 2.576 referências');
  const classesExcluidas = excluidos.filter(item => item.motivo === 'classe-excluida');
  const servicos = excluidos.filter(item => item.motivo === 'tipo-nao-produto');
  exigir(classesExcluidas.length === 7543 && servicos.length === 1 && excluidos.length === 7544 &&
    servicos[0].codigoOrigem === CODIGO_SERVICO && porCodigo.get(CODIGO_SERVICO)?.TIPO === 'S',
    'O recorte adicional deve conter 7.543 itens de classes excluídas e o serviço 11123');

  const principiosPorProduto = new Map();
  for (const relacao of [...records.PRODUTOPRINCIPIOATIVO].sort((a, b) =>
    Number(a.CDPRODUTOPRINCIPIOATIVO) - Number(b.CDPRODUTOPRINCIPIOATIVO))) {
    const principios = principiosPorProduto.get(relacao.CDPRODUTO) ?? new Set();
    principios.add(relacao.CDPRINCIPIOATIVO);
    principiosPorProduto.set(relacao.CDPRODUTO, principios);
  }
  const fabricantesOrigem = indexar(records.PESSOA, 'CDPESSOA');
  for (const [alias, codigo] of Object.entries(FABRICANTE_ALIAS)) {
    const nome = fabricantesOrigem.get(codigo)?.NOME;
    exigir(nome && nome === fabricantesOrigem.get(alias)?.NOME, `Fabricantes divergentes: ${alias} e ${codigo}`);
  }

  const produtos = excluidos.map(({ codigoOrigem }) => {
    const registro = porCodigo.get(codigoOrigem);
    return {
      codigoOrigem,
      ...separarApresentacao(registro.NOME),
      fabricanteCodigo: FABRICANTE_ALIAS[registro.CDFABRICANTE] ?? registro.CDFABRICANTE,
      classificacaoCodigo: registro.CDCLASSIFICACAO,
      unidadeSugerida: mapearUnidade(registro.CDUNIDADEMEDIDA, unidades).unidade,
      servico: registro.TIPO === 'S',
      principiosAtivos: [...(principiosPorProduto.get(codigoOrigem) ?? [])],
    };
  });

  function referencias(codigos, linhas, chave, nome) {
    const registros = indexar(linhas, chave);
    return [...new Set(codigos.filter(codigo => codigo != null))]
      .sort((a, b) => Number(a) - Number(b))
      .map(codigo => {
        exigir(registros.has(codigo), `Referência ausente na origem: ${chave} ${codigo}`);
        return { codigo, nome: limparEspacos(registros.get(codigo)[nome]) };
      });
  }

  const catalogo = validarCatalogo({
    fonte: FONTE,
    versao: VERSAO,
    fabricantes: referencias(produtos.map(p => p.fabricanteCodigo), records.PESSOA, 'CDPESSOA', 'NOME'),
    classificacoes: referencias(produtos.map(p => p.classificacaoCodigo), records.CLASSIFICACAO, 'CDCLASSIFICACAO', 'DESCRICAO'),
    principiosAtivos: referencias(produtos.flatMap(p => p.principiosAtivos), records.PRINCIPIOATIVO, 'CDPRINCIPIOATIVO', 'NOME'),
    produtos,
  });
  return { catalogo, anterior };
}

const valoresSql = (linhas) => linhas.map(linha => `  (${linha.join(', ')})`).join(',\n');

function tabelaAuxiliar(tabela, tipo, itens) {
  const valores = valoresSql(itens.map(item => [
    sqlTexto(uuidV5(`${FONTE}|${tipo}|${item.codigo}`)),
    sqlTexto(item.codigo), sqlTexto(item.nome),
  ]));
  return `
CREATE TEMP TABLE "origem${tabela}" ON COMMIT DROP AS
SELECT v.id::uuid, v.codigo, v.nome, public.normalizar_nome_produto_v1(v.nome) AS normalizado
FROM (VALUES
${valores}
) AS v(id, codigo, nome);

DO $identidade$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_temp."origem${tabela}" origem
    JOIN public."${tabela}" por_nome ON por_nome."nomeNormalizado" = origem.normalizado
    LEFT JOIN public."${tabela}" por_codigo ON por_codigo."codigoOrigem" = origem.codigo
    WHERE por_nome."codigoOrigem" <> origem.codigo
      AND (por_codigo.id IS NOT NULL OR por_nome."codigoOrigem" NOT LIKE 'LEGADO-%')
  ) THEN
    RAISE EXCEPTION 'Identidade de origem conflitante em ${tabela}';
  END IF;
END
$identidade$;

INSERT INTO public."${tabela}" (id, "codigoOrigem", nome, "nomeNormalizado")
SELECT origem.id, origem.codigo, origem.nome, origem.normalizado
FROM pg_temp."origem${tabela}" origem
WHERE NOT EXISTS (
  SELECT 1 FROM public."${tabela}" instalado
  WHERE instalado."codigoOrigem" = origem.codigo OR instalado."nomeNormalizado" = origem.normalizado
);

CREATE TEMP TABLE "mapa${tabela}" ON COMMIT DROP AS
SELECT origem.codigo, instalado.id
FROM pg_temp."origem${tabela}" origem
JOIN public."${tabela}" instalado
  ON instalado."codigoOrigem" = origem.codigo OR instalado."nomeNormalizado" = origem.normalizado;
`;
}

function gerarSql({ catalogo, anterior }) {
  const valores = valoresSql(catalogo.produtos.map(p => [
    sqlTexto(uuidV5(`${FONTE}|produto|${p.codigoOrigem}`)),
    sqlTexto(p.codigoOrigem), sqlTexto(p.nome), sqlTexto(p.apresentacao),
    sqlTexto(p.fabricanteCodigo), sqlTexto(p.classificacaoCodigo), sqlTexto(p.unidadeSugerida), p.servico,
    `ARRAY[${p.principiosAtivos.map(sqlTexto).join(', ')}]::text[]`,
  ]));
  const anteriores = valoresSql(anterior.produtos.map(p => [sqlTexto(p.codigoOrigem)]));
  const hash = createHash('sha256').update(JSON.stringify(catalogo)).digest('hex');
  return `-- Expansão do catálogo público IDEAGRI_DADOS000, versão ${VERSAO}, gerada por gerar-expansao-publica.mjs.
-- SHA-256 do DADOS000.FDB: ${SHA256_FDB}
-- SHA-256 do conteúdo: ${hash}
-- ${catalogo.produtos.length} novas chaves de referência. Produtos instalados e vínculos anteriores são preservados.
BEGIN;

-- Serializa as escritas nas referências usadas pela carga.
LOCK TABLE public."FabricanteProduto", public."ClassificacaoTecnicaProduto",
  public."PrincipioAtivo", public."ProdutoCatalogo",
  public."ProdutoCatalogoPrincipioAtivo" IN SHARE ROW EXCLUSIVE MODE;
${tabelaAuxiliar('FabricanteProduto', 'fabricante', catalogo.fabricantes)}
${tabelaAuxiliar('ClassificacaoTecnicaProduto', 'classificacao', catalogo.classificacoes)}
${tabelaAuxiliar('PrincipioAtivo', 'principioativo', catalogo.principiosAtivos)}
CREATE TEMP TABLE origem_produto ON COMMIT DROP AS
SELECT v.id::uuid, v.codigo, v.nome, v.apresentacao, v.fabricante, v.classificacao, v.unidade, v.servico, v.principios
FROM (VALUES
${valores}
) AS v(id, codigo, nome, apresentacao, fabricante, classificacao, unidade, servico, principios);

CREATE TEMP TABLE produtos_esperados ON COMMIT DROP AS
SELECT p.id, p.codigo, p.nome, public.normalizar_nome_produto_v1(p.nome) AS normalizado,
  p.apresentacao, f.id AS fabricante_id, c.id AS classificacao_id,
  p.unidade::public."UnidadeMedida" AS unidade, p.servico
FROM pg_temp.origem_produto p
LEFT JOIN pg_temp."mapaFabricanteProduto" f ON f.codigo = p.fabricante
LEFT JOIN pg_temp."mapaClassificacaoTecnicaProduto" c ON c.codigo = p.classificacao;

CREATE TEMP TABLE principios_esperados ON COMMIT DROP AS
SELECT p.codigo, ativo.id AS principio_id, vinculo.ordem::integer
FROM pg_temp.origem_produto p
CROSS JOIN LATERAL unnest(p.principios) WITH ORDINALITY AS vinculo(codigo, ordem)
JOIN pg_temp."mapaPrincipioAtivo" ativo ON ativo.codigo = vinculo.codigo;

CREATE TEMP TABLE origem_publica_anterior ON COMMIT DROP AS
SELECT v.codigo FROM (VALUES
${anteriores}
) AS v(codigo);

CREATE TEMP TABLE novos_produtos_catalogo (id uuid PRIMARY KEY, codigo text NOT NULL) ON COMMIT DROP;
WITH inseridos AS (
  INSERT INTO public."ProdutoCatalogo" (
    id, fonte, "codigoOrigem", nome, "nomeNormalizado", apresentacao, "fabricanteId",
    "classificacaoTecnicaId", "unidadeSugerida", servico, "versaoCatalogo"
  )
  SELECT p.id, '${FONTE}', p.codigo, p.nome, p.normalizado,
    p.apresentacao, p.fabricante_id, p.classificacao_id, p.unidade, p.servico, ${VERSAO}
  FROM pg_temp.produtos_esperados p
  ON CONFLICT (fonte, "codigoOrigem") DO NOTHING
  RETURNING id, "codigoOrigem"
)
INSERT INTO pg_temp.novos_produtos_catalogo (id, codigo)
SELECT id, "codigoOrigem" FROM inseridos;

INSERT INTO public."ProdutoCatalogoPrincipioAtivo" ("produtoCatalogoId", "principioAtivoId", ordem)
SELECT novo.id, vinculo.principio_id, vinculo.ordem
FROM pg_temp.novos_produtos_catalogo novo
JOIN pg_temp.principios_esperados vinculo ON vinculo.codigo = novo.codigo;

DO $cobertura$
DECLARE codigo_divergente text;
BEGIN
  IF (SELECT count(*)
      FROM (SELECT codigo FROM pg_temp.origem_produto
            UNION ALL SELECT codigo FROM pg_temp.origem_publica_anterior) origem
      JOIN public."ProdutoCatalogo" p ON p.fonte = '${FONTE}' AND p."codigoOrigem" = origem.codigo
     ) <> ${TOTAL_PUBLICO} THEN
    RAISE EXCEPTION 'Cobertura incompleta das chaves públicas DADOS000';
  END IF;
  -- Confere os campos introduzidos pela expansão. Curadorias documentais e
  -- timestamps pertencem a outras cargas e ficam preservados na reaplicação.
  WITH esperados AS (
    SELECT codigo, jsonb_agg(jsonb_build_array(ordem, principio_id) ORDER BY ordem) AS principios
    FROM pg_temp.principios_esperados
    GROUP BY codigo
  ), instalados AS (
    SELECT l."produtoCatalogoId", jsonb_agg(jsonb_build_array(l.ordem, l."principioAtivoId") ORDER BY l.ordem) AS principios
    FROM public."ProdutoCatalogoPrincipioAtivo" l
    JOIN public."ProdutoCatalogo" p ON p.id = l."produtoCatalogoId"
    JOIN pg_temp.produtos_esperados esperado ON esperado.codigo = p."codigoOrigem"
    WHERE p.fonte = '${FONTE}'
    GROUP BY l."produtoCatalogoId"
  )
  SELECT p.codigo INTO codigo_divergente
  FROM pg_temp.produtos_esperados p
  JOIN public."ProdutoCatalogo" c ON c.fonte = '${FONTE}' AND c."codigoOrigem" = p.codigo
  LEFT JOIN esperados ep ON ep.codigo = p.codigo
  LEFT JOIN instalados ip ON ip."produtoCatalogoId" = c.id
  WHERE (c.id, c.nome, c."nomeNormalizado", c.apresentacao, c."fabricanteId", c."classificacaoTecnicaId",
         c."unidadeSugerida", c.servico, c.ativo, c."versaoCatalogo", c."usoSanitario", c."usoNutricional", c."usoGenetico")
    IS DISTINCT FROM (p.id, p.nome, p.normalizado, p.apresentacao, p.fabricante_id, p.classificacao_id,
                      p.unidade, p.servico, true, ${VERSAO}, false, false, false)
    OR c."conteudoEmbalagem" IS NOT NULL OR c."rotuloEmbalagem" IS NOT NULL
    OR ip.principios IS DISTINCT FROM ep.principios
  ORDER BY p.codigo
  LIMIT 1;
  IF codigo_divergente IS NOT NULL THEN
    RAISE EXCEPTION 'Referência pública DADOS000 divergente: %', codigo_divergente;
  END IF;
END
$cobertura$;

COMMIT;
`;
}

const [entrada, saida] = process.argv.slice(2);
if (!entrada || !saida) {
  throw new Error('Uso: node scripts/catalogo-produtos/gerar-expansao-publica.mjs <ideagri-produtos.json> <migration.sql>');
}

const lerMapa = nome => JSON.parse(readFileSync(fileURLToPath(new URL(`./${nome}.json`, import.meta.url)), 'utf8'));
const extracao = JSON.parse(readFileSync(entrada, 'utf8'));
const resultado = extrairReferencias(extracao, lerMapa('classificacao-uso'), lerMapa('unidade-medida'));
writeFileSync(saida, gerarSql(resultado), 'utf8');
console.log(`${resultado.catalogo.produtos.length} referências → ${saida}`);
