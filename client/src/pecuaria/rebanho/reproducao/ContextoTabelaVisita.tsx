import { rotuloLactacao } from "../lib/lactacao";
import type { ReactNode } from "react";
import type { ColunaTabela } from "@/financeiro/financeiro-ui";
import { CabecalhoColunaOrdenavel, type OrdenacaoCabecalho } from "@/financeiro/OrdenarConsulta";

/** Campos opcionais presentes nas prévias do planner e em snapshots de visita. */
export type ContextoTabelaVisitaProps = {
  brinco?: string | null;
  nome?: string | null;
  categoria?: { nome?: string | null } | null;
  lote?: { nome?: string | null } | null;
  situacao?: string | null;
  situacaoProdutiva?: string | null;
  del?: number | null;
  partos?: number | null;
  tentativasCiclo?: number | null;
  diasTentativa?: number | null;
  tentativa?: { tipo?: string | null; data?: string | null } | null;
  ultimoParto?: { data?: string | null } | null;
  retencaoPlacenta?: boolean | null;
  seca?: boolean | null;
};

type CelulasProps = {
  contexto: ContextoTabelaVisitaProps;
  /** Data preservada da visita; não é usada para recalcular os dados clínicos. */
  dataReferencia?: string;
  animalSticky?: boolean;
  compacto?: boolean;
};

export const contarColunasContextoVisita = () => 9;

function conhecido(valor: string | number | null | undefined): string {
  return valor == null || valor === "" ? "—" : String(valor);
}

function delPreservado(c: ContextoTabelaVisitaProps): string {
  if (c.situacaoProdutiva === "SECA" || !c.situacaoProdutiva && c.seca === true) return "Seca";
  if (c.situacaoProdutiva && c.situacaoProdutiva !== "LACTANTE") return rotuloLactacao(c.situacaoProdutiva);
  return conhecido(c.del);
}

function situacao(c: ContextoTabelaVisitaProps): string {
  const rotulos: Record<string, string> = {
    VAZIA: "Vazia", GESTANTE: "Gestante", DESCONHECIDA: "Desconhecida",
    APTA: "Apta", AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico",
  };
  return c.situacao ? rotulos[c.situacao] ?? c.situacao : "Não informada";
}

function diasEntreDatas(dataReferencia: string | undefined, dataFato: string | null | undefined): number | null {
  const referencia = dataReferencia?.slice(0, 10), fato = dataFato?.slice(0, 10);
  if (!referencia || !fato || !/^\d{4}-\d{2}-\d{2}$/.test(referencia) || !/^\d{4}-\d{2}-\d{2}$/.test(fato)) return null;
  const [ra, rm, rd] = referencia.split("-").map(Number), [fa, fm, fd] = fato.split("-").map(Number);
  const delta = Date.UTC(ra, rm - 1, rd) - Date.UTC(fa, fm - 1, fd);
  return Number.isFinite(delta) && delta >= 0 ? Math.floor(delta / 86400000) : null;
}

function tipoTentativa(tipo: string | null | undefined): string | null {
  if (!tipo) return null;
  const normalizado = tipo.toLocaleUpperCase("pt-BR");
  if (normalizado === "IA" || normalizado.includes("INSEMIN")) return "IA";
  if (normalizado === "TE" || normalizado.includes("TRANSFER")) return "TE";
  if (normalizado.includes("COBERT")) return "Cobertura";
  return null;
}

function rp(c: ContextoTabelaVisitaProps): string {
  if (c.retencaoPlacenta === true) return "Sim";
  if (c.retencaoPlacenta === false) return "Não";
  if (c.partos === 0) return "Sem parto";
  return "Não informado";
}

type OrdemContexto = "BRINCO" | "DEL" | "DIAS_TENTATIVA";
const camposOrdenacaoContexto = [
  { chave: "animal", rotulo: "Animal", tipo: "texto", dominio: "BRINCO" },
  { chave: "del", rotulo: "DEL", tipo: "numero", dominio: "DEL" },
  { chave: "diasTentativa", rotulo: "Dias desde tentativa", tipo: "numero", dominio: "DIAS_TENTATIVA" },
] as const;

