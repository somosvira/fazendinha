import type { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { filtroMovimentoPorSitioFato } from "../estoque/escopo.js";
import { METODO_LEITE, valoresMovimentosLeiteTx } from "../estoque/leite.js";
import {
  data,
  dia,
  lista,
  numero,
  op,
  periodo,
  quantia,
  reais,
  rotulo,
  simNao,
  texto,
  type Acesso,
  type ConsultaModulo,
} from "./modulos-comum.js";
import { origensConsumo } from "./modulos-reposicao.js";
import type { Contexto } from "./tipos.js";

const nome = { select: { nome: true } } as const;
const regraCustos =
  "Custos diretos de consumos com destino e valor documentados. Sem depreciação ou rateio indireto. Devoluções do consumo diário reduzem a quantidade e o custo.";
const regraMovimentos =
  "Movimentos vigentes no sítio do fato. Estornos e baixas manuais da fazenda sem sítio ficam fora do recorte.";

// No estoque único a âncora de uma baixa manual não é seu sítio de consumo.
// O centro do cadastro do produto tampouco comprova destino histórico.
async function filtroMovimentos(
  c: Contexto,
  custos: boolean,
  pecuaria: boolean,
): Promise<Prisma.MovimentoEstoqueWhereInput> {
  const filtros: Prisma.MovimentoEstoqueWhereInput[] = [
    await filtroMovimentoPorSitioFato(prisma, c.propriedadeId),
    { NOT: { estoqueUnico: true, baixaManual: { isNot: null } } },
  ];
  if (custos) {
    filtros.push({
      OR: [
        { tipo: "SAIDA", origem: { in: [...origensConsumo] } },
        { tipo: "ENTRADA", origem: "NUTRICAO", vinculoConsumoDiario: { isNot: null } },
      ],
    });
  }
  if (pecuaria && c.animalId) {
    const fato = { animalId: c.animalId, propriedadeId: c.propriedadeId, status: "VALIDO" } as const;
    filtros.push({ OR: [{ aplicacaoProduto: fato }, { TentativaReprodutiva: fato }] });
  }
  return { AND: filtros, status: "CONFIRMADO", reversaoDeId: null, revertidoPor: null, data: periodo(c) };
}

export function custoDireto(valor: Prisma.Decimal | null, centro: string | null) {
  const cobertura =
    valor == null
      ? centro
        ? "Valor pendente"
        : "Valor e centro pendentes"
      : centro
        ? "Identificado"
        : "Centro pendente";
  return { custo: centro ? quantia(valor) : null, cobertura };
}

function movimentos(acesso: Acesso, custos: boolean): ConsultaModulo {
  const { financeiro, pecuaria, valores } = acesso;
  const padrao = custos
    ? ["data", "centro", "produto", "unidade", "quantidade", "custo"]
    : ["data", "produto", "tipo", "origem", "unidade", "quantidade"];
  return {
    id: custos ? "cus-consumos" : "est-movimentos",
    eixo: custos ? "Custos" : "Estoque",
    nome: custos ? "Custos diretos identificados" : "Movimentos de estoque",
    linha: custos ? "consumo" : "movimento",
    periodo: true,
    dataEvento: "data",
    chaveAnimal: pecuaria ? "animalId" : undefined,
    aviso: custos ? regraCustos + " " + regraMovimentos : regraMovimentos,
    campos: [
      data(
        "data",
        custos ? "Dia do consumo" : "Data do movimento",
        "Dia do movimento de estoque no sítio do fato.",
      ),
      texto(
        "centro",
        "Centro de destino",
        "Centro registrado no movimento, preservado o nome anotado na baixa manual.",
      ),
      texto("produto", custos ? "Item consumido" : "Produto movimentado"),
      texto("unidade", "Unidade"),
      numero("quantidade", "Quantidade"),
      ...(custos
        ? [
            reais(
              "custo",
              "Custo identificado",
              "Parcela documentada da saída destinada ao centro. Sem centro ou valor, fica em branco.",
            ),
            texto("cobertura", "Cobertura de custo"),
          ]
        : []),
      texto("numero", "Nº do movimento"),
      texto("tipo", "Tipo de movimento"),
      texto("origem", "Origem do movimento"),
      texto("categoria", "Categoria do produto"),
      texto("codigo", "Código do produto"),
      simNao("unico", "Estoque único"),
      texto("lotes", "Lotes do produto"),
      texto("partidas", "Códigos das partidas"),
      texto("validades", "Validades registradas"),
      numero("totalLotes", "Partidas utilizadas"),
      texto("registradoPor", "Registrado por"),
      texto("registro", "Registro (UTC)"),
      texto("pessoa", "Pessoa vinculada à baixa"),
      texto("motivo", "Motivo da perda"),
      texto("embalagem", "Embalagem de retirada"),
      numero("informada", "Quantidade informada na baixa"),
      texto("unidadeBaixa", "Unidade informada na baixa"),
      numero("caixas", "Caixas retiradas"),
      numero("fator", "Conteúdo da embalagem"),
      numero("saldoApos", "Saldo após a retirada"),
      ...(financeiro
        ? [texto("operacao", "Nº da operação financeira"), texto("fornecedor", "Fornecedor da entrada")]
        : []),
      ...(valores
        ? [
            texto("metodo", "Método de valorização"),
            reais("unitario", "Custo unitário registrado"),
            reais(
              "valor",
              "Valor do movimento",
              "Valor gravado no movimento ou apurado na origem do leite, inclusive sem centro de destino.",
            ),
          ]
        : []),
      ...(pecuaria
        ? [
            texto("vinculo", "Vínculo com a Pecuária"),
            texto("brinco", "Brinco vinculado"),
            texto("loteAnimal", "Lote do consumo nutricional"),
            data("diaConsumo", "Dia da dieta"),
            texto("motivoCorrecao", "Motivo do ajuste de consumo"),
          ]
        : []),
      ...(pecuaria && valores ? [texto("observacao", "Observação do movimento")] : []),
    ],
    padrao,
    modelo: custos
      ? {
          id: 1030,
          descricao: "Confira os consumos por centro de destino com os custos registrados na saída.",
          variacoes: [
            {
              id: 1063,
              nome: "Consumos por item",
              ordenar: "produto",
              campos: ["produto", "data", "centro", "unidade", "quantidade", "custo"],
              aviso: "Valores diretos por item e centro de custo, sem distribuir custos indiretos.",
            },
          ],
        }
      : undefined,
    async consultar(c) {
      const where = await filtroMovimentos(c, custos, pecuaria);
      const vinculo = { select: { status: true, animalId: true, propriedadeId: true } } as const;
      const consulta = {
        where,
        orderBy: [{ data: "desc" as const }, { seq: "desc" as const }],
        take: c.limite + 1,
        select: {
          id: true,
          seq: true,
          data: true,
          tipo: true,
          origem: true,
          quantidade: true,
          custoUnitario: valores,
          valorTotal: valores,
          produto: { select: { nome: true, unidade: true, codigoReferencia: true, categoria: nome } },
          centroCusto: nome,
          estoqueUnico: true,
          criadoPor: nome,
          createdAt: true,
          observacao: pecuaria && valores,
          metodoValorizacao: valores,
          operacao: { select: { numero: true, parceiro: nome, propriedadeId: true } },
          baixaManual: {
            select: {
              registradoPorNome: true,
              pessoaVinculada: true,
              motivoPerda: true,
              centroCustoNome: true,
              rotuloEmbalagem: true,
              quantidadeInformada: true,
              unidadeInformada: true,
              conteudoEstoque: true,
              saldoApos: true,
            },
          },
          retiradaCaixa: {
            select: { rotuloEmbalagem: true, quantidadeCaixas: true, fatorCaixa: true, saldoAnterior: true },
          },
          alocacaoPartidaEstoques: {
            orderBy: { partidaId: "asc" },
            select: { partida: { select: { codigo: true, nome: true, validade: true, lotePrincipal: nome } } },
          },
          vinculoConsumoDiario: { select: { quantidade: true, valor: valores } },
        },
      } satisfies Prisma.MovimentoEstoqueFindManyArgs;
      const registros = pecuaria
        ? await prisma.movimentoEstoque.findMany({
            ...consulta,
            select: {
              ...consulta.select,
              aplicacaoProduto: { select: { ...vinculo.select, animal: { select: { brinco: true } } } },
              TentativaReprodutiva: {
                select: {
                  ...vinculo.select,
                  Animal_TentativaReprodutiva_animalIdToAnimal: { select: { brinco: true } },
                },
              },
              itemFechamentoConsumo: { select: { fechamento: { select: { propriedadeId: true, lote: nome } } } },
              vinculoConsumoDiario: {
                select: {
                  quantidade: true,
                  valor: valores,
                  motivo: true,
                  item: {
                    select: {
                      dia: { select: { data: true, mes: { select: { propriedadeId: true, lote: nome } } } },
                    },
                  },
                },
              },
            },
          })
        : (await prisma.movimentoEstoque.findMany(consulta)).map((m) => ({
            ...m,
            aplicacaoProduto: null,
            TentativaReprodutiva: null,
            itemFechamentoConsumo: null,
            vinculoConsumoDiario: m.vinculoConsumoDiario && {
              ...m.vinculoConsumoDiario,
              motivo: null,
              item: null,
            },
          }));
      const leite = await valoresMovimentosLeiteTx(
        prisma,
        valores ? registros.filter((m) => m.metodoValorizacao === METODO_LEITE).map((m) => m.id) : [],
      );
      let semValor = 0,
        semCentro = 0;
      const linhas = registros.map((m) => {
        const valorMovimento = leite.get(m.id) ?? m;
        const baixa = m.baixaManual;
        const retirada = m.retiradaCaixa;
        const centro = baixa?.centroCustoNome ?? m.centroCusto?.nome ?? null;
        const consumo = m.vinculoConsumoDiario;
        const valor = custos && consumo ? consumo.valor : valorMovimento.valorTotal;
        const quantidade = custos && consumo ? consumo.quantidade : m.quantidade;
        if (valor == null) semValor++;
        if (!centro) semCentro++;
        const aplicacao =
          m.aplicacaoProduto?.status === "VALIDO" && m.aplicacaoProduto.propriedadeId === c.propriedadeId
            ? m.aplicacaoProduto
            : null;
        const tentativa =
          m.TentativaReprodutiva?.status === "VALIDO" && m.TentativaReprodutiva.propriedadeId === c.propriedadeId
            ? m.TentativaReprodutiva
            : null;
        const fechamento = m.itemFechamentoConsumo?.fechamento;
        const dieta = consumo?.item?.dia;
        const lote =
          fechamento?.propriedadeId === c.propriedadeId
            ? fechamento.lote.nome
            : dieta?.mes.propriedadeId === c.propriedadeId
              ? dieta.mes.lote.nome
              : null;
        const partidas = m.alocacaoPartidaEstoques.map((a) => a.partida);
        const operacao = m.operacao?.propriedadeId === c.propriedadeId ? m.operacao : null;
        return {
          data: dia(m.data),
          centro,
          produto: m.produto.nome,
          unidade: m.produto.unidade,
          quantidade: quantia(quantidade),
          ...custoDireto(valor, centro),
          numero: "#" + m.seq,
          tipo: rotulo(m.tipo),
          origem: baixa && m.origem === "CONSUMO_DIRETO" ? "Consumo interno" : rotulo(m.origem),
          categoria: m.produto.categoria?.nome ?? null,
          codigo: m.produto.codigoReferencia,
          unico: m.estoqueUnico,
          lotes: lista(partidas.map((p) => p.lotePrincipal?.nome ?? p.nome)),
          partidas: lista(partidas.map((p) => p.codigo)),
          validades: lista(partidas.map((p) => dia(p.validade))),
          totalLotes: partidas.length,
          registro: m.createdAt.toISOString(),
          registradoPor: baixa?.registradoPorNome ?? m.criadoPor?.nome ?? null,
          pessoa: baixa?.pessoaVinculada ?? null,
          motivo: rotulo(baixa?.motivoPerda),
          embalagem: baixa?.rotuloEmbalagem ?? retirada?.rotuloEmbalagem ?? null,
          informada: quantia(baixa?.quantidadeInformada),
          unidadeBaixa: rotulo(baixa?.unidadeInformada),
          caixas: retirada?.quantidadeCaixas ?? null,
          fator: quantia(baixa?.conteudoEstoque ?? retirada?.fatorCaixa),
          saldoApos: quantia(baixa?.saldoApos ?? retirada?.saldoAnterior.minus(m.quantidade)),
          operacao: op(operacao?.numero),
          fornecedor: m.tipo === "ENTRADA" ? (operacao?.parceiro?.nome ?? null) : null,
          metodo: m.metodoValorizacao,
          unitario: quantia(valorMovimento.custoUnitario),
          valor: quantia(valorMovimento.valorTotal),
          animalId: aplicacao?.animalId ?? tentativa?.animalId ?? null,
          brinco:
            aplicacao?.animal.brinco ?? tentativa?.Animal_TentativaReprodutiva_animalIdToAnimal.brinco ?? null,
          vinculo: aplicacao
            ? "Aplicação sanitária"
            : tentativa
              ? "Tentativa reprodutiva"
              : lote
                ? "Nutrição"
                : null,
          loteAnimal: lote,
          diaConsumo: dia(dieta?.data),
          motivoCorrecao: consumo?.motivo ?? null,
          observacao: m.observacao,
        };
      });
      const avisos =
        custos && (semCentro || semValor)
          ? [
              `Antes dos filtros de linha, faltou centro em ${semCentro} e valor em ${semValor} dos ${linhas.length} registros. Esses custos ficam em branco.`,
            ]
          : [];
      return { linhas, avisos };
    },
  };
}

export function consultasMovimento(acesso: Acesso): ConsultaModulo[] {
  return [
    movimentos(acesso, false),
    alocacoes(acesso),
    baixasFazenda(acesso),
    ...(acesso.valores && acesso.relatorio ? [movimentos(acesso, true)] : []),
  ];
}

function alocacoes({ pecuaria }: Acesso): ConsultaModulo {
  return {
    id: "est-alocacoes",
    eixo: "Estoque",
    nome: "Movimentos por lote de produto",
    linha: "partida de um movimento",
    periodo: true,
    dataEvento: "data",
    chaveAnimal: pecuaria ? "animalId" : undefined,
    aviso: "Quantidade efetivamente alocada a cada partida, sem repetir o total do movimento. " + regraMovimentos,
    campos: [
      data("data", "Data do movimento"),
      texto("numero", "Nº do movimento"),
      texto("produto", "Produto"),
      texto("tipo", "Tipo de movimento"),
      texto("origem", "Origem do movimento"),
      texto("centro", "Centro de destino"),
      texto("lote", "Lote do produto"),
      texto("partida", "Código da partida"),
      data("validade", "Validade da partida"),
      numero("quantidade", "Quantidade da partida"),
      texto("unidade", "Unidade"),
    ],
    padrao: ["data", "numero", "produto", "tipo", "partida", "validade", "quantidade", "unidade"],
    async consultar(c) {
      const vinculo = { select: { animalId: true, propriedadeId: true, status: true } } as const;
      const registros = await prisma.alocacaoPartidaEstoque.findMany({
        where: { movimentoEstoque: await filtroMovimentos(c, false, pecuaria) },
        select: {
          quantidade: true,
          partida: { select: { nome: true, codigo: true, validade: true, lotePrincipal: nome } },
          movimentoEstoque: {
            select: {
              seq: true,
              data: true,
              tipo: true,
              origem: true,
              centroCusto: nome,
              produto: { select: { nome: true, unidade: true } },
              baixaManual: { select: { centroCustoNome: true } },
              aplicacaoProduto: pecuaria && vinculo,
              TentativaReprodutiva: pecuaria && vinculo,
            },
          },
        },
        orderBy: [
          { movimentoEstoque: { data: "desc" } },
          { movimentoEstoque: { seq: "desc" } },
          { partidaId: "asc" },
        ],
        take: c.limite + 1,
      });
      return {
        linhas: registros.map(({ movimentoEstoque: m, quantidade, partida }) => ({
          data: dia(m.data),
          numero: "#" + m.seq,
          produto: m.produto.nome,
          tipo: rotulo(m.tipo),
          origem: m.baixaManual && m.origem === "CONSUMO_DIRETO" ? "Consumo interno" : rotulo(m.origem),
          centro: m.baixaManual?.centroCustoNome ?? m.centroCusto?.nome ?? null,
          lote: partida.lotePrincipal?.nome ?? partida.nome,
          partida: partida.codigo,
          validade: dia(partida.validade),
          quantidade: quantia(quantidade),
          unidade: m.produto.unidade,
          animalId:
            [m.aplicacaoProduto, m.TentativaReprodutiva].find(
              (v) => v?.propriedadeId === c.propriedadeId && v.status === "VALIDO",
            )?.animalId ?? null,
        })),
      };
    },
  };
}

function baixasFazenda({ valores }: Acesso): ConsultaModulo {
  return {
    id: "est-baixas-fazenda",
    eixo: "Estoque",
    nome: "Baixas manuais do estoque único",
    linha: "baixa manual da fazenda",
    periodo: true,
    aviso:
      "Retiradas sem sítio do fato no estoque único. A lista pertence à fazenda inteira e fica fora do custo de cada sítio.",
    campos: [
      data("data", "Data da baixa"),
      texto("numero", "Nº do movimento"),
      texto("produto", "Produto"),
      texto("origem", "Origem da baixa"),
      texto("centro", "Centro de destino"),
      texto("pessoa", "Pessoa vinculada"),
      texto("motivo", "Motivo da perda"),
      texto("autor", "Registrado por"),
      numero("quantidade", "Quantidade baixada"),
      texto("unidade", "Unidade de estoque"),
      numero("informada", "Quantidade informada"),
      texto("unidadeBaixa", "Unidade informada"),
      texto("embalagem", "Embalagem de retirada"),
      numero("conteudo", "Conteúdo da embalagem"),
      numero("saldoApos", "Saldo após a baixa"),
      texto("partidas", "Códigos das partidas"),
      ...(valores ? [reais("unitario", "Custo unitário"), reais("valor", "Valor da baixa")] : []),
    ],
    padrao: ["data", "numero", "produto", "origem", "centro", "quantidade", "unidade", "saldoApos"],
    async consultar(c) {
      const registros = await prisma.baixaManualEstoque.findMany({
        where: {
          movimento: {
            estoqueUnico: true,
            data: periodo(c),
            status: "CONFIRMADO",
            reversaoDeId: null,
            revertidoPor: null,
          },
        },
        select: {
          centroCustoNome: true,
          pessoaVinculada: true,
          registradoPorNome: true,
          motivoPerda: true,
          quantidadeInformada: true,
          unidadeInformada: true,
          unidadeEstoque: true,
          rotuloEmbalagem: true,
          conteudoEstoque: true,
          saldoApos: true,
          movimento: {
            select: {
              data: true,
              seq: true,
              produto: nome,
              origem: true,
              quantidade: true,
              custoUnitario: valores,
              valorTotal: valores,
              alocacaoPartidaEstoques: { select: { partida: { select: { codigo: true } } } },
            },
          },
        },
        orderBy: [{ movimento: { data: "desc" } }, { movimento: { seq: "desc" } }],
        take: c.limite + 1,
      });
      return {
        linhas: registros.map(({ movimento: m, ...b }) => ({
          data: dia(m.data),
          numero: "#" + m.seq,
          produto: m.produto.nome,
          origem: m.origem === "CONSUMO_DIRETO" ? "Consumo interno" : rotulo(m.origem),
          centro: b.centroCustoNome,
          pessoa: b.pessoaVinculada,
          autor: b.registradoPorNome,
          motivo: rotulo(b.motivoPerda),
          quantidade: quantia(m.quantidade),
          unidade: b.unidadeEstoque,
          informada: quantia(b.quantidadeInformada),
          unidadeBaixa: rotulo(b.unidadeInformada),
          embalagem: b.rotuloEmbalagem,
          conteudo: quantia(b.conteudoEstoque),
          saldoApos: quantia(b.saldoApos),
          partidas: lista(m.alocacaoPartidaEstoques.map((a) => a.partida.codigo).sort()),
          unitario: quantia(m.custoUnitario),
          valor: quantia(m.valorTotal),
        })),
      };
    },
  };
}
