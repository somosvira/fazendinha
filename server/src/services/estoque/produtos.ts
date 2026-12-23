import { z } from "zod";
import { marcarReavaliacaoDestinoTx } from "../pecuaria/sanidade/alertas/avaliador.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { inicioDePalavra } from "../../lib/busca-palavras.js";
import { papeisDoParceiro } from "../financeiro/papeis.js";
import { auditar, FinanceiroError, traduzirConflitoUnico, type DbFinanceiro } from "../financeiro/regras.js";
import { CATEGORIA_OBRIGATORIA, type ProdutoInput, type ProdutoPatchInput } from "./produtos.schemas.js";
import { travarUsosProduto } from "./usos.js";
import { travarValorizacaoTx } from "./valorizacao.js";
import { modoEstoque } from "./configuracao.js";
import { propriedadePrincipalId } from "../propriedade.js";
import { camposEfetivos, efeitoNomePatch, nomeCompletoCatalogo } from "./produtos-catalogo.calc.js";
import { conteudoEmbalagemSchema, controleEmbalagemDTO, embalagemConferidaSchema, embalagemDTO, resolverEmbalagemProduto, resolverEmbalagemRetirada, resolverUnidadePrincipal, unidadeAceitaContagem } from "./embalagem.js";

const incluirCatalogoProduto = {
  include: {
    fabricante: true,
    classificacaoTecnica: true,
    principiosAtivos: { include: { principioAtivo: { select: { id: true, nome: true } } }, orderBy: { ordem: "asc" } },
  },
} as const;

export const includeProduto = {
  fabricante: true,
  classificacaoTecnica: true,
  materialGenetico: { select: { id: true } },
  fornecedores: {
    include: { fornecedor: { include: { papeis: true } } },
    orderBy: { fornecedor: { nome: "asc" as const } },
  },
  centrosCusto: { include: { centroCusto: true }, orderBy: { centroCusto: { nome: "asc" as const } } },
  categoria: true,
  perfilSanitarioProduto: true,
  perfilNutricionalProduto: true,
  // Item do catálogo adotado: fonte dos valores herdados e dos princípios ativos (somente leitura).
  produtoCatalogo: incluirCatalogoProduto,
  catalogoOriginalEmbalagem: incluirCatalogoProduto,
  produtoAnteriorEmbalagem: { select: { id: true, nome: true } },
  sucessorEmbalagem: { select: { id: true, nome: true } },
} as const;

type Ref = { id: string; nome: string; ativo: boolean } | null | undefined;
const refDTO = (r: Ref) => (r ? { id: r.id, nome: r.nome, ativo: r.ativo } : null);

/** Campos herdáveis com valor efetivo (Produto ?? catálogo) e origem de cada um (docs/produtos.md, Herança). */
function herancaDTO(produto: Prisma.ProdutoGetPayload<{ include: typeof includeProduto }>) {
  const catalogo = produto.produtoCatalogo ?? null;
  const catalogoDocumentado = catalogo ?? produto.catalogoOriginalEmbalagem ?? null;
  const efetivos = camposEfetivos(
    { apresentacao: produto.apresentacao ?? null, fabricanteId: produto.fabricanteId ?? null, fabricante: refDTO(produto.fabricante),
      classificacaoTecnicaId: produto.classificacaoTecnicaId ?? null, classificacaoTecnica: refDTO(produto.classificacaoTecnica), nomeAlterado: produto.nomeAlterado ?? false },
    catalogo && { apresentacao: catalogo.apresentacao ?? null, fabricanteId: catalogo.fabricanteId ?? null, fabricante: refDTO(catalogo.fabricante),
      classificacaoTecnicaId: catalogo.classificacaoTecnicaId ?? null, classificacaoTecnica: refDTO(catalogo.classificacaoTecnica) },
  );
  return {
    ...efetivos,
    ...embalagemDTO(resolverEmbalagemProduto(produto)),
    embalagemPropria: produto.conteudoEmbalagem != null && produto.unidadeConteudoEmbalagem != null
      ? { conteudo: produto.conteudoEmbalagem.toString(), unidadeConteudo: produto.unidadeConteudoEmbalagem, rotulo: produto.rotuloEmbalagem ?? null }
      : null,
    produtoCatalogoId: produto.produtoCatalogoId ?? null,
    nomeAlterado: produto.nomeAlterado ?? false,
    catalogo: catalogo ? { id: catalogo.id, nomeCompleto: nomeCompletoCatalogo(catalogo), ativo: catalogo.ativo } : null,
    catalogoOriginalEmbalagem: catalogo ? null : catalogoDocumentado ? { id: catalogoDocumentado.id, nomeCompleto: nomeCompletoCatalogo(catalogoDocumentado) } : null,
    principiosAtivos: (catalogoDocumentado?.principiosAtivos ?? []).map((p) => ({ id: p.principioAtivo.id, nome: p.principioAtivo.nome, ordem: p.ordem })),
  };
}

