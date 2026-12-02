// API da área Leilões (/api/leiloes). Mesmo formato de erro do Rebanho: `campo` aponta o input.
import { comPropriedade } from "../propriedadeScope";

export class LeiloesApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public campo?: string) {
    super(message);
    this.name = "LeiloesApiError";
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const resposta = await fetch(`/api/leiloes${path}`, {
    ...init,
    // FormData define o próprio content-type (multipart com boundary).
    headers: comPropriedade({ ...(init?.body && !(init.body instanceof FormData) ? { "content-type": "application/json" } : {}), ...((init?.headers as Record<string, string>) ?? {}) }),
  });
  const corpo = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new LeiloesApiError(corpo.error ?? `Erro HTTP ${resposta.status}`, resposta.status, corpo.code, corpo.campo);
  return corpo as T;
}

export type PapelParceiroLeilao = string;
export type OpcoesLeiloes = {
  parceiros: { id: string; nome: string; papeis: PapelParceiroLeilao[] }[];
  centrosCusto: { id: string; nome: string }[];
  categorias: { id: string; nome: string; usoGenetico?: boolean }[];
};

export type GenitorRef = { animalId: string } | { genitorExternoId: string } | { novo: { nome: string; registro?: string | null } };
export type CotaEnvio = { propria: true; percentual: string } | { parceiroId: string; percentual: string };

export type RegistrarArremateEnvio = {
  chave?: string;
  propostaId?: string;
  /** Sítio onde gravar; sem ele vale o escopo de escrita da sessão. */
  propriedadeId?: number;
  leilao: { nome: string; data: string; lote: string; leiloeiraId: string; vendedorId?: string | null; numeroNota?: string | null };
  animal?:
    | { destino: "SITIO"; registro?: string | null; dados: { brinco: string; nome?: string | null; sexo: "F" | "M"; dataNascimento: string; aptidao: "LEITE" | "CORTE" | "REPRODUCAO"; papelReprodutivo?: "NENHUM" | "RECEPTORA" | "DOADORA" } }
    | { destino: "FORA"; custodianteId: string; nome: string; sexo: "F" | "M"; registro?: string | null };
  /** Ativo de genética arrematado (no lugar de `animal`). */
  ativo?:
    | {
      tipo: "PRENHEZ";
      doadora: GenitorRef;
      touro: GenitorRef;
      previsaoParto: string;
      sexoPrevisto?: "F" | "M" | null;
      receptora: { onde: "FORA"; custodianteId: string } | { onde: "SITIO"; dados: { brinco: string; sexo: "F"; dataNascimento: string; aptidao: "LEITE" | "CORTE" | "REPRODUCAO" } };
    }
    | { tipo: "ASPIRACAO"; doadora: GenitorRef; touro: GenitorRef | null; dataPrevista?: string | null; local?: string | null }
    | { tipo: "EMBRIOES"; doadora: GenitorRef; touro: GenitorRef; quantidade: number; estado: "VITRIFICADO" | "FRESCO"; local?: string | null };
  lance: { valorParcela: number; parcelas: number; comissaoPct: number };
  pagamento: { primeiroVencimento?: string; frequencia: "MENSAL" | "SEMANAL"; comissaoVencimento?: string | null; grupos?: { quantidade: number; vencimento: string; mensal: boolean }[] };
  cotas: CotaEnvio[] | null;
  categoriaId?: string | null;
  centroCustoId: string;
};

export type ArremateResumo = {
  id: string; leilao: string; data: string; lote: string; leiloeira: string;
  objeto: "ANIMAL" | "PRENHEZ" | "ASPIRACAO" | "EMBRIOES"; ativoId: string | null;
  animal: { animalId: string | null; nome: string };
  condominioId: string | null; nossaParte: string | null;
  operacao: { id: string; numero: number; status: string };
  notaCheia?: string; nossoValor?: string;
};

