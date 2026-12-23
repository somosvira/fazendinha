import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { env } from "../../env.js";
import { carregarFontesCustoTx } from "../pecuaria/custos/custos.js";
import { componentesDaFonte, consolidarCustos } from "../pecuaria/custos/custos.calc.js";
import { calcularPrazoCarencia } from "../pecuaria/sanidade/carencia.calc.js";
import { lerEscoreCorporal, TIPO_EXAME_ESCORE_CORPORAL } from "../pecuaria/reproducao/escore-corporal.calc.js";
import { observacoesRelatorio } from "../pecuaria/relatorios/sanidade-leite.js";
import { agrupados, booleano, brinco, data, dia, fonte, numero, texto } from "./pecuaria-campos.js";
import { ErroRelatorio, type Contexto, type Resultado } from "./tipos.js";

const exame = texto("exame", "Tipo de exame"),
  contexto = texto("contexto", "Contexto"),
  versao = numero("versao", "Versão do formato");
const unidade = texto("unidade", "Unidade"),
  dataExame = data("data", "Data do exame"),
  resposta = texto("resultado", "Resultado");
const individual = { chaveAnimal: "animalId", dataEvento: "data" };
export const fontesSanidade = [
  fonte(
    "escores",
    "Rebanho",
    "Medidas dos animais",
    "Uma medição de escore por animal ativo",
    [
      brinco,
      dataExame,
      exame,
      numero("escore", "Escore corporal", "pontos"),
      texto("escala", "Escala documentada"),
      numero("minimo", "Mínimo da escala"),
      numero("maximo", "Máximo da escala"),
      texto("responsavel", "Responsável"),
    ],
    individual,
  ),
  fonte(
    "tiposExame",
    "Sanidade",
    "Catálogo de exames",
    "Um tipo de exame por versão",
    [
      exame,
      contexto,
      texto("formato", "Formato da resposta"),
      versao,
      unidade,
      texto("parametros", "Parâmetros e limites"),
      texto("opcoes", "Opções de resultado"),
      booleano("ativo", "Ativo"),
    ],
    { periodo: false, aviso: "Catálogo compartilhado de tipos de exame." },
  ),
  fonte(
    "examesRealizados",
    "Sanidade",
    "Exames realizados",
    "Um exame válido realizado, exceto escores",
    [
      brinco,
      dataExame,
      exame,
      resposta,
      contexto,
      versao,
      texto("responsavel", "Responsável"),
      texto("origem", "Origem"),
      texto("observacao", "Observação"),
      booleano("conjunto", "Brucelose e tuberculose no mesmo exame"),
    ],
    individual,
  ),
  fonte("resultadosExames", "Sanidade", "Análise de resultados", "Uma resposta por parâmetro, formato e unidade", [
    exame,
    texto("parametro", "Parâmetro"),
    resposta,
    unidade,
    numero("quantidade", "Exames"),
    numero("percentual", "Participação", "%"),
    numero("base", "Respostas válidas"),
    versao,
    contexto,
    texto("tipo", "Tipo da resposta"),
  ]),
];

function descrever(valor: Prisma.JsonValue): string | null {
  if (valor == null) return null;
  if (Array.isArray(valor)) return valor.map(descrever).filter(Boolean).join(" · ") || null;
  if (typeof valor === "object")
    return Object.entries(valor)
      .filter(([, v]) => v != null)
      .map(([chave, v]) => chave + " " + descrever(v!))
      .join(", ");
  return String(valor);
}