export function produtoDTO(produto: Prisma.ProdutoGetPayload<{ include: typeof includeProduto }>) {
  return {
    id: produto.id,
    produtoAnteriorEmbalagem: produto.produtoAnteriorEmbalagem ?? null,
    sucessorEmbalagem: produto.sucessorEmbalagem ?? null,
    servico: produto.servico,
    codigoReferencia: produto.codigoReferencia ?? null,
    observacao: produto.observacao ?? null,
    conservacao: produto.conservacao ?? null,
    ...herancaDTO(produto),
    materialGeneticoId: produto.materialGenetico?.id ?? null,
    nome: produto.nome,
    unidade: produto.unidade,
    minimoEstoque: produto.minimoEstoque != null ? produto.minimoEstoque.toString() : null,
    avisoReposicao: produto.avisoReposicao?.toString() ?? null,
    ...controleEmbalagemDTO(produto),
    categoriaId: produto.categoriaId ?? null,
    categoriaNome: produto.categoria?.nome ?? null,
    usoGenetico: produto.usoGenetico,
    usoSanitario: produto.usoSanitario,
    usoNutricional: produto.usoNutricional,
    categoria: produto.categoria
      ? { id: produto.categoria.id, nome: produto.categoria.nome, usoGenetico: produto.categoria.usoGenetico,
        usoSanitario: produto.categoria.usoSanitario, usoNutricional: produto.categoria.usoNutricional }
      : null,
    ativo: produto.ativo,
    rastrearPartidas: produto.rastrearPartidas,
    perfilSanitario: produto.perfilSanitarioProduto,
    perfilNutricional: produto.perfilNutricionalProduto ? { materiaSecaPercentual: produto.perfilNutricionalProduto.materiaSecaPercentual?.toString() ?? null } : null,
    centroCustoIds: produto.centrosCusto.map(({ centroCustoId }) => centroCustoId),
    centrosCusto: produto.centrosCusto.map(({ centroCusto }) => ({ id: centroCusto.id, nome: centroCusto.nome, ativo: centroCusto.ativo })),
    fornecedores: produto.fornecedores.map(({ fornecedor }) => ({ id: fornecedor.id, nome: fornecedor.nome, ativo: fornecedor.ativo })),
  };
}

async function validarFornecedores(db: DbFinanceiro, fornecedorIds: string[], permitidosInativos: Set<string>) {
  if (!fornecedorIds.length) return;
  const fornecedores = await db.parceiro.findMany({ where: { id: { in: fornecedorIds } }, include: { papeis: true } });
  const validos = new Set(fornecedores.filter((p) =>
    (p.ativo || permitidosInativos.has(p.id)) && papeisDoParceiro(p).includes("FORNECEDOR")
  ).map((p) => p.id));
  if (fornecedorIds.some((id) => !validos.has(id))) {
    throw new FinanceiroError("VALIDACAO", "Selecione somente parceiros ativos com papel de fornecedor", "fornecedorIds");
  }
}

async function validarCentrosCusto(db: DbFinanceiro, centroCustoIds: string[], permitidosInativos: Set<string>) {
  if (!centroCustoIds.length) return;
  const centros = await db.centroCusto.findMany({ where: { id: { in: centroCustoIds } } });
  const validos = new Set(centros.filter((c) => c.ativo || permitidosInativos.has(c.id)).map((c) => c.id));
  if (centroCustoIds.some((id) => !validos.has(id))) {
    throw new FinanceiroError("VALIDACAO", "Selecione somente centros de custo ativos", "centroCustoIds");
  }
}

function separarRelacoes(input: ProdutoPatchInput) {
  const { fornecedorIds, centroCustoIds, perfilSanitario, perfilNutricional, restaurarNome: _restaurarNome, restaurarApresentacao: _restaurarApresentacao, ...produto } = input;
  return { fornecedorIds, centroCustoIds, perfilSanitario, perfilNutricional, produto };
}

async function validarCatalogosProduto(tx: Prisma.TransactionClient, input: ProdutoPatchInput, anterior?: { fabricanteId: string | null; classificacaoTecnicaId: string | null }) {
  if (input.fabricanteId && input.fabricanteId !== anterior?.fabricanteId) {
    await tx.$queryRaw`SELECT "id" FROM public."FabricanteProduto" WHERE "id" = ${input.fabricanteId}::uuid FOR SHARE`;
    if (!await tx.fabricanteProduto.findFirst({where:{id:input.fabricanteId,ativo:true}})) throw new FinanceiroError("VALIDACAO", "Selecione um fabricante ativo", "fabricanteId");
  }
  if (input.classificacaoTecnicaId && input.classificacaoTecnicaId !== anterior?.classificacaoTecnicaId) {
    await tx.$queryRaw`SELECT "id" FROM public."ClassificacaoTecnicaProduto" WHERE "id" = ${input.classificacaoTecnicaId}::uuid FOR SHARE`;
    if (!await tx.classificacaoTecnicaProduto.findFirst({where:{id:input.classificacaoTecnicaId,ativo:true}})) throw new FinanceiroError("VALIDACAO", "Selecione uma classificação técnica ativa", "classificacaoTecnicaId");
  }
}

