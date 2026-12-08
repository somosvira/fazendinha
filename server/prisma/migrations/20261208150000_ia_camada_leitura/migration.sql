-- Camada de leitura da IA do app.
--
-- A IA escreve consultas SQL livres, que rodam numa conexão própria com o papel
-- terrano_ia. Esse papel só enxerga as visões do schema "ia". Cada visão já sai:
--   * no sítio escolhido pelo usuário (ou em todos, no consolidado);
--   * só com o que o usuário pode ver (área de Pecuária, Financeiro, valores);
--   * sem estornos, anulações e registros excluídos.
-- O recorte vem de uma linha em ia_interno.escopo, gravada pelo servidor antes da
-- consulta e identificada por um token aleatório que a conexão da IA informa em
-- ia.token. Sem token válido, toda visão volta vazia.
-- Toda visão é security_barrier: o filtro de escopo roda antes de qualquer condição
-- escrita pela IA, então nem um erro provocado (ex.: divisão por zero condicional)
-- revela linhas fora do escopo.
--
-- O papel nasce sem login. Em cada ambiente, ligue o login com uma senha própria
-- e aponte DATABASE_IA_URL para ele:
--   ALTER ROLE terrano_ia LOGIN PASSWORD '...';

CREATE SCHEMA IF NOT EXISTS ia_interno;
CREATE SCHEMA IF NOT EXISTS ia;

