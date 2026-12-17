import type { ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import type { EventoAgenda, OpcaoFiltroAgenda } from "../../../components/AgendaMensal";
import { ModalTerrano } from "../../../components/ModalTerrano";
import { dataBR, Pill } from "../../../financeiro/financeiro-ui";
import { inputHorarioIatf } from "./CampoDataIatf";
import { LinkReproducao } from "./ConsultaReproducaoUI";
import type { SugestoesVisita } from "./visitas-api";
import "./reproducao-consultas.css";

/** Um animal na agenda reprodutiva: etapa de protocolo, avaliação ou parto previsto. */
export type RetornoAgenda = NonNullable<SugestoesVisita["retornos"]>[number];

export const ORIGENS_AGENDA: Record<string, string> = {
  DIAGNOSTICO_PENDENTE: "Diagnóstico pendente",
  TENTATIVA: "Diagnóstico pendente",
  AVALIACAO: "Retorno da avaliação",
  DIAGNOSTICO: "Diagnóstico",
  RECONFIRMACAO: "Reconfirmação",
  SEXAGEM: "Sexagem",
  TAREFA_IATF: "Tarefa IATF",
  PREVISAO_PARTO: "Previsão de parto",
};
export const SITUACOES_AGENDA: Record<string, string> = {
  PREVISAO_PENDENTE: "Previsão a definir",
  PENDENTE: "Pendente",
  PREVISTO: "Previsto",
  ATRASADO: "Atrasado",
  AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico",
};

/** Tipo de manejo: a etapa do protocolo é separada pela posição (primeira, intermediária, última). */
export type ManejoAgenda = "INICIO_PROTOCOLO" | "MEIO_PROTOCOLO" | "FIM_PROTOCOLO" | "DIAGNOSTICO" | "PARTO";
export const MANEJOS_AGENDA: { valor: ManejoAgenda; rotulo: string; cor: string }[] = [
  { valor: "INICIO_PROTOCOLO", rotulo: "Início do protocolo", cor: "#3b978c" },
  { valor: "MEIO_PROTOCOLO", rotulo: "Meio do protocolo", cor: "var(--primary)" },
  { valor: "FIM_PROTOCOLO", rotulo: "Fim do protocolo", cor: "#0c4943" },
  { valor: "DIAGNOSTICO", rotulo: "Diagnóstico e avaliação", cor: "#1e649d" },
  { valor: "PARTO", rotulo: "Parto previsto", cor: "#91500e" },
];
/** Filtro adicional: só o que passou da data. Combina com os tipos de manejo. */
export const FILTRO_ATRASO = "ATRASO";
const VALORES_FILTRO = new Set<string>([...MANEJOS_AGENDA.map(m => m.valor), FILTRO_ATRASO]);

export function manejoDoRetorno(r: Pick<RetornoAgenda, "origem" | "etapaPosicao">): ManejoAgenda {
  if (r.origem === "TAREFA_IATF") return r.etapaPosicao === "INICIO" ? "INICIO_PROTOCOLO" : r.etapaPosicao === "FIM" ? "FIM_PROTOCOLO" : "MEIO_PROTOCOLO";
  return r.origem === "PREVISAO_PARTO" ? "PARTO" : "DIAGNOSTICO";
}
export const corDoManejo = (manejo: ManejoAgenda) => MANEJOS_AGENDA.find(m => m.valor === manejo)!.cor;

/** Data de referência do retorno; a tarefa IATF pode trazer horário. */
export function dataDoRetorno(r: RetornoAgenda): string | null {
  if (r.status === "PREVISAO_PENDENTE" || !r.data) return null;
  return r.origem === "TAREFA_IATF" ? inputHorarioIatf(r.data, r.precisaoTemporal) : r.data.slice(0, 10);
}

/** Lê o filtro da URL (`agendaManejo=INICIO_PROTOCOLO,ATRASO`), descartando valores desconhecidos. */
export function lerFiltroManejo(valor: string | null): string[] {
  return [...new Set((valor ?? "").split(",").filter(v => VALORES_FILTRO.has(v)))];
}
export function filtrarPorManejo<T extends RetornoAgenda>(retornos: T[], selecionados: string[]): T[] {
  const manejos = selecionados.filter(v => v !== FILTRO_ATRASO);
  const atraso = selecionados.includes(FILTRO_ATRASO);
  return retornos.filter(r => (!manejos.length || manejos.includes(manejoDoRetorno(r))) && (!atraso || r.status === "ATRASADO"));
}

export type GrupoManejo = { evento: EventoAgenda; manejo: ManejoAgenda; retornos: RetornoAgenda[]; atrasados: number };
/** Agrupa os animais do mesmo dia e do mesmo manejo (etapa da programação, avaliação ou parto). */
export function agruparManejos(retornos: RetornoAgenda[]): GrupoManejo[] {
  const grupos = new Map<string, { data: string; retornos: RetornoAgenda[] }>();
  for (const r of retornos) {
    const data = dataDoRetorno(r)?.slice(0, 10);
    if (!data) continue;
    const chave = `${data}|${r.origem}|${r.programacaoId ?? ""}|${r.etapaNome ?? ""}`;
    const grupo = grupos.get(chave) ?? { data, retornos: [] };
    grupo.retornos.push(r);
    grupos.set(chave, grupo);
  }
  return [...grupos].map(([id, { data, retornos: lista }]) => {
    const primeiro = lista[0];
    const manejo = manejoDoRetorno(primeiro);
    const atrasados = lista.filter(r => r.status === "ATRASADO").length;
    const contexto = primeiro.programacaoNome ?? (primeiro.etapaNome ? ORIGENS_AGENDA[primeiro.origem] : undefined);
    const evento: EventoAgenda = {
      id, data, cor: corDoManejo(manejo),
      titulo: primeiro.etapaNome ?? ORIGENS_AGENDA[primeiro.origem] ?? "Acompanhamento",
      detalhe: [`${lista.length} ${lista.length === 1 ? "animal" : "animais"}`, contexto].filter(Boolean).join(" · "),
      estado: atrasados ? { tipo: "atraso", rotulo: atrasados === lista.length ? "Atrasado" : `${atrasados} atrasados` } : undefined,
    };
    return { evento, manejo, retornos: lista, atrasados };
  }).sort((a, b) => a.evento.data.localeCompare(b.evento.data) || a.evento.titulo.localeCompare(b.evento.titulo, "pt-BR"));
}

/** Opções dos filtros rápidos, com a contagem de manejos de cada tipo (quando informada). */
export function opcoesFiltroManejo(grupos?: GrupoManejo[]): OpcaoFiltroAgenda[] {
  return [
    ...MANEJOS_AGENDA.map(m => ({ ...m, total: grupos?.filter(g => g.manejo === m.valor).length })),
    { valor: FILTRO_ATRASO, rotulo: "Em atraso", cor: "var(--destructive)", total: grupos?.filter(g => g.atrasados > 0).length },
  ];
}

/** Onde o retorno é tratado: a programação, o registro do parto ou a ficha do animal. `voltar` é a URL de retorno. */
export function destinoRetorno(r: RetornoAgenda, { propriedadeId, podeLancar, voltar }: { propriedadeId?: number; podeLancar: boolean; voltar: string }) {
  // Em Todos os sítios o lançamento abre no sítio do retorno.
  const sitio = `&sitio=${propriedadeId ?? r.propriedadeId}`;
  if (r.programacaoId) return `/pecuaria/reproducao/programacoes/${encodeURIComponent(r.programacaoId)}?retorno=${encodeURIComponent(voltar)}${sitio}`;
  const animal = encodeURIComponent(r.animalId);
  if (r.origem === "PREVISAO_PARTO" && podeLancar) return `/pecuaria/reproducao?animalId=${animal}&acao=parto${sitio}`;
  const params = new URLSearchParams({ retorno: voltar });
  if (r.origemConsultavel !== false) {
    if (r.demandaId) params.set("demandaId", r.demandaId);
    else if (r.origemId && r.origem !== "PREVISAO_PARTO") params.set("fatoId", r.origemId);
  }
  return `/pecuaria/rebanho/animais/${animal}?${params}#reproducao`;
}

type AnimalAgenda = { brinco?: string | null; nome?: string | null };
/** Animais de um manejo agrupado, cada um com o atalho para a origem. */
export function ModalManejo({ grupo, animais, destino, sitio, rodape, onFechar }: {
  grupo: GrupoManejo;
  animais: Map<string, AnimalAgenda>;
  destino: (r: RetornoAgenda) => string;
  sitio: (r: RetornoAgenda) => number | undefined;
  rodape?: ReactNode;
  onFechar: () => void;
}) {
  return <ModalTerrano titulo={grupo.evento.titulo} contexto={[dataBR(grupo.evento.data), grupo.evento.detalhe].filter(Boolean).join(" · ")}
    icone={CalendarDays} largura="padrao" onFechar={onFechar} rodape={rodape}>
    <ul className="repro-agenda-animais">{grupo.retornos.map(r => {
      const animal = animais.get(r.animalId);
      return <li key={`${r.animalId}:${r.origemId ?? r.demandaId ?? ""}`}>
        <div><strong>{animal?.brinco ?? "Animal não identificado"}</strong>{animal?.nome && <span>{animal.nome}</span>}</div>
        <Pill tone={r.status === "ATRASADO" ? "red" : "amber"}>{SITUACOES_AGENDA[r.status] ?? "A conferir"}</Pill>
        <LinkReproducao botao href={destino(r)} sitio={sitio(r)}>Abrir origem</LinkReproducao>
      </li>;
    })}</ul>
  </ModalTerrano>;
}
