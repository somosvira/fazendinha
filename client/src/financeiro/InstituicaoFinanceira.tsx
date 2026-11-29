import { Landmark } from "lucide-react";
import instituicoes from "./dados/instituicoes.json";
import type { ConsultaBuscavel } from "../components/SelectBuscavel";

const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
export const OUTRA_INSTITUICAO = "outra";
export async function buscarInstituicoes({ busca, selecionadoId }: ConsultaBuscavel) {
  const termo = normalizar(busca.trim());
  const todas = instituicoes.filter(i => selecionadoId ? i.ispb === selecionadoId : normalizar(`${i.nome} ${i.nomeReduzido} ${i.codigo ?? ""} ${i.ispb}`).includes(termo));
  const itens = todas.slice(0, 50).map(i => ({ id: i.ispb, nome: i.nome, codigo: i.codigo }));
  if (!selecionadoId) itens.push({ id: OUTRA_INSTITUICAO, nome: "Outra instituição", codigo: null });
  return { itens, total: todas.length + (selecionadoId ? 0 : 1) };
}

export function InstituicaoFinanceira({ nome }: { nome?: string | null }) {
  if (!nome) return <>—</>;
  return <span className="inline-flex items-center gap-2 min-w-0"><span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface-2" aria-hidden="true"><Landmark size={16} /></span><span className="break-words">{nome}</span></span>;
}
