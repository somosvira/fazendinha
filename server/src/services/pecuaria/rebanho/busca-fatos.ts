import { lactacaoVigenteLeite } from "../leite/populacao.calc.js";
import { evidenciaFinalidadeLeite } from "../leite/finalidade.calc.js";
import {
  calcularIepAcompanhamento,
  type PartoAcompanhamentoIndicador,
} from "../reproducao/acompanhamento-indicadores.calc.js";
import { calcularPrazoCarencia } from "../sanidade/carencia.calc.js";
import { contextoSecagem, dataPrevistaSecagem, selecaoSecagem } from "../reproducao/alertas/secagem.calc.js";
import { obterConfiguracaoAvisoSecagem } from "../reproducao/alertas/secagem.js";
import { historicoTemporal, previsaoNaData } from "../reproducao/leitura-previsao.js";
import { lerEscoreCorporal, TIPO_EXAME_ESCORE_CORPORAL } from "../reproducao/escore-corporal.calc.js";
import { filiacaoCriaPartoSchema } from "../reproducao/partos.schemas.js";
import { hojeFazenda } from "./regras.js";
import { prisma } from "../../../db.js";
import { obterContextosAnimaisNaDataTx } from "../reproducao/contexto-animal.js";
import type { ContextoAnimalNaData } from "../reproducao/contexto-animal.calc.js";

export type ValorFatoBusca = string | number | string[] | null;
type Fatos = Record<string, ValorFatoBusca>;

const REPRODUCAO: Record<string, string> = {
  GESTANTE: "Gestante",
  VAZIA: "Vazia",
  APTA: "Apta",
  AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico",
  DESCONHECIDA: "Desconhecida",
};
const PRODUCAO: Record<string, string> = {
  LACTANTE: "Lactante",
  SECA: "Seca",
  SEM_LACTACAO: "Sem lactação",
  NAO_INFORMADA: "Não informada",
};
const TECNICA: Record<string, string> = {
  IA: "IA",
  TE: "TE",
  COBERTURA: "Cobertura natural",
};

export function projetarContextoBusca(contexto: ContextoAnimalNaData): Fatos {
  return {
    rep: REPRODUCAO[contexto.situacaoReprodutiva] ?? null,
    prod: PRODUCAO[contexto.situacaoProdutiva] ?? null,
    del: contexto.del,
    dpp: contexto.diasPosParto,
    gest: contexto.idadeGestacionalDias,
    delivery: contexto.ultimoParto?.data ?? null,
    parity: contexto.partosRealizados,
    lastService: contexto.ultimaTentativaCiclo?.data ?? null,
    serviceDays: contexto.diasDesdeTentativa,
    tech: TECNICA[contexto.ultimaTentativaCiclo?.tipo ?? ""] ?? null,
    services: contexto.tentativasCiclo,
    start: contexto.del !== null ? (contexto.lactacaoVigente?.inicio ?? null) : null,
  };
}

const CAMPOS_CONTEXTO = new Set([
  "rep",
  "prod",
  "del",
  "dpp",
  "gest",
  "delivery",
  "parity",
  "lastService",
  "serviceDays",
  "tech",
  "services",
  "start",
  "due",
  "bull",
  "kind",
  "calfSex",
  "interval",
]);

/** IDs já autorizados pelo serviço de listagem, inclusive baixados em seu último local. */
export async function carregarFatos(
  ids: string[],
  campos: ReadonlySet<string>,
  data: Date,
  propriedadeId: number | null,
): Promise<Map<string, Fatos>> {
  const resultado = new Map<string, Fatos>(ids.map((id) => [id, {}]));
  if (!ids.length) return resultado;
  const quer = (...chaves: string[]) => chaves.some((chave) => campos.has(chave));
  const gravar = (id: string, valores: Fatos) => {
    const destino = resultado.get(id);
    if (destino) for (const campo of campos) if (campo in valores) destino[campo] = valores[campo];
  };
  const animalId = { in: ids };
  const ate = { lte: data };
  const factual = { animalId, status: "VALIDO" as const, data: ate };
  const sitio = propriedadeId == null ? {} : { propriedadeId };
  const consulta = {
    ids,
    quer,
    gravar,
    animalId,
    ate,
    factual,
    sitio,
    data,
    propriedadeId,
  };
  await carregarReproducao(consulta);
  await carregarProducao(consulta);
  await carregarExames(consulta);
  await carregarSanidade(consulta);
  await carregarManejo(consulta);
  await carregarGenealogia(consulta);
  return resultado;
}

