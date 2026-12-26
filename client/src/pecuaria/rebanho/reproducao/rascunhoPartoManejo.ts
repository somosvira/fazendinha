import { criaPreenchida, LIMITE_CRIAS, novaCria, type CriaLinha } from "./criasPartoManejo";
import { pesoInvalido } from "./edicaoPlanilhaParto";
import { getHojeISO, formatBRDateISO } from "../../../lib/hoje";
import type { Responsavel } from "../components/CampoResponsavel";
import type { PreviaImpactos } from "../sanidade/impactos-api";
import { camposPartoPayload, dadosPartoVazios, validarDadosParto, validarInicioParto, type DadosParto } from "./PartoCampos";
import { validarPosParto } from "./CelulasPosParto";
import type { CriaInput, PartoInput, PartoRegistrado } from "./api";
import type { ContextoParto, PartoDeclarado } from "./maternidade-api";

export { criaPreenchida, novaCria, type CriaLinha };
export type Destinos = { lotes: string[]; consultando: boolean; erro: boolean };
export type MatrizPartoManejo = { animalId: string; brinco: string; nome?: string | null };
export const SEM_TENTATIVA = "sem-tentativa";
export const SEM_DECLARACAO = "sem-declaracao";
export type DecisaoSecagem = "DATA_DESCONHECIDA" | "SECAGEM_REAL" | "SEM_PERIODO_SECO";
export type Rascunho = {
  data?: string;
  dataContexto?: string;
  contexto?: ContextoParto;
  declaracoes?: PartoDeclarado[];
  vinculo?: string;
  declaracao?: string;
  dados: DadosParto;
  crias: CriaLinha[];
  vinculoManual?: boolean;
  pesosDeclarados?: Record<string, string>;
  observacaoNascimento?: string;
  explicacaoAborto?: string;
  lactacao?: boolean;
  secagem?: DecisaoSecagem;
  secagemSitio?: number;
  secagemData: string;
  secagemHora: string;
  secagemMotivo: string;
  erro?: string;
  pendenciaPosParto?: string;
  previa?: PreviaImpactos;
  motivoImpacto?: string;
  cienciaImpacto?: boolean;
  enviado?: PartoInput;
  salvo?: PartoRegistrado;
};
export type Atualizar = (alteracao: Partial<Rascunho> | ((anterior: Rascunho) => Partial<Rascunho>)) => void;
export function novoRascunho(): Rascunho {
  return { dados: dadosPartoVazios(true), crias: [novaCria()], secagemData: "", secagemHora: "", secagemMotivo: "" };
}
export const nomeMatriz = (matriz: MatrizPartoManejo) => [matriz.brinco, matriz.nome].filter(Boolean).join(" · ");
export const dataBR = (data: string) => formatBRDateISO(data.slice(0, 10));
export function vinculoInicial(contexto?: ContextoParto) {
  return contexto?.tentativas.length === 1 ? contexto.tentativas[0].id
    : contexto?.tentativaVinculadaForaDoSitio ? contexto.gestacao?.tentativaId ?? undefined : undefined;
}

// Valores comuns e sugestões do sistema não iniciam uma linha.
export function temRegistro(r: Rascunho) {
  const d = r.dados;
  return !!(d.desfechoEscolhido || r.data !== undefined || r.vinculoManual || r.declaracao || r.secagem ||
    d.hora || d.induzido || d.dificuldade || d.assistenciaDescricao.trim() || d.observacao.trim() ||
    d.retencaoPlacenta || d.pesoAcao || d.pesoKg.trim() || d.escoreValor.trim() ||
    r.crias.length > 1 || r.crias.some(c => criaPreenchida(c) || c.animalExistenteId));
}

