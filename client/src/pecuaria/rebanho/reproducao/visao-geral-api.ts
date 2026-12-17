import { reqProtocolo } from "../protocolos/api";

type Pagina<T> = {
  itens: T[];
  total: number;
  pagina: number;
  porPagina: number;
};
async function lerTodasAsPaginas<T>(
  carregar: (pagina: number) => Promise<Pagina<T>>,
  chave: (item: T) => string,
) {
  const primeira = await carregar(1);
  if (
    !Array.isArray(primeira.itens) ||
    !Number.isInteger(primeira.total) ||
    !Number.isInteger(primeira.porPagina) ||
    primeira.porPagina < 1
  )
    throw new Error(
      "A consulta retornou dados incompletos. Atualize a visão geral.",
    );
  const itens = [...primeira.itens];
  for (let p = 2; p <= Math.ceil(primeira.total / primeira.porPagina); p++) {
    const atual = await carregar(p);
    if (
      atual.total !== primeira.total ||
      atual.pagina !== p ||
      !atual.itens.length
    )
      throw new Error(
        "Os cuidados mudaram durante a consulta. Atualize a visão geral.",
      );
    itens.push(...atual.itens);
  }
  const unicos = new Map(itens.map((item) => [chave(item), item]));
  if (unicos.size !== primeira.total)
    throw new Error(
      "Os registros mudaram entre páginas. Atualize a visão geral.",
    );
  return [...unicos.values()];
}

/** Etapas de protocolo previstas para o dia, com o progresso do atendimento (Visão geral). */
export type EtapaDoDia = {
  contextoId: string;
  modo: "COLETIVO" | "INDIVIDUAL";
  nome: string;
  modelo: string;
  etapaId: string;
  etapa: string;
  tarefasIds?: string[];
  animaisIds?: string[];
  animaisPendentesIds?: string[];
  totalAnimais: number;
  atendidos: number;
  pendentes: number;
  encerrados: number;
};
export function consultarEtapasDoDia(propriedadeId: number, data: string) {
  return lerTodasAsPaginas<EtapaDoDia>(
    (pagina) =>
      reqProtocolo<Pagina<EtapaDoDia>>(
        `/etapas-do-dia?${new URLSearchParams({ data, pagina: String(pagina), porPagina: "10" })}`,
        propriedadeId,
      ),
    (e) => `${e.modo}:${e.contextoId}:${e.etapaId}`,
  );
}
