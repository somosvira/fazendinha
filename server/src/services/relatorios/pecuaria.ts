import { fontesVisitas, consultasVisitas } from "./pecuaria-visitas.js";
import { fontesBezerreiro, consultarBezerreiro } from "./pecuaria-bezerreiro.js";
import { fonteDesmamas, desmamas } from "./pecuaria-documentos.js";
import { ZodError } from "zod";
import { temArea } from "../auth/papeis.js";
import type { UsuarioContexto } from "../auth/sessao.js";
import { podeVerValoresFinanceiros } from "../pecuaria/custos/permissoes.js";
import { RebanhoError } from "../pecuaria/rebanho/regras.js";
import { abrirLeituraAnteriores, consultarRelatoriosAnteriores } from "../pecuaria/relatorios/anteriores.js";
import { consultarRelatoriosNutricaoCustos } from "../pecuaria/relatorios/nutricao-custos.js";
import { consultarRelatoriosRebanho } from "../pecuaria/relatorios/rebanho.js";
import { consultarRelatoriosSanidadeLeite } from "../pecuaria/relatorios/sanidade-leite.js";
import type { ConsultaRelatorio } from "../pecuaria/relatorios/tipos.js";
import { animais, calcularGanhos, enriquecerBaixas } from "./pecuaria-animais.js";
import { fontesDoCatalogo } from "./pecuaria-campos.js";
import { fontesRebanho, rebanho } from "./pecuaria-rebanho.js";
import {
  controles,
  controlesHistoricos,
  fontesLeite,
  lactacoes,
  projecaoLeite,
  ultimoControle,
} from "./pecuaria-leite.js";
import { modelosPecuaria } from "./pecuaria-modelos.js";
import {
  concepcaoPosParto,
  etapas,
  fontesReproducao,
  perdasFase,
  programacoes,
  tentativas,
} from "./pecuaria-reproducao.js";
import { carencias, custos, fontesSanidade, sanidade } from "./pecuaria-sanidade.js";
import { ErroRelatorio, type Contexto, type Provedor, type Resultado } from "./tipos.js";

export const fontesPorLote = new Set([
  "alertas",
  "animais",
  "peso",
  "lotes",
  "pesagens",
  "baixas",
  "movimentos",
  "vigencias",
  "consumos",
  "indicadores",
  "iep",
  "espera",
  "perdas",
  "concepcoes",
]);
// A validação do Leite limita a página a 100. Só coletas pagina no banco.
// As outras três consultas já precisam ler todo o período para calcular o resumo.
const limitePaginaLeite = new Set(["estoque", "ordenhas", "coletas", "vendas"]);
async function consultar(
  id: string,
  q: Contexto,
  campos: string[],
  valores: boolean,
  anteriores: typeof consultarRelatoriosAnteriores,
): Promise<Resultado> {
  switch (id) {
    case "animais": {
      if (!campos.some((c) => c === "dataControleAtual" || c === "litrosControleAtual")) return animais(q, campos);
      const r = await animais(q, [...campos, "inicioLactacao"]);
      if ((r.total ?? 0) <= q.limite) r.avisos = [...(r.avisos ?? []), ...(await ultimoControle(q, r.linhas))];
      return r;
    }
    case "peso":
      return animais(q, campos);
    case "desmamasDocumentais":
      return desmamas(q);
    case "carencias":
      return carencias(q);
    case "custos":
      return custos(q, valores);
    case "controles":
      return controles(q);
    case "controlesHistoricos":
      return controlesHistoricos(q);
    case "projecaoLeite":
      return projecaoLeite(q);
    case "etapas":
      return etapas(q);
    case "agendaIatf":
    case "execucaoIatf":
      return programacoes(q, id === "agendaIatf");
    case "tentativas":
    case "concepcaoProtocolo":
      return tentativas(q, id === "concepcaoProtocolo");
    case "perdasFase":
      return perdasFase(q);
    case "concepcaoPosParto":
      return concepcaoPosParto(q);
  }
  if (fontesBezerreiro.some((f) => f.id === id)) return consultarBezerreiro(id, q);
  if (fontesVisitas.some((f) => f.id === id)) return consultasVisitas(id, q);
  if (fontesSanidade.some((f) => f.id === id)) return sanidade(id, q);
  if (fontesRebanho.some((f) => f.id === id)) return rebanho(id, q);
  const consulta: ConsultaRelatorio = {
    fonte: id,
    paraConstrutor: true,
    propriedadeId: q.propriedadeId,
    inicio: q.inicio,
    fim: q.fim,
    animalId: q.animalId,
    loteId: q.loteId,
    podeVerValores: valores,
    podeConsultarCustos: true,
    pagina: 1,
    porPagina: limitePaginaLeite.has(id) ? Math.min(100, q.limite + 1) : q.limite + 1,
  };
  for (const ler of [
    consultarRelatoriosRebanho,
    consultarRelatoriosSanidadeLeite,
    anteriores,
    consultarRelatoriosNutricaoCustos,
  ]) {
    const r = await ler(consulta);
    if (!r) continue;
    const { linhas, total } = r,
      avisos = r.avisos ?? [];
    if (total > q.limite) return { linhas: [], total };
    for (let pagina = 2; id === "coletas" && linhas.length < total; pagina++) {
      const proxima = await ler({ ...consulta, pagina });
      if (!proxima?.linhas.length || proxima.total !== total)
        throw new ErroRelatorio("Os registros mudaram durante a leitura. Consulte novamente.", 409);
      linhas.push(...proxima.linhas);
    }
    if (linhas.length !== total || (id === "coletas" && new Set(linhas.map((l) => l.id)).size !== total))
      throw new ErroRelatorio("Os registros mudaram durante a leitura. Consulte novamente.", 409);
    if (id === "ordenhas" && linhas.some((l) => l.fonte === "GERAL")) {
      avisos.push(
        "Nas ordenhas com fonte geral, o volume vem da medição geral. Sem essa medição, o volume fica em branco. Para consultar as medições individuais, use Leite por dia medido.",
      );
    }
    if (id === "pesagens") calcularGanhos(linhas);
    if (id === "baixas" && campos.includes("peso")) await enriquecerBaixas(q, linhas);
    if (
      id === "lactacoes" &&
      linhas.length &&
      campos.some((c) =>
        ["pico", "dataPico", "ordem", "duracao", "controles", "persistencia", "pares", "fonteControles"].includes(
          c,
        ),
      )
    ) {
      avisos.push(...(await lactacoes(q, linhas)));
    }
    return { linhas, total, avisos };
  }
  throw new ErroRelatorio("Fonte de Pecuária indisponível.", 403);
}

