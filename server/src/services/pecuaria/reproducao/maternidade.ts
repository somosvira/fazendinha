import { declaracaoSemPartoValido } from "../rebanho/partos.calc.js";
export { declaracaoSemPartoValido };
import { completarGenitoresDoVinculoTx } from "../rebanho/animais.js";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../../db.js";
import { transacaoPecuaria } from "../transacao.js";
import {
  auditar,
  hojeFazendaDate,
  RebanhoError,
  travarAnimais,
} from "../rebanho/regras.js";
import type { PartoDeclaradoInput } from "./maternidade.schemas.js";
import { z } from "zod";
import { papelReprodutivoNaDataTx } from "../rebanho/papeis.js";
import { filiacaoCriaPartoSchema } from "./partos.schemas.js";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const invalido = (mensagem: string): never => {
  throw new RebanhoError("VALIDACAO", mensagem, "partosDeclarados");
};
const selecaoCria = {
  id: true,
  brinco: true,
  nome: true,
  sexo: true,
  dataNascimento: true,
  nascimentoEstimado: true,
} as const;

/** A compra pode cadastrar várias crias. Trave mães e receptoras de todos os itens antes dos lotes e brincos. */
export async function travarVinculosDoCadastroTx(tx: Prisma.TransactionClient, propriedadeId: number, cadastros: ReadonlyArray<{
  partosDeclarados?: PartoDeclaradoInput[]; declaracaoOrigemId?: string; partoOrigemId?: string; maeId?: string | null;
}>) {
  const partosIds = cadastros.flatMap(c => c.partoOrigemId ? [c.partoOrigemId] : []);
  const partos = partosIds.length ? await tx.partoAnimal.findMany({
    where: { id: { in: partosIds }, propriedadeId }, select: { animalId: true },
  }) : [];
  const referencias = cadastros.flatMap(c => [
    ...(c.partosDeclarados ?? []).flatMap(p => p.crias.map(cria => cria.animalId)),
    ...((c.declaracaoOrigemId || c.partoOrigemId) && c.maeId ? [c.maeId] : []),
  ]);
  await travarAnimais(tx, [...referencias, ...partos.map(p => p.animalId)]);
}

export async function contarSaldoIdentificadoTx(tx: Prisma.TransactionClient, animalId: string, excetoRelato?: string) {
  const [relatos, clinicos] = await Promise.all([
    tx.partoDeclarado.count({ where: {
      animalId, saldoAnterior: "INCLUIDO", ...declaracaoSemPartoValido,
      ...(excetoRelato && { id: { not: excetoRelato } }),
    } }),
    tx.partoAnimal.count({ where: { animalId, incluidoSaldoAnterior: true, status: "VALIDO" } }),
  ]);
  return relatos + clinicos;
}

export async function conferirLocalMaternidade(
  tx: Prisma.TransactionClient,
  id: string,
  propriedadeId: number,
) {
  const local = await tx.localizacaoAnimal.findFirst({
    where: { animalId: id },
    orderBy: [{ ate: { sort: "desc", nulls: "first" } }, { desde: "desc" }],
  });
  if (local?.propriedadeId !== propriedadeId)
    invalido("Animal não encontrado no sítio selecionado.");
}

