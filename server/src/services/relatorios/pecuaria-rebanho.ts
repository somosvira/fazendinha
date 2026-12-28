import { agrupados, fonte, numero, texto } from "./pecuaria-campos.js";
import { ErroRelatorio, type Contexto, type Resultado } from "./tipos.js";
import { prisma } from "../../db.js";
import { diasEntre } from "../pecuaria/rebanho/peso.calc.js";
import { avaliarCategoria } from "../pecuaria/rebanho/categoria.calc.js";
import {
  carregarRegras,
  manualDe,
  PARTOS_DA_CATEGORIA,
  SELECT_MANUAL_ABERTA,
} from "../pecuaria/rebanho/categorias.js";
import { totalPartosCategoria } from "../pecuaria/rebanho/partos.calc.js";
import { animais } from "./pecuaria-animais.js";

export const fontesRebanho = [
  fonte("sobrevivencia", "Rebanho", "Sobrevivência por idade", "Uma faixa etária por linha", [
    texto("faixa", "Idade"),
    numero("acompanhados", "Acompanhados"),
    numero("mortes", "Mortes"),
    numero("sobrevivencia", "Sobrevivência", "%"),
    numero("desconhecidas", "Saídas desconhecidas"),
    numero("voluntarias", "Saídas voluntárias"),
    numero("incompletos", "Seguimento incompleto"),
  ]),
  fonte("faixasPeso", "Produção de carne", "Rebanho por faixa de peso", "Uma faixa por sexo", [
    texto("faixa", "Faixa de peso"),
    texto("sexo", "Sexo"),
    numero("cabecas", "Cabeças"),
    numero("arrobas", "Peso vivo", "@"),
  ]),
  fonte("arrobas", "Produção de carne", "Produção de arrobas e desfrute", "Uma categoria produtiva por linha", [
    texto("categoria", "Categoria produtiva"),
    numero("producao", "Produção", "@"),
    numero("area", "Área", "ha"),
    numero("porHa", "Produção por hectare", "@/ha"),
    numero("desfrute", "Desfrute", "%"),
    numero("incluidos", "Incluídos"),
    numero("excluidos", "Excluídos"),
    numero("inicial", "Estoque inicial", "@"),
    numero("final", "Estoque final", "@"),
    numero("compras", "Compras", "@"),
    numero("vendas", "Vendas e abates", "@"),
  ]),
];

const DIA = 86400000;
const tolerancia = 30;
const kgPorArroba = 30;
type Local = { desde: Date; ate: Date | null };
// A localização termina antes de "ate". Só a baixa registrada no sítio
// comprova o último dia quando a vigência acaba exatamente na data do fato.
export function cobre(locais: Local[], inicio: Date, fim: Date, baixaNoFim = false) {
  let cursor = inicio.valueOf();
  for (const l of locais) {
    if (l.desde.valueOf() > cursor) return false;
    if (!l.ate || l.ate > fim || (baixaNoFim && l.ate.valueOf() === fim.valueOf())) return true;
    cursor = Math.max(cursor, l.ate.valueOf());
  }
  return false;
}

