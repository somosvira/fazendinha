import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { sqlOperacaoSemFolha } from "../financeiro/folha.regras.js";
import { dinheiro } from "../financeiro/regras.js";
import {
  data,
  dia,
  numero,
  op,
  quantia,
  reais,
  rotulo,
  simNao,
  texto,
  type Acesso,
  type ConsultaModulo,
} from "./modulos-comum.js";
import { camposComerciais, composicaoItem } from "./modulos-comercial.js";
import { ErroRelatorio, type Contexto } from "./tipos.js";

const eixo = "Financeiro";
const aviso =
  "Valores contratados, independentemente do pagamento. Serviços sem item aparecem uma vez. A folha tem consulta própria.";

// Mesma população para a compra por item e a curva ABC. A chave do produto
// permanece estável após renomeá-lo. Sem produto, usa-se a descrição escrita.
function compras(c: Contexto, acesso: Acesso) {
  return Prisma.sql`
    FROM public."Operacao" o
    LEFT JOIN public."ItemOperacao" i ON i."operacaoId" = o.id
    LEFT JOIN public."Produto" p ON p.id = i."produtoId"
    WHERE o."propriedadeId" = ${c.propriedadeId} AND o.status = 'CONFIRMADA'
      AND o.data BETWEEN ${c.inicio}::date AND ${c.fim}::date
      AND o.tipo IN ('COMPRA_ESTOQUE','COMPRA_CONSUMO_DIRETO','COMPRA_ANIMAIS','SERVICO')
      ${acesso.salarios ? Prisma.empty : Prisma.sql`AND ${sqlOperacaoSemFolha(Prisma.sql`o`)}`}`;
}

type Despesa = { chave: string; item: string; valor: Prisma.Decimal; quantidade: number };
export function curvaABC(despesas: Despesa[], classeA = 80, classeB = 95) {
  if (!(classeA > 0 && classeA < classeB && classeB < 100)) {
    throw new ErroRelatorio("Use limites crescentes de A e B entre 0 e 100%.");
  }
  const grupos = [...despesas].sort(
    (a, b) =>
      b.valor.comparedTo(a.valor) || a.item.localeCompare(b.item, "pt-BR") || a.chave.localeCompare(b.chave),
  );
  const total = grupos.reduce((s, d) => s.plus(d.valor), dinheiro(0));
  const percentual = (v: Prisma.Decimal) =>
    total.isZero() ? null : v.mul(100).div(total).toDecimalPlaces(4).toNumber();
  let acumulado = dinheiro(0);
  return grupos.map(({ item, valor, quantidade }, i) => {
    const anterior = acumulado.mul(100);
    const classe = total.isZero()
      ? null
      : anterior.lt(total.mul(classeA))
        ? "A"
        : anterior.lt(total.mul(classeB))
          ? "B"
          : "C";
    acumulado = acumulado.plus(valor);
    return {
      item,
      posicao: i + 1,
      quantidade,
      gasto: valor.toNumber(),
      parcela: percentual(valor),
      acumulado: percentual(acumulado),
      classe,
    };
  });
}

type ItemCompra = {
  data: Date;
  operacao: number;
  tipo: string;
  descricao: string | null;
  fornecedor: string | null;
  ordem: number | null;
  item: string;
  produto: string | null;
  codigo: string | null;
  categoria: string | null;
  grupo: string | null;
  centro: string | null;
  unidade: string | null;
  quantidade: Prisma.Decimal | null;
  unitario: Prisma.Decimal | null;
  valor: Prisma.Decimal;
  estoque: boolean | null;
  animalId: string | null;
  composicao: Prisma.JsonValue;
  embalagem: string | null;
  unidadeEstoque: string | null;
  volume: string | null;
  precoAnimais: string | null;
};