async function validarMaterialProduto(tx: Prisma.TransactionClient, usoGenetico: boolean, materialId: string | null | undefined) {
  if (!usoGenetico && !materialId) return;
  if (!usoGenetico) throw new FinanceiroError("VALIDACAO", "Selecione o uso genético para vincular um material", "usoGenetico");
  if (!materialId) throw new FinanceiroError("VALIDACAO", "Selecione um material genético para o produto", "materialGeneticoId");
  await tx.$queryRaw`SELECT id FROM pecuaria."MaterialGenetico" WHERE id = ${materialId} FOR SHARE`;
  if (!await tx.materialGenetico.findFirst({ where: { id: materialId, ativo: true }, select: { id: true } })) {
    throw new FinanceiroError("VALIDACAO", "Selecione um material genético ativo", "materialGeneticoId");
  }
}

async function validarTrocaMaterialProduto(tx: Prisma.TransactionClient, produtoId: string, legado: boolean) {
  if (!legado) {
    const usos = await Promise.all([
      tx.movimentoEstoque.count({ where: { produtoId } }),
      tx.itemOperacao.count({ where: { produtoId } }),
      tx.etapaProtocolo.count({ where: { produtoId } }),
    ]);
    if (usos.every((quantidade) => quantidade === 0)) return;
  }
  throw new FinanceiroError("CONFLITO", "A identidade do produto está preservada no histórico. Cadastre outro produto para associar um material diferente.", "materialGeneticoId");
}

const USO_CAMPO = { genetico: "usoGenetico", sanitario: "usoSanitario", nutricional: "usoNutricional" } as const;

export async function listarProdutos(f?: { id?: string; uso?: keyof typeof USO_CAMPO; q?: string; ativo?: boolean; incluirInativos?: boolean; fabricanteId?: string; classificacaoTecnicaId?: string; principioAtivoId?: string }) {
  const where: Prisma.ProdutoWhereInput = f?.id ? { id: f.id } : {};
  // Filtros pelo valor efetivo: próprio ou, se nulo, herdado do catálogo.
  const efetivo = (campo: "fabricanteId" | "classificacaoTecnicaId", id: string): Prisma.ProdutoWhereInput =>
    ({ OR: [{ [campo]: id }, { [campo]: null, produtoCatalogo: { [campo]: id } }] });
  const and: Prisma.ProdutoWhereInput[] = [];
  if (f?.fabricanteId) and.push(efetivo("fabricanteId", f.fabricanteId));
  if (f?.classificacaoTecnicaId) and.push(efetivo("classificacaoTecnicaId", f.classificacaoTecnicaId));
  if (and.length) where.AND = and;
  if (f?.principioAtivoId) where.produtoCatalogo = { principiosAtivos: { some: { principioAtivoId: f.principioAtivoId } } };
  if (f?.uso) Object.assign(where, { [USO_CAMPO[f.uso]]: true });
  if (f?.q) where.nome = { contains: f.q, mode: "insensitive" };
  if (f?.ativo != null) where.ativo = f.ativo;
  else if (!f?.incluirInativos) where.ativo = true;
  return (await prisma.produto.findMany({ where, orderBy: [{ ativo: "desc" }, { nome: "asc" }], include: includeProduto })).map(produtoDTO);
}

export async function listarProdutosCadastro() {
  return (await prisma.produto.findMany({ include: includeProduto, orderBy: [{ ativo: "desc" }, { nome: "asc" }] })).map(produtoDTO);
}

export async function criarProduto(input: ProdutoInput, usuarioId?: number | null) {
  try {
    return await prisma.$transaction((tx) => criarProdutoTx(tx, input, usuarioId));
  } catch (erro) {
    if (input.produtoCatalogoId && erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      const existente = await prisma.produto.findUnique({ where: { produtoCatalogoId: input.produtoCatalogoId }, select: { id: true } });
      if (existente) throw new FinanceiroError("CONFLITO", "Esta referência já foi adotada. Consulte o produto existente.", "produtoCatalogoId");
    }
    traduzirConflitoUnico(erro, { nome: "Já existe um produto com este nome", produtoCatalogoId: "Esta referência já foi adotada. Consulte o produto existente." });
  }
}

async function validarTipoAplicacaoPerfil(tx: Prisma.TransactionClient, tipoAplicacaoId: string | null | undefined, anterior?: string | null) {
  if (tipoAplicacaoId && tipoAplicacaoId !== anterior && !await tx.tipoAplicacaoSanitaria.findFirst({ where: { id: tipoAplicacaoId, ativo: true }, select: { id: true } })) {
    throw new FinanceiroError("VALIDACAO", "Selecione um tipo de aplicação ativo para o padrão do produto", "perfilSanitario.tipoAplicacaoId");
  }
}

/** Null é admissível apenas se o mesmo campo já era desconhecido no catálogo sanitário. */
function validarCarenciasPerfil(
  perfil: ProdutoInput["perfilSanitario"],
  anterior?: { carenciaLeiteHoras: number | null; carenciaCarneHoras: number | null } | null,
  conservarDesconhecido = false,
) {
  for (const campo of ["carenciaLeiteHoras", "carenciaCarneHoras"] as const) {
    const horas = perfil?.[campo];
    if (horas == null && conservarDesconhecido && anterior?.[campo] == null) continue;
    if (horas == null || !Number.isInteger(horas) || horas < 0) {
      throw new FinanceiroError("VALIDACAO", "Informe a carência em horas; use zero somente para Sem carência.", `perfilSanitario.${campo}`);
    }
  }
}

