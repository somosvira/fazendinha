import { carregarFilasAptidaoTx } from "./filas-aptidao.js";
vi.mock("./filas-aptidao.js", () => ({ carregarFilasAptidaoTx: vi.fn(async () => []) }));
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { consultarPlannerTx, incluirGrupoPlannerTx, previaGrupoPlannerTx } from "./planner.js";
import { consultaPlannerSchema, incluirGrupoPlannerSchema, previaGrupoPlannerSchema, previaSelecaoLivreSchema } from "./planner.schemas.js";

vi.mock("./selecao-contexto.js", () => ({ ampliarContextosSelecaoTx: vi.fn(), referenciasFiltrosSelecaoTx: vi.fn(async () => []) }));
const mocks = vi.hoisted(() => ({ contextos: new Map<string, Record<string, unknown>>(), adicionar: vi.fn() }));
vi.mock("./visitas.js", () => ({
  carregarContextosVisitaTx: vi.fn(async () => ({})),
  contextoAnimalVisitaTx: vi.fn(async (_tx: unknown, id: string) => mocks.contextos.get(id)),
  adicionarAtividadeTx: mocks.adicionar,
}));
type Tx = Prisma.TransactionClient;
function fonte(quantidade = 2) {
  const animais = Array.from({ length: quantidade }, (_, i) => ({ id: randomUUID(), brinco: String(i + 1) }));
  for (const a of animais) mocks.contextos.set(a.id, { animalId: a.id, sexo: "F", brinco: a.brinco, del: 50, situacao: "VAZIA", propriedadeId: 1, lote: null });
  const protocoloId = randomUUID(), etapaId = randomUUID(), rodadaId = randomUUID();
  const tarefas = animais.map(a => ({ id: randomUUID(), previstaPara: new Date("2026-10-14"), precisaoTemporal: "DIA", previsaoPendente: false, etapaId, parametros: {},
    etapa: { id: etapaId, nome: "Diagnóstico", tipo: "AVALIACAO", ordem: 0 }, execucao: { id: randomUUID(), animalId: a.id, rodadaId, inicio: new Date("2026-10-01"), inicioEfetivo: null, precisaoInicioEfetivo: null,
      protocolo: { id: protocoloId, nome: "Protocolo de diagnóstico", tipo: "REPRODUTIVO", versao: 1 }, rodada: { id: rodadaId, nome: "Turma A" } } }));
  const requisicoes = new Map<string, Record<string, unknown>>();
  const visita = { id: randomUUID(), propriedadeId: 1, data: new Date("2026-10-14"), encerradaEm: null, nome: "Visita" };
  const tx = {
    localizacaoAnimal: { findMany: vi.fn(async () => animais.map(a => ({ animalId: a.id }))) },
    necessidadeReprodutiva: { findMany: vi.fn(async (_args: { where: Prisma.NecessidadeReprodutivaWhereInput }): Promise<{ id: string; tarefaId: string; revisaoEm: Date; revisao: number }[]> => []) },
    demandaAcompanhamentoReprodutivo:{findMany:vi.fn(async()=>[])},
    tarefaProtocolo: { findMany: vi.fn(async () => tarefas) },
    participanteVisita: { findMany: vi.fn(async () => []) }, atividadeVisita: { findMany: vi.fn(async () => []) },
    avaliacaoReprodutiva: { findMany: vi.fn(async () => []) }, selecaoVisita: { findMany: vi.fn(async () => []) },
    visitaVeterinaria: { findMany: vi.fn(async () => []), findFirst: vi.fn(async () => visita), findFirstOrThrow: vi.fn(async () => visita) },
    requisicaoPecuaria: { findUnique: vi.fn(async ({ where }: { where: { chave: string } }) => requisicoes.get(where.chave) ?? null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { requisicoes.set(String(data.chave), data); return data; }) },
    auditoriaPecuaria: { create: vi.fn(async () => ({})) }, $executeRaw: vi.fn(async () => 1), $queryRaw: vi.fn(async () => []),
  };
  mocks.adicionar.mockImplementation(async (_tx: Tx, _id: string, input: { participantes: { animalId: string; motivos: string[] }[] }) => ({ id: randomUUID(), participantes: input.participantes }));
  return { tx: tx as unknown as Tx, leitor: tx, visita, animais, tarefas };
}
const consulta = consultaPlannerSchema.parse({ propriedadeId: 1, data: "2026-10-14" });
beforeEach(() => { vi.clearAllMocks(); mocks.contextos.clear(); });
describe("planner completo, prévia e inclusão", () => {
  it.each([true, false])("omite reconfirmação guiada sem demanda após reversão, previsão pendente %s", async previsaoPendente => {
    const { tx, tarefas } = fonte(1);
    Object.assign(tarefas[0].etapa, { configuracao: { referenciaPrazoReconfirmacao: true } });
    tarefas[0].previsaoPendente = previsaoPendente;
    expect((await consultarPlannerTx(tx, consulta)).totalGrupos).toBe(0);
  });
  it("consulta grupo acima de 500 e pagina acima de 1000 conservando total/fingerprint completos", async () => {
    const { tx, leitor } = fonte(1201);
    const planner = await consultarPlannerTx(tx, consulta);
    expect(planner).toMatchObject({ totalGrupos: 1, totais: { animaisUnicos: 1201, procedimentos: 1201 }, grupos: [{ totalAnimais: 1201, totalProcedimentos: 1201 }] });
    const grupo = planner.grupos[0].grupo;
    const pagina1 = await previaGrupoPlannerTx(tx, previaGrupoPlannerSchema.parse({ ...consulta, grupo, tamanhoPagina: 200 }));
    const pagina7 = await previaGrupoPlannerTx(tx, previaGrupoPlannerSchema.parse({ ...consulta, grupo, pagina: 7, tamanhoPagina: 200 }));
    expect(pagina1.animais).toHaveLength(200);
    expect(pagina7.animais).toHaveLength(1);
    expect(pagina7.total).toBe(1201);
    expect(pagina7.fingerprint).toBe(pagina1.fingerprint);
    expect(leitor.tarefaProtocolo.findMany).toHaveBeenCalledWith(expect.not.objectContaining({ take: expect.anything() }));
    expect(leitor.localizacaoAnimal.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ propriedadeId: 1, desde: { lte: new Date("2026-10-14") } }) }));
  });
  it("projeta revisão da tarefa suspensa sem demanda na agenda e preserva a previsão original", async () => {
    const { tx, leitor, tarefas } = fonte(1);
    const original = tarefas[0].previstaPara;
    tarefas[0].previsaoPendente = true;
    leitor.necessidadeReprodutiva.findMany.mockResolvedValue([{ id: randomUUID(), tarefaId: tarefas[0].id, revisaoEm: new Date("2026-10-20"), revisao: 2 }]);
    const antes = await consultarPlannerTx(tx, consulta);
    expect(antes.grupos[0]).toMatchObject({ previstaPara: "2026-10-20", precisaoTemporal: "DIA" });
    const noDia = await consultarPlannerTx(tx, { ...consulta, data: "2026-10-20" });
    expect(noDia.grupos[0]).toMatchObject({ previstaPara: "2026-10-20", janela: "DIA" });
    expect(tarefas[0].previstaPara).toBe(original);
    expect(tarefas[0].previsaoPendente).toBe(true);
    expect(leitor.necessidadeReprodutiva.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ propriedadeId: 1, demandaId: null, convergidaParaId: null, decisao: "SUSPENDER", situacao: { notIn: ["RESOLVIDO", "DISPENSADO", "ENCERRADO"] } }) }));
  });
  it.each(["SUSPENSO", "PENDENTE", "ATRASADO", "RESOLVIDO", "DISPENSADO", "ENCERRADO"])("conserva revisão vigente após reconciliação em %s, excluindo estados terminais", async (situacao) => {
    const { tx, leitor, tarefas } = fonte(1);
    leitor.necessidadeReprodutiva.findMany.mockImplementation(async ({ where }) => {
      const filtro = where.situacao;
      const admitida = typeof filtro === "string" ? filtro === situacao : !Array.isArray(filtro?.notIn) || !filtro.notIn.includes(situacao);
      return admitida ? [{ id: randomUUID(), tarefaId: tarefas[0].id, revisaoEm: new Date("2026-10-20"), revisao: 3 }] : [];
    });
    const resultado = await consultarPlannerTx(tx, { ...consulta, data: "2026-10-20" });
    const terminal = ["RESOLVIDO", "DISPENSADO", "ENCERRADO"].includes(situacao);
    expect(resultado.grupos[0].previstaPara).toBe(terminal ? "2026-10-14" : "2026-10-20");
    if (!terminal) expect(resultado.grupos[0].janela).toBe("DIA");
  });
  it("ordena protocolo por brinco natural antes de paginar e preparar, mantendo empates estáveis", async () => {
    const { tx, animais, visita } = fonte(4);
    ["10", "2", "2", "1"].forEach((brinco, indice) => {
      const id = animais[indice].id;
      mocks.contextos.set(id, { ...mocks.contextos.get(id), brinco });
    });
    const planner = await consultarPlannerTx(tx, consulta), grupo = planner.grupos[0].grupo;
    const pagina1 = await previaGrupoPlannerTx(tx, previaGrupoPlannerSchema.parse({ ...consulta, grupo, tamanhoPagina: 2 }));
    const pagina2 = await previaGrupoPlannerTx(tx, previaGrupoPlannerSchema.parse({ ...consulta, grupo, pagina: 2, tamanhoPagina: 2 }));
    const idsEsperados = [animais[3].id, animais[1].id, animais[2].id, animais[0].id];
    expect([...pagina1.animais, ...pagina2.animais].map(a => a.animalId)).toEqual(idsEsperados);
    const resultado = await incluirGrupoPlannerTx(tx, visita.id, incluirGrupoPlannerSchema.parse({
      propriedadeId: 1, chave: randomUUID(), grupo, fingerprint: pagina1.fingerprint,
    }), null);
    expect(resultado.atividades.flatMap(a => a.participantes.map(p => p.animalId))).toEqual(idsEsperados);
  });
  it("inclui o conjunto completo em atividades até 1000; reenvio recupera resultado sem adicionar novamente", async () => {
    const { tx, visita } = fonte(1001);
    const planner = await consultarPlannerTx(tx, consulta), grupo = planner.grupos[0].grupo;
    const previa = await previaGrupoPlannerTx(tx, previaGrupoPlannerSchema.parse({ ...consulta, grupo }));
    const input = incluirGrupoPlannerSchema.parse({ propriedadeId: 1, chave: randomUUID(), grupo, fingerprint: previa.fingerprint });
    const resultado = await incluirGrupoPlannerTx(tx, visita.id, input, null);
    expect(resultado).toMatchObject({ totalAnimais: 1001, totalProcedimentos: 1001 });
    expect(resultado.atividades.map(a => a.participantes.length)).toEqual([1000, 1]);
    expect(mocks.adicionar).toHaveBeenCalledTimes(2);
    expect(await incluirGrupoPlannerTx(tx, visita.id, input, null)).toEqual(JSON.parse(JSON.stringify(resultado)));
    expect(mocks.adicionar).toHaveBeenCalledTimes(2);
    await expect(incluirGrupoPlannerTx(tx, visita.id, { ...input, excluidos: [resultado.atividades[0].participantes[0].animalId] }, null)).rejects.toMatchObject({ code: "CONFLITO" });
  });
  it("um animal com duas tarefas conta uma vez e gera dois procedimentos em atividades compatíveis", async () => {
    const { tx, tarefas, visita } = fonte(1);
    tarefas.push({ ...tarefas[0], id: randomUUID() });
    const planner = await consultarPlannerTx(tx, consulta), grupo = planner.grupos[0].grupo;
    expect(planner.totais).toEqual({ animaisUnicos: 1, procedimentos: 2 });
    const previa = await previaGrupoPlannerTx(tx, previaGrupoPlannerSchema.parse({ ...consulta, grupo }));
    const resultado = await incluirGrupoPlannerTx(tx, visita.id, incluirGrupoPlannerSchema.parse({ propriedadeId: 1, chave: randomUUID(), grupo, fingerprint: previa.fingerprint }), null);
    expect(resultado).toMatchObject({ totalAnimais: 1, totalProcedimentos: 2 });
    expect(resultado.atividades).toHaveLength(2);
  });
  it("contexto alterado fora da página invalida a inclusão antes de gravar atividade", async () => {
    const { tx, animais, visita } = fonte(201);
    const planner = await consultarPlannerTx(tx, consulta), grupo = planner.grupos[0].grupo;
    const previa = await previaGrupoPlannerTx(tx, previaGrupoPlannerSchema.parse({ ...consulta, grupo }));
    mocks.contextos.set(animais[200].id, { ...mocks.contextos.get(animais[200].id), del: 51 });
    await expect(incluirGrupoPlannerTx(tx, visita.id, incluirGrupoPlannerSchema.parse({ propriedadeId: 1, chave: randomUUID(), grupo, fingerprint: previa.fingerprint }), null)).rejects.toMatchObject({ code: "CONFLITO", campo: "fingerprint" });
    expect(mocks.adicionar).not.toHaveBeenCalled();
  });
  it("exclusões precisam pertencer ao grupo e não cortam os demais animais", async () => {
    const { tx, animais, visita } = fonte(3);
    const planner = await consultarPlannerTx(tx, consulta), grupo = planner.grupos[0].grupo;
    const previa = await previaGrupoPlannerTx(tx, previaGrupoPlannerSchema.parse({ ...consulta, grupo }));
    const input = incluirGrupoPlannerSchema.parse({ propriedadeId: 1, chave: randomUUID(), grupo, fingerprint: previa.fingerprint, excluidos: [animais[0].id] });
    expect(await incluirGrupoPlannerTx(tx, visita.id, input, null)).toMatchObject({ totalAnimais: 2, totalProcedimentos: 2 });
    await expect(incluirGrupoPlannerTx(tx, visita.id, { ...input, chave: randomUUID(), excluidos: [randomUUID()] }, null)).rejects.toMatchObject({ code: "VALIDACAO", campo: "excluidos" });
  });
  it("exposição do contexto não inclui payload financeiro, custos nem IDs de fatos de outro sítio", async () => {
    const { tx, animais } = fonte(1);
    mocks.contextos.set(animais[0].id, { ...mocks.contextos.get(animais[0].id), ultimaTentativa: { id: "outro-sitio", valorServicoAtribuido: "999" }, custoTotal: "999" });
    const planner = await consultarPlannerTx(tx, consulta), grupo = planner.grupos[0].grupo;
    const previa = await previaGrupoPlannerTx(tx, previaGrupoPlannerSchema.parse({ ...consulta, grupo }));
    expect(previa.animais[0]).not.toHaveProperty("ultimaTentativa");
    expect(previa.animais[0]).not.toHaveProperty("custoTotal");
  });
});

