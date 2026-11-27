import { reqV4, type FatoReprodutivo } from "./api";

export type PartoDeclaradoInput = {
  id: string;
  crias: Array<{ animalId: string; maeGeneticaDeclarada?: boolean }>;
  referencia?: string | null;
  saldoAnterior: "INCLUIDO" | "ADICIONAL" | "A_CONFERIR";
  observacao?: string | null;
};
export type PartoDeclarado = Omit<PartoDeclaradoInput, "crias"> & {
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
export function listarPartosDeclarados(animalId: string, sitio: number) {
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
  situacao: string;
  gestacao: {
    id: string;
    tentativaId: string | null;
    previsaoParto: string | null;
  } | null;
  tentativas: Array<
    Pick<
      FatoReprodutivo,
      "id" | "tipo" | "data" | "geneticaSnapshot" | "partidaId"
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

export type CriaSemFicha = {
  id: string;
  ordem: number;
  sexo: "F" | "M";
  partoId: string;
};
export function listarCriasSemFicha(
  matrizId: string,
  sitio: number,
  nascimento: string,
) {
  return reqV4<CriaSemFicha[]>(
    `/reproducao/maternidade/${matrizId}/crias-sem-ficha?${new URLSearchParams({ nascimento })}`,
    undefined,
    "GET",
    sitio,
  );
}
