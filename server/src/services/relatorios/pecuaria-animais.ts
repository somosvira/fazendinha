import { prisma } from "../../db.js";
import { consultarBusca } from "../pecuaria/rebanho/busca.js";
import { diasEntre, gmdEntre, pesoCompativelIndicador, resumoPeso } from "../pecuaria/rebanho/peso.calc.js";
import { agrupados, camposDaBusca, dia } from "./pecuaria-campos.js";
import type { Contexto, Linha, Resultado } from "./tipos.js";

const camposPeso = new Set(["peso", "dataPeso", "diasPesagem", "gmd", "gmd30", "gmdDesdeEntrada", "pesagens30"]);

export async function animais(q: Contexto, campos: string[]): Promise<Resultado> {
  // A busca limita os animais ao sítio no corte. Os ganhos acompanham o animal
  // entre sítios, conforme resumoPeso e a busca de rebanho.
  const historico = campos.some((c) => ["gmd30", "gmdDesdeEntrada", "pesagens30"].includes(c));
  const projetados = camposDaBusca.filter((c) => campos.includes(c.campo.id));
  const servico = campos.some((c) => ["ultimaIa", "servicoFertil", "diasServico", "estadoServico"].includes(c));
  const colunas = new Set<string>(projetados.map((c) => c.chave));
  if (servico) {
    colunas.add("delivery");
    colunas.add("rep");
  }
  const ativos = await consultarBusca(
    {
      versao: 1,
      somenteAtivos: true,
      data: q.fim,
      ordenar: "id",
      direcao: "asc",
      page: 1,
      pageSize: q.limite + 1,
      animalIds: q.animalId ? [q.animalId] : undefined,
      colunas: [...colunas],
      filtros: q.loteId ? { lot: ["\u001f" + q.loteId] } : {},
    },
    q.propriedadeId,
  );
  if (ativos.total > q.limite) return { total: ativos.total, linhas: [] };
  const ids = ativos.itens.map((a) => a.id);
  const corte = new Date(q.fim);
  const completo =
    historico ||
    campos.some((c) =>
      [
        "sisbov",
        "codigoProvisorio",
        "partosAntesEntrada",
        "observacao",
        "registradoEm",
        "lancador",
        "mae",
        "pai",
        "maeId",
        "paiId",
      ].includes(c),
    );
  const [cadastros, tentativas] = await Promise.all([
    completo
      ? prisma.animal.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            sisbov: true,
            codigoProvisorio: true,
            partosAntesDaEntrada: true,
            observacao: true,
            criadoEm: true,
            criadoPorId: true,
            mae: { select: { id: true, brinco: true } },
            pai: { select: { id: true, brinco: true } },
            maeExterna: { select: { id: true, nome: true } },
            paiExterno: { select: { id: true, nome: true } },
            pesagens: historico
              ? {
                  where: { data: { lte: corte } },
                  select: { data: true, pesoKg: true, precisao: true, contextoHistorico: true },
                }
              : false,
          },
        })
      : [],
    servico
      ? prisma.tentativaReprodutiva.findMany({
          where: { animalId: { in: ids }, propriedadeId: q.propriedadeId, status: "VALIDO", data: { lte: corte } },
          select: {
            animalId: true,
            tipo: true,
            data: true,
            idadeEmbriaoDias: true,
            GestacaoAnimal: {
              select: {
                status: true,
                animalId: true,
                confirmadaEm: true,
                encerradaEm: true,
                propriedadeId: true,
              },
            },
          },
          orderBy: [{ data: "desc" }, { id: "asc" }],
        })
      : [],
  ]);
  const cadastro = new Map(cadastros.map((a) => [a.id, a]));
  const porAnimal = agrupados(tentativas, (t) => t.animalId);
  const linhas = ativos.itens.map((a) => {
    const c = cadastro.get(a.id);
    const p =
      historico && c
        ? resumoPeso(
            c.pesagens.map((p) => ({ ...p, pesoKg: p.pesoKg.toNumber() })),
            { hoje: corte, periodoDias: 30 },
          )
        : null;
    const linha: Linha = {
      id: a.id,
      animalId: a.id,
      animal: a.brinco,
      nome: a.nome,
      sexo: a.sexo,
      nascimento: a.dataNascimento,
      nascimentoEstimado: a.nascimentoEstimado,
      entrada: a.dataEntrada,
      origem: a.origem,
      finalidade: a.aptidao,
      situacao: a.situacao,
      papel: a.papelReprodutivo,
      estadoPapel: a.papelReprodutivoEstado ?? null,
      categoria: a.categoria?.nome ?? null,
      categoriaOrigem: a.categoriaOrigem,
      idadeMeses: a.idadeMeses,
      sitio: a.propriedade?.nome ?? null,
      lote: a.lote?.nome ?? null,
      noLocalDesde: a.noLocalDesde,
      composicao: a.composicaoRotulo,
      brincoEletronico: a.valores.rfid as string | null,
      identificacaoProvisoria: a.identificacaoProvisoria,
      peso: a.ultimoPeso?.kg ?? null,
      dataPeso: a.ultimoPeso?.data ?? null,
      gmd: a.gmdRecente,
      gmd30: p?.gmdPeriodo.valor ?? null,
      gmdDesdeEntrada: p?.gmdDesdeEntrada ?? null,
      pesagens30: p?.gmdPeriodo.pesagens ?? null,
      sisbov: c?.sisbov ?? null,
      codigoProvisorio: c?.codigoProvisorio ?? null,
      partosAntesEntrada: c?.partosAntesDaEntrada ?? null,
      mae: c?.mae?.brinco ?? c?.maeExterna?.nome ?? null,
      pai: c?.pai?.brinco ?? c?.paiExterno?.nome ?? null,
      maeId: c?.mae?.id ?? c?.maeExterna?.id ?? null,
      paiId: c?.pai?.id ?? c?.paiExterno?.id ?? null,
      observacao: c?.observacao ?? null,
      registradoEm: c?.criadoEm.toISOString() ?? null,
      lancador: c?.criadoPorId ?? null,
    };
    for (const { chave, campo } of projetados) {
      const v = a.valores[chave];
      linha[campo.id] = Array.isArray(v) ? v.join(", ") : (v ?? null);
    }
    if (servico && a.sexo === "F") {
      const parto = typeof a.valores.delivery === "string" ? a.valores.delivery : null;
      const ciclo = (porAnimal.get(a.id) ?? []).filter((t) => !parto || dia(t.data) > parto);
      const ia = ciclo.find((t) => t.tipo === "IA");
      linha.ultimaIa = ia ? dia(ia.data) : null;
      const gestantes = ciclo.filter((t) => {
        const g = t.GestacaoAnimal;
        return (
          g &&
          g.animalId === a.id &&
          g.propriedadeId === q.propriedadeId &&
          g.status === "VALIDO" &&
          t.data <= g.confirmadaEm &&
          g.confirmadaEm <= corte &&
          (!g.encerradaEm || g.encerradaEm > corte)
        );
      });
      const t = gestantes.length === 1 && a.valores.rep === "Gestante" ? gestantes[0] : null;
      const idade = t?.tipo === "TE" ? t.idadeEmbriaoDias : 0;
      const fertil = t && idade != null ? dia(new Date(t.data.valueOf() - idade * 86400000)) : null;
      linha.servicoFertil = fertil && (!parto || fertil > parto) ? fertil : null;
      linha.diasServico = linha.servicoFertil && parto ? diasEntre(parto, linha.servicoFertil) : null;
      linha.estadoServico = !parto
        ? "Sem parto registrado"
        : linha.diasServico != null
          ? "Confirmado"
          : t && idade == null
            ? "Idade do embrião ausente"
            : a.valores.rep === "Gestante"
              ? "Sem serviço comprovado no ciclo"
              : "Sem concepção confirmada";
    }
    return linha;
  });
  return {
    linhas,
    total: ativos.total,
    avisos: [
      "Posição dos animais ativos no fim do período, com cadastro e identificação atuais.",
      ...(campos.some((c) => camposPeso.has(c))
        ? [
            "O último peso e os ganhos acompanham o histórico do animal até o fim do período, inclusive pesagens em sítios anteriores. O GMD de 30 dias considera apenas essa janela.",
          ]
        : []),
    ],
  };
}