export function exigeLote(c: CriaLinha, destinos: Destinos) {
  return (destinos.consultando || destinos.erro || destinos.lotes.length > 1) && !c.destinoManual && !c.animalExistenteId && c.viva;
}
export function loteCria(c: CriaLinha, destinos: Destinos) {
  if (c.animalExistenteId || !c.viva) return undefined;
  return !c.destinoManual && destinos.lotes.length === 1 ? destinos.lotes[0] : c.loteId;
}
function payloadCria(c: CriaLinha, destinos: Destinos): CriaInput {
  const base = { sexo: c.sexo, viva: c.viva, aptidao: c.aptidao,
    pesoKg: c.pesoTexto?.trim() ? Number(c.pesoTexto.replace(",", ".")) : undefined };
  if (c.animalExistenteId) return { ...base, animalExistenteId: c.animalExistenteId };
  return { ...base, brinco: c.brinco?.trim() || undefined, nome: c.nome?.trim() || undefined, loteId: loteCria(c, destinos) };
}
function normalizar(d: DadosParto, responsavel: Responsavel) {
  return { ...d, responsavel, pesoKg: d.pesoKg.replace(",", "."), observacao: d.observacao.trim(),
    assistenciaDescricao: d.assistenciaDescricao.trim() };
}
export const candidatas = (r: Rascunho, data: string) => (r.declaracoes ?? []).filter(p => p.parto?.status !== "VALIDO" && (!p.referencia || data.startsWith(p.referencia)));

export const manterLactacaoNaData = (r: Rascunho) => Boolean(r.contexto?.partosNaData?.some(p => p.comLactacao));

export function validar(r: Rascunho, data: string, responsavel: Responsavel, destinos: Destinos): string | null {
  if (r.enviado) return null;
  if (!r.dados.desfechoEscolhido) return "Escolha o desfecho do parto.";
  if (r.dados.desfecho === "NASCIMENTO") {
    if (r.crias.length > LIMITE_CRIAS) return `Confira as crias conciliadas. O limite é de ${LIMITE_CRIAS} por parto.`;
    if (r.crias.some(c => c.pendente)) return "Escolha o desfecho de cada cria ou remova a linha extra.";
    if (r.crias.some(c => pesoInvalido(c.pesoTexto))) return "Informe um peso ao nascer maior que zero e até 99.999 kg.";
  }
  if (!data || data > getHojeISO()) return "Informe uma data de parto válida.";
  if (!r.contexto || r.dataContexto !== data || !r.declaracoes) return "Confira novamente o contexto para a data do parto.";
  if (!r.vinculo) return "Confira a tentativa ou confirme o registro sem tentativa.";
  if (candidatas(r, data).length && !r.declaracao) return "Confira a declaração do mesmo parto.";
  if (r.crias.some(c => c.animalExistenteId) && !candidatas(r, data).some(p => p.id === r.declaracao)) return "Confira o vínculo das crias declaradas para a data do parto.";
  if (r.dados.desfecho === "ABORTO" && !manterLactacaoNaData(r) && r.lactacao == null) return "Informe se o aborto inicia uma lactação.";
  if (r.contexto.lactacaoAnterior && (r.dados.desfecho !== "ABORTO" || r.lactacao || r.secagem === "SECAGEM_REAL")) {
    if (!r.secagem) return "Confira o encerramento da lactação anterior.";
    if (r.secagem === "SECAGEM_REAL" && (!r.secagemData || r.secagemData > data || r.secagemData < r.contexto.lactacaoAnterior.inicio.slice(0, 10))) return "Informe a data real de secagem entre o início da lactação e o parto.";
    if (r.dados.desfecho === "ABORTO" && r.lactacao && r.secagem !== "SECAGEM_REAL") return "Informe a data real de secagem anterior ao aborto.";
    if (r.secagem === "SECAGEM_REAL" && r.secagemData === data && (!r.secagemHora || !r.dados.hora || r.secagemHora >= r.dados.hora)) return "Na mesma data, informe os dois horários. A secagem deve ocorrer antes do parto.";
    if (r.secagem !== "DATA_DESCONHECIDA" && r.secagemMotivo.trim().length < 5) return "Informe o motivo da decisão sobre a lactação anterior.";
  }
  const dados = normalizar(r.dados, responsavel);
  return validarInicioParto(dados, r.crias, r.crias.some(c => exigeLote(c, destinos)))
    ?? validarPosParto(r.dados, data)
    ?? r.pendenciaPosParto
    ?? validarDadosParto(dados)?.replace(" na aba Pós-parto", "")
    ?? null;
}

