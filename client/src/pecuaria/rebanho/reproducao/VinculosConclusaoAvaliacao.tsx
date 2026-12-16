import { Checkbox } from "../../../components/ui/checkbox";
import { formatBRDateISO } from "../../../lib/hoje";
import type { DemandaAcompanhamento } from "./acompanhamento-api";
import type { DadosAvaliacaoContextual, VinculoConclusaoInput } from "./avaliacao-contextual-api";

export type NecessidadeSelecionavel = Pick<DemandaAcompanhamento, "id"> &
  Partial<Omit<DemandaAcompanhamento, "id" | "finalidade">> & { finalidade: string };

type Filtros = {
  necessidades: NecessidadeSelecionavel[];
  dados: Pick<DadosAvaliacaoContextual, "resultado" | "realizadoSemDG" | "finalidade" | "sexoFetal" | "resultadoAptidao">;
  data: string;
  tipoExameId?: string;
  versaoFormato?: number;
  propriedadeId?: number | null;
  vinculos?: VinculoConclusaoInput[];
};

function campoElegivel(n: NecessidadeSelecionavel, { dados, data, tipoExameId, versaoFormato, propriedadeId }: Filtros): VinculoConclusaoInput["campo"] | null {
  if (!data || n.estado && n.estado !== "PENDENTE" || n.pendencias?.includes("EXAME_ORIGEM_INVALIDO") ||
      n.dataReferencia && data < n.dataReferencia.slice(0, 10) ||
      propriedadeId && n.propriedadeOrigemId && n.propriedadeOrigemId !== propriedadeId) return null;
  const formato = n.regraSnapshot;
  if (formato?.tipoExameId && (formato.tipoExameId !== tipoExameId || formato.tipoExameVersao !== versaoFormato)) return null;
  if (n.finalidade === "SEXAGEM") {
    return ["F", "M"].includes(dados.sexoFetal ?? "") && ["POSITIVO", "RECONFIRMACAO", "SEXAGEM"].includes(dados.resultado ?? "") ? "SEXO_FETAL" : null;
  }
  if (["APTIDAO", "APTIDAO_REPRODUTIVA"].includes(n.finalidade)) {
    return ["APTO", "NAO_APTO"].includes(dados.resultadoAptidao ?? "") ? "APTIDAO_REPRODUTIVA" : null;
  }
  if (n.finalidade === "DIAGNOSTICO" && dados.finalidade === "DIAGNOSTICO" && ["POSITIVO", "NEGATIVO"].includes(dados.resultado ?? "")) return "CONCLUSAO_GESTACIONAL";
  const prevista = n.previstaPelaRegra === undefined ? n.previstaPara : n.previstaPelaRegra;
  return n.finalidade === "RECONFIRMACAO" && dados.finalidade === "RECONFIRMACAO" &&
    dados.resultado === "RECONFIRMACAO" && (!prevista || data >= prevista.slice(0, 10)) ? "CONCLUSAO_GESTACIONAL" : null;
}

export function vinculosElegiveisAvaliacao(filtros: Filtros): VinculoConclusaoInput[] {
  return (filtros.vinculos ?? []).filter(v => {
    const demanda = filtros.necessidades.find(n => n.id === v.demandaId);
    return demanda && campoElegivel(demanda, filtros) === v.campo;
  });
}

const rotulos: Record<string, string> = {
  DIAGNOSTICO: "Diagnóstico",
  RECONFIRMACAO: "Reconfirmação",
  SEXAGEM: "Sexagem",
  APTIDAO: "Avaliação de aptidão",
  APTIDAO_REPRODUTIVA: "Avaliação de aptidão",
};

export function VinculosConclusaoAvaliacao({ onChange, ...filtros }: Filtros & { onChange: (vinculos: VinculoConclusaoInput[]) => void }) {
  if (!filtros.necessidades.length) return null;
  const vinculos = vinculosElegiveisAvaliacao(filtros);
  return <fieldset className="grid gap-2">
    <legend className="mb-2 font-semibold">Conclusões dos acompanhamentos</legend>
    {filtros.necessidades.map(n => {
      const campo = campoElegivel(n, filtros);
      const rotulo = `${rotulos[n.finalidade] ?? n.finalidade}${n.finalidade === "RECONFIRMACAO" && n.ocorrencia ? ` ${n.ocorrencia}` : ""}`;
      return <label key={n.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Checkbox disabled={!campo} checked={vinculos.some(v => v.demandaId === n.id)} onCheckedChange={checked => {
          if (!campo) return;
          if (checked === true) onChange([...vinculos.filter(v => v.campo !== campo), { demandaId: n.id, campo }]);
          else onChange(vinculos.filter(v => v.demandaId !== n.id));
        }}/>
        <span>{rotulo} · {n.previstaPara ? formatBRDateISO(n.previstaPara) : "Sem data definida"}</span>
        {!campo && <small className="text-ink-3">Sem conclusão compatível neste exame</small>}
      </label>;
    })}
  </fieldset>;
}