describe("agenda independente e preparação livre", () => {
  const criterios = {versao:2,todas:[],qualquer:[],ordenacao:[{campo:"BRINCO",direcao:"ASC"}],politicaDesconhecidos:"EXCLUIR"};
  it("retira salvas antes de totais/paginação sem consultar o cadastro", async()=>{
    const {tx,leitor}=fonte();
    leitor.selecaoVisita.findMany.mockRejectedValue(new Error("Agenda não deve consultar salvas"));
    const r=await consultarPlannerTx(tx,{...consulta,tamanhoPagina:1},true);
    expect(r.totalGrupos).toBe(1);expect(r.totais.animaisUnicos).toBe(2);expect(leitor.selecaoVisita.findMany).not.toHaveBeenCalled();
  });
  it("resume toda a seleção livre antes de paginar",async()=>{
    const {tx}=fonte(201);const grupo={origem:"LIVRE",nome:"Grupo completo",tipo:"APLICACAO_SANITARIA",criterios};
    const r=await previaGrupoPlannerTx(tx,previaGrupoPlannerSchema.parse({...consulta,grupo,tamanhoPagina:200}));
    expect(r.animais).toHaveLength(200);expect(r.total).toBe(201);expect(r.resumoSelecao?.porSituacao).toEqual([{situacao:"VAZIA",animais:201}]);
  });
  it("assina contexto independentemente da atividade para detectar mudança entre duas prévias",async()=>{
    const {tx,animais}=fonte();const grupo={origem:"LIVRE",nome:"Grupo livre",tipo:"AVALIACAO_REPRODUTIVA",criterios};
    const a=await previaGrupoPlannerTx(tx,previaGrupoPlannerSchema.parse({...consulta,grupo}));
    const b=await previaGrupoPlannerTx(tx,previaGrupoPlannerSchema.parse({...consulta,grupo:{...grupo,tipo:"APLICACAO_SANITARIA",nome:"Outro nome"}}));
    expect(a.assinaturaContexto).toBe(b.assinaturaContexto);expect(a.fingerprint).not.toBe(b.fingerprint);
    mocks.contextos.get(animais[0].id)!.del=51;
    const c=await previaGrupoPlannerTx(tx,previaGrupoPlannerSchema.parse({...consulta,grupo}));expect(c.assinaturaContexto).not.toBe(a.assinaturaContexto);
  });
  it("não elimina machos silenciosamente e bloqueia preparação reprodutiva identificando o animal", async()=>{
    const {tx,visita,animais}=fonte();mocks.contextos.get(animais[1].id)!.sexo="M";
    const grupo={origem:"LIVRE",nome:"Grupo livre",tipo:"AVALIACAO_REPRODUTIVA",criterios,incluidosManualmente:[]};
    const p=await previaGrupoPlannerTx(tx,previaGrupoPlannerSchema.parse({...consulta,grupo}));
    expect(p.total).toBe(2);
    await expect(incluirGrupoPlannerTx(tx,visita.id,incluirGrupoPlannerSchema.parse({chave:randomUUID(),propriedadeId:1,grupo,fingerprint:p.fingerprint}),null)).rejects.toThrow(/Ajuste os animais: 2/);
    expect(mocks.adicionar).not.toHaveBeenCalled();
  });
  it("permite inclusão fora do filtro, recusa fora do sítio e assina a exceção",async()=>{
    const {tx,animais}=fonte();
    const grupo={origem:"LIVRE",nome:"Grupo livre",tipo:"APLICACAO_SANITARIA",criterios:{...criterios,todas:[{tipo:"FAIXA",campo:"DEL",min:100}]},incluidosManualmente:[animais[0].id]};
    const p=await previaGrupoPlannerTx(tx,previaGrupoPlannerSchema.parse({...consulta,grupo}));
    expect(p.total).toBe(1);expect(p.animais[0].motivos).toContain("Inclusão manual fora dos filtros");
    const sem=await previaGrupoPlannerTx(tx,previaGrupoPlannerSchema.parse({...consulta,grupo:{...grupo,incluidosManualmente:[]}}));expect(p.fingerprint).not.toBe(sem.fingerprint);
    await expect(previaGrupoPlannerTx(tx,previaGrupoPlannerSchema.parse({...consulta,grupo:{...grupo,incluidosManualmente:[randomUUID()]}}))).rejects.toThrow(/fora do sítio/);
  });
  it("prepara origem/snapshot comum e repete o envio sem adicionar a atividade novamente",async()=>{
    const {tx,visita}=fonte();const grupo={origem:"LIVRE",nome:"Grupo livre",tipo:"APLICACAO_SANITARIA",criterios,incluidosManualmente:[]};
    const p=await previaGrupoPlannerTx(tx,previaGrupoPlannerSchema.parse({...consulta,grupo}));const input=incluirGrupoPlannerSchema.parse({chave:randomUUID(),propriedadeId:1,grupo,fingerprint:p.fingerprint});
    await incluirGrupoPlannerTx(tx,visita.id,input,null);await incluirGrupoPlannerTx(tx,visita.id,input,null);
    expect(mocks.adicionar).toHaveBeenCalledOnce();expect(mocks.adicionar.mock.calls[0][2].contexto).toMatchObject({percursoVisita:{versao:1,origem:"LIVRE"},selecaoCriterios:{versao:2}});
  });
});

