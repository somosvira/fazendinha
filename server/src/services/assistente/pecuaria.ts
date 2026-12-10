/* Leituras da Pecuária para a IA do app do celular.
 *
 * O app só mostra as telas do Financeiro e do Estoque, mas a IA dele conversa sobre
 * a fazenda inteira. Esta ferramenta só lê: reaproveita os mesmos serviços das telas
 * (painel do rebanho, lista de animais, ficha, produção de leite e alertas) e devolve
 * um texto curto para a IA fazer as contas e responder. Sem atalhos de tela: o app
 * não abre a Pecuária. */
import { z } from "zod";
import { prisma } from "../../db.js";
import { temArea } from "../auth/papeis.js";
import { buscarPainelGeral } from "../pecuaria/rebanho/painel.js";
import { buscarFicha, listar } from "../pecuaria/rebanho/animais.js";
import type { AnimalResumo } from "../pecuaria/rebanho/mappers.js";
import { consultarProducaoLeite } from "../pecuaria/leite/consultas-producao.js";
import { consultarAlertas, consultaAlertasSchema } from "../pecuaria/sanidade/alertas/consulta-alertas.js";
import { RebanhoError } from "../pecuaria/rebanho/regras.js";
import { RESPOSTA_ACESSO_NEGADO } from "./ajuda.js";
import { hojeLocal } from "./financeiro.js";
import { AssistenteError, type ContextoAssistente, type ConteudoAssistente, type FerramentaAssistente } from "./tipos.js";

export const VISOES_PECUARIA = ["rebanho", "femeas", "animais", "animal", "leite", "leite_por_vaca", "alertas"] as const;
const SITUACOES_REPRODUTIVAS = ["VAZIA", "GESTANTE", "AGUARDANDO_DIAGNOSTICO", "APTA", "DESCONHECIDA"] as const;
const SITUACOES_PRODUTIVAS = ["LACTANTE", "SECA", "SEM_LACTACAO", "NAO_INFORMADA"] as const;
const MAX_ANIMAIS = 30;

const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const entradaSchema = z.object({
  visao: z.enum(VISOES_PECUARIA),
  animal: z.string().trim().min(1).max(60).nullable(),
  situacaoReprodutiva: z.enum(SITUACOES_REPRODUTIVAS).nullable(),
  situacaoProdutiva: z.enum(SITUACOES_PRODUTIVAS).nullable(),
  inicio: dataISO.nullable(),
  fim: dataISO.nullable(),
}).strict();
type Entrada = z.infer<typeof entradaSchema>;

export const podeConsultarPecuaria = (ctx: ContextoAssistente) => temArea(ctx.usuario, "pecuaria");

const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const num = (v: number, casas = 1) => v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
const ROTULO_REPRO: Record<string, string> = { VAZIA: "vazias", GESTANTE: "prenhes", AGUARDANDO_DIAGNOSTICO: "aguardando diagnóstico", APTA: "aptas (sem serviço)", DESCONHECIDA: "sem informação" };
const ROTULO_PROD: Record<string, string> = { LACTANTE: "em lactação", SECA: "secas", SEM_LACTACAO: "sem lactação (nunca pariram)", NAO_INFORMADA: "sem informação" };
/** Um animal: "prenhe", "seca"; as contagens usam o plural. */
const UM_REPRO: Record<string, string> = { VAZIA: "vazia", GESTANTE: "prenhe", AGUARDANDO_DIAGNOSTICO: "aguardando diagnóstico", APTA: "apta (sem serviço)", DESCONHECIDA: "sem informação" };
const UM_PROD: Record<string, string> = { LACTANTE: "em lactação", SECA: "seca", SEM_LACTACAO: "sem lactação (nunca pariu)", NAO_INFORMADA: "sem informação" };
const texto = (resposta: string): ConteudoAssistente => ({ modo: "dados", resposta, fontes: [] });