export function consultasCompras(acesso: Acesso): ConsultaModulo[] {
  return [
    {
      id: "fin-compras",
      eixo,
      nome: "Gastos por categoria",
      linha: "item de compra",
      periodo: true,
      aviso,
      dataEvento: "data",
      chaveAnimal: acesso.pecuaria ? "animalId" : undefined,
      campos: [
        data("data", "Data da compra"),
        texto("grupo", "Grupo", "Grupo atual da categoria financeira registrada no item."),
        texto("categoria", "Categoria financeira"),
        texto("centro", "Centro do item", "Centro do item ou, quando ausente, da operação."),
        texto("item", "Item comprado"),
        reais(
          "valor",
          "Valor contratado",
          "Total líquido registrado no item, já com o desconto comercial aplicado.",
        ),
        texto("operacao", "Nº da operação"),
        texto("tipo", "Tipo da compra"),
        texto("descricao", "Descrição da compra"),
        texto("fornecedor", "Fornecedor"),
        texto("produto", "Produto cadastrado"),
        texto("codigo", "Código do produto"),
        numero("ordem", "Posição do item"),
        numero("quantidade", "Quantidade comprada"),
        texto("unidade", "Unidade de compra"),
        reais("unitario", "Preço unitário"),
        simNao("estoque", "Movimenta estoque"),
        texto("embalagem", "Embalagem da compra"),
        numero("volume", "Quantidade convertida"),
        texto("unidadeEstoque", "Unidade de estoque"),
        ...camposComerciais,
        ...(acesso.pecuaria
          ? [texto("precoAnimais", "Modalidade do preço de animais"), simNao("vinculado", "Animal identificado")]
          : []),
      ],
      padrao: ["data", "grupo", "categoria", "centro", "item", "valor"],
      modelo: { id: 1026, descricao: "Confira o valor contratado por categoria, centro e item comprado." },
      async consultar(c) {
        const itens = await prisma.$queryRaw<ItemCompra[]>(Prisma.sql`
          WITH compra AS (
            SELECT o.data, o.numero operacao, o.tipo::text tipo, o.descricao, o."parceiroId", i.ordem, o."composicaoComercial" composicao,
              COALESCE(i.descricao, o.descricao, o.tipo::text) item, p.nome produto, p."codigoReferencia" codigo,
              CASE WHEN i.id IS NULL THEN o."categoriaId" ELSE i."categoriaId" END "categoriaId",
              CASE WHEN i.id IS NULL THEN o."categoriaNome" ELSE i."categoriaNome" END "categoriaNome",
              COALESCE(i."centroCustoId", o."centroCustoId") "centroId", i."centroCustoNome", i.unidade, i.quantidade,
              i."valorUnitario" unitario, COALESCE(i."valorTotal", o."valorTotal") valor, i.estocavel estoque,
              i."embalagemSnapshot"->>'rotulo' embalagem, i."embalagemSnapshot"->>'unidadeEstoque' "unidadeEstoque",
              i."embalagemSnapshot"->>'quantidadeEstoque' volume,
              ${acesso.pecuaria ? Prisma.sql`i."animalId", o."precoAnimais"` : Prisma.sql`NULL AS "animalId", NULL AS "precoAnimais"`}
            ${compras(c, acesso)}
            ${acesso.pecuaria && c.animalId ? Prisma.sql`AND i."animalId" = ${c.animalId}` : Prisma.empty}
            ORDER BY o.data DESC, o.numero DESC, i.ordem LIMIT ${c.limite + 1}
          )
          SELECT x.*, f.nome fornecedor, COALESCE(x."categoriaNome", cat.nome) categoria,
            g.nome grupo, COALESCE(x."centroCustoNome", cc.nome) centro
          FROM compra x
          LEFT JOIN public."Parceiro" f ON f.id = x."parceiroId"
          LEFT JOIN public."Categoria" cat ON cat.id = x."categoriaId"
          LEFT JOIN public."GrupoCategoria" g ON g.id = cat."grupoId"
          LEFT JOIN public."CentroCusto" cc ON cc.id = x."centroId"
          ORDER BY x.data DESC, x.operacao DESC, x.ordem`);
        return {
          linhas: itens.map((i) => ({
            data: dia(i.data),
            operacao: op(i.operacao),
            tipo: rotulo(i.tipo),
            descricao: i.descricao,
            fornecedor: i.fornecedor,
            ...composicaoItem(i.composicao, i.ordem),
            ordem: i.ordem,
            item: i.item,
            produto: i.produto,
            codigo: i.codigo,
            grupo: i.grupo,
            categoria: i.categoria,
            centro: i.centro,
            quantidade: quantia(i.quantidade),
            unidade: i.unidade,
            unitario: quantia(i.unitario),
            valor: quantia(i.valor),
            estoque: i.estoque,
            embalagem: i.embalagem,
            volume: i.volume && Number.isFinite(Number(i.volume)) ? Number(i.volume) : null,
            unidadeEstoque: i.unidadeEstoque,
            animalId: i.animalId,
            vinculado: i.animalId != null,
            precoAnimais: rotulo(i.precoAnimais),
          })),
        };
      },
    },
    {
      id: "fin-abc",
      eixo,
      nome: "Curva ABC de despesas",
      linha: "produto ou serviço",
      periodo: true,
      aviso,
      campos: [
        texto(
          "item",
          "Produto ou serviço",
          "Agrupa por produto cadastrado ou, na ausência de cadastro, por descrição idêntica.",
        ),
        reais("gasto", "Gasto", "Soma dos valores contratados de compras e serviços confirmados no período."),
        numero("parcela", "Parcela", "%", "Gasto do grupo dividido pelo total elegível do período."),
        numero(
          "acumulado",
          "Acumulado",
          "%",
          "Percentual acumulado na ordem decrescente de gasto, antes de filtrar linhas.",
        ),
        texto(
          "classe",
          "Classe",
          "O item que ultrapassa o limite encerra a classe. Empates seguem o nome e o identificador.",
        ),
        numero("posicao", "Posição na curva"),
        numero("quantidade", "Itens de compra", "itens"),
      ],
      padrao: ["item", "gasto", "parcela", "acumulado", "classe"],
      modelo: {
        id: 1027,
        descricao: "Ordene despesas por participação no valor contratado e confira os limites das classes.",
      },
      async consultar(c) {
        const grupos = await prisma.$queryRaw<Despesa[]>(Prisma.sql`
          SELECT COALESCE('p:' || p.id, 'd:' || COALESCE(i.descricao, o.descricao, o.tipo::text)) chave,
            COALESCE(p.nome, i.descricao, o.descricao, o.tipo::text) item,
            SUM(COALESCE(i."valorTotal", o."valorTotal")) valor, COUNT(*)::int quantidade
          ${compras(c, acesso)}
          GROUP BY 1, 2 ORDER BY valor DESC, item, chave LIMIT ${c.limite + 1}`);
        if (grupos.length > c.limite)
          throw new ErroRelatorio("Muitos grupos para a curva ABC. Reduza o período.", 413);
        const linhas = curvaABC(grupos, c.classeA, c.classeB);
        return {
          linhas,
          avisos: [
            `Limites de A e B em ${c.classeA ?? 80}% e ${c.classeB ?? 95}%. O item que cruza o limite fecha a classe. Empates seguem o nome e o identificador. Os filtros de linha preservam a classificação do período.`,
            ...(linhas.length && linhas[0].classe == null
              ? ["Total elegível igual a zero. Percentuais e classes indisponíveis."]
              : []),
          ],
        };
      },
    },
  ];
}
