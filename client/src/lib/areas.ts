import type { Tab } from "../components/Shell";

export const TODAS_AREAS = ["financeiro", "pecuaria", "leiloes"] as const;
export type AreaId = (typeof TODAS_AREAS)[number];

const AREAS_LEGADAS_PECUARIA = new Set(["rebanho", "gado_corte"]);

const FINANCEIRO = new Set<Tab>(["financeiro-avisos", "pessoas", "recorrentes", "dashboard", "gastos", "lancar", "caixinha", "balanco", "plano", "relatorio", "cadastros"]);

export function areaDaTab(tab: Tab): AreaId | null {
  const id = String(tab);
  if (id.startsWith("pec-")) return "pecuaria";
  if (id.startsWith("lei-")) return "leiloes";
  return FINANCEIRO.has(tab) ? "financeiro" : null;
}

/** Áreas que enxergam o menu Estoque (único, filtrado por centro de custo). */
export const AREAS_ESTOQUE: readonly AreaId[] = ["pecuaria", "financeiro"];

export function temAcessoEstoque(areas: string[] | undefined, dono = false): boolean {
  return AREAS_ESTOQUE.some((area) => temAcessoArea(areas, area, dono));
}

export function temAcessoArea(areas: string[] | undefined, area: AreaId, dono = false): boolean {
  // Compatibilidade com sessões gravadas antes da introdução de `areas`.
  if (dono || !areas || areas.includes(area)) return true;
  return area === "pecuaria" && areas.some((id) => AREAS_LEGADAS_PECUARIA.has(id));
}

/** Converte a antiga divisão Rebanho/Gado de corte para a área única Pecuária. */
export function normalizarAreas(areas: string[] | undefined): AreaId[] | undefined {
  if (!areas) return undefined;
  const resultado = new Set<AreaId>();
  for (const area of areas) {
    if (AREAS_LEGADAS_PECUARIA.has(area)) resultado.add("pecuaria");
    else if ((TODAS_AREAS as readonly string[]).includes(area)) resultado.add(area as AreaId);
  }
  return [...resultado];
}

export function pecuariaSomenteLeitura(u: { dono?: boolean; flags: string[] } | null): boolean {
  return !!u && !u.dono && u.flags.includes("pecuariaSomenteLeitura");
}

export function podeLancarPecuaria(u: { dono?: boolean; flags: string[] } | null): boolean {
  return !!u && (u.dono || (u.flags.includes("lancar") && !pecuariaSomenteLeitura(u)));
}

/** Áreas que a barra lateral mostra: o dono vê todas (inclusive as criadas depois do cadastro dele). */
export function areasDaBarraLateral(areas: string[] | undefined, dono: boolean): string[] {
  return dono || !areas ? [...TODAS_AREAS] : areas;
}