type ConsultaFatos = {
  ids: string[];
  quer: (...chaves: string[]) => boolean;
  gravar: (id: string, valores: Fatos) => void;
  animalId: { in: string[] };
  ate: { lte: Date };
  factual: {
    animalId: { in: string[] };
    status: "VALIDO";
    data: { lte: Date };
  };
  sitio: { propriedadeId?: number };
  data: Date;
  propriedadeId: number | null;
};

async function carregarReproducao({
  ids,
  quer,
  gravar,
  animalId,
  ate,
  factual,
  sitio,
  data,
  propriedadeId,
}: ConsultaFatos) {
  if (quer(...CAMPOS_CONTEXTO)) {
    const animais = await prisma.animal.findMany({
      where: { id: { in: ids }, sexo: "F" },
      select: { id: true },
    });
    const contextos = await obterContextosAnimaisNaDataTx(
      prisma,
      animais.map((a) => a.id),
      data,
    );
    for (const [id, contexto] of contextos) {
      gravar(id, projetarContextoBusca(contexto));
    }
    if (quer("due")) {
      const gestacoes = await prisma.gestacaoAnimal.findMany({
        where: { animalId, status: "VALIDO", confirmadaEm: ate },
        select: {
          id: true,
          animalId: true,
          previsaoParto: true,
          HistoricoPrevisaoParto: historicoTemporal,
        },
      });
      for (const g of gestacoes)
        if (contextos.get(g.animalId)?.gestacaoVigente?.id === g.id)
          gravar(g.animalId, { due: dia(previsaoNaData(g, dia(data)!)) });
    }
    if (quer("bull")) {
      const tentativas = await prisma.tentativaReprodutiva.findMany({
        where: {
          id: {
            in: [...contextos.values()].flatMap((c) => (c.ultimaTentativaCiclo?.id ? [c.ultimaTentativaCiclo.id] : [])),
          },
        },
        select: {
          animalId: true,
          Animal_TentativaReprodutiva_touroIdToAnimal: {
            select: { brinco: true, nome: true },
          },
          GenitorExterno: { select: { nome: true, codigo: true } },
        },
      });
      for (const t of tentativas)
        gravar(t.animalId, {
          bull: identificar(t.Animal_TentativaReprodutiva_touroIdToAnimal) ?? identificar(t.GenitorExterno),
        });
    }
    if (quer("kind", "calfSex", "interval")) {
      const partos = await prisma.partoAnimal.findMany({
        where: factual,
        orderBy: [{ data: "desc" }, { id: "asc" }],
        select: {
          id: true,
          animalId: true,
          data: true,
          tipo: true,
          desfecho: true,
          propriedadeId: true,
          CriaParto: { select: { sexo: true, viva: true } },
        },
      });
      for (const [id, lista] of agrupar(partos)) {
        const ultimo = lista.find((p) => p.id === contextos.get(id)?.ultimoParto?.id);
        if (!ultimo) continue;
        const desfecho = (p: typeof ultimo) =>
          p.tipo === "ABORTO" || p.desfecho === "ABORTO"
            ? "ABORTO"
            : p.tipo === "NATIMORTO" || (p.CriaParto.length && !p.CriaParto.some((c) => c.viva))
              ? "NATIMORTO"
              : p.CriaParto.some((c) => c.viva)
                ? "VIVO"
                : "DESCONHECIDO";
        const fatos: PartoAcompanhamentoIndicador[] = lista.map((p) => ({
          id: p.id,
          animalId: id,
          valido: true,
          data: dia(p.data)!,
          local: { propriedadeId: p.propriedadeId },
          desfecho: desfecho(p),
        }));
        const atual = fatos.find((p) => p.desfecho === "VIVO" || p.desfecho === "NATIMORTO");
        const propriedade = propriedadeId ?? atual?.local.propriedadeId;
        const intervalo =
          atual && propriedade && quer("interval")
            ? calcularIepAcompanhamento(fatos, {
                propriedadeId: propriedade,
                inicio: atual.data,
                fim: atual.data,
                corte: dia(data)!,
              }).pares.find((par) => par.atualId === atual.id)?.dias
            : null;
        gravar(id, {
          kind: rotulo(ultimo.tipo),
          calfSex: ultimo.CriaParto.length
            ? [...new Set(ultimo.CriaParto.map((c) => (c.sexo === "F" ? "Fêmea" : "Macho")))]
            : null,
          interval: intervalo && intervalo > 0 ? intervalo : null,
        });
      }
    }
  }
  if (quer("dg", "dgDate")) {
    const exames = await prisma.exameAnimal.findMany({
      where: {
        ...factual,
        ...sitio,
        realizacao: "REALIZADO",
        interpretacao: { isNot: null },
        OR: [
          { finalidadePrincipal: { in: ["DIAGNOSTICO", "RECONFIRMACAO"] } },
          { resultados: { some: { vigente: true, campo: "CONCLUSAO_GESTACIONAL" } } },
        ],
      },
      orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }],
      select: {
        animalId: true,
        data: true,
        finalidadePrincipal: true,
        resultados: { where: { vigente: true, campo: "CONCLUSAO_GESTACIONAL" }, select: { valor: true } },
      },
    });
    const finalidadesDg = ["DIAGNOSTICO", "RECONFIRMACAO"];
    for (const [id, lista] of agrupar(exames)) {
      for (const exame of lista) {
        const valor = exame.resultados[0]?.valor;
        const resultado = typeof valor === "string" && ["POSITIVO", "NEGATIVO", "INCONCLUSIVO"].includes(valor)
          ? valor : finalidadesDg.includes(exame.finalidadePrincipal ?? "") && valor == null ? "INCONCLUSIVO" : null;
        if (!resultado) continue;
        gravar(id, {
          dg: resultado === "POSITIVO" && exame.finalidadePrincipal === "RECONFIRMACAO"
            ? "Reconfirmação" : rotulo(resultado),
          dgDate: dia(exame.data),
        });
        break;
      }
    }
  }
  if (quer("protocol")) {
    const itens = await prisma.participacaoProtocolo.findMany({
      where: {
        animalId,
        ...sitio,
        OR: [
          { precisaoTemporal: "DIA", inicio: ate },
          { precisaoTemporal: "HORA", inicio: { lt: fimDiaFazenda(data) } },
        ],
        canceladaEm: null,
        protocolo: { tipo: "REPRODUTIVO" },
      },
      select: { animalId: true, protocolo: { select: { nome: true } } },
    });
    for (const [id, lista] of agrupar(itens))
      gravar(id, {
        protocol: [...new Set(lista.map((p) => p.protocolo.nome))],
      });
  }
}

