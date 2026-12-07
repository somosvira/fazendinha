// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProtocolosReprodutivosAnimal, useHistoricoProtocolosReprodutivos } from "./ProtocolosReprodutivosAnimal";
import { listarProtocolosAnimal } from "../protocolos/api";
vi.mock("../protocolos/api", () => ({ listarProtocolosAnimal: vi.fn() }));
const participacao={id:"p1",animalId:"a",propriedadeId:2,protocolo:{id:"proto",nome:"Acompanhamento gestacional",versao:1},programacao:null,inicioReferencia:"2026-10-01",inicioEfetivo:"2026-10-04",encerradoEm:null,motivoEncerramento:null,fase:{total:3,atendidas:1,situacao:"EM_ANDAMENTO",atual:{nome:"Reconfirmação",numero:2,situacao:"SEM_REGISTRO"}}};
beforeEach(()=>{window.history.replaceState(null,"","/pecuaria/rebanho/animais/a#reproducao");vi.stubGlobal("ResizeObserver",class{observe(){}disconnect(){}});vi.mocked(listarProtocolosAnimal).mockResolvedValue({itens:[participacao],total:1,pagina:1,porPagina:10});});
afterEach(()=>{cleanup();vi.clearAllMocks();});
it("mostra fase comprovada e navega ao protocolo individual mantendo retorno e sítio",async()=>{
 render(<ProtocolosReprodutivosAnimal animalId="a" propriedadeId={2}/>);
 expect(await screen.findByText("Reconfirmação · etapa 2 de 3")).toBeTruthy();
 const link=screen.getByRole("link",{name:"Ver protocolo"});expect(link.getAttribute("href")).toContain("/participacoes/p1?");expect(link.getAttribute("href")).toContain("sitio=2");
 fireEvent.change(screen.getByRole("searchbox",{name:"Buscar protocolo"}),{target:{value:"Gestacional"}});
 await waitFor(()=>expect(listarProtocolosAnimal).toHaveBeenLastCalledWith("a", 2, 1, "Gestacional", undefined, undefined));
});
function Historico(){const {eventos,erro}=useHistoricoProtocolosReprodutivos("a",2);return <div>{erro}{eventos.map(e=><p key={e.chaveHistorico}>{e.data} · {e.resultado}</p>)}</div>;}
it("histórico não transforma referência prevista ou conclusão sem data em fato ocorrido",async()=>{
 vi.mocked(listarProtocolosAnimal).mockResolvedValue({itens:[{...participacao,inicioEfetivo:null,fase:{total:3,atendidas:3,situacao:"CONCLUIDO",atual:null}},participacao,{...participacao,id:"p2",encerradoEm:"2026-10-10"}],total:3,pagina:1,porPagina:10});
 render(<Historico/>);await screen.findByText("2026-10-10 · Participação encerrada");expect(screen.queryByText(/2026-10-01/)).toBeNull();expect(screen.getAllByText("2026-10-04 · Início registrado")).toHaveLength(2);
});

it("carrega cada página uma vez e diferencia etapa realizada da etapa prevista", async () => {
 const prevista = { ...participacao, id: "prevista", inicioEfetivo: null, fase: { ...participacao.fase,
   atual: { ...participacao.fase.atual, previstaPara: "2026-10-20", tarefaId: "t1", situacao: "PREVISTO" } } };
 const realizada = { ...participacao, id: "realizada", etapasRealizadas: [{
   tarefaId: "t2", etapaId: "e2", nome: "Ultrassom", dataRealizacao: "2026-10-04", propriedadeId: 2, vinculo: null,
 }] };
 vi.mocked(listarProtocolosAnimal)
   .mockResolvedValueOnce({ itens: [prevista], total: 2, pagina: 1, porPagina: 1 })
   .mockResolvedValueOnce({ itens: [realizada], total: 2, pagina: 2, porPagina: 1 });
 render(<Historico/>);
 expect(await screen.findByText("2026-10-20 · Reconfirmação · Etapa prevista")).toBeTruthy();
 expect(screen.getByText("2026-10-04 · Ultrassom")).toBeTruthy();
 expect(listarProtocolosAnimal).toHaveBeenNthCalledWith(1, "a", 2, 1);
 expect(listarProtocolosAnimal).toHaveBeenNthCalledWith(2, "a", 2, 2);
});
