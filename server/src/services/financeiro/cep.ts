import { z } from "zod";
import { prisma } from "../../db.js";

export type SugestaoCep = { cep: string; logradouro?: string; bairro?: string; cidade?: string; uf?: string };
const respostaViaCep = z.object({ cep: z.string().regex(/^\d{5}-?\d{3}$/), logradouro: z.string().max(160).optional(), bairro: z.string().max(100).optional(), localidade: z.string().max(100).optional(), uf: z.string().regex(/^[A-Z]{2}$/).optional() });

/** Fonte atual aceita apenas CEP completo; o contrato de lista admite futuras fontes de prefixo. */
export async function sugerirCep(termo: string, consultar: typeof fetch = fetch): Promise<SugestaoCep[]> {
  if (!/^\d{8}$/.test(termo)) return [];
  const controle = new AbortController();
  const prazo = setTimeout(() => controle.abort(), 5000);
  try {
    const resposta = await consultar(`https://viacep.com.br/ws/${termo}/json/`, { signal: controle.signal });
    if (!resposta.ok) throw new Error("Serviço de CEP indisponível");
    const corpo: unknown = await resposta.json();
    if (typeof corpo === "object" && corpo !== null && "erro" in corpo &&
      (corpo.erro === true || corpo.erro === "true")) return [];
    const resultado = respostaViaCep.safeParse(corpo);
    if (!resultado.success || resultado.data.cep.replace(/\D/g, "") !== termo) throw new Error("Resposta de CEP inválida");
    const { cep, logradouro, bairro, localidade, uf } = resultado.data;
    return [{ cep: cep.replace(/\D/g, ""), ...(logradouro?.trim() && { logradouro: logradouro.trim() }), ...(bairro?.trim() && { bairro: bairro.trim() }), ...(localidade?.trim() && { cidade: localidade.trim() }), ...(uf?.trim() && { uf: uf.trim() }) }];
  } finally { clearTimeout(prazo); }
}

/** Parceiros são compartilhados no Financeiro, inclusive inativos na configuração do cadastro. */
export async function sugerirCepLocal(prefixo: string): Promise<SugestaoCep[]> {
  if (!/^\d{5,7}$/.test(prefixo)) return [];
  const prefixoFormatado = prefixo.length > 5 ? `${prefixo.slice(0, 5)}-${prefixo.slice(5)}` : prefixo;
  const registros = await prisma.parceiro.findMany({
    where: { tipo: { not: "FUNCIONARIO" }, ...(prefixoFormatado === prefixo
      ? { cep: { startsWith: prefixo } }
      : { OR: [{ cep: { startsWith: prefixo } }, { cep: { startsWith: prefixoFormatado } }] }) },
    select: { cep: true, logradouro: true, bairro: true, cidade: true, uf: true },
    distinct: ["cep", "logradouro", "bairro", "cidade", "uf"],
    orderBy: [{ cep: "asc" }, { logradouro: "asc" }, { bairro: "asc" }, { cidade: "asc" }, { uf: "asc" }],
    take: 10,
  });
  const encontrados = registros.flatMap(({ cep, logradouro, bairro, cidade, uf }) =>
    cep && /^\d{5}-?\d{3}$/.test(cep)
      ? [{ cep: cep.replace("-", ""), ...(logradouro?.trim() && { logradouro: logradouro.trim() }), ...(bairro?.trim() && { bairro: bairro.trim() }), ...(cidade?.trim() && { cidade: cidade.trim() }), ...(uf?.trim() && { uf: uf.trim() }) }]
      : []
  );
  return [...new Map(encontrados.map((item) => [JSON.stringify(item), item])).values()];
}