async function carregarProducao({
  ids,
  quer,
  gravar,
  animalId,
  ate,
  factual,
  sitio,
  data,
  propriedadeId,
}: ConsultaFatos) {
  if (quer("dryDate")) {
    const itens = await prisma.lactacaoAnimal.findMany({
      where: {
        animalId,
        encerradaEm: ate,
        encerramentoPorPartoId: null,
        AND: [
          { OR: [
            { encerramentoPropriedadeId: { not: null } },
            { motivoEncerramento: { contains: "secagem", mode: "insensitive" } },
          ] },
          ...(propriedadeId == null ? [] : [{ OR: [
            { encerramentoPropriedadeId: propriedadeId },
            { encerramentoPropriedadeId: null, propriedadeId },
          ] }]),
        ],
      },
      select: { animalId: true, encerradaEm: true },
      orderBy: [{ encerradaEm: "desc" }, { id: "asc" }],
    });
    for (const [id, lista] of agrupar(itens)) gravar(id, { dryDate: dia(lista[0].encerradaEm) });
  }
  if (quer("dryPlan")) {
    const [matrizes, regra] = await Promise.all([
      prisma.animal.findMany({
        where: { id: { in: ids } },
        select: { id: true, ...selecaoSecagem(data) },
      }),
      obterConfiguracaoAvisoSecagem(prisma),
    ]);
    for (const matriz of matrizes) {
      const contexto = contextoSecagem(matriz, data);
      if (contexto)
        gravar(matriz.id, {
          dryPlan: dia(dataPrevistaSecagem(contexto.previsao, regra.antecedenciaDias, data)),
        });
    }
  }
  if (quer("liters", "measure", "avg")) {
    const querUltima = quer("liters", "measure");
    const inicioMedia = new Date(data.getTime() - 29 * 86_400_000);
    // Mesma evidência de lactação e finalidade exigida na consulta individual de leite.
    const lactacao = {
      select: {
        id: true,
        animalId: true,
        inicio: true,
        inicioHorario: true,
        encerradaEm: true,
        encerramentoHorario: true,
      },
    } as const;
    const [fichas, ordenhas] = await Promise.all([
      querUltima ? prisma.afericaoReferenciaLeite.findMany({
        where: { animalId, ...sitio, dataOperacional: ate, anuladaEm: null },
        select: {
          animalId: true,
          dataOperacional: true,
          id: true,
          lactacao,
          litros: true,
          criadaEm: true,
        },
      }) : Promise.resolve([]),
      prisma.medicaoLeite.findMany({
        where: {
          estado: "MEDIDO",
          litros: { not: null },
          participante: {
            animalId,
            excluidoEm: null,
            dia: { ...sitio, dataOperacional: querUltima ? ate : { ...ate, gte: inicioMedia } },
          },
        },
        select: {
          litros: true,
          criadoEm: true,
          id: true,
          lactacao,
          sessao: { select: { ordem: true, horario: true } },
          origensEstoque: {
            where: { ativo: true, entrada: { status: "CONFIRMADA" } },
            select: {
              entrada: {
                select: {
                  classificacoes: {
                    orderBy: { versao: "desc" },
                    take: 1,
                    select: { natureza: true },
                  },
                },
              },
            },
          },
          participante: {
            select: {
              animalId: true,
              lactacao,
              finalidadeId: true,
              finalidadeSnapshot: true,
              dia: { select: { dataOperacional: true } },
            },
          },
        },
      }),
    ]);
    const medidas = [
      ...fichas
        .filter((f) => f.lactacao?.animalId === f.animalId && lactacaoVigenteLeite(f.lactacao, f.dataOperacional))
        .map((f) => ({
          ordem: 0,
          id: f.id,
          animalId: f.animalId,
          data: dia(f.dataOperacional)!,
          litros: Number(f.litros),
          momento: f.criadaEm,
          ficha: true,
        })),
      ...ordenhas
        .filter((o) => {
          const vigente = o.lactacao ?? o.participante.lactacao;
          const dataOperacional = o.participante.dia.dataOperacional;
          return (
            vigente?.animalId === o.participante.animalId &&
            lactacaoVigenteLeite(vigente, dataOperacional, o.sessao.horario) &&
            evidenciaFinalidadeLeite(o.participante, dia(dataOperacional)!).estado === "COMPROVADA"
          );
        })
        .filter((o) => !o.origensEstoque.some((v) => v.entrada.classificacoes[0]?.natureza === "COLOSTRO"))
        .map((o) => ({
          animalId: o.participante.animalId,
          ordem: o.sessao.ordem,
          id: o.id,
          data: dia(o.participante.dia.dataOperacional)!,
          litros: Number(o.litros),
          momento: o.criadoEm,
          ficha: false,
        })),
    ];
    for (const [id, lista] of agrupar(medidas)) {
      lista.sort(
        (a, b) =>
          b.data.localeCompare(a.data) ||
          Number(b.ficha) - Number(a.ficha) ||
          b.ordem - a.ordem ||
          b.momento.getTime() - a.momento.getTime() ||
          b.id.localeCompare(a.id),
      );
      const primeiro = lista[0], desde = dia(inicioMedia)!;
      // Aferição avulsa na ficha não identifica uma ordenha nem o total
      // físico do dia. A média de dias medidos usa somente a planilha.
      const dias = new Map<string, number>();
      for (const m of lista.filter((m) => !m.ficha && m.data >= desde)) {
        dias.set(m.data, (dias.get(m.data) ?? 0) + m.litros);
      }
      gravar(id, {
        liters: primeiro.litros,
        measure: primeiro.data,
        avg: dias.size ? [...dias.values()].reduce((s, v) => s + v, 0) / dias.size : null,
      });
    }
  }
}

