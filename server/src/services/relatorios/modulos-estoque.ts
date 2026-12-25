import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { modoEstoque } from "../estoque/configuracao.js";
import { consultarSaldosLotes } from "../estoque/disponibilidade.js";
import {
  controleEmbalagemDTO,
  embalagemDTO,
  resolverEmbalagemProduto,
  selecionarEmbalagemCatalogo,
} from "../estoque/embalagem.js";
import { listarSaldos } from "../estoque/estoque.js";
import { nomeLotePadrao, validadeVencida } from "../estoque/partidas.calc.js";
import { propriedadePrincipalId } from "../propriedade.js";
import {
  avisoCadastro,
  data,
  dia,
  lista,
  numero,
  quantia,
  reais,
  simNao,
  texto,
  type Acesso,
  type ConsultaModulo,
} from "./modulos-comum.js";
import { consumoRecente, reposicao } from "./modulos-reposicao.js";
import { consultasMovimento } from "./modulos-movimentos.js";

const eixo = "Estoque";
const avisoUnico = "No estoque único o saldo pertence à fazenda inteira. Não some a mesma posição entre sítios.";
const produto = texto("produto", "Produto");
const unidade = texto("unidade", "Unidade");
const categoria = texto("categoria", "Categoria do produto");
const centros = texto(
  "centros",
  "Centros de custo vinculados",
  "Destinos possíveis no cadastro atual. O consumo registra seu próprio destino.",
);
const embalagem = [
  texto("apresentacao", "Apresentação"),
  texto("rotulo", "Rótulo da embalagem"),
  numero("conteudo", "Conteúdo na unidade de estoque"),
  texto("unidadeApresentacao", "Unidade de apresentação"),
  numero("conteudoApresentacao", "Conteúdo da apresentação"),
  texto("origemEmbalagem", "Origem da embalagem"),
  simNao("caixa", "Controle por caixa"),
  numero("fatorCaixa", "Fator da caixa"),
  texto("rotuloRetirada", "Rótulo da retirada"),
  texto("unidadePrincipal", "Unidade principal"),
  simNao("fracionamento", "Permite fracionamento"),
  texto("unidadeContagem", "Unidade de contagem"),
];
const uso = [
  simNao("genetico", "Uso genético"),
  simNao("sanitario", "Uso sanitário"),
  simNao("nutricional", "Uso nutricional"),
  simNao("partidas", "Rastreia lotes"),
  numero("minimo", "Estoque mínimo"),
  numero("aviso", "Aviso de reposição"),
];

function dadosEmbalagem(p: ReturnType<typeof controleEmbalagemDTO> & ReturnType<typeof embalagemDTO>) {
  return {
    rotulo: p.rotuloEmbalagem,
    conteudo: quantia(p.conteudoEmbalagem),
    unidadeApresentacao: p.embalagem?.unidadeConteudo ?? null,
    conteudoApresentacao: quantia(p.embalagem?.conteudo),
    origemEmbalagem: p.embalagem?.origem ?? null,
    caixa: p.controlePorCaixa,
    fatorCaixa: quantia(p.fatorCaixa),
    rotuloRetirada: p.rotuloRetirada,
    unidadePrincipal: p.unidadePrincipal,
    fracionamento: p.permiteFracionamento,
    unidadeContagem: p.unidadeContagem,
  };
}

