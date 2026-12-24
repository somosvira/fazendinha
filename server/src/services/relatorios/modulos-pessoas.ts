import { Prisma, type MotivoPendenciaRecorrenciaFolha } from "@prisma/client";
import { prisma } from "../../db.js";
import { statusObrigacao } from "../financeiro/folha.regras.js";
import { liquidacaoConfirmada, valoresCompromisso } from "../financeiro/regras.js";
import { hojeFazenda } from "../pecuaria/rebanho/regras.js";
import {
  data,
  dia,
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
import type { Contexto } from "./tipos.js";

const eixo = "Pessoas e Folha";
const pessoa = [texto("nome", "Colaborador"), texto("funcao", "Função")];
const vinculo = { select: { funcao: true, funcionario: { select: { nome: true } } } } as const;
const mes = (c: Contexto) => ({ gte: new Date(c.inicio.slice(0, 7) + "-01"), lte: new Date(c.fim) });
const competencia = data(
  "competencia",
  "Competência",
  "Mês de referência da folha, representado pelo primeiro dia do mês.",
);
const vencimento = data("vencimento", "Vencimento");
const motivosPendencia: Record<MotivoPendenciaRecorrenciaFolha, string> = {
  VALOR_NAO_CONFIRMADO: "Valor não confirmado",
  VIGENCIA_PARCIAL: "Vigência parcial",
  VINCULO_ENCERRADO: "Vínculo encerrado",
  PERIODO_FECHADO: "Período fechado",
  OBRIGACAO_EXISTENTE: "Obrigação existente",
};
const pagamentos = { valor: true, revogadoEm: true, transacao: { select: { status: true, data: true } } } as const;

// Pessoas e Folha apresentam as mesmas fichas individuais das rotas próprias.
// A inclusão de folha em análises financeiras continua exigindo acesso.salarios.
export function consultasPessoas({ valores: salarios }: Acesso): ConsultaModulo[] {
  const fontes: ConsultaModulo[] = [
    {
      id: "fin-pessoas",
      eixo,
      nome: "Pessoas e vínculos",
      linha: "vínculo",
      periodo: true,
      aviso:
        "Inclui vínculos vigentes em pelo menos um dia do intervalo. A situação é a do último dia selecionado.",
      campos: [
        ...pessoa,
        data("admissao", "Admissão"),
        data("saida", "Saída"),
        simNao("ativo", "Vigente no fim do período"),
        simNao("parceiro", "Possui parceiro vinculado"),
      ],
      padrao: ["nome", "funcao", "admissao", "saida", "ativo"],
      async consultar(c) {
        const { gte, lte } = periodo(c);
        const registros = await prisma.vinculoFuncionario.findMany({
          where: { propriedadeId: c.propriedadeId, admissao: { lte }, OR: [{ saida: null }, { saida: { gte } }] },
          select: {
            funcionario: { select: { nome: true, parceiroId: true } },
            funcao: true,
            admissao: true,
            saida: true,
          },
          orderBy: [{ funcionario: { nome: "asc" } }, { id: "asc" }],
          take: c.limite + 1,
        });
        return {
          linhas: registros.map((v) => ({
            nome: v.funcionario.nome,
            funcao: v.funcao,
            admissao: dia(v.admissao),
            saida: dia(v.saida),
            ativo: v.saida == null || v.saida >= lte,
            parceiro: !!v.funcionario.parceiroId,
          })),
        };
      },
    },
    {
      id: "fin-folha",
      eixo,
      nome: "Folha de pagamento",
      linha: "colaborador por competência",
      periodo: true,
      aviso:
        "Inclui competências que tocam o período. A situação de cada item considera somente liquidações vigentes.",
      campos: [
        ...pessoa,
        competencia,
        vencimento,
        texto("situacao", "Situação do item"),
        ...(salarios
          ? [
              reais("devido", "Valor devido"),
              reais("pago", "Valor pago"),
              reais("aberto", "Em aberto"),
              data("ultimoPagamento", "Último pagamento"),
              simNao("adotado", "Obrigação anterior vinculada"),
              texto("operacao", "Operação da folha"),
              texto("parcela", "Nº do compromisso"),
            ]
          : []),
      ],
      padrao: [
        "competencia",
        "nome",
        "funcao",
        "vencimento",
        "situacao",
        ...(salarios ? ["devido", "pago", "aberto"] : []),
      ],
      async consultar(c) {
        const registros = await prisma.itemFolhaSalarial.findMany({
          where: {
            folha: { propriedadeId: c.propriedadeId, competencia: mes(c) },
            vinculo: { propriedadeId: c.propriedadeId },
            retiradoEm: null,
            compromisso: { operacao: { propriedadeId: c.propriedadeId } },
          },
          select: {
            nome: true,
            funcao: true,
            valorDevido: true,
            folha: { select: { competencia: true, operacaoId: true, operacao: { select: { numero: true } } } },
            liquidacoes: { select: pagamentos },
            compromisso: {
              select: {
                status: true,
                dataVencimento: true,
                seq: true,
                operacaoId: true,
                liquidacoes: { where: { itemFolhaId: null }, select: pagamentos },
              },
            },
          },
          orderBy: [{ folha: { competencia: "desc" } }, { nome: "asc" }, { id: "asc" }],
          take: c.limite + 1,
        });
        return {
          linhas: registros.map((i) => {
            const p = i.compromisso!;
            // Uma obrigação individual adotada pode ter pagamentos anteriores ao vínculo.
            const liquidacoes = [...i.liquidacoes, ...p.liquidacoes];
            const { valorLiquidado, saldoExigivel } = valoresCompromisso({
              status: p.status,
              valorOriginal: i.valorDevido,
              liquidacoes,
            });
            return {
              nome: i.nome,
              funcao: i.funcao,
              competencia: dia(i.folha.competencia),
              vencimento: dia(p.dataVencimento),
              situacao: rotulo(
                p.status === "CANCELADO" ? p.status : statusObrigacao(i.valorDevido, valorLiquidado),
              ),
              devido: quantia(i.valorDevido),
              pago: quantia(valorLiquidado),
              aberto: quantia(saldoExigivel),
              adotado: p.operacaoId !== i.folha.operacaoId,
              operacao: op(i.folha.operacao.numero),
              parcela: "#" + p.seq,
              ultimoPagamento:
                liquidacoes
                  .filter(liquidacaoConfirmada)
                  .map((l) => dia(l.transacao.data))
                  .sort()
                  .at(-1) ?? null,
            };
          }),
        };
      },
    },
  ];
  if (!salarios) return fontes;
  fontes.push(
    {
      id: "fin-remuneracoes",
      eixo,
      nome: "Remunerações",
      linha: "vigência de remuneração",
      periodo: true,
      aviso: "Versões de remuneração vigentes em algum dia do período. O salário-base pode diferir do valor pago.",
      campos: [
        ...pessoa,
        data("inicio", "Início da vigência"),
        data("fim", "Fim da vigência", "Fim da versão ou data de saída do colaborador, o que ocorrer primeiro."),
        reais("valor", "Salário-base"),
        texto("unidade", "Unidade da remuneração"),
      ],
      padrao: ["nome", "funcao", "inicio", "fim", "unidade", "valor"],
      async consultar(c) {
        const { gte, lte } = periodo(c);
        const versoes = await prisma.remuneracaoFuncionario.findMany({
          where: {
            vinculo: {
              propriedadeId: c.propriedadeId,
              admissao: { lte },
              OR: [{ saida: null }, { saida: { gte } }],
            },
            inicio: { lte },
            OR: [{ fim: null }, { fim: { gte } }],
          },
          include: { vinculo: { select: { ...vinculo.select, saida: true } } },
          orderBy: [{ inicio: "desc" }, { id: "asc" }],
          take: c.limite + 1,
        });
        return {
          linhas: versoes.map((v) => ({
            nome: v.vinculo.funcionario.nome,
            funcao: v.vinculo.funcao,
            inicio: dia(v.inicio),
            fim: dia(v.vinculo.saida && (!v.fim || v.vinculo.saida < v.fim) ? v.vinculo.saida : v.fim),
            valor: quantia(v.valor),
            unidade: rotulo(v.unidade),
          })),
        };
      },
    },
    {
      id: "fin-recorrencias",
      eixo,
      nome: "Recorrências da folha",
      linha: "versão de adesão à folha",
      periodo: true,
      aviso: "Alterações de adesão que iniciaram no período. A adesão não confirma pagamento.",
      campos: [
        ...pessoa,
        data("vigencia", "Início da adesão"),
        simNao("habilitada", "Adesão habilitada"),
        reais("liquido", "Líquido confirmado"),
      ],
      padrao: ["nome", "vigencia", "habilitada", "liquido"],
      async consultar(c) {
        const versoes = await prisma.recorrenciaFolhaVinculo.findMany({
          where: { vinculo: { propriedadeId: c.propriedadeId }, vigencia: periodo(c) },
          include: { vinculo },
          orderBy: [{ vigencia: "desc" }, { vinculoId: "asc" }],
          take: c.limite + 1,
        });
        return {
          linhas: versoes.map((v) => ({
            nome: v.vinculo.funcionario.nome,
            funcao: v.vinculo.funcao,
            vigencia: dia(v.vigencia),
            habilitada: v.habilitada,
            liquido: quantia(v.valorLiquido),
          })),
        };
      },
    },
    {
      id: "fin-configuracao-folha",
      eixo,
      nome: "Programação da folha",
      linha: "configuração do sítio",
      periodo: false,
      campos: [
        simNao("ativa", "Recorrência ativa"),
        numero("dia", "Dia de vencimento"),
        numero("antecedencia", "Antecedência", "dias"),
        data("inicio", "Competência inicial"),
        data("proxima", "Próxima competência"),
      ],
      padrao: ["ativa", "dia", "antecedencia", "inicio", "proxima"],
      async consultar(c) {
        const v = await prisma.configuracaoRecorrenciaFolha.findUnique({
          where: { propriedadeId: c.propriedadeId },
        });
        return {
          linhas: v
            ? [
                {
                  ativa: v.habilitada,
                  dia: v.diaVencimento,
                  antecedencia: v.antecedenciaDias,
                  inicio: dia(v.competenciaInicio),
                  proxima: dia(v.proximaCompetencia),
                },
              ]
            : [],
        };
      },
    },
    {
      id: "fin-pendencias-folha",
      eixo,
      nome: "Pendências da folha",
      linha: "pendência de recorrência",
      periodo: true,
      aviso:
        "Competências do período ainda sem item na folha, com recorrência do sítio e adesão do colaborador ativas hoje.",
      campos: [...pessoa, competencia, vencimento, texto("motivo", "Motivo da pendência")],
      padrao: ["competencia", "nome", "vencimento", "motivo"],
      async consultar(c) {
        // Mesma regra de listarPendenciasRecorrenciaFolha, antes do limite e sem
        // agrupar os colaboradores. O registro histórico não é apagado ao resolver.
        const pendencias = await prisma.$queryRaw<
          {
            nome: string;
            funcao: string | null;
            competencia: Date;
            vencimento: Date;
            motivo: MotivoPendenciaRecorrenciaFolha;
          }[]
        >(Prisma.sql`
          SELECT pessoa.nome, v.funcao, pend.competencia, pend.vencimento, pend.motivo::text motivo
          FROM public."PendenciaRecorrenciaFolha" pend
          JOIN public."VinculoFuncionario" v ON v.id = pend."vinculoId"
          JOIN public."Funcionario" pessoa ON pessoa.id = v."funcionarioId"
          JOIN public."Propriedade" p ON p.id = v."propriedadeId" AND p.ativo
          JOIN public."ConfiguracaoRecorrenciaFolha" cfg ON cfg."propriedadeId" = p.id AND cfg.habilitada
          WHERE p.id = ${c.propriedadeId}
            AND pend.competencia BETWEEN ${c.inicio.slice(0, 7) + "-01"}::date AND ${c.fim}::date
            AND (
              SELECT r.habilitada FROM public."RecorrenciaFolhaVinculo" r
              WHERE r."vinculoId" = v.id AND r.vigencia <= ${hojeFazenda()}::date
              ORDER BY r.vigencia DESC LIMIT 1
            )
            AND NOT EXISTS (
              SELECT 1 FROM public."ItemFolhaSalarial" i
              JOIN public."FolhaSalarial" f ON f.id = i."folhaId"
              WHERE i."vinculoId" = v.id AND f."propriedadeId" = p.id AND f.competencia = pend.competencia
            )
          ORDER BY pend.competencia DESC, v.id LIMIT ${c.limite + 1}
        `);
        return {
          linhas: pendencias.map((v) => ({
            nome: v.nome,
            funcao: v.funcao,
            competencia: dia(v.competencia),
            vencimento: dia(v.vencimento),
            motivo: motivosPendencia[v.motivo] ?? rotulo(v.motivo),
          })),
        };
      },
    },
  );
  return fontes;
}
