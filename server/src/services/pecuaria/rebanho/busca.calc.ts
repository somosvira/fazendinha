import { z } from "zod";
import { campos } from "./busca-catalogo.js";

const tipos = new Map<string, string>(campos.map((c) => [c.chave, c.tipo]));
const chave = z.string().refine((k) => tipos.has(k), "Filtro desconhecido");
const parametro = z.union([z.string().max(12000), z.number().finite()]);
const filtro = z.union([
  z.array(z.string().trim().min(1).max(512)).min(1).max(500),
  z
    .object({
      op: z.enum(["min", "max", "range", "eq", "contains", "starts", "exact", "list", "has", "none"]),
      a: parametro.optional(),
      b: parametro.optional(),
    })
    .strict(),
]);
type Filtro = z.infer<typeof filtro>;
export type Valor = string | number | string[] | null;
const ehData = (x: unknown): x is string => typeof x === "string" && z.string().date().safeParse(x).success;
const normalizar = (s: string) =>
  s
    .trim()
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const brincos = (s: string) =>
  s
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map(normalizar);
function valido(k: string, f: Filtro) {
  const t = tipos.get(k);
  if (Array.isArray(f)) return t === "set";
  const { op, a, b } = f;
  if (op === "has" || op === "none") return true;
  if (op === "list") return k === "id" && typeof a === "string" && brincos(a).length > 0 && brincos(a).length <= 500;
  if (t === "text")
    return ["contains", "starts", "exact"].includes(op) && typeof a === "string" && !!a.trim() && a.length <= 512;
  if (t !== "num" && t !== "date") return false;
  const limite = (v: unknown) =>
    t === "date"
      ? ehData(v)
      : typeof v === "number" &&
        (k === "gain" || v >= 0) &&
        (k !== "age" || v <= 600) &&
        (!["age", "parity", "services", "del", "gest", "dpp", "interval", "weightDays", "serviceDays"].includes(k) ||
          Number.isInteger(v));
  if (op === "min" || op === "eq") return limite(a);
  if (op === "max") return limite(b);
  return op === "range" && limite(a) && limite(b) && a! <= b!;
}

const identificador = z.string().trim().min(1).max(128);
export const consultaBuscaSchema = z
  .object({
    versao: z.literal(1),
    propriedadeId: z.number().int().positive().max(2147483647).optional(),
    sexo: z.enum(["F", "M"]).optional(),
    somenteAtivos: z.boolean().optional(),
    excluirLoteId: identificador.optional(),
    excluirAnimalId: identificador.optional(),
    animalIds: z.array(identificador).max(1000).optional(),
    data: z.string().date().optional(),
    busca: z.string().trim().max(128).optional(),
    filtros: z.record(chave, filtro),
    colunas: z.array(chave).max(68),
    opcoes: chave.optional(),
    ordenar: chave.default("id"),
    direcao: z.enum(["asc", "desc"]).default("asc"),
    page: z.number().int().min(1).max(1000000),
    pageSize: z.number().int().min(1).max(200),
  })
  .strict()
  .superRefine(({ filtros, opcoes }, ctx) => {
    for (const [k, f] of Object.entries(filtros)) {
      if (!valido(k, f))
        ctx.addIssue({
          code: "custom",
          path: ["filtros", k],
          message: "Confira o operador, os valores e a ordem dos limites.",
        });
    }
    if (opcoes && tipos.get(opcoes) !== "set")
      ctx.addIssue({ code: "custom", path: ["opcoes"], message: "Este campo não usa uma lista de opções." });
  });
export type Consulta = z.infer<typeof consultaBuscaSchema>;

export function predicado(f: Filtro): (valor: Valor) => boolean {
  if (Array.isArray(f)) {
    const opcoes = new Set(f);
    return (valor) =>
      valor == null || valor === "" || (Array.isArray(valor) && !valor.length)
        ? opcoes.has("Sem informação")
        : Array.isArray(valor)
          ? valor.some((x) => opcoes.has(x))
          : opcoes.has(String(valor));
  }
  const { op, a, b } = f;
  const texto = normalizar(String(a));
  const lista = op === "list" ? new Set(brincos(String(a))) : null;
  return (valor) => {
    const vazio = valor == null || valor === "" || (Array.isArray(valor) && !valor.length);
    if (op === "none") return vazio;
    if (op === "has") return !vazio;
    if (vazio) return false;
    const valores = Array.isArray(valor) ? valor : [valor];
    return valores.some((x) => {
      if (op === "min") return x >= a!;
      if (op === "max") return x <= b!;
      if (op === "range") return x >= a! && x <= b!;
      if (op === "eq") return x === a;
      const s = normalizar(String(x));
      if (lista) return lista.has(s);
      if (op === "contains") return s.includes(texto);
      return op === "starts" ? s.startsWith(texto) : s === texto;
    });
  };
}

const ordem = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
export function comparar(a: Valor, b: Valor, direcao: "asc" | "desc") {
  if (a == null || b == null) return Number(a == null) - Number(b == null);
  const d = typeof a === "number" && typeof b === "number" ? a - b : ordem.compare(String(a), String(b));
  return direcao === "asc" ? d : -d;
}
