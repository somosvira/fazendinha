import type { AnimalResumo, Sexo } from "../types";
import { BuscaAnimais } from "./BuscaAnimais";
import { buscarAnimais, type RestricoesBusca } from "./busca-contrato";

export type PropsSeletor = {
  titulo?: string;
  sexo?: Sexo;
  excluirLoteId?: string;
  excluirAnimalId?: string;
  propriedadeId?: number;
  data?: string;
  limite?: number;
  unica?: boolean;
  incluirBaixados?: boolean;
  inicial?: AnimalResumo[];
  animaisIniciais?: AnimalResumo[];
  rotuloConfirmar?: string;
  onConfirmar: (animais: AnimalResumo[]) => void | Promise<void>;
  onCancelar: () => void;
  onCloseAutoFocus?: (evento: Event) => void;
};

// Somente a seleção explícita volta ao formulário. Revalidar inclusive o que saiu da página.
export async function revalidarSelecao(ids: string[], restricoes: RestricoesBusca, signal?: AbortSignal) {
  const atuais = new Map<string, AnimalResumo>();
  for (let i = 0; i < ids.length; i += 200) {
    const { itens } = await buscarAnimais({
      ...restricoes,
      animalIds: ids.slice(i, i + 200),
      filtros: {},
      colunas: [],
      page: 1,
      pageSize: 200,
    }, signal);
    signal?.throwIfAborted();
    for (const animal of itens) {
      if (restricoes.propriedadeId != null && animal.propriedade?.id !== restricoes.propriedadeId) continue;
      atuais.set(animal.id, animal);
    }
  }
  if (ids.some((id) => !atuais.has(id)))
    throw new Error("A seleção mudou. Confira o sítio, a data e os animais disponíveis antes de continuar.");
  return ids.map((id) => atuais.get(id)!);
}

export function SeletorAnimais(props: PropsSeletor) {
  const { propriedadeId, sexo, excluirLoteId, excluirAnimalId, data, unica, onCancelar } = props;
  const restricoes = {
    propriedadeId,
    sexo,
    excluirLoteId,
    excluirAnimalId,
    data,
    somenteAtivos: !props.incluirBaixados,
  };
  return (
    <BuscaAnimais
      aberto
      podeConsultar
      escopo={data ? data.split("-").reverse().join("/") : "Rebanho"}
      onFechar={onCancelar}
      onCloseAutoFocus={props.onCloseAutoFocus}
      onAbrir={() => undefined}
      selecao={{
        modo: unica ? "unica" : "multipla",
        titulo: props.titulo ?? (unica ? "Selecionar animal" : "Selecionar animais"),
        rotuloConfirmar: props.rotuloConfirmar ?? (unica ? "Usar animal" : "Continuar"),
        inicial: props.inicial ?? props.animaisIniciais,
        limite: unica ? 1 : (props.limite ?? 1000),
        restricoes,
        revalidar: revalidarSelecao,
        onConfirmar: props.onConfirmar,
      }}
    />
  );
}