export async function sanidade(id: string, q: Contexto): Promise<Resultado> {
  if (id === "tiposExame") {
    const itens = await prisma.tipoExame.findMany({
      orderBy: [{ nome: "asc" }, { id: "asc" }],
      take: q.limite + 1,
    });
    return {
      linhas: itens.map((i) => ({
        exame: i.nome,
        contexto: i.contexto,
        formato: i.tipoResultado,
        versao: i.versaoFormato,
        unidade: i.unidade,
        parametros: descrever(i.campos),
        opcoes: descrever(i.opcoes),
        ativo: i.ativo,
      })),
    };
  }
  const ecc = id === "escores";
  const itens = await prisma.exameAnimal.findMany({
    where: {
      propriedadeId: q.propriedadeId,
      animalId: q.animalId,
      data: { gte: new Date(q.inicio), lte: new Date(q.fim) },
      status: "VALIDO",
      realizacao: "REALIZADO",
      tipoExameId: ecc ? TIPO_EXAME_ESCORE_CORPORAL : { not: TIPO_EXAME_ESCORE_CORPORAL },
      ...(ecc
        ? {
            animal: {
              localizacoes: { some: { propriedadeId: q.propriedadeId, ate: null } },
              baixas: { none: { estornadaEm: null } },
            },
          }
        : {}),
    },
    include: {
      animal: { select: { brinco: true } },
      tipoExame: true,
      resultados: { where: { vigente: true }, orderBy: { campo: "asc" } },
    },
    orderBy: [{ data: "desc" }, { id: "asc" }],
    take: id === "resultadosExames" ? 10001 : q.limite + 1,
  });
  if (ecc)
    return {
      linhas: itens.map((i) => {
        const e = lerEscoreCorporal(i);
        return {
          animalId: i.animalId,
          animal: i.animal.brinco,
          data: e.data,
          exame: i.tipoExame.nome,
          escore: e.valor,
          escala: e.escalaMin != null && e.escalaMax != null ? e.escalaMin + " a " + e.escalaMax : null,
          minimo: e.escalaMin,
          maximo: e.escalaMax,
          responsavel: e.responsavel,
        };
      }),
    };
  if (itens.length > 10000) throw new ErroRelatorio("Reduza o intervalo de exames para até dez mil fatos.", 413);
  const fatos = itens.map((i) => {
    const formato = i.formatoSnapshot;
    const f = formato && typeof formato === "object" && !Array.isArray(formato) ? formato : {};
    const un = typeof f.unidade === "string" ? f.unidade : null;
    const nome = typeof f.nome === "string" ? f.nome : i.tipoExame.nome;
    const versao = Number(f.versaoFormato ?? f.versao) || null;
    const respostas = i.resultados.length
      ? i.resultados
      : [
          {
            campo: "RESULTADO",
            valor: i.resultadoNumero?.toNumber() ?? i.resultadoTexto ?? i.resultadoOpcao,
            unidade: un,
          },
        ];
    return { i, nome, versao, observacoes: observacoesRelatorio(formato, respostas) };
  });
  if (id === "examesRealizados")
    return {
      linhas: fatos.map(({ i, nome, versao, observacoes }) => ({
        animalId: i.animalId,
        animal: i.animal.brinco,
        data: dia(i.data),
        exame: nome,
        versao,
        contexto: i.tipoExame.contexto,
        resultado:
          observacoes
            .filter((o) => o.resultado != null)
            .map((o) =>
              [o.campo === "RESULTADO" ? null : o.parametro, o.resultado, o.unidade]
                .filter((v) => v != null)
                .join(" "),
            )
            .join(" · ") || null,
        responsavel: i.responsavel,
        origem: i.origem,
        observacao: i.observacao,
        conjunto: /brucel/i.test(nome) && /tubercul/i.test(nome),
      })),
    };
  const respostas = fatos.flatMap(({ i, nome, versao, observacoes }) =>
    observacoes
      .filter((o) => o.resultado != null)
      .map((o) => ({
        chave: JSON.stringify([i.tipoExameId, i.formatoSnapshot, o.campo, o.unidade, typeof o.resultado]),
        exame: nome,
        versao,
        contexto: i.tipoExame.contexto,
        tipo:
          typeof o.resultado === "number"
            ? "Número"
            : typeof o.resultado === "boolean"
              ? "Sim ou não"
              : "Texto ou opção",
        parametro: o.parametro,
        resultado: o.resultado,
        unidade: o.unidade,
      })),
  );
  return {
    linhas: [...agrupados(respostas, (r) => r.chave).values()].flatMap((grupo) =>
      [...agrupados(grupo, (r) => String(r.resultado)).values()].map((lista) => {
        const { chave, ...r } = lista[0];
        return {
          ...r,
          quantidade: lista.length,
          base: grupo.length,
          percentual: (100 * lista.length) / grupo.length,
        };
      }),
    ),
    avisos: [
      "Participação entre respostas informadas do mesmo formato, parâmetro, unidade e tipo. Escores corporais ficam na fonte Medidas.",
    ],
  };
}