export async function gravarPartoDeclaradoTx(
  tx: Prisma.TransactionClient,
  animalId: string,
  propriedadeId: number,
  input: PartoDeclaradoInput,
  usuarioId: number | null,
  revisao?: { versao: number; motivo: string; acao?: "VINCULO_CRIA" },
) {
  const ids = input.crias.map((c) => c.animalId);
  if (ids.includes(animalId) || new Set(ids).size !== ids.length)
    invalido("Cada cria deve ser diferente da matriz e das demais crias.");
  await travarAnimais(tx, [animalId, ...ids]);
  await conferirLocalMaternidade(tx, animalId, propriedadeId);
  const matriz = await tx.animal.findUniqueOrThrow({ where: { id: animalId } });
  if (matriz.sexo !== "F") invalido("O registro exige uma matriz.");
  const existente = await tx.partoDeclarado.findUnique({
    where: { id: input.id },
    include: { crias: true, parto: { select: { status: true } } },
  });
  if (
    revisao &&
    (!existente ||
      existente.animalId !== animalId ||
      existente.propriedadeId !== propriedadeId ||
      existente.versao !== revisao.versao ||
      existente.parto?.status === "VALIDO")
  )
    throw new RebanhoError(
      "CONFLITO",
      "O relato mudou ou já foi conciliado. Atualize o histórico.",
      "partosDeclarados",
    );
  if (existente && !revisao) {
    if (
      existente.animalId === animalId &&
      existente.propriedadeId === propriedadeId &&
      existente.crias.length === ids.length &&
      input.crias.every((c) =>
        existente.crias.some(
          (v) =>
            v.animalId === c.animalId &&
            v.maeGeneticaDeclarada === !!c.maeGeneticaDeclarada,
        ),
      ) &&
      existente.saldoAnterior === input.saldoAnterior &&
      existente.observacao === (input.observacao || null) &&
      (ids.length > 0
        ? !input.referencia || existente.referencia?.startsWith(input.referencia)
        : existente.referencia === (input.referencia ?? null))
    )
      return existente;
    throw new RebanhoError(
      "CONFLITO",
      "A identificação já foi gravada com outros dados.",
      "partosDeclarados",
    );
  }
  let referencia = input.referencia ?? null;
  let nascimentoEstimado = false;
  const crias = await tx.animal.findMany({ where: { id: { in: ids } } });
  if (crias.length !== ids.length) invalido("Confira as crias do parto.");
  if (new Set(crias.map((c) => iso(c.dataNascimento))).size > 1)
    invalido("As crias precisam ter datas de nascimento compatíveis entre si.");
  for (const cria of crias) {
    await conferirLocalMaternidade(tx, cria.id, propriedadeId);
    const nascimento = iso(cria.dataNascimento);
    if (referencia && !nascimento.startsWith(referencia))
      invalido("As datas de nascimento são incompatíveis com este parto.");
    referencia = nascimento;
    nascimentoEstimado ||= cria.nascimentoEstimado;
    const outroVinculo = await tx.criaPartoDeclarado.findUnique({
      where: { animalId: cria.id },
    });
    if (
      (outroVinculo && outroVinculo.declaracaoId !== existente?.id) ||
      (await tx.criaParto.findFirst({ where: { animalId: cria.id, PartoAnimal: { status: "VALIDO" } } }))
    ) {
      invalido(
        "A cria já tem um parto vinculado. Confira o registro existente.",
      );
    }
    if (
      input.crias.some(
        (c) => c.animalId === cria.id && c.maeGeneticaDeclarada,
      ) &&
      (cria.maeExternaId || (cria.maeId && cria.maeId !== animalId))
    ) {
      invalido(
        "A filiação genética existente diverge da maternidade informada.",
      );
    }
  }
  const nascimento = iso(matriz.dataNascimento);
  const entrada = iso(matriz.dataEntrada);
  if (
    referencia &&
    (referencia > iso(hojeFazendaDate()) ||
      referencia < nascimento.slice(0, referencia.length) ||
      referencia === nascimento)
  )
    invalido(
      "A referência do parto é incompatível com o nascimento da matriz ou está no futuro.",
    );
  if (input.saldoAnterior === "INCLUIDO") {
    if (
      referencia &&
      (referencia >= entrada ||
        referencia > entrada.slice(0, referencia.length))
    )
      invalido(
        "Os partos deste saldo devem ser anteriores à entrada da matriz.",
      );
    if (await contarSaldoIdentificadoTx(tx, animalId, input.id) >= matriz.partosAntesDaEntrada)
      invalido("Todos os partos anteriores já foram identificados.");
  }
  if (
    referencia?.length === 10 &&
    (await tx.partoDeclarado.findFirst({
      where: { animalId, referencia, id: { not: input.id } },
    }))
  )
    invalido(
      "Já há uma declaração nesta data. Confira o histórico antes de incluir outro parto.",
    );
  if (
    referencia?.length === 10 &&
    (await tx.partoAnimal.findFirst({
      where: { animalId, data: new Date(referencia), status: "VALIDO" },
    }))
  )
    invalido(
      "Já existe um parto detalhado nesta data. Confira o vínculo no histórico.",
    );

  if (revisao && referencia !== existente?.referencia &&
      await tx.lactacaoAnimal.findUnique({ where: { partoDeclaradoId: input.id }, select: { id: true } }))
    invalido("A data está vinculada à lactação informada na compra. Confira o vínculo antes de alterar o parto declarado.");
  const dados = {
    referencia,
    fonteData: ids.length ? "NASCIMENTO_CRIAS" : "RELATO",
    nascimentoEstimado,
    saldoAnterior: input.saldoAnterior,
    observacao: input.observacao || null,
  };
  if (revisao)
    await tx.criaPartoDeclarado.deleteMany({
      where: { declaracaoId: input.id },
    });
  const salvo = revisao
    ? await tx.partoDeclarado.update({
        where: { id: input.id },
        data: {
          ...dados,
          versao: { increment: 1 },
          crias: { create: input.crias },
        },
        include: { crias: true },
      })
    : await tx.partoDeclarado.create({
        data: {
          ...dados,
          id: input.id,
          animalId,
          propriedadeId,
          criadoPorId: usuarioId,
          crias: { create: input.crias },
        },
        include: { crias: true },
      });
  for (const cria of crias) {
    if (
      input.crias.some((c) => c.animalId === cria.id && c.maeGeneticaDeclarada)
    ) {
      await completarGenitoresDoVinculoTx(
        tx,
        cria,
        { maeId: animalId },
        propriedadeId,
        usuarioId,
      );
    }
  }
  await auditar(tx, {
    entidade: "PartoDeclarado",
    entidadeId: salvo.id,
    animalId,
    propriedadeId,
    usuarioId,
    acao: revisao ? revisao.acao ?? "CORRECAO" : "REGISTRO",
    antes: existente,
    depois: revisao ? { ...salvo, motivo: revisao.motivo } : salvo,
  });
  return salvo;
}

