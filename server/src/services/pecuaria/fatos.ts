import { comEvidenciaAdministracao } from "./sanidade/evidencia.js";
import { Prisma } from "@prisma/client";
import { consultarOrigensGeraisTx } from "./leite/origens-gerais.js";
import { resolverFinalidadeLeite } from "./leite/finalidade.calc.js";
import { RebanhoError, hojeFazendaDate } from "./rebanho/regras.js";
import { conferirControlesHistoricosLeiteTx } from "./leite/controle-historico-contexto.js";
import { validarContextoHistoricoAnimalTx } from "./importacao/pesagens.js";

/** Mesmo uma inclusão depois excluída conserva a origem da folha guardada. */
export async function conferirLocalizacoesComProducaoTx(tx: Prisma.TransactionClient, localizacaoIds: string[]) {
  if (await tx.participanteProducaoLeite.count({ where: { localizacaoId: { in: localizacaoIds } } }))
    throw new RebanhoError("CONFLITO", "A localização tem histórico de ordenha; não pode ser apagada ao desfazer a movimentação. Preserve a origem e registre uma nova movimentação");
}

export async function conferirAnimalNoFato(
  tx: Prisma.TransactionClient,
  animalId: string,
  propriedadeId: number,
  data: Date,
  campo = "data",
) {
  return (await conferirLocalizacaoAnimalNoFato(tx, animalId, data, propriedadeId, campo)).animal;
}

export function ondeLocalizacaoNoFato(
  data: Date, baixaNoDia?: Prisma.LocalizacaoAnimalWhereInput,
): Prisma.LocalizacaoAnimalWhereInput {
  return {
    desde: { lte: data },
    OR: [{ ate: null }, { ate: { gt: data } }, ...(baixaNoDia ? [baixaNoDia] : [])],
  };
}

export async function conferirLocalizacaoAnimalNoFato(
  tx: Prisma.TransactionClient,
  animalId: string,
  data: Date,
  propriedadeId?: number,
  campo = "data",
) {
  const animal = await tx.animal.findUnique({ where: { id: animalId } });
  if (!animal)
    throw new RebanhoError("NAO_ENCONTRADO", "Animal não encontrado");
  if (!Number.isFinite(data.getTime()) || data > hojeFazendaDate())
    throw new RebanhoError(
      "VALIDACAO",
      "Informe uma data válida até hoje",
      campo,
    );
  if (data < animal.dataNascimento || data < animal.dataEntrada)
    throw new RebanhoError(
      "VALIDACAO",
      "O fato não pode anteceder o nascimento ou a entrada",
      campo,
    );
  const baixa = await tx.baixaAnimal.findFirst({
    where: { animalId, estornadaEm: null },
  });
  if (baixa && data > baixa.data)
    throw new RebanhoError(
      "VALIDACAO",
      "O fato não pode ocorrer após a baixa do animal",
      campo,
    );
  const onde: Prisma.LocalizacaoAnimalWhereInput = {
    ...ondeLocalizacaoNoFato(data,
      baixa && data.getTime() === baixa.data.getTime() && baixa.localizacaoFechadaId
        ? { id: baixa.localizacaoFechadaId } : undefined),
    animalId,
    ...(propriedadeId === undefined ? {} : { propriedadeId }),
  };
  const locais = propriedadeId === undefined
    ? await tx.localizacaoAnimal.findMany({ where: onde, take: 2 })
    : null;
  if (locais && locais.length > 1)
    throw new RebanhoError("VALIDACAO", "Há mais de uma localização registrada para o animal na data informada", campo);
  const local = locais ? locais[0] : await tx.localizacaoAnimal.findFirst({ where: onde });
  if (!local)
    throw new RebanhoError(
      "VALIDACAO",
      propriedadeId === undefined ? "A localização do animal não está registrada na data informada" : "O animal não estava neste sítio na data informada",
      campo,
    );
  return { animal, local };
}

