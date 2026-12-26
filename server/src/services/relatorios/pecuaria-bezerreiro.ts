import { prisma } from "../../db.js";
import { booleano, brinco, data, dia, fonte, numero, texto } from "./pecuaria-campos.js";
import { quantia } from "./modulos-comum.js";
import { ErroRelatorio, type Contexto, type Resultado } from "./tipos.js";

const eixo = "Bezerreiro";
const individual = { chaveAnimal: "animalId", dataEvento: "data" };
const historico = "Inclui as situações registradas. Filtre a situação antes de somar quantidades.";
const dataFato = data("data", "Data");
const status = texto("status", "Situação");
const responsavel = texto("responsavel", "Responsável");
const observacao = texto("observacao", "Observação");
const ocorrido = [data("ocorridoEm", "Data e hora"), booleano("horarioEstimado", "Horário estimado")];
const estorno = [data("estornadoEm", "Data do estorno"), texto("motivoEstorno", "Motivo do estorno")];
const litros = numero("litros", "Quantidade", "L");
const animal = [brinco, texto("nome", "Nome do animal")];
const lote = texto("lote", "Lote");
const perfil = { select: { lote: { select: { nome: true } } } } as const;
const identificacao = { select: { brinco: true, nome: true } } as const;
const coleira = { select: { nome: true, cor: true } } as const;
const medicao = { data: true, ocorridoEm: true, status: true, responsavel: true, observacao: true } as const;
const registro = { ...medicao, horarioEstimado: true, estornadoEm: true, motivoEstorno: true } as const;
const instante = (d: Date | null) => d?.toISOString() ?? null;
const detalhes = (r: {
  data: Date;
  ocorridoEm: Date | null;
  status: string;
  responsavel: string | null;
  observacao: string | null;
}) => ({
  data: dia(r.data),
  ocorridoEm: instante(r.ocorridoEm),
  status: r.status,
  responsavel: r.responsavel,
  observacao: r.observacao,
});
const eventos = (
  r: Parameters<typeof detalhes>[0] & {
    estornadoEm: Date | null;
    motivoEstorno: string | null;
    horarioEstimado: boolean;
  },
) => ({
  ...detalhes(r),
  horarioEstimado: r.horarioEstimado,
  estornadoEm: instante(r.estornadoEm),
  motivoEstorno: r.motivoEstorno,
});

