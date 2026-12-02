import { formatBRDateISO } from "../../../lib/hoje";
import { reqV4 } from "./api";
import type { PrevisaoDiagnostico } from "./avaliacao-contextual-api";

export function ResumoPrevisaoDG({ previsao }: { previsao?: PrevisaoDiagnostico | null }) {
  if (!previsao?.previsaoParto) return <p>Previsão de parto pendente.</p>;
  const idade = previsao.previsaoPartoIdadeEmbriaoDias;
  return <div className="grid gap-1 text-sm">
    <p>Previsão de parto · <strong>{formatBRDateISO(previsao.previsaoParto)}</strong></p>
    {previsao.previsaoPartoOrigem === "CALCULADA" && previsao.previsaoPartoDataBase && <span className="text-ink-3">
      Tentativa em {formatBRDateISO(previsao.previsaoPartoDataBase)} · referência de {previsao.previsaoPartoDuracaoDias} dias
      {idade != null && ` · embrião D${idade} (${previsao.previsaoPartoFonteIdadeEmbriao === "DOCUMENTADA" ? "idade documentada" : "padrão do sítio"})`}
    </span>}
  </div>;
}

export function consultarPrevisaoDG(animalId: string, tentativaId: string, data: string, propriedadeId: number) {
  const busca = new URLSearchParams({ animalId, tentativaId, data, propriedadeId: String(propriedadeId) });
  return reqV4<PrevisaoDiagnostico & { revisaoPrevisao: string }>(
    `/reproducao/previsao-por-tentativa?${busca}`, undefined, "GET", propriedadeId,
  );
}