function linhaAnimal(a: AnimalResumo) {
  const partes = [`${a.brinco}${a.nome ? ` (${a.nome})` : ""}`, a.sexo === "F" ? "fêmea" : "macho", `${a.idadeMeses} meses`];
  if (a.categoria) partes.push(a.categoria.nome);
  if (a.lote) partes.push(`lote ${a.lote.nome}`);
  if (a.propriedade) partes.push(a.propriedade.nome);
  if (a.ultimoPeso) partes.push(`${num(a.ultimoPeso.kg)} kg em ${dataBR(a.ultimoPeso.data)}${a.gmdRecente != null ? `, GMD ${num(a.gmdRecente, 3)} kg/dia` : ""}`);
  const c = a.contextoCartao;
  if (c?.situacaoReprodutiva) partes.push(`reprodução: ${UM_REPRO[c.situacaoReprodutiva] ?? c.situacaoReprodutiva}`);
  if (c?.produtivo?.situacaoProdutiva) partes.push(`produção: ${UM_PROD[c.produtivo.situacaoProdutiva] ?? c.produtivo.situacaoProdutiva}`);
  if (c?.produtivo?.del != null) partes.push(`DEL ${c.produtivo.del}`);
  if (c?.produtivo?.idadeGestacionalDias != null) partes.push(`${c.produtivo.idadeGestacionalDias} dias de gestação`);
  if (c?.ocorrencias.length) partes.push(`em tratamento: ${c.ocorrencias.map((o) => o.nome).join(", ")}`);
  if (a.situacao === "BAIXADO" && a.baixa) partes.push(`baixado (${a.baixa.tipo.toLowerCase()}) em ${dataBR(a.baixa.data)}`);
  return `- ${partes.join("; ")}`;
}

async function visaoRebanho(ctx: ContextoAssistente) {
  const p = await buscarPainelGeral(ctx.propriedadeId, 30);
  // A mesma categoria pode existir para machos e fêmeas ("Em crescimento"): o sexo desfaz a dúvida.
  const repetidas = new Set(p.porCategoria.filter((c, i, todas) => todas.findIndex((o) => o.categoria === c.categoria) !== i).map((c) => c.categoria));
  const categorias = p.porCategoria.filter((c) => c.qtd > 0).map((c) => `${c.categoria}${repetidas.has(c.categoria) && c.sexo ? ` (${c.sexo === "F" ? "fêmeas" : "machos"})` : ""}: ${c.qtd}`).join("; ");
  const sitios = p.porSitio.length > 1 ? `\nPor sítio: ${p.porSitio.map((s) => `${s.nome}: ${s.qtd}`).join("; ")}.` : "";
  const baixas = p.baixas30d ? `\nSaídas nos últimos 30 dias: ${p.baixas30d} (${p.baixasPorTipo.filter((b) => b.qtd).map((b) => `${b.tipo.toLowerCase()}: ${b.qtd}`).join(", ")}).` : "\nNenhuma saída nos últimos 30 dias.";
  const eventos = p.ultimosEventos.slice(0, 8).map((e) => `- ${dataBR(e.data)} ${e.tipo === "CADASTRO" ? (e.origem === "NASCIDO" ? "nascimento/cadastro" : "compra/cadastro") : e.tipo === "BAIXA" ? `saída (${e.tipoBaixa?.toLowerCase() ?? "baixa"})` : "estorno de saída"}: ${e.brinco}${e.nome ? ` (${e.nome})` : ""}`).join("\n");
  return texto(`Rebanho de ${ctx.nomeEscopo} hoje: ${p.ativos} animais ativos, ${p.femeasAtivas} fêmeas.\nPor categoria: ${categorias || "sem categorias"}.${sitios}${baixas}${eventos ? `\nÚltimos eventos:\n${eventos}` : ""}`);
}

async function visaoFemeas(ctx: ContextoAssistente) {
  const contar = async (filtro: Record<string, unknown>) => (await listar({ situacao: "ATIVO", sexo: "F", page: 1, pageSize: 1, ...filtro }, ctx.propriedadeId)).total;
  // Uma contagem por vez: as consultas da lista dividem a conexão.
  const repro: [string, number][] = [];
  for (const s of SITUACOES_REPRODUTIVAS) repro.push([s, await contar({ situacoesReprodutivas: [s] })]);
  const prod: [string, number][] = [];
  for (const s of SITUACOES_PRODUTIVAS) prod.push([s, await contar({ situacoesProdutivas: [s] })]);
  return texto([
    `Fêmeas ativas de ${ctx.nomeEscopo} hoje, pela mesma regra da ficha do animal.`,
    `Reprodução: ${repro.map(([s, n]) => `${ROTULO_REPRO[s]}: ${n}`).join("; ")}.`,
    `Produção: ${prod.map(([s, n]) => `${ROTULO_PROD[s]}: ${n}`).join("; ")}.`,
  ].join("\n"));
}

