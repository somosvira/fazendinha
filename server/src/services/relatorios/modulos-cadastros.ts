import { prisma } from "../../db.js";
import { listarContas } from "../financeiro/contas.js";
import { movimentosContaVisiveis } from "../financeiro/configuracao-gastos.js";
import { transacaoSemDadosSalariais } from "../financeiro/folha.regras.js";
import { papeisDoParceiro, parceiroComercial } from "../financeiro/papeis.js";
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

const eixo = "Financeiro";

function contas(acesso: Acesso): ConsultaModulo[] {
  return [
    {
      id: "fin-contas",
      eixo,
      nome: "Contas e caixas",
      linha: "conta financeira",
      periodo: false,
      aviso: "Posição atual por conta. O saldo inclui os movimentos contabilizados e suas reversões.",
      campos: [
        texto("nome", "Nome da conta"),
        texto("tipo", "Tipo da conta"),
        texto("instituicao", "Instituição"),
        texto("tipoBanco", "Tipo bancário"),
        texto("situacao", "Situação da conta"),
        data("abertura", "Data do saldo de abertura"),
        reais("inicial", "Saldo de abertura"),
        reais("atual", "Saldo atual"),
        simNao("incluir", "Compõe o saldo geral"),
        simNao("movimentada", "Possui movimentos"),
        data("ultima", "Data do último movimento visível"),
        texto("ultimaOperacao", "Última operação visível"),
        ...(acesso.cadastros
          ? [
              texto("ispb", "ISPB"),
              texto("identificacao", "Identificação"),
              texto("agencia", "Agência"),
              texto("numero", "Número da conta"),
              texto("digito", "Dígito"),
              texto("titular", "Titular"),
              texto("local", "Local do caixa"),
              texto("responsavel", "Responsável pelo caixa"),
            ]
          : []),
      ],
      padrao: ["nome", "tipo", "instituicao", "situacao", "atual", "incluir"],
      modelo: acesso.cadastros
        ? {
            id: 1007,
            nome: "Contas correntes cadastradas",
            descricao: "Confira os dados cadastrais das contas correntes do sítio.",
            campos: ["nome", "tipo", "tipoBanco", "instituicao", "numero", "agencia"],
            filtros: [
              { campo: "tipo", op: "igual", valor: "Banco" },
              { campo: "tipoBanco", op: "igual", valor: "Corrente" },
            ],
            aviso: "Inclui contas correntes ativas e inativas do sítio selecionado.",
          }
        : undefined,
      async consultar(c) {
        const contas = await listarContas(c.propriedadeId, true, acesso.salarios);
        return {
          linhas: contas.map((v) => {
            const ultima = v.ultimaOperacao?.propriedadeId === c.propriedadeId ? v.ultimaOperacao : null;
            return {
              nome: v.nome,
              tipo: rotulo(v.tipo),
              instituicao: v.instituicao,
              tipoBanco: rotulo(v.tipoBancario),
              situacao: situacao(v.ativo),
              abertura: dia(v.dataSaldoAbertura),
              inicial: quantia(v.saldoAbertura),
              atual: quantia(v.saldoAtual),
              incluir: v.incluirNoSaldoGeral,
              movimentada: v.temMovimentos,
              ultima: dia(ultima?.data),
              ultimaOperacao: rotulo(ultima?.tipo),
              ispb: v.instituicaoIspb,
              identificacao: v.identificacao,
              agencia: v.agencia,
              numero: v.numeroConta,
              digito: v.digito,
              titular: v.titular,
              local: v.local,
              responsavel: v.responsavel,
            };
          }),
          total: contas.length,
        };
      },
    },
    {
      id: "fin-extrato",
      eixo,
      nome: "Movimentos de conta",
      linha: "movimento bancário",
      periodo: true,
      aviso:
        "O extrato conserva o original e a reversão. Transferências podem gerar uma linha de saída e outra de entrada.",
      campos: [
        data("data", "Data da transação"),
        texto("conta", "Conta"),
        texto("instituicao", "Instituição"),
        texto("numero", "Nº do movimento"),
        texto("transacao", "Nº da transação"),
        texto("operacao", "Nº da operação"),
        texto("tipo", "Tipo de transação"),
        texto("direcao", "Direção"),
        texto("situacao", "Situação da transação"),
        texto("descricao", "Descrição"),
        texto("parceiro", "Parceiro"),
        texto("forma", "Forma de pagamento"),
        reais("entrada", "Crédito"),
        reais("saida", "Débito"),
        reais("liquido", "Variação do saldo"),
      ],
      padrao: ["data", "conta", "tipo", "descricao", "entrada", "saida", "liquido"],
      async consultar(c) {
        const registros = await prisma.movimentoConta.findMany({
          where: {
            conta: { ...movimentosContaVisiveis.where.conta, propriedadeId: c.propriedadeId },
            transacao: {
              ...movimentosContaVisiveis.where.transacao,
              propriedadeId: c.propriedadeId,
              data: periodo(c),
              ...(!acesso.salarios ? transacaoSemDadosSalariais : {}),
            },
          },
          select: {
            seq: true,
            direcao: true,
            valor: true,
            conta: { select: { nome: true, instituicao: true } },
            transacao: {
              select: {
                seq: true,
                tipo: true,
                status: true,
                data: true,
                descricao: true,
                formaPagamento: true,
                operacao: { select: { numero: true } },
                parceiro: { select: { nome: true } },
              },
            },
          },
          orderBy: [{ transacao: { data: "desc" } }, { seq: "desc" }],
          take: c.limite + 1,
        });
        return {
          linhas: registros.map((m) => {
            const t = m.transacao;
            const entrada = m.direcao === "ENTRADA";
            return {
              data: dia(t.data),
              conta: m.conta.nome,
              instituicao: m.conta.instituicao,
              numero: "#" + m.seq,
              transacao: "#" + t.seq,
              operacao: op(t.operacao?.numero),
              tipo: rotulo(t.tipo),
              direcao: rotulo(m.direcao),
              situacao: rotulo(t.status),
              descricao: t.descricao,
              parceiro: t.parceiro?.nome ?? null,
              forma: rotulo(t.formaPagamento),
              entrada: entrada ? quantia(m.valor) : null,
              saida: entrada ? null : quantia(m.valor),
              liquido: quantia(entrada ? m.valor : m.valor.negated()),
            };
          }),
        };
      },
    },
  ];
}