function validarCadastroServico(servico: boolean, produto: ProdutoPatchInput) {
  if (servico && (produto.rastrearPartidas || produto.minimoEstoque != null || produto.usoGenetico || produto.usoNutricional || produto.usoSanitario))
    throw new FinanceiroError("VALIDACAO", "Serviços admitem cadastro comercial. Lotes, estoque mínimo e usos pecuários exigem um produto físico.");
}

type ReferenciaEmbalagem = Parameters<typeof resolverEmbalagemRetirada>[0]["produtoCatalogo"];

function validarCadastroEmbalagem(
  servico: boolean,
  produto: ProdutoPatchInput,
  produtoCatalogo: ReferenciaEmbalagem,
  anterior?: Prisma.ProdutoGetPayload<{ include: typeof includeProduto }>,
) {
  const conteudo = produto.conteudoEmbalagem === undefined ? anterior?.conteudoEmbalagem : produto.conteudoEmbalagem;
  const configuracao = {
    servico,
    produtoCatalogo,
    unidade: produto.unidade ?? anterior?.unidade ?? "UN",
    apresentacao: produto.apresentacao === undefined ? anterior?.apresentacao : produto.apresentacao,
    conteudoEmbalagem: conteudo == null ? null : new Prisma.Decimal(conteudo),
    unidadeConteudoEmbalagem: produto.unidadeConteudoEmbalagem === undefined ? anterior?.unidadeConteudoEmbalagem : produto.unidadeConteudoEmbalagem,
    rotuloEmbalagem: produto.rotuloEmbalagem === undefined ? anterior?.rotuloEmbalagem : produto.rotuloEmbalagem,
    unidadeContagem: produto.unidadeContagem === undefined ? anterior?.unidadeContagem : produto.unidadeContagem,
    controlePorCaixa: produto.controlePorCaixa ?? anterior?.controlePorCaixa ?? false,
    unidadePrincipal: produto.unidadePrincipal === undefined ? anterior?.unidadePrincipal : produto.unidadePrincipal,
    permiteFracionamento: produto.permiteFracionamento ?? anterior?.permiteFracionamento ?? false,
  };
  const { unidade, unidadeConteudoEmbalagem, rotuloEmbalagem, unidadeContagem, controlePorCaixa, permiteFracionamento } = configuracao;
  if (conteudo != null || unidadeConteudoEmbalagem != null || rotuloEmbalagem != null) {
    if (servico) throw new FinanceiroError("VALIDACAO", "Serviços não têm embalagem de estoque.", "conteudoEmbalagem");
    if (conteudo == null || unidadeConteudoEmbalagem == null)
      throw new FinanceiroError("VALIDACAO", "Informe o conteúdo e a unidade da embalagem em conjunto.", conteudo == null ? "conteudoEmbalagem" : "unidadeConteudoEmbalagem");
    if (!resolverEmbalagemProduto(configuracao))
      throw new FinanceiroError("VALIDACAO", "O conteúdo da embalagem precisa ser compatível com a unidade e a precisão de estoque do produto.", "unidadeConteudoEmbalagem");
  }
  if (unidadeContagem != null && (servico || !unidadeAceitaContagem(unidade) || resolverEmbalagemProduto(configuracao))) {
    throw new FinanceiroError("VALIDACAO", "Use um nome de contagem em Unidades, Caixas ou Sacos sem conteúdo de embalagem.", "unidadeContagem");
  }
  const embalagem = resolverEmbalagemRetirada(configuracao);
  if (unidade === "UN" && embalagem && !embalagem.fator.isInteger()) {
    throw new FinanceiroError("VALIDACAO", "Informe uma quantidade inteira de unidades por embalagem.", "conteudoEmbalagem");
  }
  if (controlePorCaixa && !embalagem) {
    throw new FinanceiroError("VALIDACAO", "Configure o conteúdo da embalagem ou informe sua unidade de contagem.", "controlePorCaixa");
  }
  if (resolverUnidadePrincipal(configuracao) === "EMBALAGEM" && !controlePorCaixa) {
    throw new FinanceiroError("VALIDACAO", "Ative o controle de embalagem para usá-la como unidade principal.", "unidadePrincipal");
  }
  if (permiteFracionamento && (!controlePorCaixa || !embalagem || embalagem.somenteEmbalagem)) {
    throw new FinanceiroError("VALIDACAO", "Para fracionar, ative o controle de embalagem e confira seu conteúdo na unidade de estoque.", "permiteFracionamento");
  }
}

function validarReposicaoProduto(
  servico: boolean,
  produto: ProdutoPatchInput,
  anterior?: Prisma.ProdutoGetPayload<{ include: typeof includeProduto }>,
) {
  const aviso = produto.avisoReposicao === undefined ? anterior?.avisoReposicao : produto.avisoReposicao;
  const minimo = produto.minimoEstoque === undefined ? anterior?.minimoEstoque : produto.minimoEstoque;
  if (aviso != null && servico) {
    throw new FinanceiroError("VALIDACAO", "O aviso de reposição exige um produto físico.", "avisoReposicao");
  }
  if (aviso != null && minimo != null && new Prisma.Decimal(aviso).lt(new Prisma.Decimal(minimo).toDecimalPlaces(2))) {
    throw new FinanceiroError("VALIDACAO", "O aviso de reposição deve ser igual ou maior que o estoque mínimo.", "avisoReposicao");
  }
}