export const fontesBezerreiro = [
  fonte(
    "bez-participacoes",
    eixo,
    "Participação no bezerreiro",
    "permanência no bezerreiro",
    [
      ...animal,
      lote,
      data("desde", "Entrada"),
      data("ate", "Saída"),
      texto("motivoEntrada", "Motivo da entrada"),
      texto("motivoSaida", "Motivo da saída"),
      data("nascimento", "Nascimento"),
      texto("sexo", "Sexo"),
    ],
    {
      chaveAnimal: "animalId",
      dataEvento: "desde",
      aviso:
        "Inclui permanências com pelo menos um dia no período. A saída encerra a permanência no início do dia.",
    },
  ),
  fonte(
    "bez-fases",
    eixo,
    "Fases de aleitamento",
    "período na fase",
    [
      ...animal,
      lote,
      texto("fase", "Fase"),
      data("desde", "Início da fase"),
      data("ate", "Fim da fase"),
      texto("coleira", "Coleira"),
      texto("cor", "Cor atual da coleira"),
      numero("litrosDia", "Volume diário previsto", "L"),
      texto("motivo", "Motivo"),
      numero("versao", "Versão da fase"),
    ],
    {
      chaveAnimal: "animalId",
      dataEvento: "desde",
      aviso: "Exibe a fase registrada em cada intervalo. O volume é o previsto por animal.",
    },
  ),
  fonte(
    "bez-ofertas",
    eixo,
    "Ofertas de leite por grupo",
    "grupo da oferta",
    [
      dataFato,
      lote,
      texto("coleira", "Coleira"),
      numero("previsto", "Volume previsto", "L"),
      litros,
      status,
      numero("diferenca", "Oferecido menos previsto", "L"),
      texto("justificativa", "Justificativa"),
      texto("cor", "Cor atual da coleira"),
      ...ocorrido,
      responsavel,
      observacao,
      ...estorno,
    ],
    { aviso: "Volumes do grupo. Não há medição individual de ingestão. " + historico },
  ),
  fonte(
    "bez-fornecimentos",
    eixo,
    "Fornecimentos de colostro",
    "fornecimento à cria",
    [
      ...animal,
      dataFato,
      litros,
      numero("brix", "Qualidade Brix", "%"),
      status,
      texto("unidade", "Unidade informada"),
      texto("metodo", "Método de avaliação"),
      texto("qualidade", "Classificação da qualidade"),
      texto("tipo", "Tipo"),
      texto("forma", "Forma de fornecimento"),
      ...ocorrido,
      responsavel,
      observacao,
      data("anuladoEm", "Anulação"),
      texto("motivoAnulacao", "Motivo da anulação"),
      texto("excecao", "Justificativa da exceção"),
    ],
    { ...individual, aviso: "O cruzamento individual exige uma cria identificada. " + historico },
  ),
  fonte(
    "bez-acompanhamento",
    eixo,
    "Metas de colostragem",
    "acompanhamento da cria",
    [
      ...animal,
      numero("peso", "Peso de referência", "kg"),
      numero("meta", "Meta de colostro", "L"),
      numero("exames", "Exames vinculados"),
      numero("fornecimentos", "Fornecimentos vinculados"),
    ],
    {
      chaveAnimal: "animalId",
      periodo: false,
      aviso: "Metas cadastradas e quantidades de vínculos atuais, inclusive registros posteriormente anulados.",
    },
  ),
  fonte(
    "bez-imunidade",
    eixo,
    "Exames de imunidade da cria",
    "exame vinculado à colostragem",
    [
      ...animal,
      dataFato,
      texto("exame", "Exame"),
      texto("metodo", "Método"),
      status,
      texto("material", "Material"),
      texto("instrumento", "Instrumento"),
      texto("laboratorio", "Laboratório"),
      numero("resultadoNumero", "Resultado numérico"),
      texto("resultadoTexto", "Resultado textual"),
      texto("resultadoOpcao", "Opção de resultado"),
      texto("unidade", "Unidade do tipo de exame"),
      responsavel,
      observacao,
      data("ocorridoEm", "Data e hora"),
    ],
    {
      ...individual,
      aviso: "Resultados de exames com vínculo explícito. Compare apenas medições da mesma unidade e método.",
    },
  ),
  fonte(
    "bez-coletas",
    eixo,
    "Coleta de colostro",
    "lote de colostro da matriz",
    [
      brinco,
      texto("nome", "Nome da matriz"),
      dataFato,
      litros,
      booleano("primeira", "Primeira retirada"),
      status,
      ...ocorrido,
      responsavel,
      observacao,
      ...estorno,
    ],
    { ...individual, aviso: "A ligação individual é com a matriz. " + historico },
  ),
  fonte(
    "bez-banco",
    eixo,
    "Banco de colostro",
    "unidade do banco",
    [
      texto("codigo", "Código da unidade"),
      data("congelamento", "Congelamento"),
      numero("litros", "Volume", "L"),
      status,
      data("retirada", "Retirada"),
      data("retiradoEm", "Data e hora da retirada"),
    ],
    { aviso: "Unidades congeladas no período com a situação atual." },
  ),
  fonte(
    "bez-preparos",
    eixo,
    "Preparos de colostro",
    "preparo",
    [
      dataFato,
      numero("volume", "Volume final", "L"),
      status,
      responsavel,
      observacao,
      data("ocorridoEm", "Data e hora"),
      data("estornadoEm", "Estorno"),
    ],
    { aviso: historico },
  ),
  fonte(
    "bez-destinos",
    eixo,
    "Destinações de colostro",
    "destinação",
    [
      dataFato,
      status,
      responsavel,
      numero("unidades", "Unidades do banco vinculadas"),
      numero("alocacoes", "Alocações vinculadas"),
      observacao,
      ...ocorrido,
      ...estorno,
    ],
    { aviso: historico },
  ),
];

