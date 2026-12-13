import { equivalenciaEmbalagem, unidadeDeContagem, type EmbalagemItem } from "./embalagem";
import { Dica } from "../components/Dica";
import { iconeDaEmbalagem } from "./iconeProduto";
import { Package } from "lucide-react";
import { rotuloUnidade, type UnidadeMedida } from "../lib/unidades";

/** Saldo lido na embalagem de contagem, logo abaixo da quantidade. Nada quando não há equivalência. */
export function EquivalenciaSaldo({ saldo, embalagem, className = "justify-end text-xs text-ink-3", tamanhoIcone = 14 }: { saldo: number | string; embalagem: EmbalagemItem | undefined; className?: string; tamanhoIcone?: number }) {
  const texto = equivalenciaEmbalagem(saldo, embalagem);
  const Icone = iconeDaEmbalagem(embalagem?.rotulo) ?? Package;
  return texto ? <p className={`estoque-equivalencia flex items-center gap-1.5 whitespace-nowrap tabular-nums ${className}`}><Icone aria-hidden="true" size={tamanhoIcone} className="shrink-0" />{texto}</p> : null;
}

/** Coluna "Unidade": embalagem de contagem; a equivalência do saldo fica na dica. Sem embalagem, a unidade base. */
export function UnidadeContagem({ saldo, unidade, embalagem }: { saldo: number | string; unidade: UnidadeMedida; embalagem: EmbalagemItem | undefined }) {
  const rotulo = unidadeDeContagem(embalagem);
  if (!rotulo) return <span>{rotuloUnidade(unidade, 1)}</span>;
  const Icone = iconeDaEmbalagem(embalagem?.rotulo) ?? Package;
  const equivalencia = equivalenciaEmbalagem(saldo, embalagem);
  const conteudo = <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Icone aria-hidden="true" size={14} className="shrink-0 text-ink-3" />{rotulo}</span>;
  if (!equivalencia?.startsWith("equivalente")) return conteudo;
  const dica = equivalencia.charAt(0).toLocaleUpperCase("pt-BR") + equivalencia.slice(1);
  return <Dica asChild rotulo={`${rotulo}. ${dica}`} conteudo={dica}>
    <span tabIndex={0} className="estoque-unidade-dica inline-flex cursor-help rounded underline decoration-dotted decoration-ink-3 underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">{conteudo}</span>
  </Dica>;
}
