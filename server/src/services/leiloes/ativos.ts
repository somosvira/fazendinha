// Leilões → Genética: ativos de genética (entrega 1: prenhez) do arremate até virarem animal.
// Ver docs/pecuaria/planos/ativos-geneticos.md.
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../db.js";
import { cadastrarTx } from "../pecuaria/rebanho/animais.js";
import { criarGenitorTx } from "../pecuaria/rebanho/genitores.js";
import { auditar } from "../pecuaria/rebanho/regras.js";
import { transacaoPecuaria } from "../pecuaria/transacao.js";
import { cotasHerdadas, situacaoPrenhez } from "./heranca.calc.js";
import { criarCondominioHerdadoTx, encerrarCondominioTx } from "./heranca.js";
import { decisaoDonoSchema, LeiloesError } from "./schemas.js";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const uuid = z.string().uuid();


export const nascimentoPrenhezSchema = z.object({
  propriedadeId: z.number().int().positive().optional(),
  data: dataIso,
  sexo: z.enum(["F", "M"]),
  nome: z.string().trim().max(120).nullable().optional(),
  destino: z.discriminatedUnion("onde", [
    z.object({ onde: z.literal("SITIO"), brinco: z.string().trim().min(1, "Informe o brinco").max(40), registro: z.string().trim().max(60).nullable().optional() }).strict(),
    z.object({ onde: z.literal("FORA"), custodianteId: uuid }).strict(),
  ]),
  dono: decisaoDonoSchema.default({ modo: "HERDAR" }),
}).strict();
export type NascimentoPrenhezInput = z.input<typeof nascimentoPrenhezSchema>;

export const perdaAtivoSchema = z.object({
  propriedadeId: z.number().int().positive().optional(),
  data: dataIso,
  motivo: z.string().max(120),
  observacao: z.string().trim().max(500).nullable().optional(),
}).strict();

const includeAtivo = {
  doadora: { select: { nome: true, brinco: true } },
  doadoraExterna: { select: { nome: true } },
  touro: { select: { nome: true, brinco: true } },
  touroExterno: { select: { nome: true } },
  receptora: { select: { id: true, brinco: true } },
  custodiante: { select: { nome: true } },
  criaAnimal: { select: { id: true, nome: true, brinco: true } },
  criaGenitorExterno: { select: { id: true, nome: true } },
  origemAtivo: { select: { id: true, descricao: true } },
  arremate: { select: { leilao: true, lote: true, data: true, operacao: { select: { valorTotal: true } } } },
  condominios: {
    where: { encerradoEm: null },
    include: { composicoes: { where: { vigenteAte: null }, include: { cotas: { orderBy: { ordem: "asc" as const }, include: { parceiro: { select: { nome: true } } } } } } },
  },
} satisfies Prisma.AtivoGeneticoInclude;
type AtivoCompleto = Prisma.AtivoGeneticoGetPayload<{ include: typeof includeAtivo }>;

const nomeAnimal = (a: { nome: string | null; brinco: string } | null) => (a ? a.nome ?? `Animal ${a.brinco}` : null);

function montarAtivoDTO(a: AtivoCompleto, verValores: boolean, hoje: string) {
  const cond = a.condominios[0];
  const vigente = cond?.composicoes[0];
  const nossa = vigente?.cotas.find((c) => c.propria);
  const previsao = a.dataPrevista ? iso(a.dataPrevista) : null;
  const dto = {
    id: a.id, tipo: a.tipo, situacao: a.situacao, descricao: a.descricao,
    doadora: nomeAnimal(a.doadora) ?? a.doadoraExterna?.nome ?? null,
    touro: nomeAnimal(a.touro) ?? a.touroExterno?.nome ?? null,
    origem: a.arremate ? { leilao: a.arremate.leilao, lote: a.arremate.lote, data: iso(a.arremate.data) } : null,
    origemAtivo: a.origemAtivo ? { id: a.origemAtivo.id, descricao: a.origemAtivo.descricao } : null,
    local: a.receptora
      ? { tipo: "SITIO" as const, nome: `Receptora ${a.receptora.brinco}`, receptoraId: a.receptora.id }
      : { tipo: "FORA" as const, nome: a.custodiante?.nome ?? a.local ?? "Fora do rebanho" },
    previsao,
    sexoPrevisto: a.sexoPrevisto,
    prazo: a.situacao === "PENDENTE" ? situacaoPrenhez(previsao, hoje) : null,
    condominioId: cond?.id ?? null,
    nossaParte: cond ? nossa?.percentual.toString() ?? null : "100",
    socios: (vigente?.cotas ?? []).map((c) => ({ nome: c.propria ? "Nós" : c.parceiro?.nome ?? "Sócio", parceiroId: c.parceiroId, percentual: c.percentual.toString(), propria: c.propria })),
    cria: a.criaAnimal ? { animalId: a.criaAnimal.id, nome: nomeAnimal(a.criaAnimal) } : a.criaGenitorExterno ? { animalId: null, nome: a.criaGenitorExterno.nome } : null,
    encerradoEm: a.encerradoEm ? iso(a.encerradoEm) : null,
    motivoEncerramento: a.motivoEncerramento,
  };
  return verValores ? { ...dto, investido: a.arremate ? a.arremate.operacao.valorTotal.toFixed(2) : null } : dto;
}

