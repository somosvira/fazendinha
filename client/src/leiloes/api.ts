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
    headers: comPropriedade({ ...(init?.body ? { "content-type": "application/json" } : {}), ...((init?.headers as Record<string, string>) ?? {}) }),
  });
  const corpo = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new LeiloesApiError(corpo.error ?? `Erro HTTP ${resposta.status}`, resposta.status, corpo.code, corpo.campo);
  return corpo as T;
}

export type PapelParceiroLeilao = string;
export type OpcoesLeiloes = {
  parceiros: { id: string; nome: string; papeis: PapelParceiroLeilao[] }[];
  centrosCusto: { id: string; nome: string }[];
  categorias: { id: string; nome: string }[];
};

export type CotaEnvio = { propria: true; percentual: string } | { parceiroId: string; percentual: string };

export type RegistrarArremateEnvio = {
  chave?: string;
  leilao: { nome: string; data: string; lote: string; leiloeiraId: string; vendedorId?: string | null; numeroNota?: string | null };
  animal:
    | { destino: "SITIO"; registro?: string | null; dados: { brinco: string; nome?: string | null; sexo: "F" | "M"; dataNascimento: string; aptidao: "LEITE" | "CORTE" | "REPRODUCAO"; papelReprodutivo?: "NENHUM" | "RECEPTORA" | "DOADORA" } }
    | { destino: "FORA"; custodianteId: string; nome: string; sexo: "F" | "M"; registro?: string | null };
  lance: { valorParcela: number; parcelas: number; comissaoPct: number };
  pagamento: { primeiroVencimento: string; frequencia: "MENSAL" | "SEMANAL"; comissaoVencimento?: string | null };
  cotas: CotaEnvio[] | null;
  categoriaId?: string | null;
  centroCustoId: string;
};

export type ArremateResumo = {
  id: string; leilao: string; data: string; lote: string; leiloeira: string;
  animal: { animalId: string | null; nome: string };
  condominioId: string | null; nossaParte: string | null;
  operacao: { id: string; numero: number; status: string };
  notaCheia?: string; nossoValor?: string;
};

export type Condominio = {
  id: string;
  propriedadeId: number;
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
export const criarParceiroLeilao = (input: { nome: string; papel: "SOCIO_CONDOMINIO" | "FORNECEDOR" }) =>
  req<{ id: string; nome: string; papeis: string[] }>("/parceiros", { method: "POST", body: JSON.stringify(input) });
export const registrarArremate = (input: RegistrarArremateEnvio) =>
  req<{ arremateId: string; operacaoId: string; condominioId: string | null }>("/arremates", { method: "POST", body: JSON.stringify(input) });
export const listarArremates = () => req<ArremateResumo[]>("/arremates");
export const listarCondominios = (situacao: "ativos" | "encerrados" | "todos" = "ativos") => req<Condominio[]>(`/condominios?situacao=${situacao}`);
export const buscarCondominio = (id: string) => req<Condominio>(`/condominios/${id}`);
export const ajustarComposicao = (id: string, input: { propriedadeId?: number; vigenteDesde: string; motivo: string; cotas: CotaEnvio[] }) =>
  req<Condominio>(`/condominios/${id}/composicoes`, { method: "POST", body: JSON.stringify(input) });

/** "33.3333333334" → "33,3333%" (até 4 casas, vírgula). */
export const formatarPct = (p: string | null | undefined) =>
  p == null ? "—" : `${Number(p).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;