export type Condominio = {
  id: string;
  propriedadeId: number;
  alvo: { tipo: "ANIMAL" | "PRENHEZ" | "ASPIRACAO" | "EMBRIOES"; nome: string; ativoId?: string };
  animal: { animalId: string | null; nome: string; brinco: string | null; sexo: "F" | "M" | null; registro: string | null };
  onde: { tipo: "SITIO" | "FORA"; nome: string };
  nossaParte: string | null;
  socios: { nome: string; parceiroId: string | null; percentual: string; propria: boolean }[];
  desde: string; vigenteDesde: string | null; encerradoEm: string | null;
  pagas: number; totalParcelas: number;
  origem: null | {
    leilao: string; data: string; lote: string; numeroNota: string | null; leiloeira: string; vendedor: string | null;
    parcelas: number; comissaoPct: string; operacao: { id: string; numero: number; status: string };
    notaCheia?: string; lanceParcela?: string;
  };
  historico: { id: string; origem: string; vigenteDesde: string; vigenteAte: string | null; motivo: string | null; autor: string | null; criadoEm: string; cotas: { nome: string; percentual: string; propria: boolean }[] }[];
  investido?: string | null; aPagar?: string; proximasParcelas?: { numero: number | null; total: number; vencimento: string; valor: string; descricao: string }[];
};

export const opcoesLeiloes = () => req<OpcoesLeiloes>("/opcoes");
export const criarParceiroLeilao = (input: { nome: string; papel: "SOCIO_CONDOMINIO" | "FORNECEDOR"; documento?: string | null }) =>
  req<{ id: string; nome: string; papeis: string[] }>("/parceiros", { method: "POST", body: JSON.stringify(input) });
export const registrarArremate = (input: RegistrarArremateEnvio) =>
  req<{ arremateId: string; operacaoId: string; condominioId: string | null }>("/arremates", { method: "POST", body: JSON.stringify(input) });
export const listarArremates = () => req<ArremateResumo[]>("/arremates");
export const listarCondominios = (situacao: "ativos" | "encerrados" | "todos" = "ativos") => req<Condominio[]>(`/condominios?situacao=${situacao}`);
export const buscarCondominio = (id: string) => req<Condominio>(`/condominios/${id}`);
export const ajustarComposicao = (id: string, input: { propriedadeId?: number; vigenteDesde: string; motivo: string; cotas: CotaEnvio[] }) =>
  req<Condominio>(`/condominios/${id}/composicoes`, { method: "POST", body: JSON.stringify(input) });

// ---------- ativos de genética ----------
export type TipoAtivo = "PRENHEZ" | "ASPIRACAO" | "EMBRIOES";
export type DecisaoDono = { modo: "HERDAR" | "NOS" | "AJUSTAR"; cotas?: CotaEnvio[]; motivo?: string | null };
export type AtivoGenetico = {
  id: string; tipo: TipoAtivo; situacao: "PENDENTE" | "CONCLUIDO" | "PERDIDO" | "CANCELADO"; descricao: string;
  doadora: string | null; touro: string | null;
  origem: { leilao: string; lote: string; data: string } | null;
  origemAtivo: { id: string; descricao: string } | null;
  local: { tipo: "SITIO"; nome: string; receptoraId: string | null } | { tipo: "FORA"; nome: string };
  previsao: string | null; sexoPrevisto: "F" | "M" | null;
  prazo: { atrasada: boolean; diasAtraso: number; diasParaParto: number | null } | null;
  condominioId: string | null; nossaParte: string | null;
  socios: { nome: string; parceiroId: string | null; percentual: string; propria: boolean }[];
  cria: { animalId: string | null; nome: string | null } | null;
  encerradoEm: string | null; motivoEncerramento: string | null;
  quantidade: number; disponivel: number; estadoEmbrioes: "VITRIFICADO" | "FRESCO" | null; laboratorio: string | null; gerados: number;
  /** Lote recebido no sítio: o material genético no estoque (o disponível passa a ser o saldo). */
  material: { id: string; nome: string } | null;
  investido?: string | null;
};
export type ContagemAtivos = { PRENHEZ: { total: number; atrasadas: number }; ASPIRACAO: { total: number }; EMBRIOES: { total: number; lotes: number } };
export const listarAtivos = (tipo: TipoAtivo, situacao: "pendentes" | "concluidos" | "todos" = "pendentes") =>
  req<{ itens: AtivoGenetico[]; contagem: ContagemAtivos }>(`/ativos?tipo=${tipo}&situacao=${situacao}`);
