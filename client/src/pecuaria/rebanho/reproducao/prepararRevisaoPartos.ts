import type { Responsavel } from "../components/CampoResponsavel";
import { preverImpactos } from "../sanidade/impactos-api";
import type { PartoInput } from "./api";
import { preparar, type Destinos, type MatrizPartoManejo, type Rascunho } from "./rascunhoPartoManejo";

export type PartoParaRevisao = {
  matriz: MatrizPartoManejo;
  rascunho: Rascunho;
  input: PartoInput;
};

type Grupo = {
  preenchidos: MatrizPartoManejo[];
  rascunhos: Record<string, Rascunho>;
  propriedadeId: number;
  data: string;
  responsavel: Responsavel;
  destinos: Destinos;
};

// A conferência é de todo o grupo. Uma pendência sanitária na última matriz
// precisa aparecer antes da primeira gravação.
export async function prepararRevisaoPartos({ preenchidos, rascunhos, propriedadeId, data, responsavel, destinos }: Grupo) {
  const itens: PartoParaRevisao[] = [];
  const pendencias = new Map<string, Partial<Rascunho>>();
  for (const matriz of preenchidos) {
    const id = matriz.animalId;
    const linha = rascunhos[id];
    const dados = { ...linha.dados, responsavel };
    const rascunho = { ...linha, dados };
    try {
      if (dados.retencaoPlacenta === "SIM" && dados.retencaoAcao === "CRIAR") {
        const previa = await preverImpactos({
          origem: "OCORRENCIA", animalId: id, propriedadeId, data: dados.retencaoData, doencaId: dados.doencaId,
        });
        const ciente = linha.previa?.revisao === previa.revisao && !!linha.cienciaImpacto;
        const motivo = linha.motivoImpacto?.trim() ?? "";
        if (previa.exigeConfirmacao && (!ciente || motivo.length < 5 || motivo.length > 1000)) {
          pendencias.set(id, {
            previa, cienciaImpacto: ciente,
            erro: ciente ? "Informe um motivo com 5 a 1.000 caracteres." : "Confira os impactos sanitários antes de salvar.",
          });
          continue;
        }
        rascunho.previa = previa;
      }
      const input = preparar(rascunho, id, propriedadeId, linha.data ?? data, responsavel, destinos);
      itens.push({ matriz, rascunho, input });
    } catch (e) {
      pendencias.set(id, { erro: e instanceof Error ? e.message : String(e) });
    }
  }
  return { itens: pendencias.size ? [] : itens, pendencias };
}