export function consultasCadastros(acesso: Acesso): ConsultaModulo[] {
  const fontes: ConsultaModulo[] = [
    ...(acesso.contas ? contas(acesso) : []),
    {
      id: "fin-categorias",
      eixo,
      nome: "Categorias financeiras",
      linha: "categoria",
      periodo: false,
      aviso: avisoCadastro,
      campos: [
        texto("nome", "Categoria"),
        texto("grupo", "Grupo de categorias"),
        simNao("grupoAtivo", "Grupo ativo"),
        simNao("ativa", "Categoria ativa"),
        numero("produtos", "Produtos vinculados"),
        numero("ordem", "Ordem de apresentação"),
        simNao("genetico", "Uso genético"),
        simNao("sanitario", "Uso sanitário"),
        simNao("nutricional", "Uso nutricional"),
      ],
      padrao: ["grupo", "nome", "ativa", "produtos"],
      async consultar(c) {
        const categorias = await prisma.categoria.findMany({
          include: { grupo: true, _count: { select: { produtos: true } } },
          orderBy: [{ ordem: "asc" }, { nome: "asc" }],
          take: c.limite + 1,
        });
        return {
          linhas: categorias.map((r) => ({
            nome: r.nome,
            grupo: r.grupo?.nome ?? null,
            grupoAtivo: r.grupo?.ativo ?? null,
            ativa: r.ativo,
            ordem: r.ordem,
            produtos: r._count.produtos,
            genetico: r.usoGenetico,
            sanitario: r.usoSanitario,
            nutricional: r.usoNutricional,
          })),
        };
      },
    },
  ];
  if (!acesso.cadastros) return fontes;
  fontes.push(
    {
      id: "fin-grupos",
      eixo,
      nome: "Grupos de categorias",
      linha: "grupo",
      periodo: false,
      aviso: avisoCadastro,
      campos: [
        texto("nome", "Grupo"),
        simNao("ativo", "Grupo ativo"),
        numero("ordem", "Ordem de apresentação"),
        numero("categorias", "Categorias vinculadas"),
      ],
      padrao: ["nome", "ativo", "categorias"],
      async consultar(c) {
        const grupos = await prisma.grupoCategoria.findMany({
          include: { _count: { select: { categorias: true } } },
          orderBy: [{ ordem: "asc" }, { nome: "asc" }],
          take: c.limite + 1,
        });
        return {
          linhas: grupos.map((r) => ({
            nome: r.nome,
            ativo: r.ativo,
            ordem: r.ordem,
            categorias: r._count.categorias,
          })),
        };
      },
    },
    {
      id: "fin-parceiros",
      eixo,
      nome: "Parceiros comerciais",
      linha: "parceiro",
      periodo: false,
      aviso: avisoCadastro,
      campos: [
        texto("nome", "Nome ou razão social"),
        texto("fantasia", "Nome fantasia"),
        texto("papeis", "Papéis comerciais"),
        texto("cidade", "Cidade"),
        texto("uf", "UF"),
        simNao("ativo", "Parceiro ativo"),
        texto("forma", "Forma de pagamento preferida"),
        texto("condicao", "Condição preferida"),
        numero("intervalo", "Intervalo entre pagamentos", "dias"),
        texto("prazos", "Prazos em dias"),
        numero("produtos", "Produtos fornecidos"),
        texto("documento", "CPF ou CNPJ"),
        texto("telefone", "Telefone"),
        simNao("whatsapp", "Telefone com WhatsApp"),
        texto("email", "E-mail"),
        texto("contato", "Pessoa de contato"),
        texto("cep", "CEP"),
        texto("logradouro", "Logradouro"),
        texto("numero", "Número do endereço"),
        texto("complemento", "Complemento"),
        texto("bairro", "Bairro"),
        texto("referencia", "Referência"),
      ],
      padrao: ["nome", "fantasia", "papeis", "cidade", "uf", "ativo"],
      async consultar(c) {
        const parceiros = await prisma.parceiro.findMany({
          where: parceiroComercial,
          include: { papeis: true, _count: { select: { produtosFornecidos: true } } },
          orderBy: [{ nome: "asc" }, { id: "asc" }],
          take: c.limite + 1,
        });
        return {
          linhas: parceiros.map((p) => ({
            nome: p.nome,
            fantasia: p.nomeFantasia,
            papeis: lista(papeisDoParceiro(p).map(rotulo)),
            cidade: p.cidade,
            uf: p.uf,
            ativo: p.ativo,
            forma: rotulo(p.formaPagamentoPreferida),
            condicao: p.condicaoPagamentoPreferida,
            intervalo: p.intervaloPagamentoDias,
            prazos: p.prazosPagamento.join(", ") || null,
            produtos: p._count.produtosFornecidos,
            documento: p.documento,
            telefone: p.telefone,
            whatsapp: p.telefoneWhatsapp,
            email: p.email,
            contato: p.pessoaContato,
            cep: p.cep,
            logradouro: p.logradouro,
            numero: p.numero,
            complemento: p.complemento,
            bairro: p.bairro,
            referencia: p.referencia,
          })),
        };
      },
    },
    {
      id: "fin-periodos",
      eixo,
      nome: "Períodos financeiros",
      linha: "período cadastrado",
      periodo: true,
      aviso: "Somente meses com registro no sítio, sem criar situações para meses ausentes.",
      campos: [
        data("mes", "Competência"),
        texto("status", "Situação do período"),
        texto("fechado", "Fechamento (UTC)"),
        texto("autor", "Fechado por"),
        texto("observacao", "Observação do fechamento"),
      ],
      padrao: ["mes", "status", "fechado", "autor"],
      async consultar(c) {
        const registros = await prisma.periodoFinanceiro.findMany({
          where: {
            propriedadeId: c.propriedadeId,
            ano: { gte: Number(c.inicio.slice(0, 4)), lte: Number(c.fim.slice(0, 4)) },
          },
          include: { fechadoPor: { select: { nome: true } } },
          orderBy: [{ ano: "desc" }, { mes: "desc" }],
        });
        return {
          linhas: registros.flatMap((p) => {
            const mes = p.ano + "-" + String(p.mes).padStart(2, "0");
            return mes < c.inicio.slice(0, 7) || mes > c.fim.slice(0, 7)
              ? []
              : [
                  {
                    mes: mes + "-01",
                    status: rotulo(p.status),
                    fechado: p.fechadoEm?.toISOString() ?? null,
                    autor: p.fechadoPor?.nome ?? null,
                    observacao: p.observacao,
                  },
                ];
          }),
        };
      },
    },
  );
  return fontes;
}