async function carregarExames({
  ids,
  quer,
  gravar,
  animalId,
  ate,
  factual,
  sitio,
  data,
  propriedadeId,
}: ConsultaFatos) {
  if (quer("scc", "fat", "protein", "exam", "examDate", "score")) {
    const exames = await prisma.exameAnimal.findMany({
      where: { ...factual, ...sitio, realizacao: "REALIZADO" },
      orderBy: [{ data: "desc" }, { id: "desc" }],
      select: {
        id: true,
        animalId: true,
        data: true,
        tipoExameId: true,
        tipoExame: { select: { nome: true, contexto: true } },
        resultadoNumero: true,
        anotacaoOriginal: true,
        resultados: {
          where: { vigente: true },
          select: { campo: true, valor: true, unidade: true },
        },
        amostraQualidadeLeite: { select: { status: true, sujeito: true } },
      },
    });
    for (const [id, lista] of agrupar(exames)) {
      const exame = lista.find((e) => e.tipoExame.contexto === "SANITARIO");
      const ecc = lista.find((e) => e.tipoExameId === TIPO_EXAME_ESCORE_CORPORAL);
      gravar(id, {
        exam: exame?.tipoExame.nome ?? null,
        examDate: dia(exame?.data),
        score: ecc ? lerEscoreCorporal(ecc).valor : null,
      });
      const qualidade = lista.filter(
        (e) => e.amostraQualidadeLeite?.status === "VALIDO" && e.amostraQualidadeLeite.sujeito === "ANIMAL",
      );
      for (const [campo, codigo] of [
        ["scc", "CCS"],
        ["fat", "GORDURA"],
        ["protein", "PROTEINA"],
      ]) {
        const medida = qualidade.flatMap((e) => e.resultados).find((r) => r.campo === codigo);
        if (medida && (typeof medida.valor === "number" || (typeof medida.valor === "string" && medida.valor.trim()))) {
          const valor = Number(medida.valor);
          const unidade = medida.unidade?.toLocaleLowerCase("pt-BR")?.replaceAll(" ", "") ?? "";
          const normalizado =
            campo === "scc"
              ? /^(mil(?:c[eé]lulas?|c[eé]l\.?)?|10\^3|10³)\/ml$/.test(unidade)
                ? valor
                : /^(c[eé]lulas?|c[eé]l)\.?\/ml$/.test(unidade)
                  ? valor / 1000
                  : null
              : unidade === "%"
                ? valor
                : null;
          if (normalizado !== null && Number.isFinite(normalizado) && normalizado >= 0) gravar(id, { [campo]: normalizado });
        }
      }
    }
  }
}