async function visaoAnimais(input: Entrada, ctx: ContextoAssistente) {
  const r = await listar({
    situacao: "ATIVO", comContexto: true, page: 1, pageSize: MAX_ANIMAIS,
    ...(input.animal ? { busca: input.animal } : {}),
    ...(input.situacaoReprodutiva ? { sexo: "F" as const, situacoesReprodutivas: [input.situacaoReprodutiva] } : {}),
    ...(input.situacaoProdutiva ? { sexo: "F" as const, situacoesProdutivas: [input.situacaoProdutiva] } : {}),
  }, ctx.propriedadeId);
  const filtro = [input.situacaoReprodutiva && ROTULO_REPRO[input.situacaoReprodutiva], input.situacaoProdutiva && ROTULO_PROD[input.situacaoProdutiva], input.animal && `com “${input.animal}”`].filter(Boolean).join(", ");
  if (!r.total) return texto(`Nenhum animal ativo${filtro ? ` ${filtro}` : ""} em ${ctx.nomeEscopo}.`);
  const mais = r.total > r.itens.length ? `\n(mostrando ${r.itens.length} de ${r.total})` : "";
  return texto(`${r.total} animais ativos${filtro ? ` ${filtro}` : ""} em ${ctx.nomeEscopo}:\n${r.itens.map(linhaAnimal).join("\n")}${mais}`);
}

async function visaoAnimal(input: Entrada, ctx: ContextoAssistente) {
  if (!input.animal) throw new AssistenteError("VALIDACAO", "Informe o brinco ou o nome do animal em \"animal\".");
  const achados = await buscarAnimal(input.animal, ctx);
  const alvo = achados.itens.find((a) => normalizar(a.brinco) === normalizar(input.animal!)) ?? (achados.itens.length === 1 ? achados.itens[0] : null);
  if (!alvo) {
    return texto(achados.itens.length
      ? `Mais de um animal combina com “${input.animal}”: ${achados.itens.map((a) => `${a.brinco}${a.nome ? ` (${a.nome})` : ""}`).join(", ")}. Pergunte qual.`
      : `Nenhum animal com “${input.animal}” no brinco ou no nome em ${ctx.nomeEscopo}.`);
  }
  const f = await buscarFicha(alvo.id, ctx.propriedadeId, 365);
  const cp = f.contextoProdutivo;
  const linhas = [
    linhaAnimal({ ...f, contextoCartao: alvo.contextoCartao }).slice(2),
    `Nascimento ${dataBR(f.dataNascimento)}${f.nascimentoEstimado ? " (estimado)" : ""}; entrada ${dataBR(f.dataEntrada)} (${f.origem === "NASCIDO" ? "nascido na fazenda" : "comprado"}); raça ${f.composicaoRotulo || "não informada"}; aptidão ${f.aptidao?.toLowerCase() ?? "não informada"}.`,
    f.filiacao.mae || f.filiacao.pai ? `Mãe: ${rotuloGenitor(f.filiacao.mae)}; pai: ${rotuloGenitor(f.filiacao.pai)}; filhos registrados: ${f.filhosCount}.` : `Filhos registrados: ${f.filhosCount}.`,
    cp ? `Situação produtiva: ${cp.situacaoProdutiva ? UM_PROD[cp.situacaoProdutiva] ?? cp.situacaoProdutiva : "sem informação"}${cp.del != null ? `, DEL ${cp.del}` : ""}${cp.partosRealizados != null ? `, ${cp.partosRealizados} partos` : ""}${cp.idadeGestacionalDias != null ? `, ${cp.idadeGestacionalDias} dias de gestação` : ""}.` : "",
    f.peso.ultimo ? `Peso: ${num(f.peso.ultimo.kg)} kg em ${dataBR(f.peso.ultimo.data)}${f.peso.gmdDesdeEntrada != null ? `; GMD desde a entrada ${num(f.peso.gmdDesdeEntrada, 3)} kg/dia` : ""}. Últimas pesagens: ${f.historicoPesagens.slice(0, 5).map((p) => `${dataBR(p.data)} ${num(p.pesoKg)} kg`).join(", ")}.` : "Sem pesagens.",
    f.historicoEcc?.length ? `ECC mais recente: ${JSON.stringify(f.historicoEcc[0])}.` : "",
    f.observacao ? `Observação do cadastro: ${f.observacao}` : "",
  ];
  return texto(linhas.filter(Boolean).join("\n"));
}
/** Brinco como escrito na plaqueta ou falado: "DEV 021", "dev021" e "DEV-021" são o mesmo. */
const normalizar = (texto: string) => texto.toLowerCase().replace(/[^a-z0-9]/g, "");
async function buscarAnimal(termo: string, ctx: ContextoAssistente) {
  const buscar = (busca: string) => listar({ situacao: "TODOS", comContexto: true, busca, page: 1, pageSize: 5 }, ctx.propriedadeId);
  const direto = await buscar(termo);
  if (direto.itens.length) return direto;
  // Sem acerto direto, procura pelo número e fica com quem tem o mesmo brinco sem a pontuação.
  const numero = termo.match(/\d+/g)?.at(-1);
  if (!numero) return direto;
  const pelos = await listar({ situacao: "TODOS", comContexto: true, busca: numero, page: 1, pageSize: 50 }, ctx.propriedadeId);
  const alvo = normalizar(termo);
  const iguais = pelos.itens.filter((a) => normalizar(a.brinco) === alvo || normalizar(a.brinco).endsWith(alvo));
  return { ...pelos, itens: iguais.length ? iguais : pelos.itens.slice(0, 5) };
}
function rotuloGenitor(g: unknown) {
  if (!g || typeof g !== "object") return "não informado";
  const o = g as { brinco?: string; nome?: string | null; codigo?: string };
  return [o.brinco ?? o.codigo, o.nome].filter(Boolean).join(" ") || "registrado";
}