export async function conferirFatosNaBaixa(
  tx: Prisma.TransactionClient,
  animalId: string,
  data: Date,
) {
  const fatos = await Promise.all([
    tx.tentativaReprodutiva.count({
      where: {
        status: "VALIDO", data: { gt: data },
        OR: [{ animalId }, { tipo: "COBERTURA", touroId: animalId }],
      },
    }),
    tx.avaliacaoReprodutiva.count({
      where: { animalId, status: "VALIDO", data: { gt: data } },
    }),
    tx.partoAnimal.count({
      where: { animalId, status: "VALIDO", data: { gt: data } },
    }),
    tx.situacaoInicialReprodutiva.count({
      where: { animalId, status: "VALIDO", data: { gt: data } },
    }),
    tx.restricaoReprodutiva.count({
      where: { animalId, status: "VALIDO", data: { gt: data } },
    }),
    tx.gestacaoAnimal.count({
      where: {
        animalId,
        status: "VALIDO",
        OR: [{ confirmadaEm: { gt: data } }, { encerradaEm: { gt: data } }],
      },
    }),
    tx.lactacaoAnimal.count({
      where: {
        animalId,
        OR: [{ inicio: { gt: data } }, { encerradaEm: { gt: data } }],
      },
    }),
    tx.aplicacaoProduto.count({
      where: { animalId, ...comEvidenciaAdministracao, data: { gt: data } },
    }),
    tx.exameAnimal.count({
      where: { animalId, status: "VALIDO", data: { gt: data } },
    }),
    tx.manejoAnimal.count({
      where: { animalId, status: "VALIDO", data: { gt: data } },
    }),
    tx.ocorrenciaSanitaria.count({
      where: {
        animalId,
        status: "VALIDO",
        OR: [{ inicio: { gt: data } }, { fim: { gt: data } }],
      },
    }),
    tx.fornecimentoColostro.count({
      where: { cria: { animalId }, status: "VALIDO", data: { gt: data } },
    }),
    tx.participanteProducaoLeite.count({ where: { animalId, excluidoEm: null,
      medicoes: { some: { estado: { in: ["MEDIDO", "NAO_ORDENHADO"] } } },
      dia: { dataOperacional: { gt: data } },
    } }),
    tx.medicaoGeralLeite.count({ where: { animaisOrigem: { array_contains: [animalId] }, sessao: { dia: { dataOperacional: { gt: data } } } } }),
    tx.parcelaDestinoLeite.count({ where: { animalId, ativo: true, destino: { status: "CONFIRMADO", data: { gt: data } } } }),
    tx.controleHistoricoLeite.count({ where: { animalId, fim: { gt: data } } }),
    tx.afericaoReferenciaLeite.count({ where: { animalId, anuladaEm: null, dataOperacional: { gt: data } } }),
  ]);
  if (fatos.some(Boolean))
    throw new RebanhoError(
      "CONFLITO",
      "A baixa antecede fatos sanitários, reprodutivos ou de manejo; revise-os antes",
      "data",
    );
}