/** Cria o produto dentro de uma transação já aberta (ex.: material genético cria o produto junto). */
/**
 * Recusa nome que só difere de outro produto por maiúsculas, acentos ou espaços; o índice único compara o texto exato.
 * A trava por nome normalizado faz dois cadastros simultâneos esperarem um pelo outro.
 */
async function exigirNomeProdutoLivre(tx: Prisma.TransactionClient, nome: string, ignorarId: string | null = null) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('produto-nome:' || public.normalizar_nome_produto_v1(${nome})))`;
  const [homonimo] = await tx.$queryRaw<{ nome: string; ativo: boolean }[]>`
    SELECT "nome", "ativo" FROM public."Produto"
    WHERE public.normalizar_nome_produto_v1("nome") = public.normalizar_nome_produto_v1(${nome}) AND "id" IS DISTINCT FROM ${ignorarId}
    ORDER BY "ativo" DESC LIMIT 1`;
  if (homonimo) throw new FinanceiroError("CONFLITO", `Já existe um produto com este nome: “${homonimo.nome}”${homonimo.ativo ? "" : " (inativo)"}.`, "nome");
}

export async function criarProdutoTx(tx: Prisma.TransactionClient, input: ProdutoInput, usuarioId?: number | null) {
  const { produtoCatalogoId, ...campos } = input;
  const { fornecedorIds = [], centroCustoIds = [], perfilSanitario, perfilNutricional, produto } = separarRelacoes(campos);
  let nomeAlterado = false;
  let servico = false;
  let referencia: ReferenciaEmbalagem;
  if (produtoCatalogoId) {
    await tx.$queryRaw`SELECT "id" FROM public."ProdutoCatalogo" WHERE "id" = ${produtoCatalogoId}::uuid FOR SHARE`;
    const item = await tx.produtoCatalogo.findUnique({ where: { id: produtoCatalogoId } });
    if (!item?.ativo) throw new FinanceiroError("VALIDACAO", "Selecione uma referência ativa do catálogo", "produtoCatalogoId");
    if (await tx.produto.findUnique({ where: { produtoCatalogoId } })) throw new FinanceiroError("CONFLITO", "Esta referência já foi adotada. Consulte o produto existente.", "produtoCatalogoId");
    referencia = item;
    servico = item.servico;
    nomeAlterado = input.nome !== nomeCompletoCatalogo(item);
  }
  validarCadastroServico(servico, produto);
  validarCadastroEmbalagem(servico, produto, referencia);
  validarReposicaoProduto(servico, produto);
  if (produto.categoriaId == null) throw new FinanceiroError("VALIDACAO", CATEGORIA_OBRIGATORIA, "categoriaId");
  if (produto.categoriaId) await tx.$queryRaw`SELECT "id" FROM public."Categoria" WHERE "id" = ${produto.categoriaId} FOR SHARE`;
  if (!await tx.categoria.findFirst({ where: { id: produto.categoriaId, ativo: true }, select: { id: true } })) throw new FinanceiroError("VALIDACAO", "Selecione uma categoria ativa", "categoriaId");
  await validarCatalogosProduto(tx, produto);
  await validarMaterialProduto(tx, produto.usoGenetico ?? false, produto.materialGeneticoId);
  if (produto.usoSanitario) validarCarenciasPerfil(perfilSanitario);
  await validarFornecedores(tx, fornecedorIds, new Set());
  await validarCentrosCusto(tx, centroCustoIds, new Set());
  if (perfilSanitario && !produto.usoSanitario) throw new FinanceiroError("VALIDACAO", "Selecione o uso sanitário para preencher esse perfil", "usoSanitario");
  await validarTipoAplicacaoPerfil(tx, perfilSanitario?.tipoAplicacaoId);
  if (perfilNutricional && !produto.usoNutricional) throw new FinanceiroError("VALIDACAO", "Selecione o uso nutricional para preencher esse perfil", "usoNutricional");
  await exigirNomeProdutoLivre(tx, produto.nome!);
  const criado = await tx.produto.create({
    data: {
      ...produto,
      ...(produtoCatalogoId ? { produtoCatalogoId, nomeAlterado, servico } : {}),
      nome: input.nome, unidade: input.unidade,
      ...(perfilSanitario ? { perfilSanitarioProduto: { create: perfilSanitario } } : {}),
      ...(perfilNutricional ? { perfilNutricionalProduto: { create: perfilNutricional } } : {}),
      fornecedores: { create: fornecedorIds.map((fornecedorId) => ({ fornecedorId })) },
      centrosCusto: { create: centroCustoIds.map((centroCustoId) => ({ centroCustoId })) },
    },
    include: includeProduto,
  });
  const dto = produtoDTO(criado);
  await auditar(tx, { entidade: "Produto", entidadeId: criado.id, acao: "CRIADO", usuarioId, depois: dto });
  return dto;
}

async function conferirSaldoParaInativar(tx: Prisma.TransactionClient, produtoId: string) {
  const unico = await modoEstoque(tx) === "UNICO";
  const movimentos = await tx.movimentoEstoque.groupBy({
    by: ["propriedadeId", "tipo"],
    where: { produtoId, status: { in: ["CONFIRMADO", "REVERTIDO"] }, ...(unico ? { estoqueUnico: true } : {}) },
    _sum: { quantidade: true },
  });
  const principal = !unico && movimentos.some(m => m.propriedadeId == null) ? await propriedadePrincipalId(tx) : null;
  const saldos = new Map<number | null, Prisma.Decimal>();
  for (const movimento of movimentos) {
    const sitio = unico ? null : movimento.propriedadeId ?? principal;
    const quantidade = movimento._sum.quantidade ?? new Prisma.Decimal(0);
    const saldo = saldos.get(sitio) ?? new Prisma.Decimal(0);
    saldos.set(sitio, movimento.tipo === "SAIDA" ? saldo.minus(quantidade) : saldo.plus(quantidade));
  }
  if ([...saldos.values()].some(saldo => !saldo.isZero())) {
    throw new FinanceiroError("CONFLITO", unico
      ? "O produto ainda tem saldo na fazenda. Regularize o estoque antes de desativá-lo."
      : "O produto ainda tem saldo por sítio. Regularize o estoque de cada sítio antes de desativá-lo.", "ativo");
  }
}

export async function atualizarProduto(id: string, input: ProdutoPatchInput, usuarioId?: number | null) {
  try {
    return await prisma.$transaction(async (tx) => {
      if (input.materialGeneticoId !== undefined || input.unidade !== undefined || input.apresentacao !== undefined || input.restaurarApresentacao || input.controlePorCaixa !== undefined || input.ativo !== undefined ||
          input.conteudoEmbalagem !== undefined || input.unidadeConteudoEmbalagem !== undefined || input.rotuloEmbalagem !== undefined ||
          input.unidadePrincipal !== undefined || input.permiteFracionamento !== undefined || input.unidadeContagem !== undefined) {
        await travarValorizacaoTx(tx, [id]);
      }
      await travarUsosProduto(tx, [id]);
      const anterior = await tx.produto.findUnique({ where: { id }, include: { ...includeProduto, materialGeneticoLegado: { select: { id: true } } } });
      if (!anterior) throw new FinanceiroError("NAO_ENCONTRADO", "Produto não encontrado");
      if (anterior.ativo && input.ativo === false) await conferirSaldoParaInativar(tx, id);
      if (anterior.sucessorEmbalagem && input.ativo === true) throw new FinanceiroError("CONFLITO", "O estoque deste cadastro foi reclassificado. Use o produto que recebeu seu saldo.", "ativo");
      if (anterior.sucessorEmbalagem && input.unidade !== undefined && input.unidade !== anterior.unidade) {
        throw new FinanceiroError("CONFLITO", "A unidade deste cadastro é histórica. Use o produto que recebeu seu saldo.", "unidade");
      }
      const { fornecedorIds, centroCustoIds, perfilSanitario, perfilNutricional, produto } = separarRelacoes(input);
      const definiuEmbalagem = produto.conteudoEmbalagem !== undefined || produto.unidadeConteudoEmbalagem !== undefined;
      if (input.restaurarApresentacao) {
        if (!anterior.produtoCatalogo) throw new FinanceiroError("VALIDACAO", "Somente produto do catálogo pode restaurar a apresentação", "apresentacao");
        if (produto.apresentacao != null || definiuEmbalagem || produto.rotuloEmbalagem !== undefined)
          throw new FinanceiroError("VALIDACAO", "Escolha entre alterar a apresentação e restaurar a apresentação do catálogo", "apresentacao");
        produto.apresentacao = null;
      }
      const mudouApresentacao = produto.apresentacao !== undefined
        && (produto.apresentacao?.trim() || null) !== (anterior.apresentacao?.trim() || null);
      if ((mudouApresentacao || input.restaurarApresentacao) && !definiuEmbalagem && anterior.conteudoEmbalagem != null) {
        produto.conteudoEmbalagem = null;
        produto.unidadeConteudoEmbalagem = null;
        produto.rotuloEmbalagem = null;
      }
      if (produto.controlePorCaixa === false) {
        if (produto.unidadePrincipal === undefined && anterior.unidadePrincipal === "EMBALAGEM") produto.unidadePrincipal = null;
        if (produto.permiteFracionamento === undefined && anterior.permiteFracionamento) produto.permiteFracionamento = false;
      }
      validarCadastroServico(anterior.servico, produto);
      validarCadastroEmbalagem(anterior.servico, produto, anterior.produtoCatalogo, anterior);
      validarReposicaoProduto(anterior.servico, produto, anterior);
      await validarCatalogosProduto(tx, produto, anterior);
      const materialAnterior = anterior.materialGeneticoId ?? anterior.materialGeneticoLegado?.id ?? null;
      const materialId = produto.materialGeneticoId === undefined ? materialAnterior : produto.materialGeneticoId;
      const mudouMaterial = materialId !== materialAnterior;
      const usoGenetico = produto.usoGenetico ?? anterior.usoGenetico;
      if (mudouMaterial && materialAnterior) await validarTrocaMaterialProduto(tx, id, !!anterior.materialGeneticoLegado);
      if (!usoGenetico && materialId) throw new FinanceiroError("CONFLITO", "O material vinculado exige uso genético", "usoGenetico");
      if (mudouMaterial || (usoGenetico && !anterior.usoGenetico)) await validarMaterialProduto(tx, usoGenetico, materialId);
      if (input.restaurarNome && input.nome !== undefined) throw new FinanceiroError("VALIDACAO", "Informe um nome ou restaure o nome do catálogo, não os dois", "restaurarNome");
      if (input.restaurarNome && !anterior.produtoCatalogo) throw new FinanceiroError("VALIDACAO", "Somente produto do catálogo pode restaurar o nome", "restaurarNome");
      // Produto adotado: renomear marca nomeAlterado; restaurar volta ao nome do catálogo (null nos herdáveis restaura a herança).
      const nome = efeitoNomePatch(anterior, input, anterior.produtoCatalogo ? nomeCompletoCatalogo(anterior.produtoCatalogo) : null);

      // Todo produto precisa de categoria. Um produto legado sem categoria só
      // pode ser ativado/desativado sem informá-la; qualquer outra edição exige.
      const categoriaId = produto.categoriaId !== undefined ? produto.categoriaId : anterior.categoriaId;
      const soSituacao = Object.entries(input).every(([campo, valor]) => campo === "ativo" || valor === undefined);
      if (categoriaId == null && !soSituacao) {
        throw new FinanceiroError("VALIDACAO", CATEGORIA_OBRIGATORIA, "categoriaId");
      }
      if (produto.rastrearPartidas !== undefined && produto.rastrearPartidas !== anterior.rastrearPartidas) {
        throw new FinanceiroError("CONFLITO", "Use a conferência de ativação do controle de lotes. Depois de ativado, não pode ser desligado.", "rastrearPartidas");
      }
      if ((perfilSanitario || anterior.perfilSanitarioProduto) && !(produto.usoSanitario ?? anterior.usoSanitario)) throw new FinanceiroError("CONFLITO", "O perfil sanitário exige uso sanitário", "usoSanitario");
      if ((perfilNutricional || anterior.perfilNutricionalProduto) && !(produto.usoNutricional ?? anterior.usoNutricional)) throw new FinanceiroError("CONFLITO", "O perfil nutricional exige uso nutricional", "usoNutricional");
      if ((produto.usoSanitario ?? anterior.usoSanitario) && (perfilSanitario !== undefined || !anterior.usoSanitario)) {
        validarCarenciasPerfil(perfilSanitario, anterior.perfilSanitarioProduto, anterior.usoSanitario);
      }
      const vinculos = [
        ["usoSanitario", "aplicações ou protocolos sanitários", async () => (await tx.aplicacaoProduto.count({ where: { produtoId: id } })) + (await tx.etapaProtocolo.count({ where: { produtoId: id } })) + (await tx.protocoloIatf.count({where:{etapas:{array_contains:[{planoAplicacao:{produtoId:id}}]}}}))],
        ["usoNutricional", "receitas ou fechamentos nutricionais", async () => (await tx.itemDieta.count({ where: { produtoId: id } })) + (await tx.itemFechamentoConsumo.count({ where: { produtoId: id } }))],
      ] as const;
      for (const [campo, descricao, contar] of vinculos) {
        if (produto[campo] === false && await contar() > 0) throw new FinanceiroError("CONFLITO", `Uso exigido por ${descricao}${campo==="usoSanitario"?" ou planos de IATF":""}. Consulte os vínculos antes de alterar.`, campo);
      }

      // Trocar a unidade muda a interpretação de tudo que já foi movimentado
      // (estoque) ou registrado em histórico (compra/venda)
      // na unidade antiga — bloqueia se houver algum registro para esse produto.
      if (produto.unidade !== undefined && produto.unidade !== anterior.unidade) {
        const [movimentos, itensOperacao] = await Promise.all([
          tx.movimentoEstoque.count({ where: { produtoId: id } }),
          tx.itemOperacao.count({ where: { produtoId: id } }),
        ]);
        const planosIatf=await tx.protocoloIatf.count({where:{etapas:{array_contains:[{planoAplicacao:{produtoId:id}}]}}});
        if (movimentos > 0 || itensOperacao > 0 || planosIatf>0) {
          throw new FinanceiroError("VALIDACAO", "Não é possível trocar a unidade de um produto com movimentos de estoque registrados", "unidade");
        }
      }

      if (fornecedorIds !== undefined) {
        await validarFornecedores(tx, fornecedorIds, new Set(anterior.fornecedores.map((v) => v.fornecedorId)));
      }
      if (centroCustoIds !== undefined) {
        await validarCentrosCusto(tx, centroCustoIds, new Set(anterior.centrosCusto.map((v) => v.centroCustoId)));
      }

      await validarTipoAplicacaoPerfil(tx, perfilSanitario?.tipoAplicacaoId, anterior.perfilSanitarioProduto?.tipoAplicacaoId);
      if (nome.nome !== undefined && nome.nome !== anterior.nome) await exigirNomeProdutoLivre(tx, nome.nome, id);
      const atualizado = await tx.produto.update({
        where: { id },
        data: {
          ...produto,
          ...nome,
          ...(perfilSanitario ? { perfilSanitarioProduto: { upsert: { create: perfilSanitario, update: perfilSanitario } } } : {}),
          ...(perfilNutricional ? { perfilNutricionalProduto: { upsert: { create: perfilNutricional, update: perfilNutricional } } } : {}),
          ...(fornecedorIds === undefined ? {} : {
            fornecedores: { deleteMany: {}, create: fornecedorIds.map((fornecedorId) => ({ fornecedorId })) },
          }),
          ...(centroCustoIds === undefined ? {} : {
            centrosCusto: { deleteMany: {}, create: centroCustoIds.map((centroCustoId) => ({ centroCustoId })) },
          }),
        },
        include: includeProduto,
      });
      const antes = produtoDTO(anterior);
      const depois = produtoDTO(atualizado);
      if (input.ativo === false) await marcarReavaliacaoDestinoTx(tx, { produtoId: id }, usuarioId ?? null);
      await auditar(tx, { entidade: "Produto", entidadeId: id, acao: "ATUALIZADO", usuarioId, antes, depois });
      return depois;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (erro) { traduzirConflitoUnico(erro, { nome: "Já existe um produto com este nome" }); }
}

// ── Sugestão de preço na compra ─────────────────────────────────────────────
// O cadastro não guarda preço: a sugestão vem do último item comprado do
// produto em operação confirmada, preferindo o fornecedor informado.
export interface UltimoPrecoDTO {
  valorUnitario: string;
  valorUnitarioEmbalagem?: string;
  embalagemConferida?: z.infer<typeof embalagemConferidaSchema>;
  data: string;
  parceiro: { id: string; nome: string } | null;
}

const TIPOS_COMPRA = ["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO"] as const;

export async function obterUltimoPreco(produtoId: string, f: { parceiroId?: string | null; propriedadeId?: number | null } = {}): Promise<UltimoPrecoDTO | null> {
  const buscar = (parceiroId?: string) => prisma.itemOperacao.findFirst({
    where: {
      produtoId,
      operacao: {
        tipo: { in: [...TIPOS_COMPRA] },
        status: "CONFIRMADA",
        ...(f.propriedadeId != null ? { propriedadeId: f.propriedadeId } : {}),
        ...(parceiroId != null ? { parceiroId } : {}),
      },
    },
    orderBy: [{ operacao: { data: "desc" } }, { operacao: { numero: "desc" } }],
    select: { valorUnitario: true, valorTotal: true, embalagemSnapshot: true, operacao: { select: { data: true, parceiro: { select: { id: true, nome: true } } } } },
  });
  const item = (f.parceiroId != null ? await buscar(f.parceiroId) : null) ?? await buscar();
  if (!item) return null;
  const embalagem = z.object({ quantidadeEstoque: conteudoEmbalagemSchema, conteudo: z.unknown(), unidadeEstoque: z.unknown() }).safeParse(item.embalagemSnapshot);
  const quantidadeEstoque = embalagem.success ? new Prisma.Decimal(embalagem.data.quantidadeEstoque) : null;
  const conferida = embalagem.success && embalagemConferidaSchema.safeParse({ conteudoEstoque: embalagem.data.conteudo, unidadeEstoque: embalagem.data.unidadeEstoque });
  return {
    valorUnitario: quantidadeEstoque ? item.valorTotal.div(quantidadeEstoque).toDecimalPlaces(4).toString() : item.valorUnitario.toString(),
    ...(conferida && conferida.success ? { valorUnitarioEmbalagem: item.valorUnitario.toString(), embalagemConferida: conferida.data } : {}),
    data: item.operacao.data.toISOString().slice(0, 10),
    parceiro: item.operacao.parceiro ? { id: item.operacao.parceiro.id, nome: item.operacao.parceiro.nome } : null,
  };
}

/** Catálogo compartilhado: não revela procedimentos, animais ou custos pecuários. */
export async function listarTiposAplicacaoSanitarios(input: { pagina: number; porPagina: number; busca: string; selecionadoId?: string }) {
  return prisma.$transaction(async tx => {
    const where: Prisma.TipoAplicacaoSanitariaWhereInput = {
      ...(input.selecionadoId ? { id: input.selecionadoId } : { ativo: true }),
      ...inicioDePalavra("nome", input.busca, { insensitive: true }),
    };
    const total = await tx.tipoAplicacaoSanitaria.count({ where });
    const pagina = Math.min(input.pagina, Math.max(1, Math.ceil(total / input.porPagina)));
    const itens = await tx.tipoAplicacaoSanitaria.findMany({ where, select: { id: true, nome: true, ativo: true }, orderBy: [{ nome: "asc" }, { id: "asc" }], skip: (pagina - 1) * input.porPagina, take: input.porPagina });
    return { itens, total, pagina, porPagina: input.porPagina };
  }, { isolationLevel: "RepeatableRead" });
}
