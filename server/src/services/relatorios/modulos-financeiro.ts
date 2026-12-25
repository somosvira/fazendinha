import type { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { classificarLancamentoRealizado } from "../financeiro/classificacao.js";
import { operacoesBancarias } from "../financeiro/configuracao-gastos.js";
import { movimentoRealizado } from "../financeiro/dashboard.calc.js";
import { operacaoSemFolha, transacaoSemDadosSalariais } from "../financeiro/folha.regras.js";
import { consultarLancamentosRealizados } from "../financeiro/lancamentos-realizados.js";
import { valoresCompromisso, liquidacaoConfirmada } from "../financeiro/regras.js";
import { hojeFazendaDate } from "../pecuaria/rebanho/regras.js";
import { camposComerciais, composicaoItem, composicaoOperacao } from "./modulos-comercial.js";
import { balanco } from "./modulos-balanco.js";
import { consultasCompras } from "./modulos-compras.js";
import { consultasCadastros } from "./modulos-cadastros.js";
import {
  avisoCadastro,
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
  situacao,
  texto,
  type Acesso,
  type ConsultaModulo,
} from "./modulos-comum.js";
import type { Contexto, Linha } from "./tipos.js";

const eixo = "Financeiro";
const operacao = texto("operacao", "Nº da operação");
const parceiro = texto("parceiro", "Parceiro");
const nome = { select: { nome: true } } as const;
const categoria = { select: { nome: true, grupo: nome } } as const;

function filtroOperacao(c: Contexto, acesso: Acesso): Prisma.OperacaoWhereInput {
  return {
    propriedadeId: c.propriedadeId,
    status: "CONFIRMADA",
    AND: [
      ...(acesso.salarios ? [] : [operacaoSemFolha]),
      ...(acesso.contas
        ? []
        : [
            {
              tipo: { notIn: ["APORTE", "RETIRADA", "TRANSFERENCIA_FINANCEIRA"] },
            } satisfies Prisma.OperacaoWhereInput,
          ]),
    ],
  };
}

function centros(): ConsultaModulo {
  return {
    id: "fin-centros",
    eixo,
    nome: "Centros de custo",
    linha: "centro de custo",
    periodo: false,
    aviso: avisoCadastro,
    campos: [
      texto("centro", "Centro de custo"),
      texto("situacao", "Situação do centro"),
      numero(
        "produtos",
        "Produtos vinculados",
        "produtos",
        "Contagem de produtos distintos vinculados ao centro. Cada par de produto e centro é único no cadastro.",
      ),
      numero(
        "ordem",
        "Ordem de apresentação",
        undefined,
        "Posição no cadastro. O centro conserva sua identidade quando a ordem muda.",
      ),
    ],
    padrao: ["centro", "situacao", "produtos"],
    modelo: {
      id: 1006,
      descricao: "Veja os centros ativos e inativos da fazenda e a quantidade de produtos de cada um.",
    },
    async consultar(c) {
      const centros = await prisma.centroCusto.findMany({
        select: { nome: true, ativo: true, ordem: true, _count: { select: { produtos: true } } },
        orderBy: [{ ordem: "asc" }, { nome: "asc" }],
        take: c.limite + 1,
      });
      return {
        linhas: centros.map((v) => ({
          centro: v.nome,
          situacao: situacao(v.ativo),
          produtos: v._count.produtos,
          ordem: v.ordem,
        })),
      };
    },
  };
}

function operacoes(acesso: Acesso, canceladas = false): ConsultaModulo {
  return {
    id: canceladas ? "fin-cancelamentos" : "fin-operacoes",
    eixo,
    nome: canceladas ? "Operações canceladas" : "Operações financeiras",
    linha: canceladas ? "operação cancelada" : "operação confirmada",
    periodo: true,
    aviso: canceladas
      ? "Data e valores originais das operações canceladas. Estes valores ficam fora das compras e do saldo vigente."
      : "Cada operação aparece uma vez, mesmo com várias parcelas. Operações de naturezas diferentes não formam um saldo de caixa.",
    campos: [
      data("data", "Data da operação"),
      operacao,
      texto("tipo", "Tipo de operação"),
      texto("descricao", "Descrição"),
      parceiro,
      texto("situacao", "Situação da operação"),
      reais("valor", canceladas ? "Valor cancelado" : "Valor da operação"),
      reais("desconto", "Desconto comercial", "Total já deduzido do valor da operação, quando documentado."),
      reais("logistica", "Valor da logística", "Valor já incluído na operação, quando documentado."),
      texto("descricaoLogistica", "Descrição da logística"),
      texto("centro", "Centro da operação"),
      texto("categoria", "Categoria da operação"),
      texto("grupo", "Grupo da categoria"),
      numero("itens", "Quantidade de itens"),
      numero("parcelas", canceladas ? "Compromissos cancelados" : "Compromissos vigentes"),
      numero("documentos", "Documentos da operação"),
      texto("autor", "Registrado por"),
      ...(acesso.pecuaria ? [texto("modalidade", "Modalidade da compra de animais")] : []),
    ],
    padrao: ["data", "operacao", "tipo", "descricao", "parceiro", "valor"],
    async consultar(c) {
      const registros = await prisma.operacao.findMany({
        where: { ...filtroOperacao(c, acesso), data: periodo(c), status: canceladas ? "CANCELADA" : "CONFIRMADA" },
        select: {
          numero: true,
          tipo: true,
          descricao: true,
          data: true,
          categoriaNome: true,
          categoria,
          centroCusto: nome,
          parceiro: nome,
          criadoPor: nome,
          valorTotal: true,
          status: true,
          composicaoComercial: true,
          precoAnimais: acesso.pecuaria,
          _count: {
            select: {
              itens: true,
              documentos: true,
              compromissos: { where: { status: canceladas ? "CANCELADO" : { not: "CANCELADO" } } },
            },
          },
        },
        orderBy: [{ data: "desc" }, { numero: "desc" }],
        take: c.limite + 1,
      });
      return {
        linhas: registros.map((r) => ({
          data: dia(r.data),
          operacao: op(r.numero),
          tipo: rotulo(r.tipo),
          descricao: r.descricao,
          parceiro: r.parceiro?.nome ?? null,
          ...composicaoOperacao(r.composicaoComercial),
          situacao: rotulo(r.status),
          valor: quantia(r.valorTotal),
          centro: r.centroCusto?.nome ?? null,
          categoria: r.categoriaNome ?? r.categoria?.nome ?? null,
          grupo: r.categoria?.grupo?.nome ?? null,
          itens: r._count.itens,
          parcelas: r._count.compromissos,
          documentos: r._count.documentos,
          autor: r.criadoPor?.nome ?? null,
          modalidade: rotulo(r.precoAnimais),
        })),
      };
    },
  };
}

function itens(acesso: Acesso): ConsultaModulo {
  return {
    id: "fin-itens",
    eixo,
    nome: "Itens das operações",
    linha: "item de operação",
    periodo: true,
    chaveAnimal: acesso.pecuaria ? "animalId" : undefined,
    dataEvento: "data",
    aviso:
      "Itens vigentes de compras, vendas e demais operações. Os valores de venda, devolução e inventário têm naturezas distintas.",
    campos: [
      data("data", "Data da operação"),
      operacao,
      texto("tipo", "Tipo de operação"),
      parceiro,
      texto("descricao", "Descrição do item"),
      texto("produto", "Produto ou serviço"),
      texto("categoria", "Categoria do item"),
      texto("grupo", "Grupo da categoria"),
      texto("centro", "Centro efetivo"),
      numero("ordem", "Ordem na operação"),
      numero("quantidade", "Quantidade do item"),
      texto("unidade", "Unidade do item"),
      reais("unitario", "Preço unitário"),
      reais("valor", "Valor líquido do item"),
      ...camposComerciais,
      simNao("estocavel", "Item estocável"),
      ...(acesso.pecuaria ? [texto("brinco", "Brinco do animal vinculado")] : []),
    ],
    padrao: ["data", "operacao", "tipo", "descricao", "quantidade", "unidade", "valor"],
    async consultar(c) {
      const registros = await prisma.itemOperacao.findMany({
        where: {
          operacao: { ...filtroOperacao(c, acesso), data: periodo(c) },
          ...(acesso.pecuaria && c.animalId ? { animalId: c.animalId } : {}),
        },
        select: {
          operacao: {
            select: {
              data: true,
              numero: true,
              tipo: true,
              parceiro: nome,
              centroCusto: nome,
              composicaoComercial: true,
            },
          },
          descricao: true,
          ordem: true,
          produto: nome,
          categoria,
          categoriaNome: true,
          centroCusto: nome,
          centroCustoNome: true,
          quantidade: true,
          unidade: true,
          valorUnitario: true,
          valorTotal: true,
          estocavel: true,
          animal: acesso.pecuaria && { select: { id: true, brinco: true } },
        },
        orderBy: [{ operacao: { data: "desc" } }, { operacao: { numero: "desc" } }, { ordem: "asc" }],
        take: c.limite + 1,
      });
      return {
        linhas: registros.map((i) => ({
          data: dia(i.operacao.data),
          operacao: op(i.operacao.numero),
          tipo: rotulo(i.operacao.tipo),
          parceiro: i.operacao.parceiro?.nome ?? null,
          ...composicaoItem(i.operacao.composicaoComercial, i.ordem),
          descricao: i.descricao,
          produto: i.produto?.nome ?? null,
          categoria: i.categoriaNome ?? i.categoria?.nome ?? null,
          grupo: i.categoria?.grupo?.nome ?? null,
          centro: i.centroCustoNome ?? i.centroCusto?.nome ?? i.operacao.centroCusto?.nome ?? null,
          ordem: i.ordem,
          quantidade: quantia(i.quantidade),
          unidade: i.unidade,
          unitario: quantia(i.valorUnitario),
          valor: quantia(i.valorTotal),
          estocavel: i.estocavel,
          animalId: i.animal?.id ?? null,
          brinco: i.animal?.brinco ?? null,
        })),
      };
    },
  };
}

function compromissos(acesso: Acesso): ConsultaModulo {
  return {
    id: "fin-compromissos",
    eixo,
    nome: "Compromissos a pagar e a receber",
    linha: "compromisso",
    periodo: true,
    aviso: "Vencimentos no período. Os saldos atuais descontam liquidações confirmadas e excluem cancelamentos.",
    campos: [
      texto("numero", "Nº do compromisso"),
      data("vencimento", "Vencimento"),
      operacao,
      data("contratado", "Data da operação"),
      texto("descricao", "Descrição"),
      parceiro,
      texto("tipo", "Tipo de compromisso"),
      texto("situacao", "Situação do compromisso"),
      simNao("vencido", "Vencido", "Compromisso em aberto com vencimento anterior ao dia de hoje."),
      numero("parcela", "Nº da parcela"),
      numero("parcelas", "Total de parcelas"),
      simNao("imediata", "Parcela imediata"),
      reais("original", "Valor original"),
      reais("liquidado", "Valor liquidado"),
      reais("saldo", "Saldo exigível"),
      data("ultima", "Última liquidação"),
      numero("baixas", "Liquidações confirmadas"),
    ],
    padrao: ["vencimento", "operacao", "parceiro", "tipo", "situacao", "original", "liquidado", "saldo"],
    async consultar(c) {
      const hoje = hojeFazendaDate();
      const registros = await prisma.compromissoFinanceiro.findMany({
        where: { operacao: filtroOperacao(c, acesso), dataVencimento: periodo(c), status: { not: "CANCELADO" } },
        select: {
          seq: true,
          tipo: true,
          dataVencimento: true,
          status: true,
          numeroParcela: true,
          totalParcelas: true,
          parcelaImediata: true,
          valorOriginal: true,
          parceiro: nome,
          operacao: { select: { data: true, numero: true, descricao: true } },
          liquidacoes: {
            where: {
              transacao: {
                propriedadeId: c.propriedadeId,
                ...(!acesso.salarios ? transacaoSemDadosSalariais : {}),
              },
            },
            select: { valor: true, revogadoEm: true, transacao: { select: { status: true, data: true } } },
          },
        },
        orderBy: [{ dataVencimento: "asc" }, { seq: "asc" }],
        take: c.limite + 1,
      });
      return {
        linhas: registros.map((r) => {
          const { valorLiquidado, saldoExigivel } = valoresCompromisso(r);
          const baixas = r.liquidacoes.filter(liquidacaoConfirmada);
          return {
            numero: "#" + r.seq,
            vencimento: dia(r.dataVencimento),
            operacao: op(r.operacao.numero),
            contratado: dia(r.operacao.data),
            descricao: r.operacao.descricao,
            parceiro: r.parceiro?.nome ?? null,
            tipo: rotulo(r.tipo),
            situacao: rotulo(r.status),
            vencido: r.status !== "LIQUIDADO" && r.status !== "CANCELADO" && r.dataVencimento < hoje,
            parcela: r.numeroParcela,
            parcelas: r.totalParcelas,
            imediata: r.parcelaImediata,
            original: quantia(r.valorOriginal),
            liquidado: quantia(valorLiquidado),
            saldo: quantia(saldoExigivel),
            baixas: baixas.length,
            ultima:
              baixas
                .map((l) => dia(l.transacao.data))
                .sort()
                .at(-1) ?? null,
          };
        }),
      };
    },
  };
}

function realizados(acesso: Acesso): ConsultaModulo {
  return {
    id: "fin-caixa",
    eixo,
    nome: "Caixa realizado por categoria",
    linha: "parcela classificada do movimento",
    periodo: true,
    aviso:
      "Estornos reduzem a natureza original na data da reversão. Transferências próprias ficam fora do resultado.",
    campos: [
      data("data", "Data de realização"),
      operacao,
      texto("numero", "Nº da transação"),
      texto("tipo", "Tipo da transação"),
      texto("natureza", "Natureza do caixa"),
      texto("descricao", "Descrição da transação"),
      parceiro,
      texto("categoria", "Categoria da parcela"),
      texto("centro", "Centro da parcela"),
      texto("forma", "Forma de pagamento"),
      reais(
        "valor",
        "Valor realizado",
        "Parcela do lançamento distribuída em centavos entre os itens da operação. Estornos têm sinal negativo.",
      ),
      reais("resultado", "Efeito no caixa", "Entradas menos saídas, respeitando o sinal de cada estorno."),
      simNao("estorno", "É estorno"),
      texto("documentos", "Números dos documentos"),
      ...(acesso.contas ? [texto("conta", "Conta do movimento")] : []),
    ],
    padrao: ["data", "tipo", "operacao", "categoria", "centro", "valor", "resultado"],
    async consultar(c) {
      const movimentos = await consultarLancamentosRealizados(
        prisma,
        c.propriedadeId,
        new Date(c.inicio),
        new Date(c.fim),
        acesso.contas,
        acesso.salarios,
      );
      const linhas: Linha[] = [];
      for (const m of movimentos) {
        const t = m.transacao;
        const origem = t.reversaoDe?.tipo ?? t.tipo;
        if (!acesso.contas && origem !== "PAGAMENTO" && origem !== "RECEBIMENTO") continue;
        if (t.operacao && !acesso.contas && operacoesBancarias.has(t.operacao.tipo)) continue;
        const realizado = movimentoRealizado(m);
        if (!realizado) continue;
        for (const parte of classificarLancamentoRealizado(m)) {
          const valor = parte.valor.abs().mul(realizado.valor.isNegative() ? -1 : 1);
          if (valor.isZero()) continue;
          linhas.push({
            data: dia(t.data),
            operacao: op(t.operacao?.numero),
            numero: "#" + t.seq,
            tipo: rotulo(t.tipo),
            natureza: realizado.campo === "entradas" ? "Entrada" : "Saída",
            descricao: t.descricao ?? t.operacao?.descricao ?? null,
            parceiro: t.parceiro?.nome ?? t.operacao?.parceiro?.nome ?? null,
            categoria: parte.categoriaNome,
            centro: parte.centroCustoNome,
            forma: rotulo(t.formaPagamento),
            valor: valor.toNumber(),
            resultado: (realizado.campo === "entradas" ? valor : valor.negated()).toNumber(),
            estorno: t.tipo === "REVERSAO",
            documentos: lista(t.documentos.map((d) => d.numero)),
            conta: m.conta?.propriedadeId === c.propriedadeId ? m.conta.nome : null,
          });
          if (linhas.length > c.limite) return { linhas };
        }
      }
      return { linhas };
    },
  };
}

export function consultasFinanceiro(acesso: Acesso): ConsultaModulo[] {
  return [
    centros(),
    ...consultasCompras(acesso),
    operacoes(acesso),
    operacoes(acesso, true),
    itens(acesso),
    realizados(acesso),
    documentos(acesso),
    transacoes(acesso),
    ...(acesso.balanco ? [balanco(acesso)] : []),
    ...(acesso.gastos ? [compromissos(acesso), liquidacoes(acesso)] : []),
    ...consultasCadastros(acesso),
  ];
}

function documentos(acesso: Acesso): ConsultaModulo {
  return {
    id: "fin-documentos",
    eixo,
    nome: "Documentos de operações",
    linha: "documento anexado",
    periodo: true,
    aviso: "Documentos de operações confirmadas no período. Apenas os dados de identificação são exibidos.",
    campos: [
      data("data", "Data da operação"),
      operacao,
      texto("tipo", "Tipo do documento"),
      texto("numero", "Número do documento"),
      texto("arquivo", "Nome do arquivo"),
      texto("formato", "Formato"),
      numero("tamanho", "Tamanho do arquivo", "bytes"),
      texto("anexado", "Data de inclusão (UTC)"),
    ],
    padrao: ["data", "operacao", "tipo", "numero", "arquivo"],
    async consultar(c) {
      const docs = await prisma.documentoFinanceiro.findMany({
        where: { operacao: { ...filtroOperacao(c, acesso), data: periodo(c) }, rascunhoId: null },
        select: {
          operacao: { select: { numero: true, data: true } },
          tipo: true,
          numero: true,
          nome: true,
          mimeType: true,
          tamanhoBytes: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: c.limite + 1,
      });
      return {
        linhas: docs.map((d) => ({
          data: dia(d.operacao?.data),
          operacao: op(d.operacao?.numero),
          tipo: rotulo(d.tipo),
          numero: d.numero,
          arquivo: d.nome,
          formato: d.mimeType,
          tamanho: d.tamanhoBytes,
          anexado: d.createdAt.toISOString(),
        })),
      };
    },
  };
}

function transacoes(acesso: Acesso): ConsultaModulo {
  return {
    id: "fin-transacoes",
    eixo,
    nome: "Transações financeiras",
    linha: "transação",
    periodo: true,
    aviso:
      "Pagamentos e recebimentos confirmados. Consulte Caixa realizado para conferir o efeito líquido dos estornos.",
    campos: [
      data("data", "Data da transação"),
      texto("transacao", "Nº da transação"),
      operacao,
      parceiro,
      texto("tipo", "Tipo da transação"),
      texto("descricao", "Descrição"),
      texto("forma", "Forma de pagamento"),
      reais("valor", "Valor da transação"),
      texto("responsavel", "Registrado por"),
      texto("registro", "Data de registro (UTC)"),
      numero("documentos", "Documentos vinculados"),
      numero("liquidacoes", "Liquidações vigentes"),
    ],
    padrao: ["data", "transacao", "operacao", "tipo", "parceiro", "forma", "valor"],
    async consultar(c) {
      const registros = await prisma.transacaoFinanceira.findMany({
        where: {
          propriedadeId: c.propriedadeId,
          data: periodo(c),
          status: "CONFIRMADA",
          tipo: { in: ["PAGAMENTO", "RECEBIMENTO"] },
          reversaoDeId: null,
          revertidaPor: null,
          ...(!acesso.salarios ? transacaoSemDadosSalariais : {}),
          OR: [{ operacaoId: null }, { operacao: filtroOperacao(c, acesso) }],
        },
        select: {
          seq: true,
          tipo: true,
          data: true,
          valorTotal: true,
          formaPagamento: true,
          descricao: true,
          parceiro: nome,
          operacao: { select: { numero: true, parceiro: nome } },
          criadoPor: nome,
          createdAt: true,
          _count: { select: { documentos: true, liquidacoes: { where: { revogadoEm: null } } } },
        },
        orderBy: [{ data: "desc" }, { seq: "desc" }],
        take: c.limite + 1,
      });
      return {
        linhas: registros.map((t) => ({
          data: dia(t.data),
          transacao: "#" + t.seq,
          operacao: op(t.operacao?.numero),
          tipo: rotulo(t.tipo),
          parceiro: t.parceiro?.nome ?? t.operacao?.parceiro?.nome ?? null,
          forma: rotulo(t.formaPagamento),
          descricao: t.descricao,
          valor: quantia(t.valorTotal),
          responsavel: t.criadoPor?.nome ?? null,
          registro: t.createdAt.toISOString(),
          documentos: t._count.documentos,
          liquidacoes: t._count.liquidacoes,
        })),
      };
    },
  };
}

function liquidacoes(acesso: Acesso): ConsultaModulo {
  return {
    id: "fin-liquidacoes",
    eixo,
    nome: "Liquidações de compromissos",
    linha: "liquidação vigente",
    periodo: true,
    aviso: "O valor liquidado corresponde apenas à parte do pagamento ou recebimento destinada à parcela.",
    campos: [
      data("data", "Data da liquidação"),
      data("vencimento", "Vencimento original"),
      operacao,
      parceiro,
      texto("transacao", "Nº da transação"),
      texto("parcela", "Nº do compromisso"),
      texto("tipo", "Tipo de compromisso"),
      texto("forma", "Forma de pagamento"),
      reais("valor", "Valor liquidado"),
      ...(acesso.salarios
        ? [texto("colaborador", "Colaborador da obrigação"), simNao("conciliado", "Débito de folha conciliado")]
        : []),
    ],
    padrao: ["data", "operacao", "parcela", "tipo", "vencimento", "valor"],
    async consultar(c) {
      const registros = await prisma.liquidacao.findMany({
        where: {
          revogadoEm: null,
          compromisso: { operacao: filtroOperacao(c, acesso), status: { not: "CANCELADO" } },
          transacao: {
            propriedadeId: c.propriedadeId,
            data: periodo(c),
            status: "CONFIRMADA",
            reversaoDeId: null,
            ...(!acesso.salarios ? transacaoSemDadosSalariais : {}),
          },
          ...(!acesso.salarios ? { itemFolhaId: null, debitoFolhaId: null } : {}),
        },
        select: {
          transacao: { select: { data: true, seq: true, formaPagamento: true } },
          valor: true,
          compromisso: {
            select: {
              seq: true,
              tipo: true,
              dataVencimento: true,
              parceiro: nome,
              operacao: { select: { numero: true } },
            },
          },
          itemFolha: acesso.salarios && nome,
          debitoFolha: acesso.salarios && { select: { conciliado: true } },
        },
        orderBy: [{ transacao: { data: "desc" } }, { id: "asc" }],
        take: c.limite + 1,
      });
      return {
        linhas: registros.map((l) => ({
          data: dia(l.transacao.data),
          vencimento: dia(l.compromisso.dataVencimento),
          operacao: op(l.compromisso.operacao.numero),
          parceiro: l.compromisso.parceiro?.nome ?? null,
          transacao: "#" + l.transacao.seq,
          parcela: "#" + l.compromisso.seq,
          tipo: rotulo(l.compromisso.tipo),
          forma: rotulo(l.transacao.formaPagamento),
          valor: quantia(l.valor),
          colaborador: l.itemFolha?.nome ?? null,
          conciliado: l.debitoFolha?.conciliado ?? null,
        })),
      };
    },
  };
}