async function visaoLeite(input: Entrada, ctx: ContextoAssistente) {
  const hoje = hojeLocal(ctx.agora);
  const fim = input.fim ?? hoje;
  const inicio = input.inicio ?? `${fim.slice(0, 7)}-01`;
  if (inicio > fim) throw new AssistenteError("VALIDACAO", "O início deve ser anterior ao fim.");
  const dias = (Date.parse(fim) - Date.parse(inicio)) / 86_400_000;
  const r = await consultarProducaoLeite(ctx.propriedadeId, { inicio, fim, agrupamento: dias > 62 ? "MES" : "DIA", pagina: 1, tamanho: 1 });
  const litros = (v: number | null) => (v == null ? "sem medição" : `${num(v, 0)} L`);
  const grupos = r.grupos.slice(-40).map((g) => `- ${g.periodo.length === 7 ? g.periodo.split("-").reverse().join("/") : dataBR(g.periodo)}: ${litros(g.litros)}${g.vacasOrdenhadas != null ? `, ${g.vacasOrdenhadas} vacas` : ""}${g.mediaPorVaca != null ? `, ${num(g.mediaPorVaca)} L/vaca` : ""}${g.completa ? "" : " (apuração incompleta)"}`);
  const porSitio = "porSitio" in r && r.porSitio && r.porSitio.length > 1 ? `\nPor sítio: ${r.porSitio.map((s) => `${s.nome}: ${litros(s.litros)}`).join("; ")}.` : "";
  return texto([
    `Produção de leite de ${ctx.nomeEscopo} de ${dataBR(inicio)} a ${dataBR(fim)}: ${litros(r.totais.litros)} no total${r.coberturaCompleta ? "" : " (há dias com medições pendentes; o total pode subir)"}.${porSitio}`,
    grupos.length ? `${r.agrupamento === "MES" ? "Por mês" : "Por dia"}:\n${grupos.join("\n")}` : "Nenhum dia de produção registrado no período.",
  ].join("\n"));
}

