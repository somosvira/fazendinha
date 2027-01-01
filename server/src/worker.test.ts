import { describe,it,expect,vi,beforeEach } from "vitest";
const mock=vi.hoisted(()=>({env:{ASSISTENTE_CONSULTA_ENABLED:false,REPRODUCAO_AUTOMACAO_ENABLED:false,ALERTAS_CRON_ENABLED:false,NUTRICAO_MENSAL_ENABLED:false,NUTRICAO_AUTOMACAO_ENABLED:false},radar:vi.fn(),isolar:vi.fn(),automacoes:vi.fn(),nutricao:vi.fn(),criar:vi.fn(),avaliar:vi.fn(),avaliarReproducao:vi.fn(),disconnect:vi.fn(),fetch:vi.fn().mockResolvedValue(new Response("ok"))}));
const folha=vi.hoisted(()=>vi.fn());
vi.mock("./env.js",()=>({env:mock.env}));
vi.mock("./app.js",()=>({app:{fetch:mock.fetch}}));
vi.mock("./db.js",()=>({criarPrismaClient:mock.criar,comPrismaPorRequisicao:mock.isolar}));
vi.mock("./services/pecuaria/sanidade/alertas/avaliador.js",()=>({avaliarAlertasTemporais:mock.avaliar}));
vi.mock("./services/pecuaria/reproducao/alertas/avaliador.js",()=>({avaliarAlertasReprodutivos:mock.avaliarReproducao}));
vi.mock("./services/pecuaria/nutricao/mensal.js",()=>({processarPendentes:mock.nutricao}));
vi.mock("./services/assistente/radar/servico.js",()=>({processarRadarDiario:mock.radar}));
vi.mock("./services/pecuaria/protocolos/automacao.js",()=>({processarAutomacoes:mock.automacoes}));
vi.mock("./services/financeiro/folha-recorrencia.js",()=>({processarRecorrenciaFolha:folha}));
vi.mock("./services/assistente/metas/servico.js",()=>({apurarMetasAutomaticas:vi.fn()}));
import worker from "./worker.js";
describe("Worker fetch e scheduled",()=>{
 beforeEach(()=>{vi.clearAllMocks();mock.env.ASSISTENTE_CONSULTA_ENABLED=false;mock.env.REPRODUCAO_AUTOMACAO_ENABLED=false;mock.env.ALERTAS_CRON_ENABLED=false;mock.env.NUTRICAO_MENSAL_ENABLED=false;mock.env.NUTRICAO_AUTOMACAO_ENABLED=false;mock.isolar.mockImplementation(f=>f());mock.criar.mockReturnValue({$disconnect:mock.disconnect});folha.mockResolvedValue({competencias:0,itens:0,pendencias:0,falhas:0});});
 it("radar e folha usam contextos isolados e preservam seus gates",async()=>{mock.env.ASSISTENTE_CONSULTA_ENABLED=true;await worker.scheduled({scheduledTime:123});expect(mock.radar).toHaveBeenCalledWith(new Date(123));expect(folha).toHaveBeenCalledWith(new Date(123));expect(mock.isolar).toHaveBeenCalledTimes(2);});
 it("fetch mantém encaminhamento Hono",async()=>{const r=await worker.fetch(new Request("http://localhost/api/health"));expect(r.status).toBe(200);expect(mock.fetch).toHaveBeenCalledOnce();});
 it("cron sanitário fica desligado por padrão sem criar client próprio",async()=>{await worker.scheduled({scheduledTime:0});expect(mock.criar).not.toHaveBeenCalled();expect(mock.avaliarReproducao).not.toHaveBeenCalled();});
 it("nutrição exige ambos os gates e usa contexto próprio mesmo sem cron sanitário",async()=>{
  mock.env.NUTRICAO_MENSAL_ENABLED=true;
  await worker.scheduled({scheduledTime:123});expect(mock.nutricao).not.toHaveBeenCalled();
  mock.env.NUTRICAO_AUTOMACAO_ENABLED=true;
  await worker.scheduled({scheduledTime:123});expect(mock.isolar).toHaveBeenCalledTimes(3);expect(mock.nutricao).toHaveBeenCalledOnce();expect(mock.criar).not.toHaveBeenCalled();
 });
 it("cada scheduled possui client e encerra mesmo em falha",async()=>{mock.env.ALERTAS_CRON_ENABLED=true;mock.avaliar.mockRejectedValueOnce(new Error("falha controlada"));await expect(worker.scheduled({scheduledTime:123})).rejects.toThrow("falha controlada");expect(mock.criar).toHaveBeenCalledOnce();expect(mock.avaliar).toHaveBeenCalledWith(expect.objectContaining({$disconnect:mock.disconnect}),new Date(123));expect(mock.disconnect).toHaveBeenCalledOnce();});
 it("automação tem gate próprio e roda a cada minuto; alertas conservam 15 minutos",async()=>{
   mock.env.REPRODUCAO_AUTOMACAO_ENABLED=true;mock.env.ALERTAS_CRON_ENABLED=true;
   await worker.scheduled({scheduledTime:60_000,cron:"* * * * *"});
   expect(mock.automacoes).toHaveBeenCalledWith(new Date(60_000));expect(mock.avaliar).not.toHaveBeenCalled();expect(mock.avaliarReproducao).not.toHaveBeenCalled();
   expect(folha).not.toHaveBeenCalled();
   await worker.scheduled({scheduledTime:900_000,cron:"* * * * *"});expect(mock.avaliar).toHaveBeenCalledOnce();
   expect(mock.avaliarReproducao).toHaveBeenCalledWith(mock.criar.mock.results[0].value,new Date(900_000));expect(mock.disconnect).toHaveBeenCalledOnce();
 });
 it("falha da fila de reprodução não impede alertas e nutrição",async()=>{
   mock.env.REPRODUCAO_AUTOMACAO_ENABLED=true;mock.env.ALERTAS_CRON_ENABLED=true;mock.env.NUTRICAO_MENSAL_ENABLED=true;mock.env.NUTRICAO_AUTOMACAO_ENABLED=true;
   mock.automacoes.mockRejectedValueOnce(new Error("banco indisponível"));const log=vi.spyOn(console,"error").mockImplementation(()=>{});
   await worker.scheduled({scheduledTime:900_000,cron:"* * * * *"});expect(mock.avaliar).toHaveBeenCalledOnce();expect(mock.nutricao).toHaveBeenCalledOnce();expect(mock.avaliarReproducao).toHaveBeenCalledWith(mock.criar.mock.results[0].value,new Date(900_000));expect(mock.disconnect).toHaveBeenCalledOnce();log.mockRestore();
 });
 it("folha e radar rodam só às 7h e 7h15 de Brasília, sem abrir contexto de banco no resto do dia",async()=>{
   mock.env.ASSISTENTE_CONSULTA_ENABLED=true;
   const inicio=Date.parse("2026-12-22T03:00:00Z"); // meia-noite em Brasília
   const rodadas:string[]=[];
   for(let minuto=0;minuto<24*60;minuto++){
     const instante=inicio+minuto*60_000;mock.isolar.mockClear();
     await worker.scheduled({scheduledTime:instante,cron:"* * * * *"});
     if(mock.isolar.mock.calls.length) rodadas.push(new Date(instante).toISOString().slice(11,16));
   }
   // 9h UTC é a apuração de metas das 6h; 10h e 10h15 são folha e radar.
   expect(rodadas).toEqual(["09:00","10:00","10:15"]);
   const manha=[new Date("2026-12-22T10:00:00Z"),new Date("2026-12-22T10:15:00Z")];
   expect(folha.mock.calls.map(c=>c[0])).toEqual(manha);expect(mock.radar.mock.calls.map(c=>c[0])).toEqual(manha);
 });
});