export const declararParto = (
  id: string,
  sitio: number,
  input: PartoDeclaradoInput,
  autor: number | null,
) =>
  transacaoPecuaria((tx) =>
    gravarPartoDeclaradoTx(tx, id, sitio, input, autor),
  );

export const revisarPartoDeclarado = (
  id: string,
  sitio: number,
  input: PartoDeclaradoInput,
  autor: number | null,
  revisao: { versao: number; motivo: string },
) =>
  transacaoPecuaria((tx) =>
    gravarPartoDeclaradoTx(tx, id, sitio, input, autor, revisao),
  );

export async function listarPartosDeclarados(
  animalId: string,
  propriedadeId: number | null,
) {
  return prisma.partoDeclarado.findMany({
    where: { animalId, ...(propriedadeId != null && { propriedadeId }) },
    orderBy: [
      { referencia: { sort: "desc", nulls: "last" } },
      { criadoEm: "desc" },
    ],
    include: {
      crias: { include: { cria: { select: selecaoCria } } },
      parto: { select: { id: true, status: true } },
      criadoPor: { select: { nome: true } },
    },
  });
}

export async function vincularCriaAoRelatoTx(
  tx: Prisma.TransactionClient,
  animalId: string,
  matrizId: string,
  propriedadeId: number,
  declaracaoId: string,
  usuarioId: number | null,
) {
  await travarAnimais(tx, [animalId, matrizId]);
  await conferirLocalMaternidade(tx, matrizId, propriedadeId);
  const relato = await tx.partoDeclarado.findFirst({
    where: {
      id: declaracaoId,
      animalId: matrizId,
      propriedadeId,
      ...declaracaoSemPartoValido,
    },
    include: { crias: true },
  });
  const cria = await tx.animal.findUniqueOrThrow({ where: { id: animalId } });
  if (
    !relato?.referencia ||
    !iso(cria.dataNascimento).startsWith(relato.referencia) ||
    cria.maeId !== matrizId
  )
    return invalido(
      "O relato selecionado deixou de ser compatível com a mãe e o nascimento informados.",
    );
  if (relato.crias.length)
    return invalido(
      "Este relato já ganhou uma cria. Confira no histórico da matriz.",
    );
  await gravarPartoDeclaradoTx(tx, matrizId, propriedadeId, {
    id: relato.id, referencia: relato.referencia,
    saldoAnterior: relato.saldoAnterior as PartoDeclaradoInput["saldoAnterior"],
    observacao: relato.observacao, crias: [{ animalId, maeGeneticaDeclarada: true }],
  }, usuarioId, { versao: relato.versao, acao: "VINCULO_CRIA", motivo: "Cria identificada no cadastro do animal." });
}

