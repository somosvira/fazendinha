// Cadastro de propriedades (sítios) — compartilhado por todos os módulos.
// Fala com /api/propriedades; o envelope padrão (auth + sítio ativo) vem de comPropriedade().
import { useCallback, useEffect, useRef, useState } from "react";
import { comPropriedade } from "../propriedadeScope";
import { guardarPropriedadesConhecidas } from "./propriedadesConhecidas";

export interface PropriedadeDTO { id: number; nome: string; apelido: string | null; cidade: string | null; uf: string | null; principal: boolean; ativo: boolean; ordem: number; }
export interface PropriedadeInput { nome: string; apelido?: string; cidade?: string; uf?: string; principal?: boolean; ativo?: boolean; ordem?: number; }

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { ...((init?.headers as Record<string, string>) || {}) };
  if (init?.body) headers["content-type"] = "application/json";
  const res = await fetch(`/api${path}`, { ...init, headers: comPropriedade(headers) });
  if (!res.ok) {
    const b: any = await res.json().catch(() => null);
    let msg = `HTTP ${res.status}`;
    if (typeof b?.error === "string") msg = b.error;
    else if (b?.error?.issues?.length) msg = b.error.issues.map((i: any) => i.message).join("; ");
    throw new Error(msg);
  }
  return res.json();
}

// Toda escrita avisa as listas abertas (seletor da sidebar, formulários de lote…)
// para recarregarem: o cadastro mora em Configurações, longe de quem exibe os sítios.
const EVENTO_MUDOU = "terrano:propriedades-mudaram";
async function escrever<T>(fn: () => Promise<T>): Promise<T> {
  const r = await fn();
  emCurso.clear();
  window.dispatchEvent(new Event(EVENTO_MUDOU));
  return r;
}

// O cabeçalho e os formulários podem montar juntos. Compartilhamos só a
// requisição pendente, no mesmo escopo, sem reutilizar dados depois de gravar.
const emCurso = new Map<string, Promise<PropriedadeDTO[]>>();

export function listarPropriedades(opts?: { incluirInativos?: boolean }) {
  const caminho = opts?.incluirInativos ? "/propriedades?incluirInativos=true" : "/propriedades";
  const chave = () => JSON.stringify([caminho, comPropriedade()]);
  const contexto = chave();
  const pendente = emCurso.get(contexto);
  if (pendente) return pendente;
  const pedido: Promise<PropriedadeDTO[]> = req<PropriedadeDTO[]>(caminho).then(lista => {
    if (!Array.isArray(lista)) throw new Error("Lista de sítios incompleta.");
    if (!opts?.incluirInativos && emCurso.get(contexto) === pedido && contexto === chave()) {
      guardarPropriedadesConhecidas(lista);
    }
    return lista;
  }).finally(() => {
    if (emCurso.get(contexto) === pedido) emCurso.delete(contexto);
  });
  emCurso.set(contexto, pedido);
  return pedido;
}

export const criarPropriedade = (p: PropriedadeInput) => escrever(() => req<PropriedadeDTO>(`/propriedades`, { method: "POST", body: JSON.stringify(p) }));
export const editarPropriedade = (id: number, p: PropriedadeInput) => escrever(() => req<PropriedadeDTO>(`/propriedades/${id}`, { method: "PATCH", body: JSON.stringify(p) }));

/** `incluirInativos`: usado por Configurações > Sítios, que precisa listar e
 *  reativar sítios desativados. O seletor global (FarmPicker) chama sem opções e
 *  continua vendo só os ativos. */
export function usePropriedades(opts?: { incluirInativos?: boolean }) {
  const incluirInativos = opts?.incluirInativos ?? false;
  const [data, setData] = useState<PropriedadeDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string>();
  const revisao = useRef(0);
  const recarregar = useCallback(() => {
    const atual = ++revisao.current;
    setLoading(true);
    setErro(undefined);
    listarPropriedades({ incluirInativos }).then(lista => {
      if (atual === revisao.current) setData(lista);
    }).catch(() => {
      if (atual === revisao.current) {
        setData([]);
        setErro("Não foi possível carregar os sítios.");
      }
    }).finally(() => { if (atual === revisao.current) setLoading(false); });
  }, [incluirInativos]);
  useEffect(() => {
    recarregar();
    window.addEventListener(EVENTO_MUDOU, recarregar);
    return () => {
      revisao.current++;
      window.removeEventListener(EVENTO_MUDOU, recarregar);
    };
  }, [recarregar]);
  return { data, loading, recarregar, erro };
}