async function carregarSanidade({
  ids,
  quer,
  gravar,
  animalId,
  ate,
  factual,
  sitio,
  data,
  propriedadeId,
}: ConsultaFatos) {
  if (quer("issue", "issueDate")) {
    const itens = await prisma.ocorrenciaSanitaria.findMany({
      where: { animalId, ...sitio, status: "VALIDO", inicio: ate },
      orderBy: [{ inicio: "desc" }, { id: "desc" }],
      select: {
        animalId: true,
        inicio: true,
        doencaNomeSnapshot: true,
        doenca: { select: { nome: true } },
      },
    });
    for (const [id, lista] of agrupar(itens))
      gravar(id, {
        issue: lista[0].doencaNomeSnapshot ?? lista[0].doenca.nome,
        issueDate: dia(lista[0].inicio),
      });
  }
  if (quer("vaccine", "vaccDate", "milkHold", "meatHold")) {
    const itens = await prisma.aplicacaoProduto.findMany({
      where: {
        animalId,
        data: ate,
        OR: [
          { status: "VALIDO" },
          {
            consumoMantido: true,
            OR: [{ administracaoMantida: true }, { administracaoMantida: null }],
          },
        ],
      },
      orderBy: [{ data: "desc" }, { aplicadaEm: "desc" }, { id: "desc" }],
      select: {
        animalId: true,
        finalidade: true,
        propriedadeId: true,
        status: true,
        administracaoMantida: true,
        consumoMantido: true,
        aptidaoCarenciaSnapshot: true,
        nomeProdutoAplicado: true,
        data: true,
        aplicadaEm: true,
        precisaoTemporal: true,
        carenciaLeiteHoras: true,
        carenciaCarneHoras: true,
        estadoCarenciaLeite: true,
        estadoCarenciaCarne: true,
      },
    });
    const matrizes = quer("milkHold", "meatHold")
      ? await prisma.animal.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            sexo: true,
            destinos: {
              where: { desde: ate, OR: [{ ate: null }, { ate: { gt: data } }] },
              select: { aptidao: true },
              take: 1,
            },
          },
        })
      : [];
    const aptidaoLeite = new Set(
      matrizes.filter((a) => a.sexo === "F" && a.destinos[0]?.aptidao === "LEITE").map((a) => a.id),
    );
    for (const [id, lista] of agrupar(itens)) {
      const vacina = lista.find(
        (a) =>
          a.finalidade === "VACINA" &&
          (a.status === "VALIDO" || a.administracaoMantida === true) &&
          (propriedadeId == null || a.propriedadeId === propriedadeId),
      );
      const revisarAdministracao = lista.some((a) => a.consumoMantido && a.administracaoMantida === null);
      const revisarLeite =
        aptidaoLeite.has(id) &&
        lista.some((a) => a.estadoCarenciaLeite === "NAO_APLICAVEL" && a.aptidaoCarenciaSnapshot !== "LEITE");
      const agora = new Date();
      const referencia = hojeFazenda() === dia(data) ? agora : new Date(dia(data) + "T23:59:59-03:00");
      gravar(id, {
        vaccine: vacina?.nomeProdutoAplicado ?? null,
        vaccDate: dia(vacina?.data),
        milkHold: revisarLeite || revisarAdministracao ? "Em revisão" : carencia(lista, "LEITE", referencia),
        meatHold: revisarAdministracao ? "Em revisão" : carencia(lista, "CARNE", referencia),
      });
    }
  }
}

