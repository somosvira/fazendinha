import type { EixoStatus, SituacaoItem } from "./api";

const ROTULO: Record<SituacaoItem, string> = {
  configurado: "Configurado", conferido: "Conferido", conferir: "Padrão pronto · conferir", pendente: "Pendente", nao_se_aplica: "Não se aplica", opcional: "Opcional",
};
const CLASSE: Record<SituacaoItem, string> = { configurado: "ok", conferido: "ok", conferir: "conf", pendente: "pend", nao_se_aplica: "na", opcional: "opc" };

export function SituacaoTag({ situacao }: { situacao: SituacaoItem }) {
  return <span className={`ci-tag ${CLASSE[situacao]}`}>{ROTULO[situacao]}</span>;
}

/** Linha curta do eixo no passo a passo. */
export function resumoEixo(e: EixoStatus) {
  if (e.concluido) return "Concluído";
  if (e.porSitio && e.escopos.length > 1) {
    const feitos = e.escopos.filter((s) => s.concluido).length;
    return `${feitos} de ${e.escopos.length} sítios`;
  }
  const pendentes = e.escopos.flatMap((s) => s.itens).filter((i) => i.essencial && (i.situacao === "pendente" || i.situacao === "conferir"));
  return pendentes.every((i) => i.situacao === "conferir") ? "A conferir" : "Pendente";
}