/** Confere o histórico proposto antes do commit; lançamentos com sítio desconhecido continuam legíveis. */
export async function conferirHistoricoDosFatos(
  tx: Prisma.TransactionClient,
  animalIds: string[],
) {
  const where = { animalId: { in: animalIds }, status: "VALIDO" as const };
  const [animais, locais, baixas, aplicacoes, exames, manejos, ocorrencias, colostros, pesosParto, pesosSecagem] =
    await Promise.all([
      tx.animal.findMany({
        where: { id: { in: animalIds } },
        select: {
          id: true,
          sexo: true,
          origem: true,
          dataNascimento: true,
          dataEntrada: true,
        },
      }),
      tx.localizacaoAnimal.findMany({ where: { animalId: { in: animalIds } } }),
      tx.baixaAnimal.findMany({
        where: { animalId: { in: animalIds }, estornadaEm: null },
        select: { animalId: true, data: true, localizacaoFechadaId: true },
      }),
      tx.aplicacaoProduto.findMany({
        where: { animalId: where.animalId, ...comEvidenciaAdministracao },
        select: {
          animalId: true,
          propriedadeId: true,
          data: true,
          origem: true,
        },
      }),
      tx.exameAnimal.findMany({
        where,
        select: {
          animalId: true,
          propriedadeId: true,
          data: true,
          origem: true,
        },
      }),
      tx.manejoAnimal.findMany({
        where,
        select: {
          animalId: true,
          propriedadeId: true,
          data: true,
          origem: true,
          tipo: true,
        },
      }),
      tx.ocorrenciaSanitaria.findMany({
        where,
        select: {
          animalId: true,
          propriedadeId: true,
          inicio: true,
          origem: true,
        },
      }),
      tx.fornecimentoColostro.findMany({
        where: { cria: { animalId: { in: animalIds } }, status: "VALIDO" },
        select: { data: true, propriedadeId: true, cria: { select: { animalId: true } } },
      }),
      tx.vinculoPesagemParto.findMany({
        where: { revogadoEm: null, pesagem: { animalId: { in: animalIds } } },
        select: { pesagem: { select: { animalId: true, data: true } }, parto: { select: { propriedadeId: true } } },
      }),
      tx.vinculoPesagemSecagem.findMany({
        where: { revogadoEm: null, pesagem: { animalId: { in: animalIds } } },
        select: { propriedadeId: true, pesagem: { select: { animalId: true, data: true } } },
      }),
    ]);
  const [
    tentativas,
    coberturas,
    avaliacoes,
    partos,
    iniciais,
    restricoes,
    gestacoes,
    lactacoes,
  ] = await Promise.all([
    tx.tentativaReprodutiva.findMany({ where }),
    // Só na monta natural o reprodutor deve estar presente no sítio na data do fato.
    tx.tentativaReprodutiva.findMany({
      where: { touroId: { in: animalIds }, tipo: "COBERTURA", status: "VALIDO" },
      select: { touroId: true, data: true, propriedadeId: true, origem: true },
    }),
    tx.avaliacaoReprodutiva.findMany({ where }),
    tx.partoAnimal.findMany({ where }),
    tx.situacaoInicialReprodutiva.findMany({ where }),
    tx.restricaoReprodutiva.findMany({ where }),
    tx.gestacaoAnimal.findMany({ where }),
    tx.lactacaoAnimal.findMany({ where: { animalId: { in: animalIds } } }),
  ]);
  const producoes = await tx.participanteProducaoLeite.findMany({ where: {
    animalId: { in: animalIds }, excluidoEm: null,
    medicoes: { some: { estado: { in: ["MEDIDO", "NAO_ORDENHADO"] } } },
  }, select: { animalId: true, dia: { select: { propriedadeId: true, dataOperacional: true } } } });
  const afericoesFicha = await tx.afericaoReferenciaLeite.findMany({ where: { animalId: { in: animalIds }, anuladaEm: null },
    select: { animalId: true, propriedadeId: true, dataOperacional: true } });
  const origensGerais = await consultarOrigensGeraisTx(tx, animalIds);
  const destinosLeite = await tx.parcelaDestinoLeite.findMany({ where: { animalId: { in: animalIds }, ativo: true, destino: { status: "CONFIRMADO" } },
    select: { animalId: true, destino: { select: { propriedadeId: true, data: true } } } });
  const porId = new Map(animais.map((a) => [a.id, a]));
  const reprodutivos = [
    ...tentativas,
    ...avaliacoes,
    ...partos,
    ...iniciais,
    ...restricoes,
    ...gestacoes.map((g) => ({ ...g, data: g.confirmadaEm })),
    ...lactacoes.map(l => {
      if (l.origem !== "COMPRA_EM_LACTACAO") return { ...l, data: l.inicio };
      const matriz = porId.get(l.animalId)!;
      if (matriz.origem !== "COMPRADO" || l.inicio < matriz.dataNascimento ||
          (!l.partoId && l.inicio > matriz.dataEntrada) || (l.encerradaEm && l.encerradaEm <= matriz.dataEntrada))
        throw new RebanhoError("CONFLITO", "Confira o início da lactação documentada antes da compra");
      return { ...l, data: l.inicio < matriz.dataEntrada ? matriz.dataEntrada : l.inicio };
    }),
    ...lactacoes.flatMap(l => l.encerradaEm && l.encerramentoPropriedadeId != null
      ? [{ ...l, data: l.encerradaEm, propriedadeId: l.encerramentoPropriedadeId }] : []),
  ];
  const crias = await tx.criaParto.findMany({
    where: { animalId: { in: animalIds }, viva: true, statusParto: "VALIDO" },
  });
  const partosCrias = await tx.partoAnimal.findMany({
    where: { id: { in: crias.map((c) => c.partoId) } },
  });
  for (const cria of crias) {
    const animal = porId.get(cria.animalId!)!,
      parto = partosCrias.find((p) => p.id === cria.partoId)!;
    if (
      (!cria.fichaPreexistente && animal.origem !== "NASCIDO") ||
      animal.sexo !== cria.sexo ||
      animal.dataNascimento.getTime() !== parto.data.getTime()
    )
      throw new RebanhoError(
        "CONFLITO",
        "Sexo e nascimento da cria devem concordar com o parto vinculado; corrija o fato antes",
        "dataNascimento",
      );
  }
  if ([...reprodutivos, ...producoes, ...origensGerais, ...afericoesFicha].some((r) => porId.get(r.animalId)?.sexo !== "F"))
    throw new RebanhoError(
      "CONFLITO",
      "Animal com histórico reprodutivo válido não pode mudar para macho",
      "sexo",
    );
  if (
    manejos.some(
      (m) => m.tipo === "CASTRACAO" && porId.get(m.animalId)?.sexo !== "M",
    )
  )
    throw new RebanhoError(
      "CONFLITO",
      "Animal com castração válida não pode mudar para fêmea",
      "sexo",
    );
  for (const origem of origensGerais) {
    if (origem.evidencias.some(e => !locais.some(l => l.id === e.localizacaoId && l.animalId === origem.animalId &&
        l.propriedadeId === origem.propriedadeId && l.desde <= origem.data && (!l.ate || l.ate > origem.data ||
          baixas.some(b => b.animalId === origem.animalId && b.localizacaoFechadaId === l.id && b.data.getTime() === origem.data.getTime())))))
      throw new RebanhoError("CONFLITO", "A alteração retira a localização comprovada de uma origem geral; regularize a entrada antes");
  }
  if (coberturas.some(c => c.touroId && porId.get(c.touroId)?.sexo !== "M"))
    throw new RebanhoError("CONFLITO", "O reprodutor de uma cobertura válida não pode mudar para fêmea", "sexo");
  const fatos = [
    ...coberturas.map(c => ({ ...c, animalId: c.touroId! })),
    ...origensGerais.map(p => ({ ...p, origem: "MANUAL" })),
    ...destinosLeite.map(p => ({ animalId: p.animalId, propriedadeId: p.destino.propriedadeId, data: p.destino.data, origem: "MANUAL" })),
    ...afericoesFicha.map(p => ({ ...p, data: p.dataOperacional, origem: "MANUAL" })),
    ...producoes.map(p => ({ animalId: p.animalId, propriedadeId: p.dia.propriedadeId, data: p.dia.dataOperacional, origem: "MANUAL" })),
    ...reprodutivos,
    ...aplicacoes,
    ...exames,
    ...manejos,
    ...ocorrencias.map((o) => ({ ...o, data: o.inicio })),
    // São fatos de manejo também para crias machos; não integram a guarda de sexo reprodutivo.
    ...colostros.map(c => ({ animalId: c.cria.animalId!, data: c.data, propriedadeId: c.propriedadeId, origem: "MANUAL" })),
    ...pesosParto.map(v => ({ ...v.pesagem, propriedadeId: v.parto.propriedadeId, origem: "MANUAL" })),
    ...pesosSecagem.map(v => ({ ...v.pesagem, propriedadeId: v.propriedadeId, origem: "MANUAL" })),
  ];
  for (const fato of fatos) {
    const animal = porId.get(fato.animalId)!;
    if (
      fato.data < animal.dataNascimento ||
      (fato.origem !== "IDEAGRI" && fato.data < animal.dataEntrada)
    ) {
      throw new RebanhoError(
        "CONFLITO",
        "A alteração deixa fatos sanitários ou de manejo anteriores ao nascimento/entrada; revise-os antes",
      );
    }
    const baixa = baixas.find((b) => b.animalId === fato.animalId);
    if (
      fato.propriedadeId != null &&
      !locais.some(
        (l) =>
          l.animalId === fato.animalId &&
          l.propriedadeId === fato.propriedadeId &&
          l.desde <= fato.data &&
          (!l.ate ||
            l.ate > fato.data ||
            (baixa?.localizacaoFechadaId === l.id &&
              baixa.data.getTime() === fato.data.getTime())),
      )
    ) {
      throw new RebanhoError(
        "CONFLITO",
        "A alteração muda o sítio de fatos sanitários ou de manejo; revise-os antes",
      );
    }
  }
  // O cadastro e as movimentações já aplicaram as localizações propostas sob a trava do
  // animal. Pesos estruturados conservam o contexto factual; legado desconhecido não o recebe.
  const pesos = await tx.pesagem.findMany({
    where: { animalId: { in: animalIds }, contextoHistorico: { in: ["INTERNO", "EXTERNO"] } },
    select: { id: true, animalId: true, data: true, contextoHistorico: true, propriedadeId: true },
  });
  for (const peso of pesos) {
    const contexto = peso.contextoHistorico;
    if (contexto !== "INTERNO" && contexto !== "EXTERNO") continue;
    try {
      await validarContextoHistoricoAnimalTx(tx, {
        animalId: peso.animalId, data: peso.data.toISOString().slice(0, 10),
        contexto, propriedadeId: peso.propriedadeId,
        evidencia: "Contexto factual da pesagem preservado",
      });
    } catch (erro) {
      if (!(erro instanceof RebanhoError)) throw erro;
      throw new RebanhoError("CONFLITO", `A alteração invalida a pesagem ${peso.id} (${peso.data.toISOString().slice(0, 10)}): ${erro.message}. Reconcilie o fato antes`, erro.campo);
    }
  }
  await conferirControlesHistoricosLeiteTx(tx, animalIds);
}

