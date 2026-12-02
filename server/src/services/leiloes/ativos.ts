// Leilões → Genética: ativos de genética (entrega 1: prenhez) do arremate até virarem animal.
// Ver docs/pecuaria/planos/ativos-geneticos.md.
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../db.js";
import { listarSaldos, registrarAjusteEstoqueTx } from "../estoque/estoque.js";
import { criarProdutoTx } from "../estoque/produtos.js";
import { cadastrarTx } from "../pecuaria/rebanho/animais.js";
import { criarGenitorTx } from "../pecuaria/rebanho/genitores.js";
import { auditar } from "../pecuaria/rebanho/regras.js";
import { transacaoPecuaria } from "../pecuaria/transacao.js";
import { cotasHerdadas, situacaoPrenhez } from "./heranca.calc.js";
import { criarCondominioHerdadoTx, encerrarCondominioTx, exigirSociosAjusteTx } from "./heranca.js";
import { resolverGenitorTx } from "./genitor-ref.js";
import { decisaoDonoSchema, genitorRefSchema, LeiloesError, type CotaInput } from "./schemas.js";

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
  _count: { select: { gerados: true } },
  arremate: { select: { leilao: true, lote: true, data: true, operacao: { select: { numero: true, valorTotal: true } } } },
  material: { select: { id: true, produtoId: true, produto: { select: { nome: true } } } },
  condominios: {
    where: { encerradoEm: null },
    include: { composicoes: { where: { vigenteAte: null }, include: { cotas: { orderBy: { ordem: "asc" as const }, include: { parceiro: { select: { nome: true } } } } } } },
  },
} satisfies Prisma.AtivoGeneticoInclude;
type AtivoCompleto = Prisma.AtivoGeneticoGetPayload<{ include: typeof includeAtivo }>;

const nomeAnimal = (a: { nome: string | null; brinco: string } | null) => (a ? a.nome ?? `Animal ${a.brinco}` : null);

function montarAtivoDTO(a: AtivoCompleto, verValores: boolean, hoje: string, saldos: Map<string, number> = new Map()) {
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
    local: a.material
      ? { tipo: "SITIO" as const, nome: "Estoque do sítio", receptoraId: null }
      : a.receptora
      ? { tipo: "SITIO" as const, nome: `Receptora ${a.receptora.brinco}`, receptoraId: a.receptora.id }
      : { tipo: "FORA" as const, nome: a.custodiante?.nome ?? a.local ?? "Fora do rebanho" },
    previsao,
    sexoPrevisto: a.sexoPrevisto,
    prazo: a.situacao === "PENDENTE" && a.tipo === "PRENHEZ" ? situacaoPrenhez(previsao, hoje) : null,
    quantidade: a.quantidade,
    // Lote recebido no sítio: o que sobra é o saldo do estoque (a TE em Pecuária dá a baixa).
    disponivel: a.material ? saldos.get(a.material.produtoId) ?? 0 : a.disponivel,
    material: a.material ? { id: a.material.id, nome: a.material.produto.nome } : null,
    estadoEmbrioes: a.estadoEmbrioes, laboratorio: a.local,
    gerados: a._count.gerados,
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

/** Saldo no estoque dos lotes já recebidos no sítio (o disponível deles é o que o estoque diz). */
async function saldosDosLotes(propriedadeId: number | null, ativos: { material: { produtoId: string } | null }[]) {
  const produtoIds = ativos.flatMap((a) => (a.material ? [a.material.produtoId] : []));
  const saldos = new Map<string, number>();
  if (produtoIds.length) for (const s of await listarSaldos({ propriedadeId, produtoIds })) saldos.set(s.produtoId, s.saldo);
  return saldos;
}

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
  const saldos = await saldosDosLotes(propriedadeId, ativos);
  return ativos.map((a) => montarAtivoDTO(a, verValores, hoje, saldos));
}