function saldos({ pecuaria, valores }: Acesso): ConsultaModulo {
  return {
    id: "est-saldos",
    eixo,
    nome: "Saldos de estoque",
    linha: "produto",
    periodo: false,
    aviso: "Posição física de hoje dos produtos ativos. " + avisoUnico,
    campos: [
      produto,
      unidade,
      numero(
        "saldo",
        "Saldo em estoque",
        undefined,
        "Saldo físico na unidade do produto, incluindo o estoque vencido.",
      ),
      numero(
        "disponivel",
        "Saldo disponível",
        undefined,
        "Considera validade conhecida, fracionamento e embalagens inteiras conforme o cadastro.",
      ),
      numero("vencido", "Saldo vencido"),
      numero("semValidade", "Saldo sem validade informada"),
      numero("comCiencia", "Saldo com ciência da validade desconhecida"),
      numero("paraContagem", "Saldo para contagem"),
      numero("previsto", "Consumo previsto"),
      numero("projetado", "Saldo projetado", undefined, "Saldo físico menos o consumo provisório em aberto."),
      texto(
        "reposicao",
        "Situação da reposição",
        "Compara o saldo disponível e a contagem física aos limites e ao controle de embalagens.",
      ),
      simNao(
        "repor",
        "Repor agora",
        "Inclui saldo negativo, esgotado, sem embalagem inteira, abaixo ou no mínimo.",
      ),
      numero(
        "consumo30Dias",
        "Consumo operacional em 30 dias",
        undefined,
        "Saídas de consumo confirmadas nos últimos 30 dias, incluindo hoje. Exclui vendas.",
      ),
      numero(
        "coberturaDias",
        "Dias de cobertura",
        "dias",
        "Saldo disponível dividido pelo consumo médio diário dos últimos 30 dias. Fica em branco sem saldo ou consumo positivo.",
      ),
      simNao("abaixo", "Abaixo do mínimo"),
      simNao("movimentado", "Com movimentação"),
      numero("embalagens", "Embalagens disponíveis"),
      numero("embalagensComCiencia", "Embalagens com ciência da validade desconhecida"),
      categoria,
      centros,
      ...uso,
      ...embalagem,
      ...(valores
        ? [
            reais("medio", "Custo médio", "Valor médio da base conciliada, com até quatro casas decimais."),
            reais(
              "valor",
              "Valor em estoque",
              "Valor da base conciliada. Sem cobertura de valor para o saldo, fica em branco.",
            ),
            simNao("lastro", "Ajuste positivo com lastro"),
          ]
        : []),
    ],
    padrao: ["produto", "unidade", "saldo", "disponivel", "minimo", "abaixo"],
    async consultar(c) {
      const registros = await listarSaldos({ propriedadeId: c.propriedadeId, materialGeneticoVisivel: pecuaria });
      const produtos = registros.slice(0, c.limite + 1);
      const consumo = await consumoRecente(
        c.propriedadeId,
        produtos.map((p) => p.produtoId),
      );
      return {
        total: registros.length,
        linhas: produtos.map((p) => ({
          ...reposicao(p, consumo.get(p.produtoId) ?? 0),
          produto: p.nome,
          unidade: p.unidade,
          saldo: p.saldo,
          disponivel: p.saldoDisponivel,
          vencido: p.saldoVencido,
          semValidade: p.saldoValidadeDesconhecida,
          comCiencia: p.saldoComCiencia,
          paraContagem: p.saldoParaContagem,
          previsto: p.consumoVirtual,
          projetado: p.saldoProjetado,
          abaixo: p.abaixoMinimo,
          movimentado: p.temMovimentacao,
          embalagens: p.embalagensDisponiveis ?? null,
          embalagensComCiencia: p.embalagensComCiencia ?? null,
          categoria: p.categoria?.nome ?? null,
          centros: lista(p.centrosCusto.map((cc) => cc.nome).sort()),
          minimo: p.minimoEstoque,
          aviso: p.avisoReposicao,
          genetico: p.usoGenetico,
          sanitario: p.usoSanitario,
          nutricional: p.usoNutricional,
          partidas: p.rastrearPartidas,
          apresentacao: p.apresentacao,
          ...dadosEmbalagem(p),
          medio: p.custoMedio,
          valor: p.valor,
          lastro: p.ajustePositivoTemLastro,
        })),
      };
    },
  };
}