const genitorDoParto = z.object({ id: z.string(), externo: z.boolean() });
const geneticaDoParto = z.object({ mae: genitorDoParto.nullish(), pai: genitorDoParto.nullish() });
const tentativaDoParto = { tipo: true, geneticaSnapshot: true, touroId: true, touroExternoId: true } as const;
const selecaoNascimento = {
  id: true, data: true, tentativaDesconhecida: true, animal: { select: { id: true, brinco: true } },
  tentativaConfirmada: { select: tentativaDoParto },
  GestacaoAnimal: { select: { TentativaReprodutiva: { select: tentativaDoParto } } },
  CriaParto: { select: { filiacaoSnapshot: true, Animal: { select: {
    id: true, brinco: true, identificacaoProvisoria: true, sexo: true, maeId: true, maeExternaId: true,
    localizacoes: { select: { propriedadeId: true }, orderBy: [{ ate: { sort: "desc", nulls: "first" } }, { desde: "desc" }], take: 1 },
  } } } },
} satisfies Prisma.PartoAnimalSelect;

type Nascimento = Prisma.PartoAnimalGetPayload<{ select: typeof selecaoNascimento }>;
function nascimentosNoSitio(propriedadeId: number, data: Date): Prisma.PartoAnimalWhereInput {
  return { propriedadeId, data, status: "VALIDO", tipo: { in: ["NORMAL", "DISTOCICO", "NASCIMENTO"] } };
}

async function genitoresDoNascimento(tx: Prisma.TransactionClient, parto: Nascimento) {
  const tentativa = parto.tentativaConfirmada ?? parto.GestacaoAnimal?.TentativaReprodutiva;
  const retrato = geneticaDoParto.safeParse(tentativa?.geneticaSnapshot ?? {});
  if (!retrato.success) return null;
  const papel = tentativa ? null : await papelReprodutivoNaDataTx(tx, parto.animal.id, parto.data);
  const receptora = tentativa?.tipo === "TE" || papel?.papel === "RECEPTORA";
  const mae = retrato.data.mae ?? (receptora || parto.tentativaDesconhecida || papel?.estado === "CONFLITO" ? null : { id: parto.animal.id, externo: false });
  const pai = retrato.data.pai !== undefined ? retrato.data.pai : (tentativa?.touroId ? { id: tentativa.touroId, externo: false }
    : tentativa?.touroExternoId ? { id: tentativa.touroExternoId, externo: true } : null);
  return { mae, pai, receptoraId: receptora ? parto.animal.id : null };
}