it("aptidão devida aparece sem agendamento, separada do DG, com identidade compartilhada", async () => {
  const { tx, animais } = fonte(1);
  const necessidadeId = `APTIDAO:${animais[0].id}:INICIAL`;
  vi.mocked(carregarFilasAptidaoTx).mockResolvedValueOnce([{ animalId: animais[0].id, necessidadeId, fila: "AVALIACAO_DEVIDA", tipoExameId: randomUUID(),
    clinica: { estado: "NAO_DETERMINADA", exameId: null, data: null, retornoEm: null, resultado: null },
    necessidade: { necessidadeId, estado: "AVALIACAO_DEVIDA", devidaDesde: "2026-10-01", pendencias: [], criteriosNaoAtingidos: [], evidenciaIds: [] },
    visitasAbertas: [], pevOriginalAte: "2026-10-20" }]);
  const planner = await consultarPlannerTx(tx, consulta);
  const aptidao = planner.grupos.find(g => g.grupo.origem === "APTIDAO");
  expect(aptidao).toMatchObject({ nome: "Avaliação de aptidão devida", secao: "REPRODUCAO", tipo: "EXAME_SANITARIO", previstaPara: null,
    contexto: { finalidade: "APTIDAO_REPRODUTIVA", necessidadesPorAnimal: { [animais[0].id]: necessidadeId } } });
  expect(planner.grupos.some(g => g.grupo.origem === "PROTOCOLO")).toBe(true);
});

