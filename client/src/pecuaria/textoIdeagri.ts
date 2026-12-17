// Apenas apresentação. O conteúdo original é evidência para conciliação, auditoria e correções.
type Registro = Record<string, unknown>;
const objeto = (v: unknown): v is Registro => v != null && typeof v === "object" && !Array.isArray(v);
const importado = "Registro importado do IDEAGRI";
const assinatura = /"(?:CDREPRODUCAO|CDTIPOREPRODUCAO|CDANIMAL|CDLACTACAO|CDEXAMEANIMAL|CDMEDIDA|CDMAMITE|APLICPROSTAGLANDINA|criasSemReferencia|criaNaoIdentificada|tratamentoHistoricoSemConsumo)"\s*:|"(?:bancoOrigem|origem)"\s*:\s*"IDEAGRI(?:[:"])|\[\s*"IDEAGRI:FAZENDA:/i;

function dataBR(v: unknown) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(v)) return;
  const dia = v.slice(0, 10);
  const data = new Date(dia);
  if (Number.isFinite(data.getTime()) && data.toISOString().startsWith(dia)) return dia.split("-").reverse().join("/");
}

function nota(v: unknown) {
  if (typeof v !== "string") return;
  const s = v.trim();
  if (s && !/^(?:null|undefined)$/i.test(s) && !/^[{[]|SHA-?256|\.FDB\b|IDEAGRI:FAZENDA:/i.test(s) && !assinatura.test(s)) return s;
}

function resumo(x: Registro) {
  const payload = objeto(x.payload) ? x.payload : x;
  const snapshot = objeto(payload.snapshotOrigem) ? payload.snapshotOrigem : payload;
  const r = objeto(snapshot.registro) ? snapshot.registro : objeto(snapshot.original) ? snapshot.original : snapshot;
  const obs = nota(r.OBSERVACAO);
  const partes: (string | undefined)[] = [];
  // Não traduzir códigos de diagnóstico, causas ou produtos em conclusões clínicas.
  if ("CDLACTACAO" in r && !("CDMEDIDA" in r) && !("CDREPRODUCAO" in r)) {
    partes.push(nota(r.OBSFIM) ?? "Encerramento importado do IDEAGRI sem motivo descrito");
  } else if ("CDMAMITE" in r || "tratamentoHistoricoSemConsumo" in x) {
    if (x.tratamentoHistoricoSemConsumo === true) partes.push("Tratamento histórico sem baixa de estoque");
  } else if ("criasSemReferencia" in x || "criaNaoIdentificada" in x || objeto(x.original)) {
    const n = Number(r.NUMCRIA);
    if (Number.isSafeInteger(n) && n > 0) partes.push(n === 1 ? "1 cria informada" : `${n} crias informadas`);
    if (x.criasSemReferencia === true || x.criaNaoIdentificada === true) partes.push("Sem identificação das crias na origem");
  } else if ("CDMEDIDA" in r || "CDEXAMEANIMAL" in r) {
    const valor = r.VALOR ?? r.VALORDOUBLE;
    const texto = typeof valor === "number" ? String(valor) : nota(valor);
    if (texto) partes.push(`Valor registrado: ${/^-?\d+\.\d+$/.test(texto) ? texto.replace(".", ",") : texto}`);
  } else {
    const previsao = dataBR(r.DTPARTOPROVAVEL);
    if (previsao) partes.push(`Previsão de parto em ${previsao}`);
  }
  return [...new Set([...partes, obs].filter(Boolean))].join(" · ") || importado;
}

function referencia(lista: unknown[]) {
  const [fonte, chave] = lista;
  if (typeof fonte !== "string" || typeof chave !== "string") return importado;
  const banco = /^IDEAGRI:FAZENDA:(\d+)$/.exec(fonte)?.[1];
  if (!banco) return importado;
  const [, tipo, numero] = /^(PESO|LEITE|ANIMAL:BAIXA):(\d+)$/.exec(chave) ?? [];
  const nome = tipo === "PESO" ? "Pesagem" : tipo === "LEITE" ? "Controle de leite" : "Baixa";
  return `IDEAGRI · Fazenda ${banco}${numero ? ` · ${nome} nº ${numero}` : ""}`;
}

function textoImportado(s: string) {
  const referencia = /^IDEAGRI:FAZENDA:(\d+):(GESTACAO:DIAGNOSTICO|LACTACAO):(\d+)$/.exec(s);
  if (referencia) return `IDEAGRI · Fazenda ${referencia[1]} · ${referencia[2] === "LACTACAO" ? "Lactação" : "Diagnóstico"} nº ${referencia[3]}`;
  if (/^IDEAGRI fazenda \d+, PRODUTO \d+; FDB SHA-?256 /i.test(s))
    return s.replace(/^IDEAGRI fazenda (\d+), PRODUTO (\d+); FDB SHA-?256 [a-f0-9]+\.?/i, "IDEAGRI · Fazenda $1 · Produto nº $2");
  if (/^IDEAGRI: .+\. Quantidade de crias informada: \d+\./.test(s)) {
    return s.replace(/^IDEAGRI: (.+?)\. Quantidade de crias informada: (\d+)\./, (_, tipo, n) =>
      `${tipo} · ${n === "1" ? "1 cria informada" : n + " crias informadas"}.`)
      .replace(/Identidades das crias conciliadas por referências explícitas do IDEAGRI\./, "Crias identificadas no IDEAGRI.")
      .replace(/Identidade da cria vinculada conforme referência explícita do IDEAGRI\./, "Cria identificada no IDEAGRI.")
      .replace(/Identidades das crias não vinculadas na fonte\./, "Sem vínculo com as crias na origem.")
      .replace(/(\d+) cria\(s\) vinculada\(s\) pela referência explícita ANIMAL\.CDREPRODUCAO; ordem de nascimento não informada\./,
        (_, n) => `${n === "1" ? "1 cria vinculada" : n + " crias vinculadas"}. Ordem de nascimento não informada.`);
  }
  const previsao = /^Previsão de parto informada pelo IDEAGRI: (\d{4}-\d{2}-\d{2})\.?$/.exec(s);
  if (previsao && dataBR(previsao[1])) return `Previsão de parto em ${dataBR(previsao[1])}`;
  if (/^Marco inicial de acompanhamento regularizado a partir de ANIMAL\.DTAPTIDAO=.*do IDEAGRI/.test(s))
    return "Referência cadastral do IDEAGRI, sem confirmação clínica";
  if (/^Substituido pelo registro IDEAGRI:FAZENDA:/.test(s)) return "Substituído por outro registro do IDEAGRI";
  if (/^Carga histórica IDEAGRI; referências genéticas e de protocolo preservadas sem inferir filiação\.$/.test(s))
    return "Tentativa importada sem atribuição de filiação";
  if (/^Carga historica IDEAGRI; tentativa avulsa, sem consumo de estoque, liberacao ou vinculo de protocolo inferido\.$/.test(s))
    return "Tentativa avulsa importada sem baixa de estoque";
  return s.replace(/^Previsão informada no diagnóstico IDEAGRI \d+ de (\d{4}-\d{2}-\d{2})\. Data técnica importada do último registro de edição ou inclusão na origem\.$/,
    (_, dia) => `Previsão informada no diagnóstico de ${dataBR(dia) ?? dia} · IDEAGRI`);
}

export function textoIdeagri(valor: string): string;
export function textoIdeagri<T extends string | null | undefined>(valor: T): string | Exclude<T, string>;
export function textoIdeagri(valor: string | null | undefined) {
  if (!valor) return valor;
  const s = valor.trim();
  if (!/^[{["]/.test(s)) {
    if (!/IDEAGRI/i.test(s)) return valor;
    const legivel = textoImportado(s);
    return legivel === s ? valor : legivel;
  }
  if (!assinatura.test(s.replaceAll('\\"', '"'))) return valor;
  try {
    const bruto: unknown = JSON.parse(s);
    const dados: unknown = typeof bruto === "string" ? JSON.parse(bruto) : bruto;
    if (Array.isArray(dados)) return referencia(dados);
    if (objeto(dados)) return resumo(dados);
  } catch {
    // Mesmo um snapshot incompleto não deve virar a descrição do evento.
  }
  return importado;
}
