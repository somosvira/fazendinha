// Caixa de arremates: formato da leitura de um documento (IA) e consolidação de vários documentos do mesmo
// arremate numa proposta "Para conferir". Puro, sem banco nem rede. O conteúdo lido é DADO: nada aqui
// executa instruções vindas do documento. Ver docs/pecuaria/planos/leiloes-caixa-arremates.md.
import { z } from "zod";

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const textoOuNulo = z.string().trim().max(200).nullable();

export const CAMPOS_EVIDENCIA = [
  "leilao.nome", "leilao.data", "leilao.lote", "leilao.leiloeira", "leilao.vendedor", "leilao.numeroNota",
  "animal.nome", "animal.registro", "animal.sexo", "animal.nascimento",
  "valores.lanceParcela", "valores.parcelas", "valores.comissaoPct", "valores.total", "plano", "compradores",
  "objeto", "genetica.doadora", "genetica.touro", "genetica.previsao", "genetica.quantidade",
] as const;
export const OBJETOS = ["ANIMAL", "PRENHEZ", "ASPIRACAO", "EMBRIOES"] as const;
export type ObjetoArremate = (typeof OBJETOS)[number];
const genitorLido = z.object({ nome: textoOuNulo, registro: z.string().trim().max(60).nullable() });
export type CampoEvidencia = (typeof CAMPOS_EVIDENCIA)[number];

export const extracaoSchema = z.object({
  tipoDocumento: z.enum(["NOTA_LEILAO", "CONTRATO", "CARTA_ARREMATE", "BOLETO", "CONFIRMACAO", "OUTRO"]),
  leilao: z.object({
    nome: textoOuNulo, data: dataIso.nullable(), lote: z.string().trim().max(40).nullable(),
    leiloeiraNome: textoOuNulo, leiloeiraDocumento: z.string().trim().max(30).nullable(),
    vendedor: textoOuNulo, numeroNota: z.string().trim().max(60).nullable(),
  }),
  animal: z.object({ nome: textoOuNulo, registro: z.string().trim().max(60).nullable(), sexo: z.enum(["F", "M"]).nullable(), nascimento: dataIso.nullable() }),
  valores: z.object({
    lanceParcela: z.number().positive().max(99_999_999).nullable(), parcelas: z.number().int().min(1).max(120).nullable(),
    comissaoPct: z.number().min(0).max(20).nullable(), total: z.number().positive().nullable(),
  }),
  plano: z.array(z.object({
    quantidade: z.number().int().min(1).max(120), diasAposLeilao: z.number().int().min(0).max(3650).nullable().default(null),
    vencimento: dataIso.nullable().default(null), mensal: z.boolean(),
  })).max(40),
  compradores: z.array(z.object({ nome: z.string().trim().min(1).max(160), documento: z.string().trim().max(30).nullable(), percentual: z.number().min(0).max(100).nullable() })).max(20),
  evidencias: z.array(z.object({ campo: z.enum(CAMPOS_EVIDENCIA), confianca: z.enum(["alta", "media", "baixa"]), trecho: z.string().max(300) })).max(60),
  // Ativos de genética (entrega 4). Leituras gravadas antes não têm estes campos: padrão null (= animal).
  objeto: z.enum(OBJETOS).nullable().default(null),
  genetica: z.object({
    doadora: genitorLido, touro: genitorLido, previsaoParto: dataIso.nullable(), sexoPrevisto: z.enum(["F", "M"]).nullable(),
    quantidade: z.number().int().min(1).max(500).nullable(), estado: z.enum(["VITRIFICADO", "FRESCO"]).nullable(),
    laboratorio: textoOuNulo, dataAspiracao: dataIso.nullable(),
  }).nullable().default(null),
});
export type ExtracaoDocumento = z.infer<typeof extracaoSchema>;