export async function contagemAtivos(propriedadeId: number | null, hoje: string) {
  const pendentes = await prisma.ativoGenetico.findMany({
    where: { ...(propriedadeId ? { propriedadeId } : {}), situacao: "PENDENTE" },
    select: { tipo: true, dataPrevista: true, disponivel: true, material: { select: { produtoId: true } } },
  });
  const saldos = await saldosDosLotes(propriedadeId, pendentes);
  const conta = (tipo: string) => pendentes.filter((a) => a.tipo === tipo);
  // Lote recebido no sítio e já todo usado na TE fica pendente no banco (as crias ainda herdam dele), mas não conta.
  const disponiveis = (a: (typeof pendentes)[number]) => (a.material ? saldos.get(a.material.produtoId) ?? 0 : a.disponivel);
  const lotes = conta("EMBRIOES").filter((a) => !a.material || disponiveis(a) > 0);
  return {
    PRENHEZ: { total: conta("PRENHEZ").length, atrasadas: conta("PRENHEZ").filter((a) => situacaoPrenhez(a.dataPrevista ? iso(a.dataPrevista) : null, hoje).atrasada).length },
    ASPIRACAO: { total: conta("ASPIRACAO").length },
    EMBRIOES: { total: lotes.reduce((s, a) => s + disponiveis(a), 0), lotes: lotes.length },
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
    await exigirSociosAjusteTx(tx, input.dono);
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

// ---------- aspiração e embriões (entrega 3) ----------

const GESTACAO_DIAS = 283;
const somarDias = (iso: string, dias: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86_400_000);

export const resultadoAspiracaoSchema = z.object({
  propriedadeId: z.number().int().positive().optional(),
  data: dataIso,
  /** Obrigatório quando a aspiração foi comprada com "livre acasalamento" e há embriões. */
  touro: genitorRefSchema.nullable().optional(),
  viaveis: z.number().int().min(0).max(200),
  frescos: z.object({ quantidade: z.number().int().min(1), custodianteId: uuid, previsaoParto: dataIso.nullable().optional() }).strict().optional(),
  vitrificados: z.object({ quantidade: z.number().int().min(1), local: z.string().trim().max(120).nullable().optional() }).strict().optional(),
  dono: decisaoDonoSchema.default({ modo: "HERDAR" }),
}).strict();

export const transferenciaSchema = z.object({
  propriedadeId: z.number().int().positive().optional(),
  data: dataIso,
  quantidade: z.number().int().min(1),
  custodianteId: uuid,
  previsaoParto: dataIso.nullable().optional(),
  dono: decisaoDonoSchema.default({ modo: "HERDAR" }),
}).strict();

type Genitores = { doadoraId: string | null; doadoraExternaId: string | null; touroId: string | null; touroExternoId: string | null; doadoraNome: string; touroNome: string };

/** Prenhezes geradas de um ativo (aspiração ou lote), cada uma com o condomínio herdado. */
async function gerarPrenhezesTx(tx: Prisma.TransactionClient, input: {
  origem: AtivoCompleto; genitores: Genitores; quantidade: number; data: string; previsao: string | null; custodianteId: string;
  cotas: CotaInput[] | null; herdadaDeId: string | null; motivoAjuste: string | null; propriedadeId: number; usuarioId: number | null;
}) {
  const ids: string[] = [];
  for (let i = 0; i < input.quantidade; i++) {
    const p = await tx.ativoGenetico.create({ data: {
      propriedadeId: input.propriedadeId, tipo: "PRENHEZ", descricao: `Prenhez ${input.genitores.doadoraNome} × ${input.genitores.touroNome}`,
      doadoraId: input.genitores.doadoraId, doadoraExternaId: input.genitores.doadoraExternaId, touroId: input.genitores.touroId, touroExternoId: input.genitores.touroExternoId,
      dataPrevista: input.previsao ? new Date(`${input.previsao}T00:00:00Z`) : somarDias(input.data, GESTACAO_DIAS),
      custodianteId: input.custodianteId, origemAtivoId: input.origem.id, criadoPorId: input.usuarioId,
    } });
    if (input.cotas) await criarCondominioHerdadoTx(tx, { propriedadeId: input.propriedadeId, alvo: { ativoGeneticoId: p.id }, cotas: input.cotas, data: input.data, herdadaDeId: input.herdadaDeId, motivoAjuste: input.motivoAjuste, usuarioId: input.usuarioId });
    ids.push(p.id);
  }
  return ids;
}

function heranca(ativo: AtivoCompleto, dono: z.infer<typeof decisaoDonoSchema>) {
  const vigente = ativo.condominios[0]?.composicoes[0] ?? null;
  const origem = vigente?.cotas.map((c) => ({ propria: c.propria, parceiroId: c.parceiroId, percentual: c.percentual.toString() })) ?? null;
  return { cotas: cotasHerdadas(origem, dono), herdadaDeId: vigente?.id ?? null, motivoAjuste: dono.modo === "AJUSTAR" ? dono.motivo ?? null : null };
}

export async function registrarResultadoAspiracao(id: string, entrada: z.input<typeof resultadoAspiracaoSchema>, propriedadeId: number, usuarioId: number | null) {
  const input = resultadoAspiracaoSchema.parse(entrada);
  const frescos = input.frescos?.quantidade ?? 0;
  const vitrificados = input.vitrificados?.quantidade ?? 0;
  if (frescos + vitrificados > input.viaveis) throw new LeiloesError("VALIDACAO", `Transferidos e vitrificados passam dos ${input.viaveis} viáveis`, "viaveis");
  return transacaoPecuaria(async (tx) => {
    const ativo = await prenhezPendenteTx(tx, id, propriedadeId);
    if (ativo.tipo !== "ASPIRACAO") throw new LeiloesError("VALIDACAO", "Só aspirações têm resultado");
    const gera = frescos + vitrificados > 0;
    let touro = ativo.touroId || ativo.touroExternoId
      ? { animalId: ativo.touroId, genitorExternoId: ativo.touroExternoId, nome: nomeAnimal(ativo.touro) ?? ativo.touroExterno?.nome ?? "Touro" }
      : null;
    if (input.touro) touro = await resolverGenitorTx(tx, input.touro, "M", usuarioId, "touro", propriedadeId);
    if (gera && !touro) throw new LeiloesError("VALIDACAO", "Informe o touro usado na aspiração", "touro");
    await exigirSociosAjusteTx(tx, input.dono);
    const h = heranca(ativo, input.dono);
    const genitores: Genitores = {
      doadoraId: ativo.doadoraId, doadoraExternaId: ativo.doadoraExternaId, touroId: touro?.animalId ?? null, touroExternoId: touro?.genitorExternoId ?? null,
      doadoraNome: nomeAnimal(ativo.doadora) ?? ativo.doadoraExterna?.nome ?? "Doadora", touroNome: touro?.nome ?? "livre acasalamento",
    };
    const prenhezes = frescos ? await gerarPrenhezesTx(tx, {
      origem: ativo, genitores, quantidade: frescos, data: input.data, previsao: input.frescos!.previsaoParto ?? null, custodianteId: input.frescos!.custodianteId,
      ...h, propriedadeId, usuarioId,
    }) : [];
    let loteId: string | null = null;
    if (vitrificados) {
      const lote = await tx.ativoGenetico.create({ data: {
        propriedadeId, tipo: "EMBRIOES", descricao: `Embriões ${genitores.doadoraNome} × ${genitores.touroNome}`,
        doadoraId: genitores.doadoraId, doadoraExternaId: genitores.doadoraExternaId, touroId: genitores.touroId, touroExternoId: genitores.touroExternoId,
        quantidade: vitrificados, disponivel: vitrificados, estadoEmbrioes: "VITRIFICADO", local: input.vitrificados!.local ?? ativo.local ?? null,
        origemAtivoId: ativo.id, criadoPorId: usuarioId,
      } });
      if (h.cotas) await criarCondominioHerdadoTx(tx, { propriedadeId, alvo: { ativoGeneticoId: lote.id }, cotas: h.cotas, data: input.data, herdadaDeId: h.herdadaDeId, motivoAjuste: h.motivoAjuste, usuarioId });
      loteId = lote.id;
    }
    await tx.ativoGenetico.update({ where: { id: ativo.id }, data: {
      situacao: "CONCLUIDO", encerradoEm: new Date(`${input.data}T00:00:00Z`),
      motivoEncerramento: gera ? `${input.viaveis} viáveis: ${frescos} transferidos, ${vitrificados} vitrificados` : "Sem embriões viáveis",
      // Livre acasalamento definido no resultado: o touro passa a constar no ativo e no nome.
      ...(touro && !ativo.touroId && !ativo.touroExternoId ? { touroId: touro.animalId, touroExternoId: touro.genitorExternoId, descricao: `Aspiração ${genitores.doadoraNome} × ${touro.nome}` } : {}),
    } });
    for (const c of ativo.condominios) await encerrarCondominioTx(tx, c, input.data);
    await auditar(tx, { entidade: "AtivoGenetico", entidadeId: ativo.id, acao: "RESULTADO_ASPIRACAO", animalId: null, usuarioId, propriedadeId, depois: { viaveis: input.viaveis, prenhezes, loteId } });
    return { prenhezes, loteId };
  });
}

export async function transferirEmbrioes(id: string, entrada: z.input<typeof transferenciaSchema>, propriedadeId: number, usuarioId: number | null) {
  const input = transferenciaSchema.parse(entrada);
  return transacaoPecuaria(async (tx) => {
    const ativo = await prenhezPendenteTx(tx, id, propriedadeId);
    if (ativo.tipo !== "EMBRIOES") throw new LeiloesError("VALIDACAO", "Só lotes de embriões são transferidos");
    if (ativo.materialId) throw new LeiloesError("CONFLITO", "Este lote está no estoque do sítio: registre a TE em Pecuária");
    if (input.quantidade > ativo.disponivel) throw new LeiloesError("VALIDACAO", `O lote tem só ${ativo.disponivel} embriões disponíveis`, "quantidade");
    await exigirSociosAjusteTx(tx, input.dono);
    const genitores: Genitores = {
      doadoraId: ativo.doadoraId, doadoraExternaId: ativo.doadoraExternaId, touroId: ativo.touroId, touroExternoId: ativo.touroExternoId,
      doadoraNome: nomeAnimal(ativo.doadora) ?? ativo.doadoraExterna?.nome ?? "Doadora", touroNome: nomeAnimal(ativo.touro) ?? ativo.touroExterno?.nome ?? "Touro",
    };
    const prenhezes = await gerarPrenhezesTx(tx, {
      origem: ativo, genitores, quantidade: input.quantidade, data: input.data, previsao: input.previsaoParto ?? null, custodianteId: input.custodianteId,
      ...heranca(ativo, input.dono), propriedadeId, usuarioId,
    });
    const disponivel = ativo.disponivel - input.quantidade;
    await tx.ativoGenetico.update({ where: { id: ativo.id }, data: { disponivel, ...(disponivel === 0 ? { situacao: "CONCLUIDO", encerradoEm: new Date(`${input.data}T00:00:00Z`) } : {}) } });
    if (disponivel === 0) for (const c of ativo.condominios) await encerrarCondominioTx(tx, c, input.data);
    await auditar(tx, { entidade: "AtivoGenetico", entidadeId: ativo.id, acao: "TRANSFERENCIA", animalId: null, usuarioId, propriedadeId, depois: { quantidade: input.quantidade, prenhezes, disponivel } });
    return { prenhezes, disponivel };
  });
}

export const recebimentoLoteSchema = z.object({ propriedadeId: z.number().int().positive().optional(), data: dataIso, categoriaId: z.string().min(1) }).strict();

/**
 * Leva o lote de embriões para o estoque do sítio: cria o produto e o material genético (doadora e touro do lote)
 * e dá entrada do disponível sem valor, porque a nossa parte já está na compra do arremate. Daí em diante o lote
 * se movimenta pelo estoque (TE em Pecuária), e as crias herdam do condomínio do lote.
 */
export async function receberLoteNoSitio(id: string, entrada: z.input<typeof recebimentoLoteSchema>, propriedadeId: number, usuarioId: number | null) {
  const input = recebimentoLoteSchema.parse(entrada);
  return transacaoPecuaria(async (tx) => {
    const ativo = await prenhezPendenteTx(tx, id, propriedadeId);
    if (ativo.tipo !== "EMBRIOES") throw new LeiloesError("VALIDACAO", "Só lotes de embriões são recebidos no sítio");
    if (ativo.materialId) throw new LeiloesError("CONFLITO", "Este lote já está no estoque do sítio");
    if (ativo.disponivel < 1) throw new LeiloesError("CONFLITO", "O lote não tem embriões disponíveis");
    if (ativo.arremate && input.data < iso(ativo.arremate.data)) throw new LeiloesError("VALIDACAO", `A chegada não pode ser antes do arremate (${iso(ativo.arremate.data).split("-").reverse().join("/")})`, "data");
    const categoria = await tx.categoria.findFirst({ where: { id: input.categoriaId, ativo: true }, select: { id: true } });
    if (!categoria) throw new LeiloesError("VALIDACAO", "Selecione a categoria do embrião", "categoriaId");
    // O nome do produto é único: leva a origem do lote e, se ainda colidir (mesmo cruzamento no mesmo leilão), um número.
    const base = `Embrião ${ativo.descricao.replace(/^Embriões\s+/, "")}${ativo.arremate ? ` (${ativo.arremate.leilao}, lote ${ativo.arremate.lote})` : ""}`;
    let nome = base;
    for (let n = 2; await tx.produto.findUnique({ where: { nome }, select: { id: true } }); n++) nome = `${base} ${n}`;
    const produto = await criarProdutoTx(tx, { nome, unidade: "UN", categoriaId: categoria.id, usoGenetico: true, centroCustoIds: [], fornecedorIds: [] } as Parameters<typeof criarProdutoTx>[1], usuarioId);
    const material = await tx.materialGenetico.create({ data: {
      tipo: "EMBRIAO", doadoraId: ativo.doadoraId, doadoraExternaId: ativo.doadoraExternaId, touroId: ativo.touroId, touroExternoId: ativo.touroExternoId,
      produtoId: produto.id, criadoPorId: usuarioId,
    } });
    const arremate = ativo.arremate;
    await registrarAjusteEstoqueTx(tx, {
      produtoId: produto.id, tipo: "AJUSTE", data: input.data, quantidade: ativo.disponivel, custoUnitario: 0,
      referenciaValor: arremate ? `Arremate ${arremate.leilao} · lote ${arremate.lote}` : `Ativo de genética ${ativo.descricao}`,
      evidenciaValor: arremate
        ? `Valor da nossa parte já lançado na compra OP-${String(arremate.operacao.numero).padStart(4, "0")}; entrada sem valor para não contar o custo duas vezes.`
        : "Valor do lote já lançado na origem; entrada sem valor para não contar o custo duas vezes.",
      observacao: "Lote de embriões recebido no sítio (Leilões → Genética)",
      propriedadeId, partidas: [],
    } as Parameters<typeof registrarAjusteEstoqueTx>[1], propriedadeId, usuarioId);
    await tx.ativoGenetico.update({ where: { id: ativo.id }, data: { materialId: material.id, local: "Estoque do sítio" } });
    await auditar(tx, { entidade: "AtivoGenetico", entidadeId: ativo.id, acao: "RECEBIMENTO", animalId: null, usuarioId, propriedadeId, depois: { materialId: material.id, produtoId: produto.id, quantidade: ativo.disponivel } });
    return { materialId: material.id, produtoId: produto.id, quantidade: ativo.disponivel };
  });
}
