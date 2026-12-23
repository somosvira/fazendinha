import { reqV4, type FatoReprodutivo, type PartoInput } from "./api";

export type PartoDeclaradoInput = {
  id: string;
  crias: Array<{ animalId: string; maeGeneticaDeclarada?: boolean }>;
  referencia?: string | null;
  saldoAnterior: "INCLUIDO" | "ADICIONAL" | "A_CONFERIR";
  observacao?: string | null;
};
export type PartoDeclarado = Omit<PartoDeclaradoInput, "crias"> & {
  propriedadeId: number;
  versao: number;
  fonteData: string;
  nascimentoEstimado: boolean;
  criadoEm: string;
  criadoPor?: { nome: string } | null;
  parto?: { id: string; status: string } | null;
  crias: Array<
    PartoDeclaradoInput["crias"][number] & {
      cria: {
        id: string;
        brinco: string;
        nome: string | null;
        sexo: "F" | "M";
        dataNascimento: string;
        nascimentoEstimado: boolean;
      };
    }
  >;
};
export function listarPartosDeclarados(animalId: string, sitio?: number) {
  return reqV4<PartoDeclarado[]>(
    `/reproducao/maternidade/${animalId}`,
    undefined,
    "GET",
    sitio,
  );
}
export function declararParto(
  animalId: string,
  sitio: number,
  parto: PartoDeclaradoInput,
) {
  return reqV4(
    `/reproducao/maternidade/${animalId}`,
    { ...parto, propriedadeId: sitio },
    "POST",
    sitio,
  );
}

export function revisarPartoDeclarado(
  animalId: string,
  sitio: number,
  parto: PartoDeclaradoInput,
  versao: number,
  motivo: string,
) {
  return reqV4(
    `/reproducao/maternidade/${animalId}`,
    { ...parto, propriedadeId: sitio, versao, motivo },
    "PATCH",
    sitio,
  );
}

export type ContextoParto = {
  ultimoPartoEm?: string | null;
  partosNaData?: PartoInput["partosConferidosNaData"];
  situacao: string;
  lactacaoAnterior?: { id: string; versao: number; inicio: string; inicioHorario: string | null } | null;
  tentativaVinculadaForaDoSitio?: boolean;
  gestacao: {
    id: string;
    tentativaId: string | null;
    previsaoParto: string | null;
  } | null;
  tentativas: Array<
    Pick<
      FatoReprodutivo,
      "id" | "tipo" | "data" | "geneticaSnapshot" | "partidaId" | "origemMaterial" | "movimentoEstoqueId"
    > & {
      tarefa?: {
        nomeSnapshot?: string | null;
        execucao?: { protocolo?: { nome: string } };
      } | null;
    }
  >;
};
export function consultarContextoParto(
  animalId: string,
  sitio: number,
  data: string,
) {
  return reqV4<ContextoParto>(
    `/reproducao/partos/contexto?${new URLSearchParams({ animalId, data })}`,
    undefined,
    "GET",
    sitio,
  );
}

export type NascimentosDaMae = {
  partosSemCria: { id: string; matriz: { id: string; brinco: string } }[];
  criasCadastradas: { id: string; brinco: string; identificacaoProvisoria: boolean; sexo: "F" | "M" }[];
};
export function consultarNascimentosDaMae(maeId: string, sitio: number, nascimento: string) {
  return reqV4<NascimentosDaMae>(
    `/reproducao/maternidade/${maeId}/nascimentos?${new URLSearchParams({ nascimento })}`,
    undefined, "GET", sitio,
  );
}