/** Cadastro indevido não serve para ocultar reprodução, gestações ou crias verdadeiras. */
export async function conferirCadastroIndevidoSemFatosTx(
  tx: Prisma.TransactionClient,
  animalId: string,
) {
  const fatos = await Promise.all([
    tx.tentativaReprodutiva.count({ where: { OR: [{ animalId }, { tipo: "COBERTURA", touroId: animalId }] } }),
    tx.avaliacaoReprodutiva.count({ where: { animalId } }),
    tx.partoAnimal.count({ where: { animalId } }),
    tx.criaParto.count({ where: { animalId } }),
    tx.partoDeclarado.count({ where: { animalId } }),
    tx.criaPartoDeclarado.count({ where: { animalId } }),
    tx.gestacaoAnimal.count({ where: { animalId } }),
    tx.lactacaoAnimal.count({ where: { animalId } }),
    tx.situacaoInicialReprodutiva.count({ where: { animalId } }),
    tx.restricaoReprodutiva.count({ where: { animalId } }),
    tx.participanteIatf.count({ where: { animalId } }),
    tx.participanteVisita.count({ where: { animalId } }),
    tx.participacaoExposicao.count({ where: { animalId } }),
    tx.periodoReprodutivoAnimal.count({ where: { animalId, destinoOrigemId: null, origem: "IDEAGRI" } }),
    tx.participanteProducaoLeite.count({ where: { animalId } }),
    tx.medicaoGeralLeite.count({ where: { animaisOrigem: { array_contains: [animalId] } } }),
    tx.parcelaDestinoLeite.count({ where: { animalId } }),
    tx.controleHistoricoLeite.count({ where: { animalId } }),
    tx.afericaoReferenciaLeite.count({ where: { animalId } }),
  ]);
  if (fatos.some(Boolean))
    throw new RebanhoError(
      "CONFLITO",
      "Animal possui histórico reprodutivo ou nascimento vinculado; cadastro indevido não pode ocultar esses fatos",
    );
}