export type Origem = "lido" | "faltando" | "conferir";
export type ParceiroRef = { id: string; nome: string; documento: string | null; papeis: string[] };
export type CompradorProposta = { nome: string; documento: string | null; percentual: number | null; papel: "NOS" | "SOCIO" | "NOVO"; parceiroId?: string };
export type GeneticaProposta = {
  doadora: { nome: string; registro: string | null } | null; touro: { nome: string; registro: string | null } | null;
  previsaoParto: string | null; sexoPrevisto: "F" | "M" | null; quantidade: number | null;
  estado: "VITRIFICADO" | "FRESCO" | null; laboratorio: string | null; dataAspiracao: string | null;
};
export type CamposProposta = {
  tipos: ExtracaoDocumento["tipoDocumento"][];
  /** O que foi arrematado. Propostas gravadas antes da entrega 4 não têm: tratar como ANIMAL. */
  objeto?: ObjetoArremate;
  genetica?: GeneticaProposta | null;
  leilao: { nome: string | null; data: string | null; lote: string | null; leiloeiraNome: string | null; leiloeiraDocumento: string | null; leiloeiraId?: string; vendedorNome: string | null; vendedorId?: string; numeroNota: string | null };
  animal: { nome: string | null; registro: string | null; sexo: "F" | "M" | null; nascimento: string | null };
  valores: { lanceParcela: number | null; parcelas: number | null; comissaoPct: number | null };
  plano: { quantidade: number; vencimento: string; mensal: boolean }[] | null;
  compradores: CompradorProposta[];
  origens: Partial<Record<CampoEvidencia, Origem>>;
  avisos: string[];
  chaveDedupe: string | null;
};

const OBRIGATORIOS_BASE: CampoEvidencia[] = ["leilao.nome", "leilao.data", "leilao.lote", "leilao.leiloeira", "valores.lanceParcela", "valores.parcelas"];
const OBRIGATORIOS_OBJETO: Record<ObjetoArremate, CampoEvidencia[]> = {
  ANIMAL: ["animal.nome", "animal.sexo", "animal.nascimento"],
  PRENHEZ: ["genetica.doadora", "genetica.touro", "genetica.previsao"],
  ASPIRACAO: ["genetica.doadora"],
  EMBRIOES: ["genetica.doadora", "genetica.touro", "genetica.quantidade"],
};
const ROTULO: Partial<Record<CampoEvidencia, string>> = {
  "leilao.nome": "nome do leilão", "leilao.data": "data do leilão", "leilao.lote": "lote", "leilao.leiloeira": "leiloeira", "leilao.vendedor": "vendedor",
  "animal.nome": "nome do animal", "animal.registro": "registro", "animal.sexo": "sexo", "animal.nascimento": "nascimento",
  "valores.lanceParcela": "lance por parcela", "valores.parcelas": "número de parcelas", "valores.comissaoPct": "comissão",
  objeto: "tipo do lote", "genetica.doadora": "doadora", "genetica.touro": "touro", "genetica.previsao": "previsão de parto", "genetica.quantidade": "quantidade de embriões",
};
const NOME_OBJETO: Record<ObjetoArremate, string> = { ANIMAL: "animal", PRENHEZ: "prenhez", ASPIRACAO: "aspiração", EMBRIOES: "embriões" };

export const somenteDigitos = (texto: string | null | undefined) => (texto ?? "").replace(/\D/g, "");
export function normalizarNome(nome: string | null | undefined): string {
  return (nome ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(ltda|me|eireli|epp|sa|s a|cia)\b/g, " ").replace(/\s+/g, " ").trim();
}

export function chaveDedupe(leiloeira: string | null, data: string | null, lote: string | null): string | null {
  const nome = normalizarNome(leiloeira), l = (lote ?? "").trim();
  return nome && data && l ? `${nome}|${data}|${l.toLowerCase()}` : null;
}