/** Produção de cada vaca no período: média por dia ordenhado, último dia e a tendência. */
async function visaoLeitePorVaca(input: Entrada, ctx: ContextoAssistente) {
  const hoje = hojeLocal(ctx.agora);
  const fim = input.fim ?? hoje;
  const inicio = input.inicio ?? somarDiasIso(fim, -6);
  if (inicio > fim) throw new AssistenteError("VALIDACAO", "O início deve ser anterior ao fim.");
  if ((Date.parse(fim) - Date.parse(inicio)) / 86_400_000 > 92) throw new AssistenteError("VALIDACAO", "Por vaca, consulte até 93 dias.");
  // Lê as medições de cada vaca direto da folha de ordenha: a consulta da tela as ignora quando
  // o sítio registra pelo tanque, mas o controle leiteiro por vaca continua valendo.
  const medicoes = await prisma.medicaoLeite.findMany({
    where: { participante: { excluidoEm: null, dia: { dataOperacional: { gte: new Date(inicio), lte: new Date(fim) }, ...(ctx.propriedadeId == null ? {} : { propriedadeId: ctx.propriedadeId }) } } },
    select: { estado: true, litros: true, participante: { select: { animalId: true, brinco: true, nome: true, dia: { select: { dataOperacional: true } } } } },
    take: 50_000,
  });
  const porVaca = new Map<string, { brinco: string; nome: string | null; dias: Map<string, number>; pendentes: number }>();
  for (const m of medicoes) {
    const p = m.participante;
    const v = porVaca.get(p.animalId) ?? { brinco: p.brinco, nome: p.nome, dias: new Map(), pendentes: 0 };
    const data = p.dia.dataOperacional.toISOString().slice(0, 10);
    if (m.estado === "MEDIDO" && m.litros != null) v.dias.set(data, (v.dias.get(data) ?? 0) + Number(m.litros));
    else if (m.estado === "PENDENTE") v.pendentes++;
    porVaca.set(p.animalId, v);
  }
  const periodo = `${dataBR(inicio)} a ${dataBR(fim)}`;
  if (!porVaca.size) return texto(`Sem medição de leite por vaca em ${ctx.nomeEscopo} de ${periodo}: nesses dias a ordenha foi registrada só no total do tanque (ou não foi registrada). Tente um período maior.`);
  const vacas = [...porVaca.values()].filter((v) => v.dias.size).map((v) => {
    const dias = [...v.dias].sort(([a], [b]) => a.localeCompare(b));
    const total = dias.reduce((t, [, l]) => t + l, 0);
    const [ultimoDia, ultimoLitros] = dias.at(-1)!;
    return { ...v, media: total / dias.length, diasMedidos: dias.length, primeiro: dias[0][1], ultimoDia, ultimoLitros };
  }).sort((a, b) => a.media - b.media);
  const semMedida = porVaca.size - vacas.length;
  const linhas = vacas.slice(0, 80).map((v) => `- ${v.brinco}${v.nome ? ` (${v.nome})` : ""}: média ${num(v.media)} L/dia em ${v.diasMedidos} dia(s); último ${dataBR(v.ultimoDia)} ${num(v.ultimoLitros)} L${v.diasMedidos > 1 ? `; no 1º dia ${num(v.primeiro)} L` : ""}`);
  return texto([
    `Produção por vaca em ${ctx.nomeEscopo} de ${periodo}: ${vacas.length} vacas com medição, da menor para a maior média diária (soma das ordenhas de cada dia).`,
    ...linhas,
    vacas.length > 80 ? `(mostrando as 80 menores de ${vacas.length})` : "",
    semMedida ? `${semMedida} vaca(s) na ordenha sem nenhuma medição no período.` : "",
    vacas.some((v) => v.pendentes) ? "Há ordenhas com medição pendente no período: a média usa só os dias medidos." : "",
  ].filter(Boolean).join("\n"));
}
const somarDiasIso = (data: string, dias: number) => new Date(Date.parse(`${data}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);

async function visaoAlertas(ctx: ContextoAssistente) {
  const [atencao, proximos] = await Promise.all(["ATENCAO", "PROXIMOS"].map((disposicao) =>
    consultarAlertas(ctx.propriedadeId, consultaAlertasSchema.parse({ disposicao, tamanho: 15 }), ctx.agora)));
  const linhas = (r: typeof atencao) => r.itens.map((g) => `- ${g.titulo}: ${g.animais} animais${g.produtoNome ? ` (${g.produtoNome})` : ""}${g.primeiraData ? ` desde ${dataBR(g.primeiraData)}` : ""}. ${g.motivo}`);
  return texto([
    `Alertas de sanidade e reprodução de ${ctx.nomeEscopo}.`,
    atencao.itens.length ? `Pedem atenção agora (${atencao.totaisFiltrados.animais} animais):\n${linhas(atencao).join("\n")}` : "Nada pedindo atenção agora.",
    proximos.itens.length ? `Próximos dias:\n${linhas(proximos).join("\n")}` : "Nada previsto para os próximos dias.",
  ].join("\n"));
}

export const ferramentaPecuaria: FerramentaAssistente = {
  dominio: "rebanho",
  canais: ["app"],
  permitida: podeConsultarPecuaria,
  spec: {
    type: "function", name: "consultar_pecuaria", strict: true,
    description: "Consulta a Pecuária da fazenda (só leitura). Visões: rebanho = total de animais ativos por categoria e sítio, saídas dos últimos 30 dias e últimos eventos; femeas = quantas fêmeas estão vazias, prenhes, aguardando diagnóstico, aptas, em lactação ou secas; animais = lista de até 30 animais ativos, filtrando por situação reprodutiva/produtiva ou parte do brinco/nome (com peso, GMD, DEL, dias de gestação e tratamentos em curso); animal = ficha de um animal pelo brinco ou nome (idade, raça, pais, partos, pesagens, situação); leite = produção de leite da fazenda em litros num período de até 366 dias (por dia ou por mês, vacas ordenhadas e média por vaca); leite_por_vaca = litros de CADA vaca no período (média por dia, último dia), da menor para a maior, para achar quem produz menos ou mais que X litros, quem caiu, a melhor e a pior; alertas = cuidados de sanidade e reprodução atrasados e dos próximos dias.",
    parameters: {
      type: "object",
      properties: {
        visao: { type: "string", enum: [...VISOES_PECUARIA] },
        animal: { type: ["string", "null"], description: "Brinco ou parte do nome do animal (visões animal e animais); null nas outras." },
        situacaoReprodutiva: { type: ["string", "null"], enum: [...SITUACOES_REPRODUTIVAS, null], description: "Só na visão animais." },
        situacaoProdutiva: { type: ["string", "null"], enum: [...SITUACOES_PRODUTIVAS, null], description: "Só na visão animais." },
        inicio: { type: ["string", "null"], description: "Visões leite e leite_por_vaca: YYYY-MM-DD; null = início do mês do fim (leite) ou 7 dias antes do fim (leite_por_vaca)." },
        fim: { type: ["string", "null"], description: "Visões leite e leite_por_vaca: YYYY-MM-DD; null = hoje." },
      },
      required: ["visao", "animal", "situacaoReprodutiva", "situacaoProdutiva", "inicio", "fim"],
      additionalProperties: false,
    },
  },
  executar: async (args, ctx) => {
    const input = entradaSchema.parse(args);
    if (!podeConsultarPecuaria(ctx)) return RESPOSTA_ACESSO_NEGADO;
    try {
      switch (input.visao) {
        case "rebanho": return await visaoRebanho(ctx);
        case "femeas": return await visaoFemeas(ctx);
        case "animais": return await visaoAnimais(input, ctx);
        case "animal": return await visaoAnimal(input, ctx);
        case "leite": return await visaoLeite(input, ctx);
        case "leite_por_vaca": return await visaoLeitePorVaca(input, ctx);
        case "alertas": return await visaoAlertas(ctx);
      }
    } catch (erro) {
      // Recusa do serviço (período longo demais, animal fora do sítio): a IA corrige e tenta de novo.
      if (erro instanceof RebanhoError && (erro.code === "VALIDACAO" || erro.code === "NAO_ENCONTRADO")) throw new AssistenteError("VALIDACAO", erro.message);
      throw erro;
    }
  },
};