async function sobrevivencia(q: Contexto): Promise<Resultado> {
  const inicio = new Date(q.inicio),
    fim = new Date(q.fim);
  const nascidos = await prisma.animal.findMany({
    where: {
      origem: "NASCIDO",
      dataNascimento: { gte: inicio, lte: fim },
      localizacoes: { some: { propriedadeId: q.propriedadeId, desde: { lte: fim } } },
    },
    select: {
      dataNascimento: true,
      nascimentoEstimado: true,
      localizacoes: {
        where: { propriedadeId: q.propriedadeId },
        orderBy: { desde: "asc" },
        select: { desde: true, ate: true },
      },
      baixas: {
        where: { estornadaEm: null, data: { lte: fim }, localizacaoFechada: { propriedadeId: q.propriedadeId } },
        select: { data: true, tipo: true },
      },
    },
  });
  const linhas = [0, 31, 91, 181, 366].map((de, i) => {
    const ate = [30, 90, 180, 365, 730][i];
    const grupo = {
      faixa: de + " a " + ate + " dias",
      acompanhados: 0,
      mortes: 0,
      desconhecidas: 0,
      voluntarias: 0,
      incompletos: 0,
    };
    for (const a of nascidos) {
      const b = a.baixas[0];
      const idade = diasEntre(a.dataNascimento, b?.data ?? fim);
      if (idade < de) continue;
      const limite = new Date(a.dataNascimento.valueOf() + Math.min(idade, ate) * DIA);
      if (a.nascimentoEstimado || !cobre(a.localizacoes, a.dataNascimento, limite, !!b && idade <= ate)) {
        grupo.incompletos++;
        continue;
      }
      if (b && idade <= ate) {
        if (["VENDA", "ABATE", "DOACAO"].includes(b.tipo)) {
          grupo.voluntarias++;
          continue;
        }
        if (b.tipo !== "MORTE") {
          grupo.desconhecidas++;
          continue;
        }
        grupo.mortes++;
      } else if (idade < ate) {
        grupo.incompletos++;
        continue;
      }
      grupo.acompanhados++;
    }
    return {
      ...grupo,
      sobrevivencia: grupo.acompanhados ? (100 * (grupo.acompanhados - grupo.mortes)) / grupo.acompanhados : null,
    };
  });
  return {
    linhas,
    avisos: [
      "Coorte de nascidos no período, acompanhada até o corte. Em cada faixa entram os óbitos e animais com seguimento completo desde o nascimento. Datas estimadas e lacunas de localização ficam de fora.",
    ],
  };
}

async function faixas(q: Contexto): Promise<Resultado> {
  const ativos = await animais(q, ["sexo", "peso", "dataPeso"]);
  if ((ativos.total ?? 0) > q.limite) throw new ErroRelatorio("População grande demais para a análise.", 413);
  const pesos = ativos.linhas.map((l) => {
    const valido = l.peso != null && l.dataPeso != null;
    const vencido = valido && diasEntre(String(l.dataPeso), q.fim) > tolerancia;
    const peso = Number(l.peso);
    return {
      sexo: l.sexo,
      peso: valido && !vencido ? peso : null,
      faixa: !valido
        ? "Sem peso elegível"
        : vencido
          ? "Peso vencido"
          : peso < 150
            ? "Abaixo de 150 kg"
            : peso < 300
              ? "150 a menos de 300 kg"
              : peso < 450
                ? "300 a menos de 450 kg"
                : "450 kg ou mais",
    };
  });
  return {
    linhas: [...agrupados(pesos, (p) => p.sexo + " " + p.faixa).values()].map((lista) => ({
      faixa: lista[0].faixa,
      sexo: lista[0].sexo,
      cabecas: lista.length,
      arrobas: lista[0].peso == null ? null : lista.reduce((s, p) => s + Number(p.peso), 0) / kgPorArroba,
    })),
    avisos: [
      "Posição ao fim do período. Pesos de até 30 dias. Cada arroba equivale a 30 kg de peso vivo, sem estimar rendimento de carcaça.",
    ],
  };
}

