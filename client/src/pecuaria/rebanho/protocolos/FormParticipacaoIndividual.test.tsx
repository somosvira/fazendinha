// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FormParticipacaoIndividual } from "./FormParticipacaoIndividual";
import { reqProtocolo } from "./api";
import { esperarOpcoes, mudarCampo, opcoesDoCampo } from "@/lib/controles.fixture";
vi.mock("./api", async original => ({ ...await original<typeof import("./api")>(), reqProtocolo: vi.fn() }));
vi.mock("./useAcoesInicioProtocolo",()=>({useAcoesInicioProtocolo:()=>({etapas:[],erro:null,recarregar:vi.fn()})}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it.each([false, true])("confere calendário individual e retry preserva chave sem criar programação artificial (modal da matriz %s)", async modalMatriz => {
  let gravacoes = 0;
  vi.mocked(reqProtocolo).mockImplementation(async path => {
    if (path.startsWith("/versoes")) return { itens: [{ id: "p1", nome: "Protocolo", versao: 1 }], total: 1, pagina: 1, porPagina: 10 };
    if (path === "/participacoes/previa") return { itens: [{ id: "e1", nome: "Diagnóstico", referenciaPrazo: "TENTATIVA", previstaPara: null, precisaoTemporal: "DIA" }], total: 1, pagina: 1, porPagina: 10, avisos: ["A prévia não inscreve o animal."] };
    gravacoes++; if (gravacoes === 1) throw new Error("Resposta interrompida"); return { id: "individual1" };
  });
  const salvo = vi.fn(); render(<FormParticipacaoIndividual modalMatriz={modalMatriz} identificacaoAnimal="100 · Aurora" animalId="animal1" propriedadeId={7} onFechar={vi.fn()} onSalvo={salvo} />);
  await esperarOpcoes(() => screen.getByLabelText("Protocolo publicado"), o => o.some(i => i.texto === "Protocolo · v1"));
  mudarCampo(screen.getByLabelText("Protocolo publicado"), { target: { value: "p1" } });
  mudarCampo(screen.getByLabelText("Início previsto"), { target: { value: "2026-10-19" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "Conferi o contexto sanitário e reprodutivo deste animal." }));
  fireEvent.click(screen.getByRole("button", { name: "Conferir calendário" }));
  await screen.findByText("Calendário previsto");
  expect(vi.mocked(reqProtocolo).mock.calls.filter(([path]) => path === "/participacoes")).toHaveLength(0);
  const primeiraPrevia=vi.mocked(reqProtocolo).mock.calls.find(([path])=>path==="/participacoes/previa")?.[2];
  expect(screen.getByText(/Após o registro da tentativa/)).toBeTruthy();
  expect(primeiraPrevia).not.toHaveProperty("diagnosticoIndividualEm");
  if (modalMatriz) fireEvent.click(screen.getByRole("button", { name: "Voltar para ajustar" }));
  mudarCampo(screen.getByLabelText("Data individual para DG (opcional)"),{target:{value:"2026-11-25"}});
  fireEvent.click(screen.getByRole("button", { name: "Conferir calendário" }));
  await screen.findByRole("button",{name:"Confirmar participação"});
  expect(screen.getByText("DG individual · 25/11/2026")).toBeTruthy();
  expect(screen.queryByText(/hora da referência não informada/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar participação" }));
  await screen.findAllByText("Resposta interrompida");
  fireEvent.click(screen.getByRole("button", { name: "Confirmar participação" }));
  await waitFor(() => expect(salvo).toHaveBeenCalledWith("individual1"));
  const escritas = vi.mocked(reqProtocolo).mock.calls.filter(([path]) => path === "/participacoes");
  expect(escritas[0][2]).toEqual(escritas[1][2]);
  expect(escritas[0][2]).toMatchObject({ tipo: "REPRODUTIVO", animalId: "animal1", propriedadeId: 7, protocoloId: "p1", inicioReferencia: "2026-10-19", diagnosticoIndividualEm:"2026-11-25" });
  expect(escritas[0][2]).not.toHaveProperty("programacaoId");
});

it("abre os calendários de início e DG na camada da adesão sobre a consulta da ficha", async () => {
  vi.mocked(reqProtocolo).mockResolvedValue({ itens: [], total: 0, pagina: 1, porPagina: 10 });
  render(<FormParticipacaoIndividual modalMatriz animalId="animal1" propriedadeId={7} onFechar={vi.fn()} onSalvo={vi.fn()} />);
  const modal = screen.getByRole("dialog", { name: "Iniciar protocolo individual" });
  expect(modal.classList.contains("z-[1300]")).toBe(true);
  const calendarios = screen.getAllByRole("button", { name: "Abrir calendário" });
  expect(calendarios).toHaveLength(2);
  for (const abrir of calendarios) {
    fireEvent.click(abrir);
    const hoje = await screen.findByRole("button", { name: "Hoje" });
    const calendario = hoje.closest("[data-slot='popover-content']");
    expect(calendario?.className).toContain("z-[1300]");
    fireEvent.click(hoje);
  }
});