const somarDias = (iso: string, dias: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
// Espaço comum (e não o não separável do Intl) nas mensagens de aviso.
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");

function acharParceiro(parceiros: ParceiroRef[], nome: string | null, documento: string | null): ParceiroRef | undefined {
  const doc = somenteDigitos(documento);
  if (doc) { const porDoc = parceiros.find((p) => somenteDigitos(p.documento) === doc); if (porDoc) return porDoc; }
  const n = normalizarNome(nome);
  return n ? parceiros.find((p) => normalizarNome(p.nome) === n) : undefined;
}

/** Junta as leituras de documentos do mesmo arremate. O campo vem do documento com maior confiança. */
export function consolidarProposta(extracoes: ExtracaoDocumento[], ctx: { documentosNos: string[]; parceiros: ParceiroRef[] }): CamposProposta {
  const origens: CamposProposta["origens"] = {};
  const avisos: string[] = [];
  const peso = { alta: 3, media: 2, baixa: 1 } as const;
  const confianca = (e: ExtracaoDocumento, campo: CampoEvidencia) => e.evidencias.find((x) => x.campo === campo)?.confianca ?? "media";

  let obrigatorios = OBRIGATORIOS_BASE;
  function escolher<T>(campo: CampoEvidencia, ler: (e: ExtracaoDocumento) => T | null, formatar: (v: T) => string = String): T | null {
    const candidatos = extracoes.map((e) => ({ v: ler(e), c: confianca(e, campo) })).filter((x): x is { v: T; c: "alta" | "media" | "baixa" } => x.v !== null && x.v !== undefined && x.v !== "");
    if (!candidatos.length) { if (obrigatorios.includes(campo)) origens[campo] = "faltando"; return null; }
    const distintos = [...new Set(candidatos.map((x) => formatar(x.v)))];
    const melhor = [...candidatos].sort((a, b) => peso[b.c] - peso[a.c])[0];
    if (distintos.length > 1) {
      origens[campo] = "conferir";
      avisos.push(`Os documentos divergem em ${ROTULO[campo] ?? campo}: ${distintos.join(" × ")}`);
    } else origens[campo] = melhor.c === "baixa" ? "conferir" : "lido";
    return melhor.v;
  }

  // O tipo do lote vem antes: ele decide o que é obrigatório (os dados do animal só valem para Animal).
  const objetoLido = escolher("objeto", (e) => e.objeto, (v) => NOME_OBJETO[v]);
  const objeto: ObjetoArremate = objetoLido ?? "ANIMAL";
  obrigatorios = [...OBRIGATORIOS_BASE, ...OBRIGATORIOS_OBJETO[objeto]];
  const leilaoData = escolher("leilao.data", (e) => e.leilao.data);
  const leiloeiraNome = escolher("leilao.leiloeira", (e) => e.leilao.leiloeiraNome);
  const leiloeiraDocumento = extracoes.map((e) => e.leilao.leiloeiraDocumento).find(Boolean) ?? null;
  const vendedorNome = escolher("leilao.vendedor", (e) => e.leilao.vendedor);
  const leilao: CamposProposta["leilao"] = {
    nome: escolher("leilao.nome", (e) => e.leilao.nome), data: leilaoData, lote: escolher("leilao.lote", (e) => e.leilao.lote),
    leiloeiraNome, leiloeiraDocumento, vendedorNome, numeroNota: escolher("leilao.numeroNota", (e) => e.leilao.numeroNota),
  };
  const leiloeira = acharParceiro(ctx.parceiros, leiloeiraNome, leiloeiraDocumento);
  if (leiloeira) leilao.leiloeiraId = leiloeira.id;
  const vendedor = acharParceiro(ctx.parceiros, vendedorNome, null);
  if (vendedor) leilao.vendedorId = vendedor.id;

  const genitor = (g: { nome: string | null; registro: string | null } | undefined) => (g?.nome ? { nome: g.nome, registro: g.registro } : null);
  const genetica: GeneticaProposta | null = objeto === "ANIMAL" ? null : {
    doadora: escolher("genetica.doadora", (e) => genitor(e.genetica?.doadora), (v) => v.nome),
    touro: escolher("genetica.touro", (e) => genitor(e.genetica?.touro), (v) => v.nome),
    previsaoParto: objeto === "PRENHEZ" ? escolher("genetica.previsao", (e) => e.genetica?.previsaoParto ?? null) : null,
    sexoPrevisto: extracoes.map((e) => e.genetica?.sexoPrevisto).find(Boolean) ?? null,
    quantidade: objeto === "EMBRIOES" ? escolher("genetica.quantidade", (e) => e.genetica?.quantidade ?? null) : null,
    estado: extracoes.map((e) => e.genetica?.estado).find(Boolean) ?? null,
    laboratorio: extracoes.map((e) => e.genetica?.laboratorio).find(Boolean) ?? null,
    dataAspiracao: extracoes.map((e) => e.genetica?.dataAspiracao).find(Boolean) ?? null,
  };

  const animal: CamposProposta["animal"] = {
    nome: escolher("animal.nome", (e) => e.animal.nome), registro: escolher("animal.registro", (e) => e.animal.registro),
    sexo: escolher("animal.sexo", (e) => e.animal.sexo), nascimento: escolher("animal.nascimento", (e) => e.animal.nascimento),
  };
  const valores: CamposProposta["valores"] = {
    lanceParcela: escolher("valores.lanceParcela", (e) => e.valores.lanceParcela, brl),
    parcelas: escolher("valores.parcelas", (e) => e.valores.parcelas),
    comissaoPct: escolher("valores.comissaoPct", (e) => e.valores.comissaoPct, (v) => `${v}%`),
  };

  // Plano em grupos: do primeiro documento que o traz; datas relativas ao leilão viram datas.
  const fontePlano = extracoes.find((e) => e.plano.length);
  let plano: CamposProposta["plano"] = null;
  if (fontePlano) {
    const grupos = fontePlano.plano.map((g) => ({ quantidade: g.quantidade, vencimento: g.vencimento ?? (leilaoData && g.diasAposLeilao != null ? somarDias(leilaoData, g.diasAposLeilao) : null), mensal: g.mensal }));
    if (grupos.every((g) => g.vencimento)) { plano = grupos as CamposProposta["plano"]; origens.plano = "lido"; } else origens.plano = "conferir";
    if (plano && valores.parcelas && plano.reduce((s, g) => s + g.quantidade, 0) !== valores.parcelas) { origens.plano = "conferir"; avisos.push("O plano de parcelas do documento não soma o número de parcelas."); }
  }

  // Arrematantes: prefere carta/nota/contrato; "nós" pelos CPF/CNPJ cadastrados.
  const fonteCompradores = [...extracoes].sort((a, b) => Number(b.tipoDocumento !== "CONFIRMACAO") - Number(a.tipoDocumento !== "CONFIRMACAO")).find((e) => e.compradores.length);
  const nos = new Set(ctx.documentosNos.map(somenteDigitos).filter(Boolean));
  const compradores: CompradorProposta[] = (fonteCompradores?.compradores ?? []).map((c) => {
    const doc = somenteDigitos(c.documento);
    if (doc && nos.has(doc)) return { nome: c.nome, documento: c.documento, percentual: c.percentual, papel: "NOS" };
    const p = acharParceiro(ctx.parceiros, c.nome, c.documento);
    return p ? { nome: c.nome, documento: c.documento, percentual: c.percentual, papel: "SOCIO", parceiroId: p.id } : { nome: c.nome, documento: c.documento, percentual: c.percentual, papel: "NOVO" };
  });
  if (!compradores.length) avisos.push("O documento não lista arrematantes; considerado compra só nossa.");
  else {
    origens.compradores = "lido";
    if (!compradores.some((c) => c.papel === "NOS")) { origens.compradores = "conferir"; avisos.push("Nenhum arrematante bate com os CPF/CNPJ cadastrados como nossos. Confira quem é \"nós\"."); }
    const soma = compradores.reduce((s, c) => s + (c.percentual ?? 0), 0);
    if (compradores.length > 1 && Math.abs(soma - 100) > 0.0001) { origens.compradores = "conferir"; avisos.push(`Os percentuais do documento somam ${soma.toLocaleString("pt-BR")}%.`); }
  }

  return {
    tipos: extracoes.map((e) => e.tipoDocumento), objeto, genetica, leilao, animal, valores, plano, compradores, origens, avisos,
    chaveDedupe: chaveDedupe(leiloeiraNome, leilaoData, leilao.lote),
  };
}