const SITUACOES = { pendentes: ["PENDENTE"], concluidos: ["CONCLUIDO", "PERDIDO", "CANCELADO"], todos: ["PENDENTE", "CONCLUIDO", "PERDIDO", "CANCELADO"] } as const;

export async function listarAtivos(
  propriedadeId: number | null,
  filtro: { tipo: "PRENHEZ" | "ASPIRACAO" | "EMBRIOES"; situacao: keyof typeof SITUACOES },
  verValores: boolean,
  hoje: string,
) {
  const ativos = await prisma.ativoGenetico.findMany({
    where: { ...(propriedadeId ? { propriedadeId } : {}), tipo: filtro.tipo, situacao: { in: [...SITUACOES[filtro.situacao]] } },
    include: includeAtivo,
    orderBy: [{ dataPrevista: { sort: "asc", nulls: "last" } }, { criadoEm: "desc" }],
    take: 500,
  });
  return ativos.map((a) => montarAtivoDTO(a, verValores, hoje));
}

export async function contagemAtivos(propriedadeId: number | null, hoje: string) {
  const pendentes = await prisma.ativoGenetico.findMany({
    where: { ...(propriedadeId ? { propriedadeId } : {}), situacao: "PENDENTE" },
    select: { tipo: true, dataPrevista: true, disponivel: true },
  });
  const conta = (tipo: string) => pendentes.filter((a) => a.tipo === tipo);
  return {
    PRENHEZ: { total: conta("PRENHEZ").length, atrasadas: conta("PRENHEZ").filter((a) => situacaoPrenhez(a.dataPrevista ? iso(a.dataPrevista) : null, hoje).atrasada).length },
    ASPIRACAO: { total: conta("ASPIRACAO").length },
    EMBRIOES: { total: conta("EMBRIOES").reduce((s, a) => s + a.disponivel, 0), lotes: conta("EMBRIOES").length },
  };
}

async function prenhezPendenteTx(tx: Prisma.TransactionClient, id: string, propriedadeId: number) {
  const ativo = await tx.ativoGenetico.findFirst({ where: { id, propriedadeId }, include: includeAtivo });
  if (!ativo) throw new LeiloesError("NAO_ENCONTRADO", "Ativo de genética não encontrado");
  if (ativo.situacao !== "PENDENTE") throw new LeiloesError("CONFLITO", "Este ativo já foi encerrado");
  return ativo;
}