/** Chamador mantém a trava do animal; nunca reclassifica nem remove uma medição. */
export async function conferirFinalidadesComProducaoTx(tx: Prisma.TransactionClient, animalId: string, desde?: Date, ate?: Date) {
  const participantes = await tx.participanteProducaoLeite.findMany({ where: { animalId, excluidoEm: null, ...(desde || ate ? { dia: { dataOperacional: { ...(desde ? { gte: desde } : {}), ...(ate ? { lt: ate } : {}) } } } : {}) }, include: { dia: { select: { dataOperacional: true } } } });
  const origensGerais = await consultarOrigensGeraisTx(tx, [animalId], desde, ate);
  const afericoesFicha = await tx.afericaoReferenciaLeite.findMany({ where: { animalId, anuladaEm: null,
    dataOperacional: { gte: desde, lt: ate } }, select: { dataOperacional: true } });
  if (!participantes.length && !origensGerais.length && !afericoesFicha.length) return;
  const finalidades = await tx.finalidadeAnimal.findMany({ where: { animalId } });
  const baixas = await tx.baixaAnimal.findMany({ where: { animalId, estornadaEm: null } });
  if (afericoesFicha.some(a => !resolverFinalidadeLeite(finalidades, a.dataOperacional, baixas).elegivel))
    throw new RebanhoError("CONFLITO", "A alteração da finalidade atinge uma aferição da ficha. Revise a aferição antes de continuar.", "finalidade");
  for (const p of participantes) {
    const f = resolverFinalidadeLeite(finalidades, p.dia.dataOperacional, baixas);
    if (!f.elegivel || p.finalidadeId && p.finalidadeId !== f.finalidade.id)
      throw new RebanhoError("CONFLITO", "A alteração da finalidade atinge uma ordenha guardada. Concilie explicitamente a folha e regularize suas confirmações antes de alterar o cadastro", "finalidade");
  }
  for (const origem of origensGerais) {
    const f = resolverFinalidadeLeite(finalidades, origem.data, baixas);
    if (!f.elegivel || origem.evidencias.some(e => e.finalidadeId !== f.finalidade.id))
      throw new RebanhoError("CONFLITO", "A alteração da finalidade atinge uma aferição geral guardada. Regularize suas confirmações e corrija explicitamente os animais de origem antes de alterar o cadastro", "finalidade");
  }
}
