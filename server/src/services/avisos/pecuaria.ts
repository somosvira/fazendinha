import { prisma } from "../../db.js";
import { historicoTemporal, previsaoNaData } from "../pecuaria/reproducao/leitura-previsao.js";
import { dataCivil } from "../pecuaria/sanidade/alertas/datas.calc.js";
import { avisosRetornos } from "./pecuaria-retornos.js";
import { avisosSanidade } from "./pecuaria-sanidade.js";
import type { Aviso, ContextoAvisos } from "./tipos.js";

// O sítio atual da matriz recebe a previsão, mesmo se o diagnóstico veio de outro sítio.
// A consulta usa hoje para decidir o que continua aberto, inclusive ao visitar uma semana passada.
async function avisosPartos(ctx: ContextoAvisos): Promise<Aviso[]> {
  const hoje = dataCivil(ctx.hoje);
  const local = {
    propriedadeId: ctx.propriedadeId ?? undefined,
    desde: { lte: hoje }, OR: [{ ate: null }, { ate: { gt: hoje } }],
  };
  const gestacoes = await prisma.gestacaoAnimal.findMany({
    where: {
      status: "VALIDO", confirmadaEm: { lte: hoje },
      OR: [{ encerradaEm: null }, { encerradaEm: { gt: hoje } }],
      partos: { none: { status: "VALIDO" } },
      Animal: {
        sexo: "F", dataEntrada: { lte: hoje }, localizacoes: { some: local },
        baixas: { none: { estornadaEm: null, data: { lte: hoje } } },
      },
    },
    select: {
      id: true, previsaoParto: true, HistoricoPrevisaoParto: historicoTemporal,
      Animal: { select: {
        brinco: true, nome: true,
        localizacoes: { where: local, select: { propriedadeId: true }, take: 1 },
      } },
    },
  });
  const avisos: Aviso[] = [];
  for (const g of gestacoes) {
    const sitio = g.Animal.localizacoes[0]?.propriedadeId;
    const data = previsaoNaData(g, ctx.hoje)?.toISOString().slice(0, 10);
    if (!sitio || !data || data > ctx.ate) continue;
    const passou = data < ctx.hoje;
    avisos.push({
      chave: `parto:${g.id}`, eixo: "pecuaria", subeixo: "Reprodução", propriedadeId: sitio,
      titulo: `Matriz ${g.Animal.brinco} · Parto`, data, antecedencia: 7,
      resumo: passou ? "Previsão ultrapassada · sem parto registrado" : "Previsão de parto",
      situacao: passou ? "A conferir" : data === ctx.hoje ? "Previsto hoje" : "Previsão",
      atencao: passou ? "critica" : "preventiva",
      origem: "Pecuária → Reprodução → Partos previstos",
      detalhes: [
        ["Matriz", [g.Animal.brinco, g.Animal.nome].filter(Boolean).join(" · ")],
        ["Gestação", "Em aberto"],
        ["Previsão vigente", data.split("-").reverse().join("/")],
        ["Situação", passou ? "A previsão passou e ainda não há parto registrado." : "A data estimada não confirma o parto."],
      ],
    });
  }
  return avisos;
}

export async function avisosPecuaria(ctx: ContextoAvisos): Promise<Aviso[]> {
  const grupos = await Promise.all([avisosSanidade(ctx), avisosRetornos(ctx), avisosPartos(ctx)]);
  return grupos.flat();
}