// https://centralderecursos.ideagri.com.br/posts/relatorio-producao-de-arrobas-at-taxa-de-desfrute-e-arrobas-produzidas-por-hectare-ha-no-periodo
async function arrobas(q: Contexto): Promise<Resultado> {
  const inicio = new Date(q.inicio),
    fim = new Date(q.fim),
    propriedadeId = q.propriedadeId;
  const [regras, itens] = await Promise.all([
    carregarRegras(),
    prisma.animal.findMany({
      where: {
        dataEntrada: { lte: fim },
        localizacoes: {
          some: { propriedadeId, desde: { lte: fim }, OR: [{ ate: null }, { ate: { gte: inicio } }] },
        },
        baixas: { none: { estornadaEm: null, data: { lt: inicio } } },
      },
      select: {
        sexo: true,
        dataNascimento: true,
        dataEntrada: true,
        origem: true,
        partosAntesDaEntrada: true,
        ...PARTOS_DA_CATEGORIA,
        categoriasManuais: { select: { ...SELECT_MANUAL_ABERTA.select, desde: true, ate: true } },
        localizacoes: { where: { propriedadeId }, select: { desde: true, ate: true }, orderBy: { desde: "asc" } },
        baixas: {
          where: { estornadaEm: null, data: { gte: inicio, lte: fim }, localizacaoFechada: { propriedadeId } },
          select: { data: true, tipo: true },
        },
        pesagens: {
          where: {
            data: { gte: new Date(inicio.valueOf() - tolerancia * DIA), lte: fim },
            contextoHistorico: { not: "EXTERNO" },
            precisao: { notIn: ["ESTIMADO", "INFORMADO"] },
            OR: [{ propriedadeId }, { propriedadeId: null }],
          },
          select: { data: true, pesoKg: true },
        },
      },
    }),
  ]);
  const categorias = new Map<
    string,
    {
      categoria: string;
      inicial: number;
      final: number;
      compras: number;
      vendas: number;
      incluidos: number;
      excluidos: number;
    }
  >();
  for (const a of itens) {
    const baixa = a.baixas[0];
    const entrada = a.dataEntrada >= inicio,
      de = entrada ? a.dataEntrada : inicio,
      ate = baixa?.data ?? fim;
    const categoria =
      avaliarCategoria(
        { sexo: a.sexo, dataNascimento: a.dataNascimento, partos: totalPartosCategoria(a, ate) },
        regras,
        manualDe(a.categoriasManuais.filter((c) => c.desde <= ate && (!c.ate || c.ate > ate))),
        ate,
      ).categoria?.nome ?? "Sem categoria";
    const k = a.sexo + " · " + categoria;
    const grupo = categorias.get(k) ?? {
      categoria: k,
      inicial: 0,
      final: 0,
      compras: 0,
      vendas: 0,
      incluidos: 0,
      excluidos: 0,
    };
    categorias.set(k, grupo);
    const peso = (data: Date) => {
      const candidatos = a.pesagens
        .filter(
          (p) =>
            p.data <= ate &&
            a.localizacoes.some(
              (l) =>
                l.desde <= p.data &&
                (!l.ate ||
                  l.ate > p.data ||
                  (baixa && l.ate.valueOf() === baixa.data.valueOf() && p.data.valueOf() === l.ate.valueOf())),
            ),
        )
        .map((p) => ({ peso: p.pesoKg.toNumber(), distancia: Math.abs(diasEntre(p.data, data)) }))
        .filter((p) => p.distancia <= tolerancia)
        .sort((a, b) => a.distancia - b.distancia);
      if (!candidatos.length || candidatos[0].distancia === candidatos[1]?.distancia) return null;
      return candidatos[0].peso / kgPorArroba;
    };
    const venda = baixa && ["VENDA", "ABATE"].includes(baixa.tipo);
    const primeiro = entrada && a.origem === "NASCIDO" ? 0 : peso(de);
    const ultimo = baixa && !venda ? 0 : peso(ate);
    if (
      de > ate ||
      primeiro == null ||
      ultimo == null ||
      !cobre(a.localizacoes, de, ate, !!baixa) ||
      (baixa && !venda && baixa.tipo !== "MORTE")
    ) {
      grupo.excluidos++;
      continue;
    }
    grupo.incluidos++;
    if (entrada) grupo.compras += primeiro;
    else grupo.inicial += primeiro;
    if (venda) grupo.vendas += ultimo;
    else grupo.final += ultimo;
  }
  return {
    linhas: [...categorias.values()].map((g) => {
      const producao = g.incluidos ? g.final - g.inicial + g.vendas - g.compras : null;
      return {
        ...g,
        producao,
        area: q.areaHa ?? null,
        porHa: producao != null && q.areaHa ? producao / q.areaHa : null,
        desfrute: producao != null && g.inicial > 0 ? (100 * producao) / g.inicial : null,
      };
    }),
    avisos: [
      "Categoria na saída ou no corte. Produção = final − inicial + vendas e abates − compras, em arrobas de 30 kg vivos. Desfrute = produção sobre o estoque inicial elegível.",
      "Pesagem mais próxima até o corte, tolerância de 30 dias, sem extrapolar peso. Exclui empates, lacunas de localização, transferências e saídas sem classificação produtiva.",
      q.areaHa == null
        ? "Para calcular a produção por hectare, selecione um sítio e informe a área total na consulta."
        : "Área total do sítio informada na consulta.",
    ],
  };
}

export function rebanho(id: string, q: Contexto) {
  return id === "sobrevivencia" ? sobrevivencia(q) : id === "faixasPeso" ? faixas(q) : arrobas(q);
}