const autorizado = (u: UsuarioContexto) => u.id > 0 && u.status === "ATIVO" && temArea(u, "pecuaria");
export function provedorPecuaria(usuario: UsuarioContexto): Provedor {
  const permitido = autorizado(usuario),
    valores = permitido && podeVerValoresFinanceiros(usuario);
  const fontes = permitido
    ? [
        ...fontesDoCatalogo(valores),
        ...fontesBezerreiro,
        ...fontesVisitas,
        fonteDesmamas,
        ...fontesRebanho,
        ...fontesSanidade,
        ...fontesLeite,
        ...fontesReproducao,
      ]
    : [];
  const porId = new Map(fontes.map((f) => [f.id, f]));
  const leitor = (anteriores: typeof consultarRelatoriosAnteriores): Provedor["consultar"] =>
    async (id, q, campos) => {
      const f = porId.get(id);
      if (
        !f ||
        !autorizado(q.usuario) ||
        q.usuario.id !== usuario.id ||
        (valores && !podeVerValoresFinanceiros(q.usuario))
      )
        throw new ErroRelatorio("Sem acesso à fonte selecionada.", 403);
      if (!Number.isSafeInteger(q.propriedadeId) || q.propriedadeId < 1)
        throw new ErroRelatorio("Selecione um sítio ativo.");
      if ((q.animalId && !f.chaveAnimal && id !== "consumos") || (q.loteId && !fontesPorLote.has(id)))
        throw new ErroRelatorio("A fonte " + f.nome + " não aceita este recorte de animal ou lote.");
      const tipos = new Map(f.campos.map((c) => [c.id, c.tipo]));
      if (campos.some((c) => c !== f.chaveAnimal && !tipos.has(c)))
        throw new ErroRelatorio("Campo indisponível para seu acesso.", 403);
      const colunas = new Set(campos);
      if (f.chaveAnimal) colunas.add(f.chaveAnimal);
      if (f.dataEvento) colunas.add(f.dataEvento);
      const selecionadas = [...colunas];
      try {
        const r = await consultar(id, q, campos, valores, anteriores);
        return {
          ...r,
          linhas: r.linhas.slice(0, q.limite + 1).map((l) =>
            Object.fromEntries(
              selecionadas.map((k) => {
                const valor = l[k] ?? null;
                return [
                  k,
                  tipos.get(k) === "numero" &&
                  typeof valor === "string" &&
                  valor.trim() &&
                  Number.isFinite(Number(valor))
                    ? Number(valor)
                    : valor,
                ];
              }),
            ),
          ),
        };
      } catch (e) {
        if (e instanceof ZodError)
          throw new ErroRelatorio("Confira o período de " + f.nome + ". " + e.issues[0].message);
        if (e instanceof RebanhoError) throw new ErroRelatorio(e.message);
        throw e;
      }
    };
  return {
    fontes: fontes.map((f) => ({ ...f, aceitaLote: fontesPorLote.has(f.id) })),
    modelos: permitido ? modelosPecuaria(valores) : [],
    consultar: leitor(consultarRelatoriosAnteriores),
    abrirLeitura: (ids) => leitor(abrirLeituraAnteriores(ids)),
  };
}