function lotes({ valores }: Acesso): ConsultaModulo {
  return {
    id: "est-lotes",
    eixo,
    nome: "Lotes e validades",
    linha: "lote do produto",
    periodo: true,
    aviso:
      "Posição até o último dia do período. Códigos agrupados pela mesma partida contam uma única vez. " +
      avisoUnico,
    campos: [
      produto,
      unidade,
      texto("codigo", "Código do lote"),
      texto("nome", "Nome do lote"),
      texto("aliases", "Outros códigos do lote"),
      data("validade", "Validade"),
      simNao("vencido", "Vencido na data de referência"),
      numero("saldo", "Saldo do lote"),
      texto("fabricante", "Fabricante do lote"),
      texto("origem", "Origem do rastreio"),
      ...(valores ? [numero("valorizado", "Quantidade com lastro de valor")] : []),
    ],
    padrao: ["produto", "codigo", "validade", "vencido", "unidade", "saldo"],
    async consultar(c) {
      return prisma.$transaction(
        async (tx) => {
          const modo = await modoEstoque(tx);
          const principal = modo === "UNICO" ? null : await propriedadePrincipalId(tx);
          const data = new Date(c.fim);
          const produtos = await tx.produto.findMany({ where: { rastrearPartidas: true }, select: { id: true } });
          const grupos = await consultarSaldosLotes(
            tx,
            produtos.map((p) => p.id),
            { modo, principal, data, propriedadeId: c.propriedadeId },
          );
          const porId = new Map([...grupos.values()].flat().map((l) => [l.partidaId, l]));
          if (!porId.size) return { linhas: [] };
          const registros = await tx.partidaProduto.findMany({
            where: { id: { in: [...porId.keys()] } },
            include: { aliases: { select: { codigo: true } }, produto: { select: { nome: true, unidade: true } } },
            orderBy: [{ validade: "asc" }, { codigo: "asc" }, { id: "asc" }],
            take: c.limite + 1,
          });
          return {
            linhas: registros.map((l) => ({
              produto: l.produto.nome,
              unidade: l.produto.unidade,
              codigo: l.codigo,
              nome: l.nome ?? nomeLotePadrao(l.produto.nome, l.validade),
              aliases: lista(l.aliases.map((a) => a.codigo).sort()),
              validade: dia(l.validade),
              vencido: l.validade ? validadeVencida(l.validade, data) : null,
              fabricante: l.fabricante,
              origem: l.origemRastreio,
              saldo: quantia(porId.get(l.id)?.saldo),
              valorizado: quantia(porId.get(l.id)?.saldoValorizado),
            })),
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    },
  };
}

function produtos({ financeiro, pecuaria }: Acesso): ConsultaModulo {
  const nome = { select: { nome: true } } as const;
  return {
    id: "est-produtos",
    eixo,
    nome: "Produtos e serviços",
    linha: "cadastro de produto ou serviço",
    periodo: false,
    aviso: avisoCadastro,
    campos: [
      produto,
      texto("codigo", "Código de referência"),
      simNao("ativo", "Produto ativo"),
      simNao("servico", "É serviço"),
      unidade,
      categoria,
      centros,
      texto("fabricante", "Fabricante"),
      texto("classe", "Classificação técnica"),
      texto("principios", "Princípios ativos"),
      texto("conservacao", "Conservação"),
      texto("observacao", "Observação do produto"),
      texto("catalogo", "Nome no catálogo"),
      texto("origem", "Fonte do catálogo"),
      texto("codigoCatalogo", "Código no catálogo"),
      numero("versao", "Versão do catálogo"),
      texto("anterior", "Produto anterior à mudança de embalagem"),
      texto("sucessor", "Sucessor de embalagem"),
      ...uso,
      ...embalagem,
      ...(financeiro ? [texto("fornecedores", "Fornecedores usuais")] : []),
      ...(pecuaria
        ? [
            texto("material", "Material genético"),
            texto("tipoMaterial", "Tipo de material"),
            texto("semen", "Tipo de sêmen"),
            numero("materiaSeca", "Matéria seca", "%"),
            numero("carenciaLeite", "Carência padrão para leite", "h"),
            numero("carenciaCarne", "Carência padrão para carne", "h"),
            texto("via", "Via padrão"),
            texto("orientacao", "Orientação de uso"),
            texto("referencia", "Referência técnica"),
            texto("aplicacao", "Tipo de aplicação padrão"),
          ]
        : []),
    ],
    padrao: ["produto", "codigo", "categoria", "unidade", "fabricante", "ativo"],
    async consultar(c) {
      const consulta = {
        include: {
          categoria: nome,
          centrosCusto: { select: { centroCusto: nome } },
          fabricante: nome,
          classificacaoTecnica: nome,
          produtoAnteriorEmbalagem: nome,
          sucessorEmbalagem: nome,
          produtoCatalogo: {
            select: {
              ...selecionarEmbalagemCatalogo,
              nome: true,
              fonte: true,
              codigoOrigem: true,
              versaoCatalogo: true,
              principiosAtivos: { orderBy: { ordem: "asc" }, select: { principioAtivo: nome } },
            },
          },
          fornecedores: {
            where: financeiro ? {} : { fornecedorId: { in: new Array<string>() } },
            select: { fornecedor: nome },
          },
        },
        orderBy: { nome: "asc" },
        take: c.limite + 1,
      } as const satisfies Prisma.ProdutoFindManyArgs;
      const registros = pecuaria
        ? await prisma.produto.findMany({
            ...consulta,
            include: {
              ...consulta.include,
              materialGenetico: { select: { nome: true, tipo: true, tipoSemen: true } },
              perfilNutricionalProduto: true,
              perfilSanitarioProduto: { include: { tipoAplicacao: nome } },
            },
          })
        : (await prisma.produto.findMany(consulta)).map((p) => ({
            ...p,
            materialGenetico: null,
            perfilNutricionalProduto: null,
            perfilSanitarioProduto: null,
          }));
      return {
        linhas: registros.map((p) => {
          const catalogo = p.produtoCatalogo;
          const sanidade = p.perfilSanitarioProduto;
          return {
            produto: p.nome,
            codigo: p.codigoReferencia,
            ativo: p.ativo,
            servico: p.servico,
            unidade: p.unidade,
            categoria: p.categoria?.nome ?? null,
            centros: lista(p.centrosCusto.map((cc) => cc.centroCusto.nome).sort()),
            fabricante: p.fabricante?.nome ?? null,
            classe: p.classificacaoTecnica?.nome ?? null,
            principios: lista(catalogo?.principiosAtivos.map((i) => i.principioAtivo.nome) ?? []),
            conservacao: p.conservacao,
            observacao: p.observacao,
            catalogo: catalogo?.nome ?? null,
            origem: catalogo?.fonte ?? null,
            codigoCatalogo: catalogo?.codigoOrigem ?? null,
            versao: catalogo?.versaoCatalogo ?? null,
            anterior: p.produtoAnteriorEmbalagem?.nome ?? null,
            sucessor: p.sucessorEmbalagem?.nome ?? null,
            genetico: p.usoGenetico,
            sanitario: p.usoSanitario,
            nutricional: p.usoNutricional,
            partidas: p.rastrearPartidas,
            minimo: quantia(p.minimoEstoque),
            aviso: quantia(p.avisoReposicao),
            apresentacao: p.apresentacao ?? catalogo?.apresentacao ?? null,
            ...dadosEmbalagem({ ...controleEmbalagemDTO(p), ...embalagemDTO(resolverEmbalagemProduto(p)) }),
            fornecedores: lista(p.fornecedores?.map((f) => f.fornecedor.nome).sort() ?? []),
            material: p.materialGenetico?.nome ?? null,
            tipoMaterial: p.materialGenetico?.tipo ?? null,
            semen: p.materialGenetico?.tipoSemen ?? null,
            materiaSeca: quantia(p.perfilNutricionalProduto?.materiaSecaPercentual),
            carenciaLeite: sanidade?.carenciaLeiteHoras ?? null,
            carenciaCarne: sanidade?.carenciaCarneHoras ?? null,
            via: sanidade?.viaPadrao ?? null,
            orientacao: sanidade?.orientacaoUso ?? null,
            referencia: sanidade?.referenciaTecnica ?? null,
            aplicacao: sanidade?.tipoAplicacao?.nome ?? null,
          };
        }),
      };
    },
  };
}

export function consultasEstoque(acesso: Acesso): ConsultaModulo[] {
  return [saldos(acesso), lotes(acesso), produtos(acesso), ...consultasMovimento(acesso)];
}
