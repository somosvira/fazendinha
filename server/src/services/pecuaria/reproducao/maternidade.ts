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
  revisao?: { versao: number; motivo: string },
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
    include: { crias: true },
  });
  if (
    revisao &&
    (!existente ||
      existente.animalId !== animalId ||
      existente.propriedadeId !== propriedadeId ||
      existente.versao !== revisao.versao ||
      existente.partoId)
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
      (ids.length > 0 || existente.referencia === (input.referencia ?? null))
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
      (await tx.criaParto.findUnique({ where: { animalId: cria.id } }))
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
    const [declarados, clinicos] = await Promise.all([
      tx.partoDeclarado.count({
        where: {
          animalId,
          id: { not: input.id },
          saldoAnterior: "INCLUIDO",
          OR: [{ partoId: null }, { parto: { status: "ANULADO" } }],
        },
      }),
      tx.partoAnimal.count({
        where: { animalId, incluidoSaldoAnterior: true, status: "VALIDO" },
      }),
    ]);
    if (declarados + clinicos >= matriz.partosAntesDaEntrada)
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
    acao: revisao ? "CORRECAO" : "REGISTRO",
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
  propriedadeId: number,
) {
  await conferirLocalMaternidade(prisma, animalId, propriedadeId);
  return prisma.partoDeclarado.findMany({
    where: { animalId, propriedadeId },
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
      partoId: null,
    },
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
  if (await tx.criaPartoDeclarado.count({ where: { declaracaoId } }))
    return invalido(
      "Este relato já ganhou uma cria. Confira no histórico da matriz.",
    );
  await tx.partoDeclarado.update({
    where: { id: declaracaoId },
    data: { versao: { increment: 1 } },
  });
  const vinculo = await tx.criaPartoDeclarado.create({
    data: { animalId, declaracaoId, maeGeneticaDeclarada: true },
  });
  await auditar(tx, {
    entidade: "PartoDeclarado",
    entidadeId: declaracaoId,
    animalId: matrizId,
    propriedadeId,
    usuarioId,
    acao: "VINCULO_CRIA",
    depois: vinculo,
  });
}

export async function listarCriasSemFicha(
  matrizId: string,
  propriedadeId: number,
  nascimento: string,
) {
  await conferirLocalMaternidade(prisma, matrizId, propriedadeId);
  const crias = await prisma.criaParto.findMany({
    where: {
      animalId: null,
      viva: true,
      PartoAnimal: {
        animalId: matrizId,
        propriedadeId,
        status: "VALIDO",
        data: new Date(nascimento),
      },
      filiacaoSnapshot: { path: ["maeId"], equals: matrizId },
    },
    select: { id: true, ordem: true, sexo: true, partoId: true },
  });
  return crias;
}

export async function vincularCriaAoPartoTx(
  tx: Prisma.TransactionClient,
  animalId: string,
  matrizId: string,
  propriedadeId: number,
  criaPartoId: string,
  usuarioId: number | null,
) {
  await travarAnimais(tx, [animalId, matrizId]);
  await conferirLocalMaternidade(tx, matrizId, propriedadeId);
  const animal = await tx.animal.findUniqueOrThrow({ where: { id: animalId } });
  const registro = await tx.criaParto.findFirst({
    where: {
      id: criaPartoId,
      animalId: null,
      viva: true,
      sexo: animal.sexo,
      PartoAnimal: {
        animalId: matrizId,
        propriedadeId,
        status: "VALIDO",
        data: animal.dataNascimento,
      },
      filiacaoSnapshot: { path: ["maeId"], equals: matrizId },
    },
  });
  if (!registro || animal.maeId !== matrizId)
    invalido("O parto selecionado deixou de ser compatível com a cria.");
  const salvo = await tx.criaParto.update({
    where: { id: registro!.id },
    data: { animalId },
  });
  await auditar(tx, {
    entidade: "PartoAnimal",
    entidadeId: salvo.partoId,
    animalId: matrizId,
    propriedadeId,
    usuarioId,
    acao: "VINCULO_CRIA",
    antes: registro,
    depois: salvo,
  });
}