export async function consultarBezerreiro(id: string, q: Contexto): Promise<Resultado> {
  const { propriedadeId, animalId } = q;
  const take = q.limite + 1;
  const intervalo = { gte: new Date(q.inicio), lte: new Date(q.fim) };
  const periodo = { desde: { lte: intervalo.lte }, OR: [{ ate: null }, { ate: { gt: intervalo.gte } }] };
  const escopo = { propriedadeId, data: intervalo };
  const orderBy = [{ data: "desc" as const }, { ocorridoEm: "desc" as const }, { id: "asc" as const }];
  switch (id) {
    case "bez-participacoes": {
      const registros = await prisma.participacaoBezerreiro.findMany({
        where: { perfil: { propriedadeId }, animalId, ...periodo },
        orderBy: [{ desde: "desc" }, { id: "asc" }],
        take,
        select: {
          animalId: true,
          animal: { select: { ...identificacao.select, dataNascimento: true, sexo: true } },
          perfil,
          desde: true,
          ate: true,
          motivoEntrada: true,
          motivoSaida: true,
        },
      });
      return {
        linhas: registros.map((r) => ({
          animalId: r.animalId,
          animal: r.animal.brinco,
          nome: r.animal.nome,
          lote: r.perfil.lote.nome,
          desde: dia(r.desde),
          ate: r.ate && dia(r.ate),
          motivoEntrada: r.motivoEntrada,
          motivoSaida: r.motivoSaida,
          nascimento: dia(r.animal.dataNascimento),
          sexo: r.animal.sexo,
        })),
      };
    }
    case "bez-fases": {
      const registros = await prisma.periodoFaseBezerreiro.findMany({
        where: {
          participacao: { perfil: { propriedadeId }, animalId },
          faseVersao: { propriedadeId },
          ...periodo,
        },
        orderBy: [{ desde: "desc" }, { id: "asc" }],
        take,
        select: {
          participacao: { select: { animalId: true, animal: identificacao, perfil } },
          faseVersao: { select: { nome: true, versao: true, coleira, litrosDia: true } },
          desde: true,
          ate: true,
          motivo: true,
        },
      });
      return {
        linhas: registros.map(({ participacao: p, faseVersao: f, ...r }) => ({
          animalId: p.animalId,
          animal: p.animal.brinco,
          nome: p.animal.nome,
          lote: p.perfil.lote.nome,
          desde: dia(r.desde),
          ate: r.ate && dia(r.ate),
          motivo: r.motivo,
          fase: f.nome,
          versao: f.versao,
          coleira: f.coleira?.nome ?? null,
          cor: f.coleira?.cor ?? null,
          litrosDia: Number(f.litrosDia),
        })),
      };
    }
    case "bez-ofertas": {
      const registros = await prisma.grupoOfertaBezerreiro.findMany({
        where: { oferta: escopo },
        take,
        orderBy: [{ oferta: { data: "desc" } }, { id: "asc" }],
        select: {
          oferta: { select: { ...registro, perfil } },
          coleira,
          quantidadePrevistaLitros: true,
          quantidadeLitros: true,
          justificativa: true,
        },
      });
      return {
        linhas: registros.map((r) => ({
          ...eventos(r.oferta),
          lote: r.oferta.perfil.lote.nome,
          coleira: r.coleira?.nome ?? null,
          cor: r.coleira?.cor ?? null,
          previsto: Number(r.quantidadePrevistaLitros),
          litros: Number(r.quantidadeLitros),
          diferenca: r.quantidadeLitros.minus(r.quantidadePrevistaLitros).toNumber(),
          justificativa: r.justificativa,
        })),
      };
    }
    case "bez-fornecimentos": {
      const registros = await prisma.fornecimentoColostro.findMany({
        where: { ...escopo, cria: { animalId } },
        take,
        orderBy,
        select: {
          ...medicao,
          horarioEstimado: true,
          cria: { select: { animalId: true, Animal: identificacao } },
          quantidadeLitros: true,
          unidadeInformada: true,
          metodoQualidade: true,
          qualidadeBrix: true,
          qualidadeClassificacao: true,
          tipo: true,
          forma: true,
          anuladoEm: true,
          motivoAnulacao: true,
          acompanhamento: { select: { motivoExcecao: true } },
        },
      });
      return {
        linhas: registros.map((r) => ({
          ...detalhes(r),
          animalId: r.cria.animalId,
          animal: r.cria.Animal?.brinco ?? null,
          nome: r.cria.Animal?.nome ?? null,
          litros: quantia(r.quantidadeLitros),
          unidade: r.unidadeInformada,
          metodo: r.metodoQualidade,
          brix: quantia(r.qualidadeBrix),
          qualidade: r.qualidadeClassificacao,
          tipo: r.tipo,
          forma: r.forma,
          horarioEstimado: r.horarioEstimado,
          anuladoEm: instante(r.anuladoEm),
          motivoAnulacao: r.motivoAnulacao,
          excecao: r.acompanhamento?.motivoExcecao ?? null,
        })),
      };
    }

    case "bez-acompanhamento": {
      const registros = await prisma.acompanhamentoColostragem.findMany({
        where: { propriedadeId, animalId },
        orderBy: { id: "asc" },
        take,
        select: {
          animalId: true,
          animal: identificacao,
          pesoReferenciaKg: true,
          metaLitros: true,
          _count: { select: { exames: true, fornecimentos: true } },
        },
      });
      return {
        linhas: registros.map((r) => ({
          animalId: r.animalId,
          animal: r.animal.brinco,
          nome: r.animal.nome,
          peso: quantia(r.pesoReferenciaKg),
          meta: quantia(r.metaLitros),
          ...r._count,
        })),
      };
    }
    case "bez-imunidade": {
      const registros = await prisma.exameImunidadeColostragem.findMany({
        where: { acompanhamento: { propriedadeId, animalId }, exame: { ...escopo, animalId } },
        orderBy: [{ exame: { data: "desc" } }, { ocorridoEm: "desc" }, { id: "asc" }],
        take,
        select: {
          ocorridoEm: true,
          metodo: true,
          material: true,
          instrumento: true,
          laboratorio: true,
          exame: {
            select: {
              animalId: true,
              animal: identificacao,
              data: true,
              status: true,
              responsavel: true,
              observacao: true,
              tipoExame: { select: { nome: true, unidade: true } },
              resultadoNumero: true,
              resultadoTexto: true,
              resultadoOpcao: true,
            },
          },
        },
      });
      return {
        linhas: registros.map(({ exame: e, ...r }) => ({
          ...r,
          ocorridoEm: instante(r.ocorridoEm),
          data: dia(e.data),
          animalId: e.animalId,
          animal: e.animal.brinco,
          nome: e.animal.nome,
          exame: e.tipoExame.nome,
          unidade: e.tipoExame.unidade,
          status: e.status,
          resultadoNumero: quantia(e.resultadoNumero),
          resultadoTexto: e.resultadoTexto,
          resultadoOpcao: e.resultadoOpcao,
          responsavel: e.responsavel,
          observacao: e.observacao,
        })),
      };
    }
    case "bez-coletas": {
      const registros = await prisma.loteColostro.findMany({
        where: { ...escopo, matrizId: animalId },
        take,
        orderBy,
        select: {
          ...registro,
          matrizId: true,
          matriz: identificacao,
          primeiraRetirada: true,
          quantidadeLitros: true,
        },
      });
      return {
        linhas: registros.map((r) => ({
          ...eventos(r),
          animalId: r.matrizId,
          animal: r.matriz.brinco,
          nome: r.matriz.nome,
          primeira: r.primeiraRetirada,
          litros: Number(r.quantidadeLitros),
        })),
      };
    }
    case "bez-banco": {
      const registros = await prisma.unidadeBancoColostro.findMany({
        where: { propriedadeId, dataCongelamento: intervalo },
        orderBy: [{ dataCongelamento: "desc" }, { id: "asc" }],
        take,
        select: {
          codigo: true,
          status: true,
          dataCongelamento: true,
          volumeLitros: true,
          dataRetirada: true,
          retiradoEm: true,
        },
      });
      return {
        linhas: registros.map((r) => ({
          codigo: r.codigo,
          status: r.status,
          congelamento: dia(r.dataCongelamento),
          litros: Number(r.volumeLitros),
          retirada: r.dataRetirada && dia(r.dataRetirada),
          retiradoEm: instante(r.retiradoEm),
        })),
      };
    }
    case "bez-preparos": {
      const registros = await prisma.preparoColostro.findMany({
        where: escopo,
        take,
        orderBy,
        select: { ...medicao, volumeFinalLitros: true, estornadoEm: true },
      });
      return {
        linhas: registros.map((r) => ({
          ...detalhes(r),
          volume: Number(r.volumeFinalLitros),
          estornadoEm: instante(r.estornadoEm),
        })),
      };
    }
    case "bez-destinos": {
      const registros = await prisma.destinacaoColostro.findMany({
        where: escopo,
        take,
        orderBy,
        select: { ...registro, _count: { select: { alocacoes: true, unidades: true } } },
      });
      return { linhas: registros.map((r) => ({ ...eventos(r), ...r._count })) };
    }
    default:
      throw new ErroRelatorio("Fonte do bezerreiro indisponível.", 403);
  }
}