/** Nascimento de prenhez cuja receptora está com terceiros. Receptora no sítio: o parto em Pecuária conclui a prenhez. */
export async function registrarNascimentoPrenhez(id: string, entrada: NascimentoPrenhezInput, propriedadeId: number, usuarioId: number | null) {
  const input = nascimentoPrenhezSchema.parse(entrada);
  return transacaoPecuaria(async (tx) => {
    const ativo = await prenhezPendenteTx(tx, id, propriedadeId);
    if (ativo.tipo !== "PRENHEZ") throw new LeiloesError("VALIDACAO", "Só prenhezes têm nascimento");
    if (ativo.receptoraId) throw new LeiloesError("CONFLITO", `Registre o parto na receptora ${ativo.receptora?.brinco ?? ""}, em Pecuária`.replace("  ", " "));
    const vigente = ativo.condominios[0]?.composicoes[0] ?? null;
    const origem = vigente?.cotas.map((c) => ({ propria: c.propria, parceiroId: c.parceiroId, percentual: c.percentual.toString() })) ?? null;
    const cotas = cotasHerdadas(origem, input.dono);

    let criaAnimalId: string | null = null;
    let criaGenitorExternoId: string | null = null;
    if (input.destino.onde === "SITIO") {
      const { animal } = await cadastrarTx(tx, {
        brinco: input.destino.brinco, nome: input.nome ?? null, sexo: input.sexo, dataNascimento: input.data, nascimentoEstimado: false,
        origem: "COMPRADO", dataEntrada: input.data, partosAntesDaEntrada: 0, propriedadeId, aptidao: "REPRODUCAO", composicao: [],
        observacao: [`Nascida de ${ativo.descricao}`, input.destino.registro ? `Registro: ${input.destino.registro}` : null].filter(Boolean).join(" · "),
        maeId: ativo.doadoraId, maeExternaId: ativo.doadoraExternaId, paiId: ativo.touroId, paiExternoId: ativo.touroExternoId,
      } as Parameters<typeof cadastrarTx>[1], usuarioId);
      criaAnimalId = animal.id;
    } else {
      const g = await criarGenitorTx(tx, { sexo: input.sexo, nome: input.nome?.trim() || `Cria de ${ativo.descricao}`.slice(0, 120), codigo: null, composicao: [] }, usuarioId);
      criaGenitorExternoId = g.id;
    }
    const condominioId = await criarCondominioHerdadoTx(tx, {
      propriedadeId,
      alvo: criaAnimalId ? { animalId: criaAnimalId } : { genitorExternoId: criaGenitorExternoId!, custodianteId: (input.destino as { custodianteId: string }).custodianteId },
      cotas, data: input.data, herdadaDeId: vigente?.id ?? null,
      motivoAjuste: input.dono.modo === "AJUSTAR" ? input.dono.motivo ?? null : null, usuarioId,
    });
    await tx.ativoGenetico.update({ where: { id: ativo.id }, data: { situacao: "CONCLUIDO", encerradoEm: new Date(`${input.data}T00:00:00Z`), criaAnimalId, criaGenitorExternoId } });
    for (const c of ativo.condominios) await encerrarCondominioTx(tx, c, input.data);
    await auditar(tx, {
      entidade: "AtivoGenetico", entidadeId: ativo.id, acao: "NASCIMENTO", animalId: criaAnimalId, usuarioId, propriedadeId,
      depois: { criaAnimalId, criaGenitorExternoId, condominioId, dono: input.dono.modo },
    });
    return { criaAnimalId, criaGenitorExternoId, condominioId };
  });
}

export async function registrarPerdaAtivo(id: string, entrada: z.input<typeof perdaAtivoSchema>, propriedadeId: number, usuarioId: number | null) {
  const input = perdaAtivoSchema.parse(entrada);
  const motivo = input.motivo.trim();
  if (motivo.length < 3) throw new LeiloesError("VALIDACAO", "Informe o motivo da perda", "motivo");
  return transacaoPecuaria(async (tx) => {
    const ativo = await prenhezPendenteTx(tx, id, propriedadeId);
    const data = new Date(`${input.data}T00:00:00Z`);
    const texto = [motivo, input.observacao?.trim()].filter(Boolean).join(" · ").slice(0, 500);
    await tx.ativoGenetico.update({ where: { id: ativo.id }, data: { situacao: "PERDIDO", encerradoEm: data, motivoEncerramento: texto } });
    if (ativo.gestacaoId) await tx.gestacaoAnimal.update({ where: { id: ativo.gestacaoId }, data: { encerradaEm: data, tipoEncerramento: "PERDA", motivoEncerramento: motivo } });
    for (const c of ativo.condominios) await encerrarCondominioTx(tx, c, input.data);
    await auditar(tx, { entidade: "AtivoGenetico", entidadeId: ativo.id, acao: "PERDIDO", animalId: ativo.receptoraId, usuarioId, propriedadeId, depois: { motivo: texto } });
  });
}