CREATE TABLE IF NOT EXISTS ia_interno.escopo (
  token uuid PRIMARY KEY,
  propriedade_id integer,
  principal boolean NOT NULL DEFAULT false,
  pecuaria boolean NOT NULL DEFAULT false,
  estoque boolean NOT NULL DEFAULT false,
  financeiro boolean NOT NULL DEFAULT false,
  valores boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE VIEW ia_interno.escopo_atual WITH (security_barrier = true) AS
  SELECT e.*, (now() AT TIME ZONE 'America/Sao_Paulo')::date AS hoje
  FROM ia_interno.escopo e
  WHERE e.token = nullif(current_setting('ia.token', true), '')::uuid
    AND e.criado_em > now() - interval '5 minutes';

-- ── Sítios ───────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW ia.sitios WITH (security_barrier = true) AS
  SELECT p.id, p.nome, p.apelido, p.cidade, p.uf, p.principal, p."modoFinanceiro"::text AS modo_financeiro,
         (e.propriedade_id IS NULL OR p.id = e.propriedade_id) AS no_escopo
  FROM public."Propriedade" p JOIN ia_interno.escopo_atual e ON true
  WHERE p.ativo;

-- ── Rebanho ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW ia.animais WITH (security_barrier = true) AS
  WITH base AS (
    SELECT a.*,
      loc."propriedadeId" AS sitio_id, loc.lote_nome,
      bx.data AS data_baixa, bx.tipo::text AS tipo_baixa, mb.nome AS motivo_baixa
    FROM pecuaria."Animal" a
    LEFT JOIN LATERAL (
      SELECT l."propriedadeId", lo.nome AS lote_nome FROM pecuaria."LocalizacaoAnimal" l
      LEFT JOIN pecuaria."Lote" lo ON lo.id = l."loteId"
      WHERE l."animalId" = a.id ORDER BY (l.ate IS NULL) DESC, l.desde DESC LIMIT 1
    ) loc ON true
    LEFT JOIN LATERAL (
      SELECT b.* FROM pecuaria."BaixaAnimal" b WHERE b."animalId" = a.id AND b."estornadaEm" IS NULL
      ORDER BY b.data DESC LIMIT 1
    ) bx ON true
    LEFT JOIN pecuaria."MotivoBaixa" mb ON mb.id = bx."motivoId"
  )
  SELECT a.id, a.brinco, a.nome, a.sexo::text AS sexo, a."dataNascimento"::date AS nascimento,
    (date_part('year', age(e.hoje, a."dataNascimento"::date)) * 12 + date_part('month', age(e.hoje, a."dataNascimento"::date)))::int AS idade_meses,
    a.origem::text AS origem, a."dataEntrada"::date AS data_entrada,
    s.nome AS sitio, a.lote_nome AS lote, (a.data_baixa IS NULL) AS ativo,
    a.data_baixa::date AS data_baixa, a.tipo_baixa, a.motivo_baixa,
    (SELECT string_agg(r.sigla || ' ' || c.fracao64 || '/64', ' + ' ORDER BY c.fracao64 DESC)
       FROM pecuaria."ComposicaoRacial" c JOIN pecuaria."Raca" r ON r.id = c."racaId" WHERE c."animalId" = a.id) AS raca,
    (SELECT f.aptidao::text FROM pecuaria."FinalidadeAnimal" f WHERE f."animalId" = a.id AND f.ate IS NULL ORDER BY f.desde DESC LIMIT 1) AS aptidao,
    (SELECT ca.nome FROM pecuaria."CategoriaManualAnimal" cm JOIN pecuaria."CategoriaAnimal" ca ON ca.id = cm."categoriaId"
       WHERE cm."animalId" = a.id AND cm.ate IS NULL ORDER BY cm.desde DESC LIMIT 1) AS categoria_manual,
    a."partosAntesDaEntrada" + (SELECT count(*) FROM pecuaria."PartoAnimal" p WHERE p."animalId" = a.id AND p.status = 'VALIDO')::int AS partos,
    (SELECT max(p.data)::date FROM pecuaria."PartoAnimal" p WHERE p."animalId" = a.id AND p.status = 'VALIDO') AS ultimo_parto,
    lac.inicio::date AS inicio_lactacao_atual,
    CASE WHEN lac.id IS NOT NULL THEN e.hoje - lac.inicio::date END AS del,
    (gest.id IS NOT NULL) AS prenhe,
    CASE WHEN gest.base IS NOT NULL THEN e.hoje - gest.base::date END AS dias_gestacao,
    gest."previsaoParto"::date AS previsao_parto,
    (SELECT max(t.data)::date FROM pecuaria."TentativaReprodutiva" t WHERE t."animalId" = a.id AND t.status = 'VALIDO') AS ultima_cobertura,
    pes."pesoKg"::numeric AS peso_kg, pes.data::date AS data_peso,
    mae.brinco AS mae, COALESCE(pai.brinco, paie.nome) AS pai,
    a.observacao
  FROM base a
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  LEFT JOIN public."Propriedade" s ON s.id = a.sitio_id
  LEFT JOIN LATERAL (SELECT l.id, l.inicio FROM pecuaria."LactacaoAnimal" l WHERE l."animalId" = a.id AND l."encerradaEm" IS NULL ORDER BY l.inicio DESC LIMIT 1) lac ON a.data_baixa IS NULL
  LEFT JOIN LATERAL (SELECT g.id, COALESCE(g.inicio, t.data) AS base, g."previsaoParto" FROM pecuaria."GestacaoAnimal" g
       LEFT JOIN pecuaria."TentativaReprodutiva" t ON t.id = g."tentativaId"
       WHERE g."animalId" = a.id AND g.status = 'VALIDO' AND g."encerradaEm" IS NULL ORDER BY g."confirmadaEm" DESC LIMIT 1) gest ON a.data_baixa IS NULL
  LEFT JOIN LATERAL (SELECT p."pesoKg", p.data FROM pecuaria."Pesagem" p WHERE p."animalId" = a.id ORDER BY p.data DESC LIMIT 1) pes ON true
  LEFT JOIN pecuaria."Animal" mae ON mae.id = a."maeId"
  LEFT JOIN pecuaria."Animal" pai ON pai.id = a."paiId"
  LEFT JOIN pecuaria."GenitorExterno" paie ON paie.id = a."paiExternoId"
  WHERE e.propriedade_id IS NULL OR a.sitio_id = e.propriedade_id;

CREATE OR REPLACE VIEW ia.pesagens WITH (security_barrier = true) AS
  SELECT p."animalId" AS animal_id, a.brinco, p.data::date AS data, p."pesoKg"::numeric AS peso_kg, p.tipo::text AS tipo, s.nome AS sitio
  FROM pecuaria."Pesagem" p JOIN pecuaria."Animal" a ON a.id = p."animalId"
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  LEFT JOIN public."Propriedade" s ON s.id = p."propriedadeId"
  WHERE e.propriedade_id IS NULL OR p."propriedadeId" = e.propriedade_id OR (p."propriedadeId" IS NULL AND e.principal);

CREATE OR REPLACE VIEW ia.leite_por_vaca WITH (security_barrier = true) AS
  SELECT d."dataOperacional"::date AS data, s.nome AS sitio, pa."animalId" AS animal_id, pa.brinco, pa.nome,
    so.nome AS ordenha, so.ordem AS ordem_ordenha, m.estado, m.litros::numeric AS litros, m.motivo
  FROM pecuaria."MedicaoLeite" m
  JOIN pecuaria."ParticipanteProducaoLeite" pa ON pa.id = m."participanteId" AND pa."excluidoEm" IS NULL
  JOIN pecuaria."DiaProducaoLeite" d ON d.id = m."diaId"
  JOIN pecuaria."SessaoOrdenha" so ON so.id = m."sessaoId"
  JOIN public."Propriedade" s ON s.id = d."propriedadeId"
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  WHERE e.propriedade_id IS NULL OR d."propriedadeId" = e.propriedade_id;

CREATE OR REPLACE VIEW ia.leite_tanque WITH (security_barrier = true) AS
  SELECT d."dataOperacional"::date AS data, s.nome AS sitio, so.nome AS ordenha, so.ordem AS ordem_ordenha,
    COALESCE(t.nome, g.recipiente) AS tanque, g.litros::numeric AS litros, g.natureza
  FROM pecuaria."MedicaoGeralLeite" g
  JOIN pecuaria."SessaoOrdenha" so ON so.id = g."sessaoId"
  JOIN pecuaria."DiaProducaoLeite" d ON d.id = so."diaId"
  JOIN public."Propriedade" s ON s.id = d."propriedadeId"
  LEFT JOIN pecuaria."TanqueLeite" t ON t.id = g."tanqueId"
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  WHERE e.propriedade_id IS NULL OR d."propriedadeId" = e.propriedade_id;

CREATE OR REPLACE VIEW ia.coberturas WITH (security_barrier = true) AS
  SELECT t."animalId" AS animal_id, a.brinco, t.data::date AS data, t.tipo, t.ciclo, t.ordem,
    COALESCE(touro.brinco, te.nome, mg.nome) AS touro_ou_semen, t.responsavel, s.nome AS sitio
  FROM pecuaria."TentativaReprodutiva" t JOIN pecuaria."Animal" a ON a.id = t."animalId"
  LEFT JOIN pecuaria."Animal" touro ON touro.id = t."touroId"
  LEFT JOIN pecuaria."GenitorExterno" te ON te.id = t."touroExternoId"
  LEFT JOIN pecuaria."MaterialGenetico" mg ON mg.id = t."materialId"
  LEFT JOIN public."Propriedade" s ON s.id = t."propriedadeId"
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  WHERE t.status = 'VALIDO' AND (e.propriedade_id IS NULL OR t."propriedadeId" = e.propriedade_id OR (t."propriedadeId" IS NULL AND e.principal));

CREATE OR REPLACE VIEW ia.gestacoes WITH (security_barrier = true) AS
  SELECT g."animalId" AS animal_id, a.brinco, g.inicio::date AS inicio, g."confirmadaEm"::date AS confirmada_em,
    g."previsaoParto"::date AS previsao_parto, g."sexoFetal"::text AS sexo_fetal, g."encerradaEm"::date AS encerrada_em,
    g."tipoEncerramento" AS tipo_encerramento, g."motivoEncerramento" AS motivo_encerramento, s.nome AS sitio
  FROM pecuaria."GestacaoAnimal" g JOIN pecuaria."Animal" a ON a.id = g."animalId"
  LEFT JOIN public."Propriedade" s ON s.id = g."propriedadeId"
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  WHERE g.status = 'VALIDO' AND (e.propriedade_id IS NULL OR g."propriedadeId" = e.propriedade_id OR (g."propriedadeId" IS NULL AND e.principal));

CREATE OR REPLACE VIEW ia.partos WITH (security_barrier = true) AS
  SELECT p."animalId" AS animal_id, a.brinco, p.data::date AS data, p.tipo, p.desfecho, p.dificuldade, p."retencaoPlacenta" AS retencao_placenta,
    (SELECT count(*) FROM pecuaria."CriaParto" c WHERE c."partoId" = p.id)::int AS crias,
    (SELECT count(*) FROM pecuaria."CriaParto" c WHERE c."partoId" = p.id AND c.viva)::int AS crias_vivas,
    (SELECT string_agg(c.sexo::text, ',' ORDER BY c.ordem) FROM pecuaria."CriaParto" c WHERE c."partoId" = p.id) AS sexo_crias,
    s.nome AS sitio
  FROM pecuaria."PartoAnimal" p JOIN pecuaria."Animal" a ON a.id = p."animalId"
  LEFT JOIN public."Propriedade" s ON s.id = p."propriedadeId"
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  WHERE p.status = 'VALIDO' AND (e.propriedade_id IS NULL OR p."propriedadeId" = e.propriedade_id OR (p."propriedadeId" IS NULL AND e.principal));

CREATE OR REPLACE VIEW ia.lactacoes WITH (security_barrier = true) AS
  SELECT l."animalId" AS animal_id, a.brinco, l.inicio::date AS inicio, l."encerradaEm"::date AS encerrada_em,
    l."motivoEncerramento" AS motivo_encerramento, COALESCE(l."encerradaEm"::date, e.hoje) - l.inicio::date AS dias, s.nome AS sitio
  FROM pecuaria."LactacaoAnimal" l JOIN pecuaria."Animal" a ON a.id = l."animalId"
  LEFT JOIN public."Propriedade" s ON s.id = l."propriedadeId"
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  WHERE e.propriedade_id IS NULL OR l."propriedadeId" = e.propriedade_id OR (l."propriedadeId" IS NULL AND e.principal);

CREATE OR REPLACE VIEW ia.doencas WITH (security_barrier = true) AS
  SELECT o."animalId" AS animal_id, a.brinco, COALESCE(d.nome, o."doencaNomeSnapshot") AS doenca,
    o.inicio::date AS inicio, o.fim::date AS fim, o.desfecho, o.observacao, s.nome AS sitio
  FROM pecuaria."OcorrenciaSanitaria" o JOIN pecuaria."Animal" a ON a.id = o."animalId"
  LEFT JOIN pecuaria."Doenca" d ON d.id = o."doencaId"
  LEFT JOIN public."Propriedade" s ON s.id = o."propriedadeId"
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  WHERE o.status = 'VALIDO' AND (e.propriedade_id IS NULL OR o."propriedadeId" = e.propriedade_id OR (o."propriedadeId" IS NULL AND e.principal));

CREATE OR REPLACE VIEW ia.tratamentos WITH (security_barrier = true) AS
  SELECT ap."animalId" AS animal_id, a.brinco, COALESCE(ap."aplicadaEm", ap.data)::date AS data, ap."nomeProdutoAplicado" AS produto,
    ap.finalidade::text AS finalidade, ap."tipoAplicacaoNomeSnapshot" AS tipo_aplicacao, COALESCE(d.nome, o."doencaNomeSnapshot") AS doenca,
    ap.dose::numeric AS dose, ap."unidadeDose" AS unidade_dose, ap.via,
    ap."carenciaLeiteHoras" AS carencia_leite_horas, ap."carenciaCarneHoras" AS carencia_carne_horas,
    COALESCE(ap."aplicadaEm", ap.data) + make_interval(hours => ap."carenciaLeiteHoras") AS fim_carencia_leite,
    COALESCE(ap."aplicadaEm", ap.data) + make_interval(hours => ap."carenciaCarneHoras") AS fim_carencia_carne,
    ap.responsavel,
    CASE WHEN e.valores THEN COALESCE(ap."valorProdutoAtribuido", 0) + COALESCE(ap."valorServicoAtribuido", 0) END AS custo,
    s.nome AS sitio
  FROM pecuaria."AplicacaoProduto" ap JOIN pecuaria."Animal" a ON a.id = ap."animalId"
  LEFT JOIN pecuaria."OcorrenciaSanitaria" o ON o.id = ap."ocorrenciaId"
  LEFT JOIN pecuaria."Doenca" d ON d.id = o."doencaId"
  LEFT JOIN public."Propriedade" s ON s.id = ap."propriedadeId"
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  WHERE ap.status = 'VALIDO' AND (e.propriedade_id IS NULL OR ap."propriedadeId" = e.propriedade_id OR (ap."propriedadeId" IS NULL AND e.principal));

CREATE OR REPLACE VIEW ia.exames WITH (security_barrier = true) AS
  SELECT x."animalId" AS animal_id, a.brinco, x.data::date AS data, t.nome AS exame,
    x."resultadoTexto" AS resultado_texto, x."resultadoNumero"::numeric AS resultado_numero, x."resultadoOpcao" AS resultado_opcao,
    t.unidade, x.responsavel, x.observacao, s.nome AS sitio
  FROM pecuaria."ExameAnimal" x JOIN pecuaria."Animal" a ON a.id = x."animalId"
  JOIN pecuaria."TipoExame" t ON t.id = x."tipoExameId"
  LEFT JOIN public."Propriedade" s ON s.id = x."propriedadeId"
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  WHERE x.status = 'VALIDO' AND (e.propriedade_id IS NULL OR x."propriedadeId" = e.propriedade_id OR (x."propriedadeId" IS NULL AND e.principal));

CREATE OR REPLACE VIEW ia.alertas WITH (security_barrier = true) AS
  SELECT al.titulo, al.motivo, al.produtor AS area, al.situacao, al.prazo::date AS prazo, al."dataReferencia"::date AS data_referencia,
    CASE WHEN al."sujeitoTipo" = 'ANIMAL' THEN a.brinco END AS brinco, s.nome AS sitio
  FROM public."Alerta" al
  LEFT JOIN pecuaria."Animal" a ON al."sujeitoTipo" = 'ANIMAL' AND a.id = al."sujeitoId"
  LEFT JOIN public."Propriedade" s ON s.id = al."propriedadeId"
  JOIN ia_interno.escopo_atual e ON e.pecuaria
  WHERE al.ciclo = 'ABERTO' AND (al."visivelDesde" IS NULL OR al."visivelDesde" <= now())
    AND (e.propriedade_id IS NULL OR al."propriedadeId" = e.propriedade_id OR (al."propriedadeId" IS NULL AND e.principal));

-- ── Estoque ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW ia_interno.movimentos_no_escopo WITH (security_barrier = true) AS
  SELECT m.*, e.valores, e.hoje
  FROM public."MovimentoEstoque" m
  JOIN ia_interno.escopo_atual e ON e.estoque
  CROSS JOIN (SELECT modo::text AS modo FROM public."ConfiguracaoEstoque" WHERE id = 1) c
  WHERE e.propriedade_id IS NULL
     OR (c.modo = 'UNICO' AND m."estoqueUnico")
     OR (c.modo <> 'UNICO' AND (m."propriedadeId" = e.propriedade_id OR (m."propriedadeId" IS NULL AND e.principal)));

CREATE OR REPLACE VIEW ia.produtos WITH (security_barrier = true) AS
  SELECT p.id, p.nome, p.unidade::text AS unidade, cat.nome AS categoria, g.nome AS grupo, p.servico,
    p."usoSanitario" AS uso_sanitario, p."usoNutricional" AS uso_nutricional, p."usoGenetico" AS uso_genetico,
    p."minimoEstoque"::numeric AS minimo, p.ativo,
    COALESCE(sal.saldo, 0) AS saldo,
    CASE WHEN e.valores THEN COALESCE(sal.valor, 0) END AS valor_em_estoque,
    sal.ultima_entrada, sal.ultima_saida
  FROM public."Produto" p
  JOIN ia_interno.escopo_atual e ON e.estoque
  LEFT JOIN public."Categoria" cat ON cat.id = p."categoriaId"
  LEFT JOIN public."GrupoCategoria" g ON g.id = cat."grupoId"
  LEFT JOIN LATERAL (
    SELECT sum(CASE WHEN m.tipo = 'SAIDA' THEN -m.quantidade ELSE m.quantidade END)::numeric AS saldo,
           sum(CASE WHEN m.tipo = 'SAIDA' THEN -COALESCE(m."valorTotal", 0) ELSE COALESCE(m."valorTotal", 0) END)::numeric AS valor,
           max(m.data) FILTER (WHERE m.tipo = 'ENTRADA' AND m.status = 'CONFIRMADO' AND m."reversaoDeId" IS NULL)::date AS ultima_entrada,
           max(m.data) FILTER (WHERE m.tipo = 'SAIDA' AND m.status = 'CONFIRMADO' AND m."reversaoDeId" IS NULL)::date AS ultima_saida
    FROM ia_interno.movimentos_no_escopo m
    WHERE m."produtoId" = p.id AND m.status IN ('CONFIRMADO', 'REVERTIDO')
  ) sal ON true;

CREATE OR REPLACE VIEW ia.movimentos_estoque WITH (security_barrier = true) AS
  SELECT m.data::date AS data, p.nome AS produto, p.unidade::text AS unidade, m.tipo::text AS tipo, m.origem::text AS origem,
    CASE WHEN m.tipo = 'SAIDA' THEN -m.quantidade ELSE m.quantidade END::numeric AS quantidade,
    CASE WHEN m.valores THEN CASE WHEN m.tipo = 'SAIDA' THEN -m."valorTotal" ELSE m."valorTotal" END END::numeric AS valor,
    cc.nome AS centro_custo, s.nome AS sitio, m.observacao
  FROM ia_interno.movimentos_no_escopo m
  JOIN public."Produto" p ON p.id = m."produtoId"
  LEFT JOIN public."CentroCusto" cc ON cc.id = m."centroCustoId"
  LEFT JOIN public."Propriedade" s ON s.id = m."propriedadeId"
  WHERE m.status = 'CONFIRMADO' AND m."reversaoDeId" IS NULL AND m.origem <> 'RECLASSIFICACAO_EMBALAGEM';

-- ── Parceiros (fornecedores, clientes, funcionários) ─────────────────────────
CREATE OR REPLACE VIEW ia.parceiros WITH (security_barrier = true) AS
  SELECT p.id, p.nome, p."nomeFantasia" AS nome_fantasia, p.tipo::text AS tipo,
    -- Contato só com o Financeiro, como no cadastro de parceiros.
    CASE WHEN e.financeiro THEN p.telefone END AS telefone, CASE WHEN e.financeiro THEN p.email END AS email,
    CASE WHEN e.financeiro THEN p."pessoaContato" END AS contato,
    p.cidade, p.uf, p.ativo
  FROM public."Parceiro" p JOIN ia_interno.escopo_atual e ON (e.estoque OR e.financeiro OR e.pecuaria);

-- ── Financeiro (exige a área, ver valores e ver salários) ────────────────────
CREATE OR REPLACE VIEW ia.lancamentos WITH (security_barrier = true) AS
  SELECT o.id, o.numero, o.data::date AS data, o.tipo::text AS tipo, o.descricao, o."valorTotal"::numeric AS valor,
    o."parceiroId" AS parceiro_id, pa.nome AS parceiro, COALESCE(cat.nome, o."categoriaNome") AS categoria, g.nome AS grupo, cc.nome AS centro_custo, s.nome AS sitio
  FROM public."Operacao" o
  JOIN ia_interno.escopo_atual e ON e.financeiro
  LEFT JOIN public."Parceiro" pa ON pa.id = o."parceiroId"
  LEFT JOIN public."Categoria" cat ON cat.id = o."categoriaId"
  LEFT JOIN public."GrupoCategoria" g ON g.id = cat."grupoId"
  LEFT JOIN public."CentroCusto" cc ON cc.id = o."centroCustoId"
  LEFT JOIN public."Propriedade" s ON s.id = o."propriedadeId"
  WHERE o.status = 'CONFIRMADA' AND (e.propriedade_id IS NULL OR o."propriedadeId" = e.propriedade_id);

CREATE OR REPLACE VIEW ia.itens_lancamento WITH (security_barrier = true) AS
  SELECT l.id AS lancamento_id, l.numero, l.data, l.tipo, l.parceiro_id, l.parceiro, i.descricao, pr.nome AS produto,
    i.quantidade::numeric AS quantidade, i.unidade, i."valorUnitario"::numeric AS valor_unitario, i."valorTotal"::numeric AS valor,
    COALESCE(cat.nome, i."categoriaNome", l.categoria) AS categoria, COALESCE(cc.nome, i."centroCustoNome", l.centro_custo) AS centro_custo,
    a.brinco AS animal, l.sitio
  FROM public."ItemOperacao" i
  JOIN ia.lancamentos l ON l.id = i."operacaoId"
  LEFT JOIN public."Produto" pr ON pr.id = i."produtoId"
  LEFT JOIN public."Categoria" cat ON cat.id = i."categoriaId"
  LEFT JOIN public."CentroCusto" cc ON cc.id = i."centroCustoId"
  LEFT JOIN pecuaria."Animal" a ON a.id = i."animalId";

CREATE OR REPLACE VIEW ia.contas_pagar_receber WITH (security_barrier = true) AS
  SELECT c.tipo::text AS tipo, c.status::text AS status, c."dataVencimento"::date AS vencimento,
    c."valorOriginal"::numeric AS valor, COALESCE(liq.pago, 0) AS pago, c."valorOriginal"::numeric - COALESCE(liq.pago, 0) AS em_aberto,
    c."numeroParcela" AS parcela, c."totalParcelas" AS total_parcelas,
    COALESCE(c."parceiroId", l.parceiro_id) AS parceiro_id, COALESCE(pa.nome, l.parceiro) AS parceiro, l.numero AS lancamento, l.descricao, l.categoria, l.sitio
  FROM public."CompromissoFinanceiro" c
  JOIN ia.lancamentos l ON l.id = c."operacaoId"
  LEFT JOIN public."Parceiro" pa ON pa.id = c."parceiroId"
  LEFT JOIN LATERAL (
    SELECT sum(q.valor)::numeric AS pago FROM public."Liquidacao" q JOIN public."TransacaoFinanceira" t ON t.id = q."transacaoId"
    WHERE q."compromissoId" = c.id AND t.status = 'CONFIRMADA'
  ) liq ON true
  WHERE c.status <> 'CANCELADO';

CREATE OR REPLACE VIEW ia.pagamentos_recebimentos WITH (security_barrier = true) AS
  SELECT t.data::date AS data, t.tipo::text AS tipo, t."valorTotal"::numeric AS valor, t."formaPagamento"::text AS forma,
    COALESCE(t."parceiroId", o."parceiroId") AS parceiro_id, COALESCE(pa.nome, pao.nome) AS parceiro, COALESCE(t.descricao, o.descricao) AS descricao, o.numero AS lancamento,
    (SELECT string_agg(DISTINCT cf.nome, ', ') FROM public."MovimentoConta" mc JOIN public."ContaFinanceira" cf ON cf.id = mc."contaId" WHERE mc."transacaoId" = t.id) AS contas,
    s.nome AS sitio
  FROM public."TransacaoFinanceira" t
  JOIN ia_interno.escopo_atual e ON e.financeiro
  LEFT JOIN public."Parceiro" pa ON pa.id = t."parceiroId"
  LEFT JOIN public."Operacao" o ON o.id = t."operacaoId"
  LEFT JOIN public."Parceiro" pao ON pao.id = o."parceiroId"
  LEFT JOIN public."Propriedade" s ON s.id = t."propriedadeId"
  WHERE t.status = 'CONFIRMADA' AND t."reversaoDeId" IS NULL AND (e.propriedade_id IS NULL OR t."propriedadeId" = e.propriedade_id);

CREATE OR REPLACE VIEW ia.contas_bancarias WITH (security_barrier = true) AS
  SELECT c.nome, c.tipo::text AS tipo, c.instituicao, s.nome AS sitio, c.ativo,
    c."saldoAbertura"::numeric + COALESCE((SELECT sum(CASE WHEN m.direcao = 'ENTRADA' THEN m.valor ELSE -m.valor END)
       FROM public."MovimentoConta" m WHERE m."contaId" = c.id), 0)::numeric AS saldo_atual,
    c."incluirNoSaldoGeral" AS entra_no_saldo_geral
  FROM public."ContaFinanceira" c
  JOIN public."Propriedade" s ON s.id = c."propriedadeId" AND s."modoFinanceiro" = 'CONTAS'
  JOIN ia_interno.escopo_atual e ON e.financeiro
  WHERE e.propriedade_id IS NULL OR c."propriedadeId" = e.propriedade_id;

CREATE OR REPLACE VIEW ia.vendas_leite WITH (security_barrier = true) AS
  SELECT d.inicio::date AS inicio, d.fim::date AS fim, d."parceiroId" AS parceiro_id, pa.nome AS comprador, d."precoBase"::numeric AS preco_base_litro,
    d."volumeReconhecido"::numeric AS litros, d."valorComercial"::numeric AS valor, d."valorPagamentoInformado"::numeric AS valor_pago_informado,
    d.status, s.nome AS sitio
  FROM pecuaria."DemonstrativoLeite" d
  JOIN ia_interno.escopo_atual e ON e.financeiro
  LEFT JOIN public."Parceiro" pa ON pa.id = d."parceiroId"
  LEFT JOIN public."Propriedade" s ON s.id = d."propriedadeId"
  WHERE d."anuladoEm" IS NULL AND (e.propriedade_id IS NULL OR d."propriedadeId" = e.propriedade_id);

-- ── Papel só-leitura ─────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'terrano_ia') THEN
    CREATE ROLE terrano_ia NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Sem permissão para criar o papel terrano_ia: crie-o à parte e rode os GRANTs desta migration.';
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'terrano_ia') THEN
    EXECUTE 'ALTER ROLE terrano_ia SET statement_timeout = ''8s''';
    EXECUTE 'ALTER ROLE terrano_ia SET default_transaction_read_only = on';
    EXECUTE 'REVOKE ALL ON SCHEMA public, pecuaria, ia_interno FROM terrano_ia';
    EXECUTE 'GRANT USAGE ON SCHEMA ia TO terrano_ia';
    EXECUTE 'GRANT SELECT ON ALL TABLES IN SCHEMA ia TO terrano_ia';
  END IF;
END $$;