// A carência acompanha o animal após mudança de sítio. A autorização usa o local atual,
// como obterCarenciaAnimalTx, aqui com uma só leitura das doses do rebanho.
export async function carencias(q: Contexto): Promise<Resultado> {
  const ate = new Date(q.fim);
  const animais = await prisma.animal.findMany({
    where: { id: q.animalId, localizacoes: { some: { propriedadeId: q.propriedadeId, ate: null } } },
    orderBy: [{ brinco: "asc" }, { id: "asc" }],
    take: Math.floor(q.limite / 2) + 1,
    select: {
      id: true,
      brinco: true,
      nome: true,
      sexo: true,
      destinos: {
        where: { desde: { lte: ate }, OR: [{ ate: null }, { ate: { gt: ate } }] },
        select: { aptidao: true },
        take: 1,
      },
      aplicacaoProdutos: {
        where: {
          data: { lte: ate },
          OR: [
            { status: "VALIDO" },
            { consumoMantido: true, OR: [{ administracaoMantida: true }, { administracaoMantida: null }] },
          ],
        },
        select: {
          status: true,
          data: true,
          aplicadaEm: true,
          precisaoTemporal: true,
          carenciaLeiteHoras: true,
          carenciaCarneHoras: true,
          estadoCarenciaLeite: true,
          estadoCarenciaCarne: true,
          aptidaoCarenciaSnapshot: true,
          consumoMantido: true,
          administracaoMantida: true,
        },
      },
    },
  });
  return {
    linhas: animais.flatMap((a) => {
      const doses = a.aplicacaoProdutos;
      const revisaoAdministracao = doses.some((d) => d.consumoMantido && d.administracaoMantida == null);
      const revisaoLeite =
        revisaoAdministracao ||
        (a.sexo === "F" &&
          a.destinos[0]?.aptidao === "LEITE" &&
          doses.some((d) => d.estadoCarenciaLeite === "NAO_APLICAVEL" && d.aptidaoCarenciaSnapshot !== "LEITE"));
      return (["LEITE", "CARNE"] as const).map((destino) => {
        const p = (destino === "LEITE" ? revisaoLeite : revisaoAdministracao)
          ? { estado: "NAO_INFORMADO" as const }
          : calcularPrazoCarencia(doses, destino);
        return {
          animalId: a.id,
          animal: a.brinco + (a.nome ? " · " + a.nome : ""),
          data: q.fim,
          destino: destino === "LEITE" ? "Leite" : "Carne",
          estado: p.estado,
          ate: p.estado === "CONHECIDO" ? dia(p.ate) : null,
          prazoZero: p.estado === "CONHECIDO" ? (p.prazoZero ?? false) : null,
          aproximado: p.estado === "CONHECIDO" ? p.precisaoAproximada : null,
          revisaoLeite,
          revisaoAdministracao,
        };
      });
    }),
    avisos: [
      "Posição atual do rebanho, considerando doses até a data final. A consulta não determina liberação clínica.",
    ],
  };
}

export function custos(q: Contexto, valores: boolean): Promise<Resultado> {
  const propriedadeId = q.propriedadeId;
  return prisma.$transaction(
    async (tx) => {
      const animais = await tx.animal.findMany({
        where: { id: q.animalId, localizacoes: { some: { propriedadeId } } },
        select: { id: true, brinco: true },
      });
      if (!animais.length) return { linhas: [] };
      const brincos = new Map(animais.map((a) => [a.id, a.brinco]));
      const animalIds = [...brincos.keys()];
      const fontes = await carregarFontesCustoTx(tx, propriedadeId, { animalIds });
      if (env.NUTRICAO_MENSAL_ENABLED) {
        const diarias = await tx.participacaoConsumoDiario.findMany({
          where: {
            animalId: { in: animalIds },
            dia: {
              mes: { propriedadeId },
              situacao: "EFETIVADO",
              data: { gte: new Date(q.inicio), lte: new Date(q.fim) },
            },
          },
          select: { id: true },
        });
        if (diarias.length)
          fontes.push(
            ...(await carregarFontesCustoTx(tx, propriedadeId, { ids: { NUTRICAO: diarias.map((d) => d.id) } })),
          );
      }
      const recorte = fontes.filter((f) => brincos.has(f.animalId) && f.data >= q.inicio && f.data <= q.fim);
      const r = consolidarCustos(recorte.flatMap(componentesDaFonte), valores);
      return {
        linhas: r.componentes.map((c) => ({
          id: valores ? c.chave : null,
          fonteId: c.fonteId,
          tipo: c.tipoFonte,
          animalId: c.animalId,
          animal: brincos.get(c.animalId) ?? null,
          sitio: propriedadeId,
          data: c.data,
          descricao: c.descricao,
          situacao: c.estadoFato,
          participacaoId: c.participacaoId,
          finalidade: c.finalidade,
          natureza: c.natureza,
          estado: c.estado,
          valor: c.valor,
          origemId: c.origemId,
          visibilidade: valores ? "VISIVEL" : "OCULTO",
          inicio: c.periodoConsumo?.inicio ?? null,
          fim: c.periodoConsumo?.fim ?? null,
        })),
        avisos: [
          "Consumos e serviços diretos identificados pelo sítio do fato. Nutrição usa a data final do fechamento.",
          ...(valores && r.componentesPendentes
            ? [`${r.componentesPendentes} componentes sem custo conhecido. As somas são parciais.`]
            : []),
        ],
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
