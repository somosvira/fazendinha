import { TriangleAlert } from "lucide-react";
import { formatBRDateISO } from "../../../lib/hoje";
import type { ContextoParto } from "./maternidade-api";
import { diferencaDiasParto } from "./previsao-parto-api";

type Aviso = { mensagem: string; partoId?: string };
// Mesma janela de 30 dias usada para os partos na visão geral. Só orienta a leitura.
const JANELA_DIAS = 30;
const dataBR = (data: string) => formatBRDateISO(data.slice(0, 10));

export function avisoDataParto(contexto: ContextoParto, data: string): Aviso | null {
  const { partosNaData, ultimoPartoEm, gestacao } = contexto;
  if (partosNaData?.length) {
    const existentes = partosNaData.length === 1 ? "um parto registrado" : partosNaData.length + " partos registrados";
    const efeito = partosNaData.some(p => p.comLactacao) ? " A lactação será mantida." : "";
    return {
      mensagem: "Já há " + existentes + " em " + dataBR(data) + ". Salvar cria outro registro de parto." + efeito,
      partoId: partosNaData[0].id,
    };
  }
  if (ultimoPartoEm) {
    const dias = diferencaDiasParto(data, ultimoPartoEm);
    if (dias > 0 && dias <= JANELA_DIAS) {
      return { mensagem: "Parto recente em " + dataBR(ultimoPartoEm) + ". Confira a data deste lançamento." };
    }
  }
  if (gestacao?.previsaoParto) {
    const dias = diferencaDiasParto(data, gestacao.previsaoParto);
    if (Math.abs(dias) > JANELA_DIAS) {
      return { mensagem: "Data informada " + Math.abs(dias) + " dias " + (dias < 0 ? "antes" : "depois") +
        " da previsão de " + dataBR(gestacao.previsaoParto) + "." };
    }
  } else if (!gestacao && contexto.situacao !== "GESTANTE") {
    return { mensagem: "Sem gestação confirmada nesta data. Confira a matriz e o dia do parto." };
  }
  return null;
}

export function AvisoDataParto({ aviso, propriedadeId, brinco, naPlanilha }: {
  aviso: Aviso; propriedadeId: number; brinco?: string; naPlanilha?: boolean;
}) {
  return <div role="status" className={"flex items-start gap-2 bg-[var(--fin-warning-bg)] px-3 py-2 text-sm text-[var(--warn)] " +
    (naPlanilha ? "sticky left-0 w-[100cqw]" : "rounded-md")}>
    <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0"/>
    <span>
      {brinco && <span className="sr-only">{brinco} · </span>}
      {aviso.mensagem}
      {aviso.partoId && <> <a className="font-medium underline underline-offset-2" target="_blank" rel="noopener"
        href={`/pecuaria/reproducao/partos/${encodeURIComponent(aviso.partoId)}?sitio=${propriedadeId}`}>
        Ver parto{brinco && <span className="sr-only"> de {brinco}</span>}
      </a></>}
    </span>
  </div>;
}
