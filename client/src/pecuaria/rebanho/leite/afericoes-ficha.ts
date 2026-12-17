import { useEffect, useState } from "react";
import { alterarLeite, consultarLeite, excluirLeite, registrarLeite } from "./operacoes-api";

import type { ContextoCarenciaLeite } from "./historico-types";

export type AfericaoFicha = {
  id: string;
  animalId: string;
  propriedadeId: number;
  lactacaoId: string | null;
  data: string;
  del: number | null;
  litros: number | null;
  origem: "FICHA" | "ORDENHA";
  estado: "MEDIDO" | "PENDENTE" | "NAO_ORDENHADO" | "EXCLUIDO" | "EM_REVISAO";
  versao: number | null;
  nomeOrdenha: string | null;
  podeAlterar: boolean;
  comparabilidade: string | null;
};

export type ControleAfericoesFicha = {
  quantidade: number;
  unidade: "DIAS" | "MESES";
  ultimaAfericao: string | null;
  proximaAfericao: string | null;
};

export type SecagemPrevistaFicha = { data: string | null; partoPrevisto: string | null; antecedenciaDias: number; ativo: boolean };

type PaginaAfericoes = {
  carenciaLeite: ContextoCarenciaLeite;
  podeRegistrar: boolean;
  propriedadeIdParaRegistrar: number | null;
  secagemPrevista: SecagemPrevistaFicha | null;
  itens: AfericaoFicha[];
  total: number;
  pagina: number;
  tamanho: number;
  controleIndividual: ControleAfericoesFicha | null;
};

const caminhoAfericoes = (animalId: string) => `/animais/${encodeURIComponent(animalId)}/afericoes`;

export function registrarAfericaoFicha(animalId: string, sitio: number, dados: {
  data: string;
  litros: number;
  chaveIdempotencia: string;
  confirmarDuplicidade?: boolean;
}) {
  return registrarLeite<AfericaoFicha>(caminhoAfericoes(animalId), sitio, dados, false);
}

export function useAfericoesFicha(animalId: string, sitio: number | null, lactacaoId: string | null, token: number, ativa = true) {
  const [revisao, setRevisao] = useState(0);
  const chave = JSON.stringify([animalId, sitio, lactacaoId, token, revisao, ativa]);
  const [resultado, setResultado] = useState<{ chave: string; dados: PaginaAfericoes | null; erro: string | null; carregando: boolean }>({
    chave, dados: null, erro: null, carregando: true,
  });
  useEffect(() => {
    if (!ativa) return;
    let vigente = true;
    const consultar = (pagina: number) => {
      const params = new URLSearchParams({ pagina: String(pagina), tamanho: "100" });
      if (lactacaoId) params.set("lactacaoId", lactacaoId);
      return consultarLeite<PaginaAfericoes>(`${caminhoAfericoes(animalId)}?${params}`, sitio);
    };
    const invalidar = () => setResultado({
      chave, dados: null, erro: "O histórico foi alterado durante a consulta. Tente novamente.", carregando: false,
    });
    void (async () => {
      try {
        const primeira = await consultar(1);
        if (!vigente) return;
        const itens = new Map(primeira.itens.map(item => [identidadeAfericao(item), item]));
        const paginas = Math.ceil(primeira.total / primeira.tamanho);
        if (itens.size !== Math.min(primeira.total, primeira.tamanho)) { invalidar(); return; }
        setResultado({ chave, dados: primeira, erro: null, carregando: paginas > 1 });
        for (let pagina = 2; pagina <= paginas && vigente; pagina++) {
          const atual = await consultar(pagina);
          if (!vigente) return;
          for (const item of atual.itens) itens.set(identidadeAfericao(item), item);
          if (atual.total !== primeira.total || itens.size !== Math.min(primeira.total, pagina * primeira.tamanho)) {
            invalidar();
            return;
          }
          setResultado({ chave, dados: { ...primeira, itens: [...itens.values()] }, erro: null, carregando: pagina < paginas });
        }
      } catch (e) {
        if (vigente) setResultado(anterior => ({ chave, dados: anterior.chave === chave ? anterior.dados : null,
          erro: e instanceof Error ? e.message : "Não foi possível consultar as aferições.",
          carregando: false,
        }));
      }
    })();
    return () => { vigente = false; };
  }, [animalId, sitio, lactacaoId, chave, ativa]);
  return {
    ...(resultado.chave === chave ? resultado : { dados: null, erro: null, carregando: ativa }),
    tentarNovamente: () => setRevisao(r => r + 1),
  };
}

export const identidadeAfericao = (afericao: AfericaoFicha) => `${afericao.origem}:${afericao.id}`;
export const afericaoMedida = (afericao: AfericaoFicha): afericao is AfericaoFicha & { litros: number } =>
  afericao.estado === "MEDIDO" && afericao.litros !== null;
export const afericoesComparaveis = (a: AfericaoFicha, b: AfericaoFicha) =>
  afericaoMedida(a) && afericaoMedida(b) && a.lactacaoId !== null && a.lactacaoId === b.lactacaoId
  && a.comparabilidade !== null && a.comparabilidade === b.comparabilidade;

const diaMs = 86400000;
export const diferencaDias = (inicio: string, fim: string) =>
  (Date.parse(fim.slice(0, 10)) - Date.parse(inicio.slice(0, 10))) / diaMs;

export function litrosFicha(valor: number) {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 3 });
}

export function variacaoAfericoes(atual: number, anterior: number) {
  const diferenca = Math.round((atual - anterior) * 1000) / 1000;
  return { diferenca, percentual: anterior === 0 ? null : Math.round(1000 * diferenca / anterior) / 10 };
}

export const valorComSinal = (valor: number) => `${valor < 0 ? "−" : valor > 0 ? "+" : ""}${litrosFicha(Math.abs(valor))}`;

export function alterarAfericaoFicha(afericao: AfericaoFicha, dados: { versaoEsperada: number; motivo: string; litros?: number }) {
  const caminho = `${caminhoAfericoes(afericao.animalId)}/${encodeURIComponent(afericao.id)}`;
  return dados.litros === undefined
    ? excluirLeite<AfericaoFicha>(caminho, afericao.propriedadeId, dados)
    : alterarLeite<AfericaoFicha>(caminho, afericao.propriedadeId, dados);
}

export function referenciasAfericoesRepetidas(itens: AfericaoFicha[]) {
  const grupos = new Map<string, AfericaoFicha[]>();
  for (const item of itens) {
    if (item.litros === null) continue;
    const chave = `${item.lactacaoId}:${item.data}:${item.litros}`;
    const grupo = grupos.get(chave) ?? [];
    grupo.push(item);
    grupos.set(chave, grupo);
  }
  const referencias = new Map<string, string>();
  for (const grupo of grupos.values()) {
    if (grupo.length < 2) continue;
    const prefixos = new Set(grupo.map(item => item.id.slice(0, 8)));
    for (const item of grupo) {
      referencias.set(identidadeAfericao(item), prefixos.size === grupo.length ? item.id.slice(0, 8) : identidadeAfericao(item));
    }
  }
  return referencias;
}