function controleContextoVisita(onOrdenar?: (campo: OrdemContexto) => void, ordem?: string, desc?: boolean): OrdenacaoCabecalho | undefined {
  if (!onOrdenar) return undefined;
  return {
    campo: camposOrdenacaoContexto.find(c => c.dominio === ordem)?.chave ?? "",
    direcao: desc ? "desc" : "asc",
    campos: camposOrdenacaoContexto.map(({ chave, rotulo, tipo }) => ({ chave, rotulo, tipo })),
    mudar: ({ campo }) => {
      const escolhido = camposOrdenacaoContexto.find(c => c.chave === campo);
      if (escolhido) onOrdenar(escolhido.dominio);
    },
  };
}

export function CabecalhoContextoVisita({ onOrdenar, ordem, desc }: { onOrdenar?: (campo: OrdemContexto) => void; ordem?: string; desc?: boolean } = {}) {
  const controle = controleContextoVisita(onOrdenar, ordem, desc);
  return <>
    <CabecalhoColunaOrdenavel campo="animal" controle={controle} className="contexto-visita-animal">Animal</CabecalhoColunaOrdenavel>
    <th scope="col">Lote</th>
    <th scope="col">Categoria</th>
    <th scope="col">Situação</th>
    <CabecalhoColunaOrdenavel campo="del" controle={controle} className="text-right tabular-nums">DEL</CabecalhoColunaOrdenavel>
    <th scope="col" className="text-right tabular-nums">Tentativas</th>
    <CabecalhoColunaOrdenavel campo="diasTentativa" controle={controle} className="text-right tabular-nums">Dias desde tentativa</CabecalhoColunaOrdenavel>
    <th scope="col" className="text-right tabular-nums">Partos</th>
    <th scope="col">RP</th>
  </>;
}

export function CelulasContextoVisita({ contexto: c, dataReferencia, animalSticky = false, compacto = false }: CelulasProps): ReactNode {
  const animal = [conhecido(c.brinco), c.nome].filter(Boolean).join(" · ") || "—";
  const diasTentativa = c.diasTentativa ?? diasEntreDatas(dataReferencia, c.tentativa?.data);
  const tipo = tipoTentativa(c.tentativa?.tipo);
  const detalheDias = c.diasTentativa != null ? "Intervalo preservado" : diasTentativa != null ? "Calculado entre datas preservadas" : "Sem intervalo informado";
  const rotuloDias = tipo ? `Dias desde ${tipo}` : "Dias desde tentativa";
  return <>
    <td title={animal} className={`contexto-visita-animal ${animalSticky ? "contexto-visita-animal-sticky" : ""}`}>{compacto ? <><strong>{conhecido(c.brinco)}</strong>{c.nome && <span>{c.nome}</span>}</> : animal}</td>
    <td className="contexto-visita-lote" title={c.lote?.nome ?? undefined}>{conhecido(c.lote?.nome)}</td>
    <td>{conhecido(c.categoria?.nome)}</td>
    <td>{compacto ? <span className={`visita-badge ${c.situacao === "GESTANTE" ? "verde" : c.situacao === "VAZIA" ? "" : "azul"}`}>{situacao(c)}</span> : situacao(c)}</td>
    <td className="text-right tabular-nums">{delPreservado(c)}</td>
    <td className="text-right tabular-nums">{conhecido(c.tentativasCiclo)}</td>
    <td className="text-right tabular-nums" title={detalheDias} aria-label={`${rotuloDias}: ${conhecido(diasTentativa)}${tipo ? ` (${tipo})` : ""}`}>{conhecido(diasTentativa)}</td>
    <td className="text-right tabular-nums">{conhecido(c.partos)}</td>
    <td title={rp(c)}>{compacto && c.retencaoPlacenta == null ? "—" : rp(c)}</td>
  </>;
}

