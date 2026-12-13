import { Button } from "@/components/ui/button";
import { navegarPara } from "../router";
import type { Compromisso } from "./novo-api";

export function LinkFolhaCompromisso({ item, rotulo = "Ver folha" }: { item: NonNullable<Compromisso["itemFolha"]>; rotulo?: string }) {
  const { competencia, propriedadeId } = item.folha;
  const busca = new URLSearchParams({ competencia: competencia.slice(0, 7), propriedadeId: String(propriedadeId) });
  const href = "/financeiro/gastos-recorrentes?" + busca;
  return <Button variant="outline" asChild>
    <a href={href} onClick={event => {
      event.stopPropagation();
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navegarPara(href);
    }}>{rotulo}</a>
  </Button>;
}