async function carregarManejo({
  ids,
  quer,
  gravar,
  animalId,
  ate,
  factual,
  sitio,
  data,
  propriedadeId,
}: ConsultaFatos) {
  if (quer("moved")) {
    const itens = await prisma.movimentacaoAnimal.findMany({
      where: {
        animalId,
        desfeitoEm: null,
        movimentacao: { data: ate, desfeitaEm: null },
      },
      orderBy: [{ movimentacao: { data: "desc" } }, { id: "desc" }],
      select: { animalId: true, movimentacao: { select: { data: true } } },
    });
    for (const [id, lista] of agrupar(itens)) gravar(id, { moved: dia(lista[0].movimentacao.data) });
  }
  if (quer("diet")) {
    const [vigentes, baixas] = await Promise.all([
      prisma.localizacaoAnimal.findMany({
        where: { animalId, ...sitio, desde: ate, OR: [{ ate: null }, { ate: { gt: data } }] },
        select: { animalId: true, loteId: true },
      }),
      prisma.baixaAnimal.findMany({
        where: { animalId, data, estornadaEm: null, ...(propriedadeId == null ? {} : { localizacaoFechada: { propriedadeId } }) },
        select: { animalId: true, localizacaoFechada: { select: { loteId: true } } },
      }),
    ]);
    const baixados = new Set(baixas.map((b) => b.animalId));
    const locais = [
      ...vigentes.filter((l) => !baixados.has(l.animalId)),
      ...baixas.map((b) => ({ animalId: b.animalId, loteId: b.localizacaoFechada?.loteId ?? null })),
    ];
    const dietas = await prisma.vigenciaDietaLote.findMany({
      where: {
        loteId: { in: locais.flatMap((l) => (l.loteId ? [l.loteId] : [])) },
        desde: ate,
        OR: [{ ate: null }, { ate: { gt: data } }],
      },
      select: { loteId: true, dieta: { select: { nome: true } } },
    });
    for (const [id, locaisAnimal] of agrupar(locais)) {
      if (locaisAnimal.length !== 1) continue;
      const vigentes = dietas.filter((d) => d.loteId === locaisAnimal[0].loteId);
      if (vigentes.length === 1) gravar(id, { diet: vigentes[0].dieta.nome });
    }
  }
  if (quer("weanDate")) {
    const itens = await prisma.manejoAnimal.findMany({
      where: { ...factual, ...sitio, tipo: "DESMAMA" },
      orderBy: [{ data: "desc" }, { id: "desc" }],
      select: { animalId: true, data: true },
    });
    for (const [id, lista] of agrupar(itens)) gravar(id, { weanDate: dia(lista[0].data) });
  }
  if (quer("birthWt", "weanWt")) {
    const itens = await prisma.pesagem.findMany({
      where: {
        animalId,
        ...sitio,
        data: ate,
        tipo: { in: ["NASCIMENTO", "DESMAMA"] },
        precisao: { notIn: ["ESTIMADO", "INFORMADO"] },
      },
      orderBy: [{ data: "desc" }, { id: "desc" }],
      select: { animalId: true, tipo: true, pesoKg: true },
    });
    for (const [id, lista] of agrupar(itens)) {
      const peso = (tipo: string) => {
        const p = lista.find((p) => p.tipo === tipo);
        return p ? Number(p.pesoKg) : null;
      };
      gravar(id, { birthWt: peso("NASCIMENTO"), weanWt: peso("DESMAMA") });
    }
  }
}

