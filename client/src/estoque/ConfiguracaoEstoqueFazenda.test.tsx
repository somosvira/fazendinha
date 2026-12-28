// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { alterarControle } from "@/lib/controles.fixture";
import { ToastProvider } from "@/components/Toast";
import { setPropriedadeAtiva } from "../propriedadeScope";
import { ConfiguracaoEstoqueFazenda } from "./ConfiguracaoEstoqueFazenda";
import { useConfiguracaoEstoque } from "./useConfiguracaoEstoque";

const inicial = { modo: "POR_SITIO", versao: "1", impedimentos: [] };
function Painel({ podeEditar }: { podeEditar: boolean }) {
  const consulta = useConfiguracaoEstoque();
  return <ConfiguracaoEstoqueFazenda podeEditar={podeEditar} consulta={consulta} />;
}
const mostrar = (podeEditar = true) => render(<ToastProvider><Painel podeEditar={podeEditar} /></ToastProvider>);
const salvar = () => screen.getByRole("button", { name: "Salvar configuração de estoque" }) as HTMLButtonElement;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setPropriedadeAtiva(null);
});

it("lê a configuração da fazenda em qualquer sítio e salva somente após confirmação", async () => {
  setPropriedadeAtiva(3);
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => Response.json(
    init?.method === "PATCH" ? { ...inicial, modo: "UNICO", versao: "2" } : inicial,
  ));
  vi.stubGlobal("fetch", fetchMock);
  mostrar();
  const seletor = await screen.findByRole("combobox", { name: "Controle de estoque" });
  expect(salvar().disabled).toBe(true);
  expect(fetchMock.mock.calls[0][1]?.headers).not.toHaveProperty("X-Propriedade-Id");
  await alterarControle(seletor, { target: { value: "UNICO" } });
  expect(screen.getByText("Saldo único para todos os sítios")).toBeTruthy();
  fireEvent.click(salvar());
  await screen.findByRole("dialog", { name: "Usar estoque único em todos os sítios?" });
  expect(screen.getByText(/primeira movimentação de estoque/)).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Ativar estoque único" }));
  expect(await screen.findByText("Estoque único ativado para todos os sítios.")).toBeTruthy();
  const [url, patch] = fetchMock.mock.calls[1];
  expect(url).toBe("/api/estoque/configuracao");
  expect(patch?.method).toBe("PATCH");
  expect(patch?.headers).not.toHaveProperty("X-Propriedade-Id");
  expect(JSON.parse(String(patch?.body))).toEqual({ modo: "UNICO", versaoEsperada: "1" });
  expect(salvar().disabled).toBe(true);
});

it("mostra impedimentos explicados e bloqueia a mudança", async () => {
  const fetchMock = vi.fn(async () => Response.json({ ...inicial, impedimentos: ["MOVIMENTOS", "RASCUNHOS_ESTOQUE"] }));
  vi.stubGlobal("fetch", fetchMock);
  mostrar();
  await alterarControle(await screen.findByRole("combobox", { name: "Controle de estoque" }), { target: { value: "UNICO" } });
  expect(screen.getByText("Há movimentos de estoque registrados.")).toBeTruthy();
  expect(screen.getByText("Há operações de estoque em rascunho.")).toBeTruthy();
  expect(salvar().disabled).toBe(true);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("consulta a configuração no Consolidado para quem não tem permissão de editar", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ...inicial, modo: "UNICO" })));
  mostrar(false);
  const seletor = await screen.findByRole("combobox", { name: "Controle de estoque" }) as HTMLButtonElement;
  expect(seletor.textContent).toContain("Estoque único");
  expect(seletor.disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "Salvar configuração de estoque" })).toBeNull();
});

it("recarrega e apresenta a versão atual quando outra gravação chega primeiro", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json(inicial))
    .mockResolvedValueOnce(Response.json({ error: "A configuração mudou.", code: "CONFLITO" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ ...inicial, modo: "UNICO", versao: "2", impedimentos: ["PARTIDAS"] }));
  vi.stubGlobal("fetch", fetchMock);
  mostrar();
  await alterarControle(await screen.findByRole("combobox", { name: "Controle de estoque" }), { target: { value: "UNICO" } });
  fireEvent.click(salvar());
  fireEvent.click(await screen.findByRole("button", { name: "Ativar estoque único" }));
  expect(await screen.findByText("A configuração mudou.")).toBeTruthy();
  await waitFor(() => expect(screen.getByText("Há lotes de produtos registrados.")).toBeTruthy());
  expect(salvar().disabled).toBe(true);
});
