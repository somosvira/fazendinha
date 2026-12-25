import { z } from "zod";
import { prisma } from "../../db.js";
import { diasEntre } from "../pecuaria/rebanho/peso.calc.js";
import { agrupados, brinco, data, dia, fonte, numero, texto } from "./pecuaria-campos.js";
import { ErroRelatorio, type Contexto, type Linha, type Resultado } from "./tipos.js";

const tabela = "ANIMAL:DTDESMAMA";
const codigo = z.union([z.string().regex(/^\d+$/), z.number().int().positive()]).transform(String);
const documento = z.object({
  tabela: z.literal(tabela),
  chave: codigo,
  fonteSha256: z.string().regex(/^[0-9a-f]{64}$/i),
  registro: z.object({ CDANIMAL: codigo, DTDESMAMA: z.string().date() }),
});

export const fonteDesmamas = fonte(
  "desmamasDocumentais",
  "Rebanho",
  "Desmamas documentadas",
  "Uma data arquivada por animal e documento",
  [
    brinco,
    data("data", "Desmama informada"),
    numero("idade", "Idade na desmama", "dias"),
    numero(
      "peso",
      "Peso na desmama",
      "kg",
      "Pesagem de desmama única, medida no mesmo animal, sítio e dia do documento.",
    ),
    texto("origem", "Origem da data"),
    texto("conferencia", "Conferência"),
    data("nascimento", "Nascimento"),
    data("entrada", "Data de entrada"),
    texto("documento", "ID do documento"),
  ],
  {
    chaveAnimal: "animalId",
    dataEvento: "data",
    aviso:
      "Fonte documental do IDEAGRI. A data arquivada não confirma um manejo. Apenas documentos com sítio e animal vinculados.",
  },
);

export function dataDocumentada(depois: unknown, ideagriId: number | null) {
  const d = documento.safeParse(depois);
  if (
    !d.success ||
    ideagriId == null ||
    d.data.chave !== String(ideagriId) ||
    d.data.registro.CDANIMAL !== d.data.chave
  )
    return null;
  return d.data.registro.DTDESMAMA;
}

export async function desmamas(q: Contexto): Promise<Resultado> {
  const documentos = await prisma.auditoriaPecuaria.findMany({
    where: {
      propriedadeId: q.propriedadeId,
      animalId: q.animalId ?? { not: null },
      entidade: "DocumentoIDEAGRI",
      acao: "CONCILIACAO_DOCUMENTAL",
      depois: { path: ["tabela"], equals: tabela },
    },
    select: { id: true, animalId: true, depois: true },
    orderBy: { id: "asc" },
    take: 10001,
  });
  if (documentos.length > 10000)
    throw new ErroRelatorio("Mais de dez mil documentos de desmama. Selecione um animal.", 413);
  if (!documentos.length) return { linhas: [] };
  const animais = await prisma.animal.findMany({
    where: {
      id: { in: [...new Set(documentos.flatMap((d) => (d.animalId ? [d.animalId] : [])))] },
      localizacoes: { some: { propriedadeId: q.propriedadeId } },
    },
    select: {
      id: true,
      ideagriId: true,
      brinco: true,
      dataNascimento: true,
      nascimentoEstimado: true,
      dataEntrada: true,
      localizacoes: { select: { desde: true, ate: true, propriedadeId: true } },
      pesagens: {
        where: {
          tipo: "DESMAMA",
          precisao: "MEDIDO",
          contextoHistorico: { not: "EXTERNO" },
          OR: [{ propriedadeId: q.propriedadeId }, { propriedadeId: null }],
          data: { gte: new Date(q.inicio), lte: new Date(q.fim) },
        },
        select: { pesoKg: true, data: true },
      },
    },
  });
  const porAnimal = new Map(animais.map((a) => [a.id, a]));
  const linhas: Linha[] = [];
  for (const d of documentos) {
    const a = d.animalId && porAnimal.get(d.animalId);
    if (!a) continue;
    const data = dataDocumentada(d.depois, a.ideagriId);
    if (!data || data < q.inicio || data > q.fim) continue;
    const nascimento = dia(a.dataNascimento),
      entrada = dia(a.dataEntrada);
    const local = a.localizacoes.filter((l) => dia(l.desde) <= data && (!l.ate || dia(l.ate) > data));
    const comprovado = local.length === 1 && local[0].propriedadeId === q.propriedadeId;
    const pesos = a.pesagens.filter((p) => dia(p.data) === data);
    const alertas = [
      ...(data < entrada ? ["Antes da entrada"] : []),
      ...(data <= nascimento ? ["Data anterior ou igual ao nascimento"] : []),
      ...(a.nascimentoEstimado ? ["Nascimento estimado"] : []),
      ...(!comprovado ? ["Sem localização única no dia"] : []),
      ...(pesos.length > 1 ? ["Pesagens divergentes no mesmo dia"] : []),
    ];
    linhas.push({
      animalId: a.id,
      animal: a.brinco,
      data,
      nascimento,
      entrada,
      documento: d.id,
      origem: "IDEAGRI · ANIMAL.DTDESMAMA",
      idade: data > nascimento ? diasEntre(nascimento, data) : null,
      peso:
        comprovado && data >= entrada && data > nascimento && pesos.length === 1
          ? pesos[0].pesoKg.toNumber()
          : null,
      conferencia: alertas.join(" · ") || null,
    });
  }
  for (const grupo of agrupados(linhas, (l) => String(l.animalId)).values())
    if (grupo.length > 1)
      for (const l of grupo) {
        l.conferencia = [l.conferencia, "Mais de um documento do animal no período"].filter(Boolean).join(" · ");
      }
  return { linhas: linhas.sort((a, b) => String(b.data).localeCompare(String(a.data))) };
}