async function carregarGenealogia({
  ids,
  quer,
  gravar,
  animalId,
  ate,
  factual,
  sitio,
  data,
  propriedadeId,
}: ConsultaFatos) {
  if (quer("mother", "father", "donor", "recipient")) {
    const interna = { select: { brinco: true, nome: true } } as const,
      externa = { select: { codigo: true, nome: true } } as const;
    const animais = await prisma.animal.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        maeId: true,
        maeExternaId: true,
        mae: interna,
        pai: interna,
        maeExterna: externa,
        paiExterno: externa,
        CriaParto: {
          where: { statusParto: "VALIDO", PartoAnimal: { data: ate } },
          select: {
            filiacaoSnapshot: true,
            PartoAnimal: {
              select: {
                animal: { select: { id: true, brinco: true, nome: true } },
                tentativaConfirmada: { select: { tipo: true, status: true } },
                GestacaoAnimal: {
                  select: {
                    TentativaReprodutiva: {
                      select: { tipo: true, status: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    for (const a of animais) {
      const mae = identificar(a.mae) ?? identificar(a.maeExterna),
        pai = identificar(a.pai) ?? identificar(a.paiExterno);
      const criasTe = a.CriaParto.filter((c) => {
        const tentativa = c.PartoAnimal.tentativaConfirmada ?? c.PartoAnimal.GestacaoAnimal?.TentativaReprodutiva;
        return tentativa?.tipo === "TE" && tentativa.status === "VALIDO";
      });
      const cria = criasTe.length === 1 ? criasTe[0] : null;
      const retrato = filiacaoCriaPartoSchema.safeParse(cria?.filiacaoSnapshot);
      const receptora =
        cria && retrato.success && retrato.data.receptoraId === cria.PartoAnimal.animal.id
          ? identificar(cria.PartoAnimal.animal)
          : null;
      const doadora =
        receptora &&
        retrato.success &&
        ((retrato.data.maeId && retrato.data.maeId === a.maeId) ||
          (retrato.data.maeExternaId && retrato.data.maeExternaId === a.maeExternaId))
          ? mae
          : null;
      gravar(a.id, {
        mother: mae,
        father: pai,
        donor: doadora,
        recipient: receptora,
      });
    }
  }
}

const dia = (data?: Date | null) => data?.toISOString().slice(0, 10) ?? null;
const fimDiaFazenda = (data: Date) => new Date(data.getTime() + 27 * 3_600_000);
function rotulo(valor: string) {
  const texto = valor.replaceAll("_", " ").toLocaleLowerCase("pt-BR");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
function identificar(p: { nome: string | null; brinco?: string; codigo?: string | null } | null) {
  return p ? [p.brinco ?? p.codigo, p.nome].filter(Boolean).join(" · ") || null : null;
}
function agrupar<T extends { animalId: string }>(linhas: T[]): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const linha of linhas) {
    const grupo = grupos.get(linha.animalId);
    if (grupo) grupo.push(linha);
    else grupos.set(linha.animalId, [linha]);
  }
  return grupos;
}
function carencia(aplicacoes: Parameters<typeof calcularPrazoCarencia>[0], destino: "LEITE" | "CARNE", data: Date) {
  const prazo = calcularPrazoCarencia(aplicacoes, destino);
  if (prazo.estado === "NAO_APLICAVEL") return "Não aplicável";
  if (prazo.estado === "NAO_INFORMADO") return "Prazo desconhecido";
  if (prazo.estado === "NENHUMA") return null;
  return prazo.ate > data && !prazo.prazoZero ? "Em carência" : "Prazo encerrado";
}