describe("prévia restrita da programação", () => {
  it("lê somente as fêmeas selecionadas no sítio antes de paginar", async () => {
    const { tx, leitor, animais } = fonte(4);
    const ids = [animais[1].id, animais[3].id];
    const grupo = { origem: "LIVRE", nome: "Programação", tipo: "INICIAR_IATF",
      criterios: { versao: 2, todas: [], qualquer: [], ordenacao: [{ campo: "BRINCO", direcao: "ASC" }], politicaDesconhecidos: "EXCLUIR" },
      incluidosManualmente: ids,
    };
    const entrada = previaSelecaoLivreSchema.parse({ ...consulta, grupo, apenasIncluidos: true, tamanhoPagina: 1 });
    const primeira = await previaGrupoPlannerTx(tx, entrada);
    const segunda = await previaGrupoPlannerTx(tx, { ...entrada, pagina: 2 });
    expect(primeira.total).toBe(2);
    expect(primeira.animais.map(a => a.animalId)).toEqual([ids[0]]);
    expect(segunda.animais.map(a => a.animalId)).toEqual([ids[1]]);
    expect(segunda.fingerprint).toBe(primeira.fingerprint);
    expect(leitor.localizacaoAnimal.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ propriedadeId: 1, animalId: { in: ids }, animal: expect.objectContaining({ sexo: "F" }) }),
    }));
    const anterior = await previaGrupoPlannerTx(tx, { ...entrada, apenasIncluidos: false, tamanhoPagina: 4 });
    expect(anterior.total).toBe(4);
    expect(anterior.fingerprint).not.toBe(primeira.fingerprint);
    const fora = previaSelecaoLivreSchema.parse({ ...entrada, grupo: { ...grupo, incluidosManualmente: [randomUUID()] } });
    await expect(previaGrupoPlannerTx(tx, fora)).rejects.toThrow(/fora do sítio/);
    expect(previaSelecaoLivreSchema.safeParse({ ...entrada, grupo: { ...grupo, tipo: "EXAME_SANITARIO" } }).success).toBe(false);
    expect(previaSelecaoLivreSchema.safeParse({ ...entrada, grupo: { ...grupo, incluidosManualmente: Array.from({ length: 101 }, () => randomUUID()) } }).success).toBe(false);
  });
});