// Recalcular erros locais quando mudam os dados comuns ou o grupo evita
// manter uma pendência após remover a outra matriz com o mesmo brinco.
export function validarGrupo(preenchidos: MatrizPartoManejo[], rascunhos: Record<string, Rascunho>,
  data: string, responsavel: Responsavel, destinos: Destinos) {
  const erros = new Map<string, string>();
  const brincos = new Map<string, string>();
  for (const { animalId } of preenchidos) {
    const r = rascunhos[animalId];
    const erro = validar(r, r.data ?? data, responsavel, destinos);
    if (erro) erros.set(animalId, erro);
    if (r.enviado || r.dados.desfecho !== "NASCIMENTO") continue;
    for (const cria of r.crias) {
      const brinco = cria.brinco?.trim().toLocaleLowerCase("pt-BR");
      if (!brinco) continue;
      const anterior = brincos.get(brinco);
      if (anterior) {
        const aviso = `Brinco ${brinco} repetido no grupo.`;
        erros.set(anterior, aviso);
        erros.set(animalId, aviso);
      }
      brincos.set(brinco, animalId);
    }
  }
  return erros;
}

export function preparar(r: Rascunho, animalId: string, propriedadeId: number, data: string, responsavel: Responsavel, destinos: Destinos): PartoInput {
  const contexto = r.contexto!;
  const declaracao = candidatas(r, data).find(p => p.id === r.declaracao);
  const anterior = contexto.lactacaoAnterior;
  const lactacaoAnterior = anterior && r.secagem && (r.dados.desfecho !== "ABORTO" || r.lactacao || r.secagem === "SECAGEM_REAL") ? {
    id: anterior.id, versaoEsperada: anterior.versao,
    ...(r.secagem === "SECAGEM_REAL" ? { decisao: r.secagem, propriedadeId: r.secagemSitio ?? propriedadeId, data: r.secagemData, horario: r.secagemHora || null, motivo: r.secagemMotivo.trim() }
      : r.secagem === "SEM_PERIODO_SECO" ? { decisao: r.secagem, motivo: r.secagemMotivo.trim() } : { decisao: r.secagem }),
  } : undefined;
  return {
    chave: crypto.randomUUID(), animalId, propriedadeId, data,
    ...camposPartoPayload(normalizar(r.dados, responsavel), data, r.previa?.exigeConfirmacao && r.cienciaImpacto ? { revisao: r.previa.revisao, motivo: r.motivoImpacto!.trim() } : undefined),
    gestacaoId: contexto.gestacao?.id,
    ...(contexto.partosNaData?.length ? { partosConferidosNaData: contexto.partosNaData } : {}),
    previsaoPartoConferida: contexto.gestacao?.previsaoParto?.slice(0, 10) ?? null,
    ...(r.vinculo === SEM_TENTATIVA ? { semTentativa: true } : { tentativaConfirmadaId: r.vinculo }),
    declaracaoId: declaracao?.id, declaracaoVersao: declaracao?.versao,
    crias: r.dados.desfecho === "ABORTO" ? [] : r.crias.map(c => payloadCria(c, destinos)),
    ...(r.dados.desfecho === "ABORTO" ? { iniciarLactacao: manterLactacaoNaData(r) ? false : r.lactacao } : {}),
    lactacaoAnterior: contexto.lactacaoAnterior === null ? null : lactacaoAnterior,
  };
}