export async function consultarNascimentosDaMaeTx(tx: Prisma.TransactionClient, maeId: string, propriedadeId: number, nascimento: string) {
  await conferirLocalMaternidade(tx, maeId, propriedadeId);
  const maeSnapshot = { path: ["mae", "id"], equals: maeId };
  const partos = await tx.partoAnimal.findMany({
    where: { ...nascimentosNoSitio(propriedadeId, new Date(nascimento)), OR: [
      { animalId: maeId }, { tentativaConfirmada: { geneticaSnapshot: maeSnapshot } },
      { GestacaoAnimal: { TentativaReprodutiva: { geneticaSnapshot: maeSnapshot } } },
      { CriaParto: { some: { OR: [{ Animal: { maeId } }, { filiacaoSnapshot: { path: ["maeId"], equals: maeId } }] } } },
    ] },
    select: selecaoNascimento, orderBy: { id: "asc" },
  });
  const partosSemCria: { id: string; matriz: { id: string; brinco: string } }[] = [];
  const criasCadastradas: { id: string; brinco: string; identificacaoProvisoria: boolean; sexo: "F" | "M" }[] = [];
  for (const parto of partos) {
    const genitores = await genitoresDoNascimento(tx, parto);
    const maeCompativel = genitores?.mae?.id === maeId && !genitores.mae.externo;
    if (maeCompativel && !parto.CriaParto.length) partosSemCria.push({ id: parto.id, matriz: parto.animal });
    for (const { Animal: cria, filiacaoSnapshot } of parto.CriaParto) {
      if (!cria || cria.localizacoes[0]?.propriedadeId !== propriedadeId) continue;
      const retrato = filiacaoCriaPartoSchema.safeParse(filiacaoSnapshot);
      if (cria.maeExternaId || retrato.data?.maeExternaId) continue;
      if ((cria.maeId ?? retrato.data?.maeId ?? (maeCompativel ? maeId : null)) !== maeId) continue;
      criasCadastradas.push({ id: cria.id, brinco: cria.brinco, identificacaoProvisoria: cria.identificacaoProvisoria, sexo: cria.sexo });
    }
  }
  return { partosSemCria, criasCadastradas };
}

export async function vincularCriaAoPartoTx(
  tx: Prisma.TransactionClient, animalId: string, maeId: string, propriedadeId: number, partoId: string, usuarioId: number | null,
) {
  const origem = await tx.partoAnimal.findFirst({ where: { id: partoId, propriedadeId }, select: { animalId: true } });
  if (!origem) return invalido("Parto não encontrado neste sítio.");
  await travarAnimais(tx, [animalId, maeId, origem.animalId]);
  await conferirLocalMaternidade(tx, maeId, propriedadeId);
  const animal = await tx.animal.findUniqueOrThrow({ where: { id: animalId } });
  const parto = await tx.partoAnimal.findFirst({
    where: { id: partoId, ...nascimentosNoSitio(propriedadeId, animal.dataNascimento), CriaParto: { none: {} } },
    select: selecaoNascimento,
  });
  const genitores = parto && await genitoresDoNascimento(tx, parto);
  if (!parto || !genitores?.mae || genitores.mae.externo || genitores.mae.id !== maeId || animal.maeId !== maeId)
    return invalido("O parto selecionado já tem uma cria ou deixou de ser compatível com este cadastro.");
  const pai = genitores.pai;
  if (pai && ((animal.paiId && (pai.externo || animal.paiId !== pai.id)) ||
      (animal.paiExternoId && (!pai.externo || animal.paiExternoId !== pai.id))))
    return invalido("O pai informado diverge da genética registrada no parto.");
  const filiacao = { maeId, maeExternaId: null, paiId: pai && !pai.externo ? pai.id : animal.paiId,
    paiExternoId: pai?.externo ? pai.id : animal.paiExternoId };
  await completarGenitoresDoVinculoTx(tx, animal, filiacao, propriedadeId, usuarioId);
  const destino = await tx.finalidadeAnimal.findFirst({ where: {
    animalId, desde: { lte: parto.data }, OR: [{ ate: null }, { ate: { gt: parto.data } }],
  }, select: { aptidao: true } });
  const cria = await tx.criaParto.create({ data: {
    partoId, animalId, fichaPreexistente: true, ordem: 1, viva: true, sexo: animal.sexo, aptidao: destino?.aptidao,
    filiacaoSnapshot: { ...filiacao, receptoraId: genitores.receptoraId, brincoInformado: animal.brinco,
      nomeInformado: animal.nome, origemVinculo: "CADASTRO_CRIA" },
  } });
  await tx.partoAnimal.update({ where: { id: partoId }, data: { versao: { increment: 1 } } });
  await auditar(tx, { entidade: "PartoAnimal", entidadeId: partoId, animalId: parto.animal.id, propriedadeId, usuarioId,
    acao: "VINCULO_CRIA", antes: { crias: [] }, depois: cria });
}