export function calcularGanhos(linhas: Linha[]) {
  for (const serie of agrupados(linhas, (l) => String(l.animalId)).values()) {
    let anterior: { data: string; pesoKg: number } | undefined;
    for (const [data, mesmoDia] of [...agrupados(serie, (l) => String(l.data))].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const elegiveis = mesmoDia.filter((l) =>
        pesoCompativelIndicador({ precisao: String(l.precisao), contextoHistorico: String(l.contextoHistorico) }),
      );
      if (elegiveis.length !== 1) continue;
      const linha = elegiveis[0];
      const atual = { data, pesoKg: Number(linha.peso) };
      if (anterior) {
        linha.dataAnterior = anterior.data;
        linha.pesoAnterior = anterior.pesoKg;
        linha.gmd = gmdEntre(anterior, atual);
      }
      anterior = atual;
    }
  }
}

export async function enriquecerBaixas(q: Contexto, linhas: Linha[]) {
  const pesos = await prisma.pesagem.findMany({
    where: {
      animalId: { in: linhas.map((l) => String(l.animalId)) },
      data: { gte: new Date(q.inicio), lte: new Date(q.fim) },
      OR: [{ propriedadeId: q.propriedadeId }, { propriedadeId: null }],
      contextoHistorico: { not: "EXTERNO" },
      precisao: { notIn: ["ESTIMADO", "INFORMADO"] },
    },
    select: { animalId: true, data: true, pesoKg: true },
  });
  const porDia = agrupados(pesos, (p) => p.animalId + dia(p.data));
  for (const l of linhas) {
    const candidatos = l.situacao === "VIGENTE" ? porDia.get(String(l.animalId) + l.data) : undefined;
    l.peso = candidatos?.length === 1 ? candidatos[0].pesoKg.toNumber() : null;
  }
}
