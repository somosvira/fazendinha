import type { Context } from "hono";
import { getUsuario } from "../middleware/permissao.js";
import { temArea } from "../services/auth/papeis.js";

export function podeAcessarGenetica(c: Context) {
  const usuario = getUsuario(c);
  return !!usuario && temArea(usuario, "pecuaria");
}

export function apresentarGeneticaProduto<T extends { materialGeneticoId: string | null }>(c: Context, produto: T): T {
  return produto.materialGeneticoId && !podeAcessarGenetica(c) ? { ...produto, materialGeneticoId: null } : produto;
}

export function exigirPecuariaParaVinculo(c: Context, materialGeneticoId: string | null | undefined) {
  return materialGeneticoId !== undefined && !podeAcessarGenetica(c)
    ? c.json({ error: "Sem acesso à genética do rebanho", code: "SEM_PERMISSAO", campo: "materialGeneticoId" }, 403)
    : null;
}