export type NascimentoEnvio = {
  data: string; sexo: "F" | "M"; nome?: string | null;
  destino: { onde: "SITIO"; brinco: string; registro?: string | null } | { onde: "FORA"; custodianteId: string };
  dono: DecisaoDono;
};
export const registrarNascimentoAtivo = (id: string, envio: NascimentoEnvio) =>
  req<{ criaAnimalId: string | null; criaGenitorExternoId: string | null; condominioId: string | null }>(`/ativos/${id}/nascimento`, { method: "POST", body: JSON.stringify(envio) });
export type ResultadoAspiracaoEnvio = {
  data: string; touro?: GenitorRef | null; viaveis: number;
  frescos?: { quantidade: number; custodianteId: string; previsaoParto?: string | null };
  vitrificados?: { quantidade: number; local?: string | null };
  dono: DecisaoDono;
};
export const registrarResultadoAspiracao = (id: string, envio: ResultadoAspiracaoEnvio) =>
  req<{ prenhezes: string[]; loteId: string | null }>(`/ativos/${id}/resultado`, { method: "POST", body: JSON.stringify(envio) });
export type TransferenciaEnvio = { data: string; quantidade: number; custodianteId: string; previsaoParto?: string | null; dono: DecisaoDono };
export const transferirEmbrioes = (id: string, envio: TransferenciaEnvio) =>
  req<{ prenhezes: string[]; disponivel: number }>(`/ativos/${id}/transferencia`, { method: "POST", body: JSON.stringify(envio) });
export const receberLoteNoSitio = (id: string, envio: { data: string; categoriaId: string }) =>
  req<{ materialId: string; produtoId: string; quantidade: number }>(`/ativos/${id}/recebimento`, { method: "POST", body: JSON.stringify(envio) });
export const registrarPerdaAtivo = (id: string, envio: { data: string; motivo: string; observacao?: string | null }) =>
  req<{ ok: true }>(`/ativos/${id}/perda`, { method: "POST", body: JSON.stringify(envio) });
export type OrigemHerancaCria = { tipo: "PRENHEZ" | "LOTE" | "DOADORA" | "MAE"; descricao: string; cotas: { propria: boolean; parceiroId: string | null; percentual: string; nome: string }[] };
/** Prévia da herança no parto (rota da Pecuária). */
/** Sem a área Leilões o servidor só informa se a cria herda sócios (`herdaSocios`), sem nomes nem percentuais. */
export async function previaHerancaCria(q: { animalId: string; data: string; gestacaoId?: string | null }): Promise<{ origem: OrigemHerancaCria | null; herdaSocios?: boolean }> {
  const params = new URLSearchParams({ animalId: q.animalId, data: q.data, ...(q.gestacaoId ? { gestacaoId: q.gestacaoId } : {}) });
  const r = await fetch(`/api/pecuaria/rebanho/reproducao/heranca-cria?${params}`, { headers: comPropriedade({}) });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new LeiloesApiError(corpo.error ?? `Erro HTTP ${r.status}`, r.status, corpo.code, corpo.campo);
  return corpo;
}

// ---------- caixa de arremates ----------
export type OrigemCampo = "lido" | "faltando" | "conferir";
export type CampoProposta =
  | "leilao.nome" | "leilao.data" | "leilao.lote" | "leilao.leiloeira" | "leilao.vendedor" | "leilao.numeroNota"
  | "animal.nome" | "animal.registro" | "animal.sexo" | "animal.nascimento"
  | "valores.lanceParcela" | "valores.parcelas" | "valores.comissaoPct" | "valores.total" | "plano" | "compradores"
  | "objeto" | "genetica.doadora" | "genetica.touro" | "genetica.previsao" | "genetica.quantidade";
