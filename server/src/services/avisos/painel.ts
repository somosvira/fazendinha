import { z } from "zod";
import { dataCivil, diaCivil, somarDias } from "../pecuaria/sanidade/alertas/datas.calc.js";
import type { Aviso, Eixo } from "./tipos.js";

const eixos = ["estoque", "financeiro", "pecuaria"] as const;
export const grupos = ["anteriores", "hoje", "amanha", "proximos", "atuais", "dia"] as const;
export const consultaAvisos = z.object({
  eixo: z.enum(["geral", ...eixos]).default("geral"),
  filtro: z.enum(eixos).optional(),
  subeixo: z.enum(["Reposição", "Conferência", "Validades", "Compromissos", "Folha salarial", "Sanidade", "Reprodução", "Nutrição"]).optional(),
  visao: z.enum(["kanban", "hoje", "amanha", "agenda"]).default("kanban"),
  data: z.string().date().optional(),
  app: z.literal("1").optional(),
  grupo: z.enum(grupos).optional(),
  cursor: z.coerce.number().int().nonnegative().max(10000000).default(0),
}).strict();
export type Consulta = z.infer<typeof consultaAvisos>;
type Grupo = typeof grupos[number];
export const deslocar = (dia: string, n: number) => somarDias(dataCivil(dia), n).toISOString().slice(0, 10);
export function periodo(q: Consulta, agora: Date) {
  const hoje = diaCivil(agora);
  const data = q.visao === "agenda" ? q.data ?? hoje : hoje;
  const inicio = deslocar(data, -((dataCivil(data).getUTCDay() + 6) % 7));
  const semana = Array.from({ length: 7 }, (_, i) => deslocar(inicio, i));
  return { hoje, data, semana, amanha: deslocar(hoje, 1), ate: [semana[6], deslocar(hoje, 30)].sort()[1] };
}

type Calendario = ReturnType<typeof periodo>;
export type Ocorrencia = Aviso & { compartilhado?: boolean };
export function consolidar(itens: Aviso[]): Ocorrencia[] {
  const unicos = new Map<string, Ocorrencia>();
  for (const a of itens) {
    const id = a.produtoSaldo ? "saldo/" + a.produtoSaldo : a.chave;
    const anterior = unicos.get(id);
    if (!anterior) {
      unicos.set(id, a);
    } else if (a.produtoSaldo && anterior.eixo !== a.eixo && !anterior.compartilhado) {
      const [estoque, dieta] = a.eixo === "estoque" ? [a, anterior] : [anterior, a];
      unicos.set(id, {
        ...estoque, compartilhado: true, resumo: estoque.resumo + " · " + (dieta.resumo.split(" · ").at(-1) || dieta.resumo),
        atencao: dieta.atencao === "critica" ? "critica" : estoque.atencao,
        origem: estoque.origem + " e " + dieta.origem,
        detalhes: [...estoque.detalhes, ...dieta.detalhes],
      });
    }
  }
  return [...unicos.values()];
}
const normalizar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const comparar = (a: Aviso, b: Aviso) => (a.data ?? "").localeCompare(b.data ?? "") ||
  (a.hora ?? "99").localeCompare(b.hora ?? "99") ||
  (a.atencao ?? "").localeCompare(b.atencao ?? "") || a.titulo.localeCompare(b.titulo, "pt-BR", { numeric: true }) ||
  a.chave.localeCompare(b.chave);

export function montarPainel(itens: Aviso[], q: Consulta, cal: Calendario, nomes: Map<number, string>, busca: string) {
  const { hoje, amanha, semana, data } = cal;
  const sitio = (a: Aviso) => a.propriedadeId == null ? "Estoque único" : nomes.get(a.propriedadeId) ?? "Sítio " + a.propriedadeId;
  const prazos = new Map<number, string>();
  function noQuadro(a: Aviso) {
    if (!a.data || a.data <= hoje) return true;
    const dias = a.antecedencia ?? 7;
    if (!prazos.has(dias)) prazos.set(dias, deslocar(hoje, dias));
    return a.data <= prazos.get(dias)!;
  }
  const ativos = itens.filter(noQuadro);
  const contagens: Record<Eixo | "geral", number> = { geral: consolidar(ativos).length, estoque: 0, financeiro: 0, pecuaria: 0 };
  for (const eixo of eixos) contagens[eixo] = consolidar(ativos.filter(a => a.eixo === eixo)).length;
  const termo = normalizar(busca);
  const filtrados = consolidar(itens.filter(a => (!q.filtro || a.eixo === q.filtro) && (!q.subeixo || a.subeixo === q.subeixo)))
    .filter(a => !termo || normalizar([a.titulo, a.resumo, a.situacao, a.subeixo, a.origem, sitio(a),
      ...a.detalhes.map(d => d[1])].join(" ")).includes(termo));
  const listas: Record<Grupo, Ocorrencia[]> = { anteriores: [], hoje: [], amanha: [], proximos: [], atuais: [], dia: [] };
  const dias: Record<string, number> = Object.fromEntries(semana.map(d => [d, 0]));
  const visiveis = new Map<string, Ocorrencia>();
  for (const a of filtrados) {
    if (q.visao === "agenda" && a.data && Object.hasOwn(dias, a.data)) {
      dias[a.data]++;
      if (a.data === data) {
        listas.dia.push(a);
        visiveis.set(a.chave, a);
      }
    }
    // A antecedência limita o Kanban. A consulta explícita de amanhã inclui até folha com prazo zero.
    if (!noQuadro(a) && !(a.data === amanha && q.visao === "amanha")) continue;
    const grupo = !a.data ? "atuais" : a.data < hoje ? "anteriores" : a.data === hoje ? "hoje" :
      a.data === amanha ? "amanha" : "proximos";
    listas[grupo].push(a);
    visiveis.set(a.chave, a);
  }

  const visao = {
    kanban: ["anteriores", "hoje", "amanha", "proximos", "atuais"], hoje: ["hoje", "anteriores", "atuais"],
    amanha: ["amanha", "atuais"], agenda: ["dia", "atuais"],
  }[q.visao];
  const totais = Object.fromEntries(grupos.map(g => [g, listas[g].length]));
  totais.amanha = filtrados.filter(a => a.data === amanha).length;
  const blocos = grupos.filter(g => visao.includes(g) && (!q.grupo || q.grupo === g)).sort((a,b) => visao.indexOf(a) - visao.indexOf(b)).map(grupo => {
    const lista = listas[grupo].sort(comparar);
    const fim = q.cursor + 25;
    return {
      grupo, total: lista.length, cursor: fim < lista.length ? fim : null,
      itens: lista.slice(q.cursor, fim).map(a => ({
        chave: a.chave, eixo: a.eixo, subeixo: a.subeixo, titulo: a.titulo, resumo: a.resumo,
        situacao: a.situacao, data: a.data, hora: a.hora, sitio: sitio(a), atencao: a.atencao, compartilhado: a.compartilhado,
      })),
    };
  });
  function detalhe(chave: string) {
    const a = visiveis.get(chave);
    return a ? { origem: a.origem, detalhes: a.detalhes, situacao: a.situacao, data: a.data,
      hora: a.hora, titulo: a.titulo, sitio: sitio(a), resumo: a.resumo } : null;
  }
  return { resposta: { hoje, amanha, data, dias, contagens, totais, blocos }, detalhe };
}
