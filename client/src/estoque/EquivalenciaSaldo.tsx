import { equivalenciaEmbalagem, type EmbalagemItem } from "./embalagem";
import { iconeDaEmbalagem } from "./iconeProduto";
import { Package } from "lucide-react";

/** Saldo lido na embalagem de contagem, logo abaixo da quantidade. Nada quando não há equivalência. */
export function EquivalenciaSaldo({ saldo, embalagem, className = "justify-end text-xs text-ink-3", tamanhoIcone = 14 }: { saldo: number | string; embalagem: EmbalagemItem | undefined; className?: string; tamanhoIcone?: number }) {
  const texto = equivalenciaEmbalagem(saldo, embalagem);
  const Icone = iconeDaEmbalagem(embalagem?.rotulo) ?? Package;
  return texto ? <p className={`estoque-equivalencia flex items-center gap-1.5 whitespace-nowrap tabular-nums ${className}`}><Icone aria-hidden="true" size={tamanhoIcone} className="shrink-0" />{texto}</p> : null;
}
