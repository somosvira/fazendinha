import type { Prisma, PapelParceiro, TipoParceiro } from "@prisma/client";

export function papeisLegados(tipo: TipoParceiro): PapelParceiro[] {
  return tipo === "AMBOS" ? ["CLIENTE", "FORNECEDOR"] : [tipo];
}

export function tipoLegado(papeis: PapelParceiro[]): TipoParceiro {
  if (papeis.includes("CLIENTE") && papeis.includes("FORNECEDOR")) return "AMBOS";
  const legado = papeis.find((p): p is Exclude<PapelParceiro, "PRESTADOR_SERVICO" | "SOCIO_CONDOMINIO"> => p !== "PRESTADOR_SERVICO" && p !== "SOCIO_CONDOMINIO");
  return legado ?? (papeis.includes("SOCIO_CONDOMINIO") ? "OUTRO" : "FORNECEDOR");
}

export function papeisDoParceiro(parceiro: { tipo: TipoParceiro; papeis?: { papel: PapelParceiro }[] }): PapelParceiro[] {
  return parceiro.papeis?.length ? parceiro.papeis.map((p) => p.papel) : papeisLegados(parceiro.tipo);
}

export function papelCompativel(papeis: PapelParceiro[], tipoOperacao: string): boolean {
  if (tipoOperacao === "VENDA") return papeis.includes("CLIENTE");
  if (tipoOperacao === "SERVICO") return papeis.includes("PRESTADOR_SERVICO") || papeis.includes("FORNECEDOR");
  if (["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "COMPRA_ANIMAIS", "DEVOLUCAO"].includes(tipoOperacao)) return papeis.includes("FORNECEDOR");
  return true;
}


// A ficha exclusiva de colaborador não é um cadastro comercial.
export const parceiroComercial = {
  OR: [
    { papeis: { some: { papel: { not: "FUNCIONARIO" } } } },
    { papeis: { none: {} }, tipo: { not: "FUNCIONARIO" } },
  ],
} satisfies Prisma.ParceiroWhereInput;