describe("Carga do compilador do Prisma no Worker", () => {
  async function carregarWorker(conectar: () => Promise<void>) {
    vi.resetModules();
    vi.doMock("./lib/runtime.js", () => ({ isCloudflareWorkers: () => true }));
    mock.criar.mockReturnValue({ $connect: conectar, $disconnect: mock.disconnect });
    try {
      return await import("./worker.js");
    } finally {
      vi.doUnmock("./lib/runtime.js");
    }
  }

  beforeEach(() => { vi.clearAllMocks(); });

  it("carrega uma vez antes do primeiro fetch e libera o cliente de inicialização", async () => {
    const conectar = vi.fn().mockResolvedValue(undefined);
    const { default: modulo } = await carregarWorker(conectar);
    expect(conectar).toHaveBeenCalledOnce();
    expect(mock.disconnect).toHaveBeenCalledOnce();
    expect(mock.fetch).not.toHaveBeenCalled();

    await Promise.all([1, 2].map(() => modulo.fetch(new Request("https://teste.invalid/api/health"))));
    expect(mock.criar).toHaveBeenCalledOnce();
    expect(mock.fetch).toHaveBeenCalledTimes(2);
  });

  it("não aceita tráfego com compilador inutilizável e ainda libera o cliente", async () => {
    await expect(carregarWorker(async () => { throw new Error("compilador indisponível"); }))
      .rejects.toThrow("compilador indisponível");
    expect(mock.disconnect).toHaveBeenCalledOnce();
    expect(mock.fetch).not.toHaveBeenCalled();
  });
});