export type ObjetoArremate = "ANIMAL" | "PRENHEZ" | "ASPIRACAO" | "EMBRIOES";
export type GeneticaProposta = {
  doadora: { nome: string; registro: string | null } | null; touro: { nome: string; registro: string | null } | null;
  previsaoParto: string | null; sexoPrevisto: "F" | "M" | null; quantidade: number | null;
  estado: "VITRIFICADO" | "FRESCO" | null; laboratorio: string | null; dataAspiracao: string | null;
};
export type CompradorProposta = { nome: string; documento: string | null; percentual: number | null; papel: "NOS" | "SOCIO" | "NOVO"; parceiroId?: string };
export type CamposProposta = {
  tipos: string[];
  /** Ausente nas propostas lidas antes da entrega 4: tratar como ANIMAL. */
  objeto?: ObjetoArremate;
  genetica?: GeneticaProposta | null;
  leilao: { nome: string | null; data: string | null; lote: string | null; leiloeiraNome: string | null; leiloeiraDocumento: string | null; leiloeiraId?: string; vendedorNome: string | null; vendedorId?: string; numeroNota: string | null };
  animal: { nome: string | null; registro: string | null; sexo: "F" | "M" | null; nascimento: string | null };
  valores: { lanceParcela: number | null; parcelas: number | null; comissaoPct: number | null };
  plano: { quantidade: number; vencimento: string; mensal: boolean }[] | null;
  compradores: CompradorProposta[];
  origens: Partial<Record<CampoProposta, OrigemCampo>>;
  avisos: string[];
  chaveDedupe: string | null;
};
export type SituacaoProposta = "PARA_CONFERIR" | "REGISTRADA" | "DESCARTADA" | "ILEGIVEL";
export type DocumentoProposta = { id: string; nome: string; tipo: string | null; origem: "UPLOAD" | "EMAIL" };
export type PropostaResumo = {
  id: string; situacao: SituacaoProposta; criadoEm: string; motivo: string | null; arremateId: string | null;
  leilao: { nome: string | null; data: string | null; lote: string | null; leiloeiraNome: string | null };
  animal: { nome: string | null; registro: string | null };
  /** O que foi arrematado e como a linha o descreve (o animal ou "Prenhez Doadora × Touro"). */
  objeto?: ObjetoArremate; item?: string | null;
  valores: CamposProposta["valores"] | null;
  compradores: number; pendencias: number; avisos: number;
  documentos: DocumentoProposta[];
};
export type PropostaDetalhe = {
  id: string; propriedadeId: number; situacao: SituacaoProposta; criadoEm: string; motivo: string | null; arremateId: string | null;
  campos: CamposProposta;
  documentos: (DocumentoProposta & { mimeType: string; erroLeitura: string | null; criadoEm: string })[];
};

export const enviarDocumento = (arquivo: File) => {
  const form = new FormData();
  form.set("arquivo", arquivo, arquivo.name);
  return req<{ propostaId: string; situacao: SituacaoProposta; duplicado: boolean }>("/documentos", { method: "POST", body: form });
};
export const listarPropostas = (situacao: "abertas" | "todas" = "abertas") => req<PropostaResumo[]>(`/propostas?situacao=${situacao}`);
export const buscarProposta = (id: string) => req<PropostaDetalhe>(`/propostas/${id}`);
export const descartarProposta = (id: string, motivo: string, propriedadeId?: number) =>
  req<{ ok: true }>(`/propostas/${id}/descartar`, { method: "POST", body: JSON.stringify({ motivo, ...(propriedadeId ? { propriedadeId } : {}) }) });
export const linkDocumento = (id: string) => req<{ url: string; mimeType: string; nome: string }>(`/documentos/${id}/arquivo`);
export const lerConfiguracaoLeiloes = () => req<{ documentosComprador: string[] }>("/configuracao");
export const salvarConfiguracaoLeiloes = (documentosComprador: string[]) =>
  req<{ documentosComprador: string[] }>("/configuracao", { method: "PUT", body: JSON.stringify({ documentosComprador }) });

/** "33.3333333334" → "33,3333%" (até 4 casas, vírgula). */
export const formatarPct = (p: string | null | undefined) =>
  p == null ? "—" : `${Number(p).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;
