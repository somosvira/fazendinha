/* Relatórios financeiros persistidos — I/O Prisma e storage.
 *
 * Gerar = validar cadastros → registrar PROCESSANDO → montar o snapshot
 * (relatório gerencial filtrado + composição por item) → gravar o PDF →
 * CONCLUIDO. Falha deixa o registro como FALHOU e preserva o rascunho.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { env } from "../../env.js";
import { SEM_VINCULO } from "../../lib/ids.js";
import { getStorage } from "../../lib/storage.js";
import { gerarRelatorioGerencial } from "../relatorio-gerencial.js";
import { operacaoSemFolha } from "./folha.regras.js";
import { FinanceiroError } from "./regras.js";
import { comporItens, descreverFiltros, type SnapshotRelatorio, type SnapshotRelatorioEmitido } from "./relatorios.calc.js";
import { gerarPdfRelatorio } from "./relatorios.pdf.js";
import { TIPOS_RELATORIO, type ConfiguracaoRelatorioFinanceiro, type RascunhoConfiguracaoRelatorio } from "./relatorios.schemas.js";
import { hashConfirmacao } from "./idempotencia.js";

const json = (valor: unknown) => valor as Prisma.InputJsonValue;
const inicioDoDia = (dia: string) => new Date(`${dia}T00:00:00.000Z`);
const fimDoDia = (dia: string) => new Date(`${dia}T23:59:59.999Z`);

const camposLista = {
  id: true, nome: true, status: true, parametros: true, propriedadeId: true, autorNome: true,
  geradoEm: true, concluidoEm: true, erro: true, propriedade: { select: { nome: true } },
} satisfies Prisma.RelatorioFinanceiroSelect;
type RelatorioLista = Prisma.RelatorioFinanceiroGetPayload<{ select: typeof camposLista }>;

// O autor exibido é o nome registrado na emissão, não o nome atual do usuário.
const mapear = ({ id, nome, status, parametros, propriedadeId, autorNome, geradoEm, concluidoEm, erro, propriedade }: RelatorioLista) =>
  ({ id, nome, status, parametros, propriedadeId, autor: autorNome, geradoEm, concluidoEm, erro, propriedade: propriedade.nome });

function objetoJson(valor: Prisma.JsonValue | undefined): valor is Prisma.JsonObject {
  return valor != null && typeof valor === "object" && !Array.isArray(valor);
}

function ocultarSaldos<T extends SnapshotRelatorioEmitido>(snapshot: T): T {
  return {
    ...snapshot,
    dadosBancariosOcultos: true,
    gerencial: {
      ...snapshot.gerencial,
      resumo: { ...snapshot.gerencial.resumo, saldoContasFinal: null },
      saldoContas: null,
    },
  };
}

function snapshotNoModoGastos(valor: Prisma.JsonValue): SnapshotRelatorioEmitido {
  if (!objetoJson(valor) || (valor.versao !== 1 && valor.versao !== 2) || !objetoJson(valor.gerencial) || !objetoJson(valor.gerencial.resumo)) {
    throw new FinanceiroError("CONFLITO", "Este formato de relatório não tem uma visualização compatível com o modo Gastos");
  }

  const snapshot = valor as unknown as SnapshotRelatorioEmitido;
  const geradoEmGastos = snapshot.versao === 2 && snapshot.gerencial.meta?.modoFinanceiro === "GASTOS"
    && snapshot.gerencial.resumo.saldoContasFinal === null && snapshot.gerencial.saldoContas === null;
  return geradoEmGastos ? snapshot : ocultarSaldos(snapshot);
}

export async function listarRelatorios(propriedadeId: number | null, verSalarios = true) {
  const relatorios = await prisma.relatorioFinanceiro.findMany({
    where: { ...(propriedadeId != null ? { propriedadeId } : {}), ...(!verSalarios ? { contemDadosSalariais: false } : {}) },
    orderBy: [{ geradoEm: "desc" }, { id: "desc" }],
    select: camposLista,
  });
  return relatorios.map(mapear);
}

export async function obterRelatorio(id: string, propriedadeId: number | null, verSalarios = true) {
  const relatorio = await prisma.relatorioFinanceiro.findFirst({
    where: { id, ...(propriedadeId != null ? { propriedadeId } : {}), ...(!verSalarios ? { contemDadosSalariais: false } : {}) },
    select: { ...camposLista, snapshot: true, propriedade: { select: { nome: true, modoFinanceiro: true } } },
  });
  if (!relatorio) throw new FinanceiroError("NAO_ENCONTRADO", "Relatório não encontrado");
  const { snapshot, propriedade } = relatorio;
  return {
    ...mapear(relatorio),
    snapshot: snapshot !== null && propriedade.modoFinanceiro === "GASTOS"
      ? snapshotNoModoGastos(snapshot)
      : snapshot as unknown as SnapshotRelatorioEmitido | null,
  };
}

export const obterRascunho = (propriedadeId: number, usuarioId: number) =>
  prisma.rascunhoRelatorioFinanceiro.findUnique({ where: { propriedadeId_criadoPorId: { propriedadeId, criadoPorId: usuarioId } } });

const CONFLITO_RASCUNHO = "O rascunho foi alterado em outra sessão. Recarregue a página antes de continuar.";

/** Concorrência otimista: só grava sobre a versão que o cliente leu. */
export async function salvarRascunho(propriedadeId: number, usuarioId: number, configuracao: RascunhoConfiguracaoRelatorio, versao?: number) {
  const atual = await obterRascunho(propriedadeId, usuarioId);
  if (!atual) {
    if (versao !== undefined) throw new FinanceiroError("CONFLITO", CONFLITO_RASCUNHO);
    try {
      return await prisma.rascunhoRelatorioFinanceiro.create({ data: { propriedadeId, criadoPorId: usuarioId, configuracao: json(configuracao) } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new FinanceiroError("CONFLITO", CONFLITO_RASCUNHO);
      throw e;
    }
  }
  if (versao !== atual.versao) throw new FinanceiroError("CONFLITO", CONFLITO_RASCUNHO);
  const { count } = await prisma.rascunhoRelatorioFinanceiro.updateMany({ where: { id: atual.id, versao }, data: { configuracao: json(configuracao), versao: { increment: 1 } } });
  if (count === 0) throw new FinanceiroError("CONFLITO", CONFLITO_RASCUNHO);
  return prisma.rascunhoRelatorioFinanceiro.findUniqueOrThrow({ where: { id: atual.id } });
}

export const descartarRascunho = (propriedadeId: number, usuarioId: number) =>
  prisma.rascunhoRelatorioFinanceiro.deleteMany({ where: { propriedadeId, criadoPorId: usuarioId } });

/** Cadastros inativos continuam válidos: o relatório pode olhar para o passado. */
async function carregarCadastros(configuracao: ConfiguracaoRelatorioFinanceiro) {
  const semSentinela = (id: string | typeof SEM_VINCULO): id is string => id !== SEM_VINCULO;
  const categoriaIds = configuracao.categoriaIds.filter(semSentinela);
  const centroCustoIds = configuracao.centroCustoIds.filter(semSentinela);
  const parceiroIds = configuracao.parceiroIds.filter(semSentinela);
  const grupoIds = configuracao.grupoIds.filter(semSentinela);
  const [categorias, centrosCusto, parceiros, grupos] = await Promise.all([
    // A composição e o gerencial já precisam dos cadastros completos. A mesma
    // leitura valida os filtros e mantém os nomes consistentes no documento.
    prisma.categoria.findMany({ select: { id: true, nome: true, grupo: { select: { id: true, nome: true } } } }),
    prisma.centroCusto.findMany({ select: { id: true, nome: true } }),
    parceiroIds.length ? prisma.parceiro.findMany({ where: { id: { in: parceiroIds } }, select: { id: true, nome: true } }) : [],
    grupoIds.length ? prisma.grupoCategoria.findMany({ where: { id: { in: grupoIds } }, select: { id: true, nome: true } }) : [],
  ]);
  const gruposPorCategoria = new Map(categorias.map(c => [c.id, c.grupo]));
  const nomesCentro = new Map(centrosCusto.map(c => [c.id, c.nome]));
  if (categoriaIds.some(id => !gruposPorCategoria.has(id))) throw new FinanceiroError("VALIDACAO", "Uma das categorias selecionadas não existe mais", "categoriaIds");
  if (centroCustoIds.some(id => !nomesCentro.has(id))) throw new FinanceiroError("VALIDACAO", "Um dos centros de custo selecionados não existe mais", "centroCustoIds");
  if (parceiros.length !== parceiroIds.length) throw new FinanceiroError("VALIDACAO", "Um dos parceiros selecionados não existe mais", "parceiroIds");
  if (grupos.length !== grupoIds.length) throw new FinanceiroError("VALIDACAO", "Um dos grupos de categorias selecionados não existe mais", "grupoIds");
  return { categorias, centrosCusto, parceiros, grupos, gruposPorCategoria, nomesCentro };
}

export async function gerarRelatorio(propriedadeId: number, usuario: { id: number | null; nome: string }, configuracao: ConfiguracaoRelatorioFinanceiro, versaoRascunho?: number, idReenvio?: string, verSalarios = true) {
  // Chamadores internos podem retomar uma emissão interrompida sem duplicar o registro/PDF.
  // A interface mantém o comportamento anterior (uma emissão nova por pedido).
  const existente = idReenvio ? await prisma.relatorioFinanceiro.findFirst({ where: { id: idReenvio, ...(!verSalarios ? { contemDadosSalariais: false } : {}) }, include: { propriedade: { select: { nome: true } } } }) : null;
  if (existente && (existente.propriedadeId !== propriedadeId || existente.autorId !== usuario.id || hashConfirmacao(existente.parametros) !== hashConfirmacao(configuracao))) {
    throw new FinanceiroError("CONFLITO", "Identificador de emissão utilizado com outro autor, sítio ou configuração.");
  }
  if (existente?.status === "CONCLUIDO") return mapear(existente);
  // Retomar uma emissão sem folha nunca pode gravar salários em um arquivo
  // que continuará visível para quem não tem essa permissão.
  const incluirSalarios = verSalarios && (existente?.contemDadosSalariais ?? true);
  const cadastros = await carregarCadastros(configuracao);
  const filtros = descreverFiltros(configuracao, cadastros);
  const { categorias, gruposPorCategoria, nomesCentro } = cadastros;
  const criado = existente ?? await prisma.relatorioFinanceiro.create({
    data: { ...(idReenvio ? { id: idReenvio } : {}), nome: configuracao.nome, parametros: json(configuracao), propriedadeId, contemDadosSalariais: verSalarios, autorId: usuario.id, autorNome: usuario.nome },
  });
  if (existente) await prisma.relatorioFinanceiro.update({ where: { id: existente.id }, data: { status: "PROCESSANDO", erro: null } });
  try {
    // Grupo vivo de cada categoria: o filtro por grupo vira a lista das suas
    // categorias, que é o que o rateio de cada parte conhece.
    const filtro = {
      ...configuracao,
      categoriasDosGrupos: [
        ...categorias.filter((c) => configuracao.grupoIds.includes(c.grupo?.id ?? SEM_VINCULO)).map((c) => c.id),
        ...(configuracao.grupoIds.includes(SEM_VINCULO) ? [SEM_VINCULO] : []),
      ],
    };
    const [gerencial, operacoes] = await Promise.all([
      gerarRelatorioGerencial({ inicio: configuracao.dataInicio, fim: configuracao.dataFim, regime: configuracao.regime }, propriedadeId, filtro, incluirSalarios, nomesCentro),
      prisma.operacao.findMany({
        where: {
          propriedadeId,
          ...(!incluirSalarios ? { AND: [operacaoSemFolha] } : {}),
          data: { gte: inicioDoDia(configuracao.dataInicio), lte: fimDoDia(configuracao.dataFim) },
          tipo: { in: configuracao.tipos.length ? configuracao.tipos : [...TIPOS_RELATORIO] },
          ...(configuracao.status.length ? { status: { in: configuracao.status } } : {}),
        },
        include: {
          itens: { orderBy: { ordem: "asc" } }, centroCusto: { select: { nome: true } }, parceiro: { select: { nome: true } },
          compromissos: {
            where: { status: { not: "CANCELADO" }, itensFolha: { some: {} }, operacao: { tipo: "FOLHA_SALARIAL" } },
            select: { itensFolha: { select: {
              nome: true, valorDevido: true,
              parceiroId: true, parceiro: { select: { nome: true } },
            } } },
            orderBy: { seq: "asc" },
          },
        },
        orderBy: [{ data: "asc" }, { numero: "asc" }],
      }),
    ]);
    const snapshot: SnapshotRelatorio = {
      versao: 2, nome: configuracao.nome, geradoEm: criado.geradoEm.toISOString(), autor: usuario.nome,
      propriedade: gerencial.meta.propriedade, configuracao, filtros, gerencial, composicao: comporItens(operacoes.map(o => ({
        ...o, compromissos: o.compromissos.flatMap(c => c.itensFolha.map(item => ({
          parceiroId: item.parceiroId, parceiro: item.parceiro, valorOriginal: item.valorDevido, itemFolha: { nome: item.nome },
        }))),
      })), filtro, nomesCentro, gruposPorCategoria),
    };
    const storageKey = `${env.STORAGE_NAMESPACE}/relatorios-financeiros/${propriedadeId}/${criado.id}.pdf`;
    await (await getStorage()).putObject({ key: storageKey, body: gerarPdfRelatorio(snapshot), contentType: "application/pdf" });
    const confirmar = prisma.relatorioFinanceiro.update({
      where: { id: criado.id },
      data: { status: "CONCLUIDO", storageKey, snapshot: json(snapshot), concluidoEm: new Date() },
      select: camposLista,
    });
    // Confirmar a emissão e consumir só o rascunho que a originou na mesma
    // transação. Uma edição posterior em outra aba continua disponível.
    const concluido = usuario.id && versaoRascunho
      ? (await prisma.$transaction([
          confirmar,
          prisma.rascunhoRelatorioFinanceiro.deleteMany({ where: { propriedadeId, criadoPorId: usuario.id, versao: versaoRascunho } }),
        ]))[0]
      : await confirmar;
    return mapear(concluido);
  } catch (e) {
    console.error("[relatorios-financeiros]", e);
    await prisma.relatorioFinanceiro.updateMany({ where: { id: criado.id, status: "PROCESSANDO" }, data: { status: "FALHOU", erro: "Não foi possível montar o relatório. Tente gerar novamente." } });
    throw e;
  }
}

export async function baixarRelatorio(id: string, propriedadeId: number | null, verSalarios = true) {
  const relatorio = await prisma.relatorioFinanceiro.findFirst({
    where: { id, status: "CONCLUIDO", ...(propriedadeId != null ? { propriedadeId } : {}), ...(!verSalarios ? { contemDadosSalariais: false } : {}) },
    select: { nome: true, storageKey: true, snapshot: true, propriedade: { select: { modoFinanceiro: true } } },
  });
  if (!relatorio?.storageKey) throw new FinanceiroError("NAO_ENCONTRADO", "Relatório não encontrado");
  const nome = relatorio.nome.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim() || "relatorio";
  if (relatorio.propriedade.modoFinanceiro === "GASTOS") {
    const snapshot = snapshotNoModoGastos(relatorio.snapshot);
    if (snapshot.dadosBancariosOcultos) {
      return { nome: `${nome} - modo Gastos.pdf`, buffer: gerarPdfRelatorio(snapshot) };
    }
  }
  return { nome: `${nome}.pdf`, buffer: await (await getStorage()).getObjectBuffer({ key: relatorio.storageKey }) };
}