/** Contexto clínico completo para consulta inline quando a tabela vira cartão no celular. */
export function ContextoInlineVisita({ contexto: c, dataReferencia }: { contexto: ContextoTabelaVisitaProps; dataReferencia?: string }) {
  const dias = c.diasTentativa ?? diasEntreDatas(dataReferencia, c.tentativa?.data);
  return <dl className="visita-contexto-inline" aria-label="Contexto do animal">
    <div><dt>Lote</dt><dd>{conhecido(c.lote?.nome)}</dd></div>
    <div><dt>Categoria</dt><dd>{conhecido(c.categoria?.nome)}</dd></div>
    <div><dt>Situação</dt><dd>{situacao(c)}</dd></div>
    <div><dt>DEL</dt><dd>{delPreservado(c)}</dd></div>
    <div><dt>Tentativas</dt><dd>{conhecido(c.tentativasCiclo)}</dd></div>
    <div><dt>Dias desde tentativa</dt><dd>{conhecido(dias)}</dd></div>
    <div><dt>Partos</dt><dd>{conhecido(c.partos)}</dd></div>
    <div><dt>RP</dt><dd>{rp(c)}</dd></div>
  </dl>;
}

/** As mesmas nove colunas de contexto, para a tabela padrão (`TabelaFinanceira`). */
export function colunasContextoVisita<T>(ler: (item: T) => ContextoTabelaVisitaProps, { dataReferencia, compacto = false, onOrdenar, ordem, desc, animalPrincipal = true }: {
  dataReferencia?: string | ((item: T) => string | undefined); compacto?: boolean;
  onOrdenar?: (campo: OrdemContexto) => void; ordem?: string; desc?: boolean; animalPrincipal?: boolean;
} = {}): ColunaTabela<T>[] {
  const ref = (item: T) => typeof dataReferencia === "function" ? dataReferencia(item) : dataReferencia;
  const ordenacao = controleContextoVisita(onOrdenar, ordem, desc);
  const dias = (item: T) => { const c = ler(item); return c.diasTentativa ?? diasEntreDatas(ref(item), c.tentativa?.data); };
  return [
    { chave: "animal", titulo: "Animal", ordenacao, principal: animalPrincipal, larguraMinima: 160, celula: item => { const c = ler(item); const nome = [conhecido(c.brinco), c.nome].filter(Boolean).join(" · ") || "—"; return compacto ? <span className="contexto-visita-animal" title={nome}><strong>{conhecido(c.brinco)}</strong>{c.nome && <span>{c.nome}</span>}</span> : <span title={nome}>{nome}</span>; } },
    { chave: "lote", titulo: "Lote", larguraMinima: 120, resumo: true, celula: item => { const c = ler(item); return <span className="contexto-visita-lote" title={c.lote?.nome ?? undefined}>{conhecido(c.lote?.nome)}</span>; } },
    { chave: "categoria", titulo: "Categoria", larguraMinima: 110, resumo: true, celula: item => conhecido(ler(item).categoria?.nome) },
    { chave: "situacao", titulo: "Situação", larguraMinima: 120, noTitulo: compacto, celula: item => { const c = ler(item); return compacto ? <span className={`visita-badge ${c.situacao === "GESTANTE" ? "verde" : c.situacao === "VAZIA" ? "" : "azul"}`}>{situacao(c)}</span> : situacao(c); } },
    { chave: "del", titulo: "DEL", ordenacao, alinhamento: "direita", valor: false, larguraMinima: 72, celula: item => delPreservado(ler(item)) },
    { chave: "tentativas", titulo: "Tentativas", alinhamento: "direita", valor: false, larguraMinima: 90, celula: item => conhecido(ler(item).tentativasCiclo) },
    { chave: "diasTentativa", titulo: "Dias desde tentativa", ordenacao, alinhamento: "direita", valor: false, larguraMinima: 110, celula: item => {
      const c = ler(item); const d = dias(item); const tipo = tipoTentativa(c.tentativa?.tipo);
      const detalhe = c.diasTentativa != null ? "Intervalo preservado" : d != null ? "Calculado entre datas preservadas" : "Sem intervalo informado";
      return <span title={detalhe} aria-label={`${tipo ? `Dias desde ${tipo}` : "Dias desde tentativa"}: ${conhecido(d)}${tipo ? ` (${tipo})` : ""}`}>{conhecido(d)}</span>;
    } },
    { chave: "partos", titulo: "Partos", alinhamento: "direita", valor: false, larguraMinima: 72, celula: item => conhecido(ler(item).partos) },
    { chave: "rp", titulo: "RP", larguraMinima: 90, celula: item => { const c = ler(item); return <span title={rp(c)}>{compacto && c.retencaoPlacenta == null ? "—" : rp(c)}</span>; } },
  ];
}
