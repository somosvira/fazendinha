import type { useColunaSitio } from "../components/colunaSitio";
import { getHojeISO } from "../lib/hoje";
import { brl, dataBR, Pill, StatusPill, type LinhaMovel } from "./financeiro-ui";
import { percentualPago, ProgressoFolha } from "./folha/progresso";
import { tituloCompromisso } from "./lib/compromissos";
import type { Compromisso } from "./novo-api";

/** Data curta do selo no celular: dia/mês no ano corrente, com o ano nos demais. */
function dataSelo(iso: string) {
  const data = dataBR(iso);
  return iso.slice(0, 4) === getHojeISO().slice(0, 4) ? data.slice(0, 5) : data;
}

/** Vencimento e situação num selo só, para a linha compacta do celular. */
function SeloCompromisso({ compromisso: c }: { compromisso: Compromisso }) {
  if (!["PENDENTE", "PARCIAL"].includes(c.status)) return <StatusPill status={c.status} />;
  const prazo = `${c.vencido ? "vencido" : "vence"} ${dataSelo(c.dataVencimento)}`;
  const texto = c.status === "PARCIAL" ? `Parcial · ${prazo}` : prazo.charAt(0).toUpperCase() + prazo.slice(1);
  return c.vencido
    ? <Pill tone="red">{texto}</Pill>
    : <Pill tone="amber">{texto}</Pill>;
}

export function progressoCompromisso(c: Compromisso) {
  return c.folhaParcela ? percentualPago(c.folhaParcela.pago, c.valorOriginal) : null;
}

export function ContagemFolha({ compromisso: c }: { compromisso: Compromisso }) {
  const folha = c.folhaParcela;
  if (!folha) return null;
  return <strong className="text-primary">{folha.pessoas - folha.pendentes} de {folha.pessoas} pagos</strong>;
}

export function linhaMovelCompromisso(
  sitio: ReturnType<typeof useColunaSitio>, acao: LinhaMovel<Compromisso>["acao"],
): LinhaMovel<Compromisso> {
  return {
    titulo: c => tituloCompromisso(c),
    valor: c => <span className={c.vencido ? "compromisso-saldo-vencido" : ""}>{brl(c.status === "CANCELADO" ? "0" : c.saldoPendente)}</span>,
    detalhe: c => sitio.mostrar || c.folhaParcela ? <>
      {sitio.mostrar && <span className="block">{sitio.nome(c.propriedadeId)}</span>}
      {c.folhaParcela && <ContagemFolha compromisso={c} />}
    </> : null,
    complemento: c => c.status !== "CANCELADO" && c.valorOriginal != null && Number(c.valorOriginal) !== Number(c.saldoPendente ?? 0) ? `de ${brl(c.valorOriginal)}` : null,
    estado: c => {
      const percentual = progressoCompromisso(c);
      return <><SeloCompromisso compromisso={c} />{percentual != null && <ProgressoFolha percentual={percentual} />}</>;
    },
    acao,
  };
}
