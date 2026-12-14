// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AplicacoesTablet } from "./AplicacoesTablet";
import { reqSanidade } from "./api";
const fx = vi.hoisted(() => ({ propriedades: [{ id: 1, nome: "Sítio principal" }] }));
vi.mock("./api", () => ({ reqSanidade: vi.fn() }));
vi.mock("@/components/Toast", () => ({ useToast: () => ({ success: () => 0 }) }));
const usuario = vi.hoisted(() => ({ atual: { id: 1, nome: "Fellipe", dono: true, flags: [] as string[] } }));
vi.mock("@/lib/auth", () => ({ getUsuario: () => usuario.atual }));
vi.mock("@/api/propriedades", () => ({ usePropriedades: () => ({ data: fx.propriedades, loading: false }) }));
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); vi.resetAllMocks(); localStorage.clear(); fx.propriedades = [{ id: 1, nome: "Sítio principal" }]; usuario.atual = { id: 1, nome: "Fellipe", dono: true, flags: [] }; });
it("doença abre as opções de tratamento e a escolhida preenche os medicamentos", async () => {
  let atualizado = false;
  const animal = { id: "vaca", brinco: "1023", nome: "Vaca de teste" };
  const catalogo = [{ id: "ban", nome: "Banamine", unidade: "ML", rastrearPartidas: false }, { id: "mas", nome: "Mastijet Forte", unidade: "UN", rastrearPartidas: false },
    { id: "sul", nome: "Sulynox", unidade: "ML", rastrearPartidas: false }, { id: "ecp", nome: "ECP", unidade: "ML", rastrearPartidas: false }];
  const templates = [
    { id: "o1", doencaId: "mastite", nome: "Sulynox + Banamine", ordem: 1, destaque: false, produtoIds: ["sul", "ban"], quantidades: { ban: { quantidade: 20, unidade: "ML" } } },
    { id: "o2", doencaId: "mastite", nome: "Mastijet Forte + Banamine", ordem: 2, destaque: true, produtoIds: ["mas", "ban"], quantidades: { mas: { quantidade: 1, unidade: "UN" }, ban: { quantidade: 20, unidade: "ML" } } },
    { id: "o3", doencaId: "placenta", nome: "ECP", ordem: 1, destaque: false, produtoIds: ["ecp"], quantidades: {} },
  ];
  vi.mocked(reqSanidade).mockImplementation(async caminho => {
    if (caminho.startsWith("/tablet/opcoes")) return { catalogo, doencas: [{ id: "mastite", nome: "Mastite" }, { id: "placenta", nome: "Retenção de placenta" }, { id: "raiva", nome: "Raiva" }], partidas: [], templates: atualizado ? templates : [] } as never;
    if (caminho.startsWith("/tablet/animais")) return [animal] as never;
    return [] as never;
  });
  render(<AplicacoesTablet sitio={1} caminho="/pecuaria/sanidade/tablet" />);
  for (const n of ["1", "0", "2", "3"]) fireEvent.click(screen.getByRole("button", { name: n }));
  fireEvent.click(screen.getByRole("button", { name: "Pesquisar" }));
  fireEvent.click(await screen.findByRole("button", { name: /Adicionar.*1023/ }));
  fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
  const abrir = await screen.findByRole("button", { name: "Selecionar doença" });
  await waitFor(() => expect(abrir.hasAttribute("disabled")).toBe(false));
  atualizado = true;
  fireEvent.click(abrir);
  const mastite = await screen.findByRole("button", { name: /^Mastite.*2 opções/ });
  expect(screen.queryByRole("button", { name: /Raiva/ })).toBeNull();
  expect(screen.getByRole("list", { name: "Vacas desta aplicação", hidden: true }).textContent).toContain("1023");
  expect(vi.mocked(reqSanidade).mock.calls.filter(([c]) => c.startsWith("/tablet/opcoes"))).toHaveLength(2);
  fireEvent.click(mastite);
  const opcoes = screen.getByRole("list", { name: "Opções de tratamento" });
  expect(opcoes.querySelectorAll("li")[0].textContent).toContain("Opção do mês");
  fireEvent.click(screen.getByRole("button", { name: /^Mastijet Forte \+ Banamine/ }));
  const banamine = screen.getByRole("textbox", { name: "Quantidade em mL de Banamine" }) as HTMLInputElement;
  expect(banamine.value).toBe("20");
  expect((screen.getByRole("textbox", { name: "Quantidade em un de Mastijet Forte" }) as HTMLInputElement).value).toBe("1");
  fireEvent.change(banamine, { target: { value: "7,5" } });
  fireEvent.click(screen.getByRole("button", { name: "Selecionar doença" }));
  fireEvent.click(await screen.findByRole("button", { name: /^Retenção de placenta.*1 opção/ }));
  expect(screen.getByRole("textbox", { name: "Quantidade em mL de ECP" })).toBeTruthy();
  expect((screen.getByRole("textbox", { name: "Quantidade em mL de Banamine" }) as HTMLInputElement).value).toBe("7,5");
  fireEvent.click(screen.getByRole("button", { name: "Selecionar doença" }));
  fireEvent.click(await screen.findByRole("button", { name: /^Mastite/ }));
  fireEvent.click(screen.getByRole("button", { name: /^Outros medicamentos/ }));
  expect(await screen.findByRole("checkbox", { name: /Sulynox/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Quantidade em mL de ECP" }), { target: { value: "2" } });
  expect(screen.getByRole("combobox", { name: "Doença" }).textContent).toContain("Mastite");
  // Espera o foco voltar do diálogo "Outros medicamentos" antes de abrir a lista.
  await waitFor(() => expect(document.activeElement?.textContent).toContain("Selecionar doença"));
  fireEvent.click(screen.getByRole("combobox", { name: "Doença" }));
  fireEvent.change(await screen.findByPlaceholderText("Buscar doença"), { target: { value: "retencao" } });
  await waitFor(() => expect(screen.queryByRole("option", { name: "Mastite" })).toBeNull());
  fireEvent.click(await screen.findByRole("option", { name: /Retenção de placenta/ }));
  expect(screen.getByRole("combobox", { name: "Doença" }).textContent).toContain("Retenção de placenta");
  fireEvent.change(screen.getByLabelText("O que a vaca está tendo"), { target: { value: "Grumo no teto traseiro" } });
  fireEvent.click(screen.getByRole("button", { name: "Revisar aplicações" }));
  expect(screen.getByText("7,5 mL")).toBeTruthy();
  const observacao = screen.getByRole("region", { name: "Observação" });
  expect(observacao.textContent).toContain("Retenção de placenta");
  expect(observacao.textContent).toContain("Grumo no teto traseiro");
  fireEvent.click(screen.getByRole("button", { name: "Enviar para revisão" }));
  await waitFor(() => expect(vi.mocked(reqSanidade).mock.calls.some(([c]) => c === "/tablet/envios")).toBe(true));
  const envio = vi.mocked(reqSanidade).mock.calls.find(([c]) => c === "/tablet/envios")!;
  expect(JSON.parse(String(envio[1]?.body))).toMatchObject({ doencaId: "placenta", observacao: "Grumo no teto traseiro" });
});

it("lembra o sítio do tablet; só o dono o move pelo seletor do topo", async () => {
  fx.propriedades = [{ id: 1, nome: "Sítio principal" }, { id: 2, nome: "Outro sítio" }];
  vi.mocked(reqSanidade).mockImplementation(async caminho => (caminho.startsWith("/tablet/opcoes") ? { catalogo: [], doencas: [], templates: [], partidas: [] } : []) as never);
  const primeira = render(<AplicacoesTablet sitio={null} caminho="/pecuaria/sanidade/tablet" />);
  fireEvent.change(screen.getByLabelText("Sítio"), { target: { value: "1" } });
  await waitFor(() => expect(localStorage.getItem("terrano:tablet:sitio:1")).toBe("1"));
  primeira.unmount();
  const reaberta = render(<AplicacoesTablet sitio={null} caminho="/pecuaria/sanidade/tablet" />);
  expect(screen.getByText("Sítio principal · Fellipe")).toBeTruthy();
  expect(screen.queryByLabelText("Sítio")).toBeNull();
  reaberta.unmount();
  usuario.atual = { id: 1, nome: "Fellipe", dono: false, flags: ["enviarAplicacoesTablet"] };
  const operador = render(<AplicacoesTablet sitio={2} caminho="/pecuaria/sanidade/tablet" />);
  expect(screen.getByText("Sítio principal · Fellipe")).toBeTruthy();
  operador.unmount();
  usuario.atual = { id: 1, nome: "Fellipe", dono: true, flags: [] };
  render(<AplicacoesTablet sitio={2} caminho="/pecuaria/sanidade/tablet" />);
  expect(screen.getByText("Outro sítio · Fellipe")).toBeTruthy();
  await waitFor(() => expect(localStorage.getItem("terrano:tablet:sitio:1")).toBe("2"));
  expect(screen.getByRole("tab", { name: "Tablet" }).getAttribute("aria-selected")).toBe("true");
});


it("não reutiliza um sítio lembrado que saiu dos acessos disponíveis", () => {
  localStorage.setItem("terrano:tablet:sitio:1", "1");
  fx.propriedades = [{ id: 2, nome: "Outro sítio" }];
  render(<AplicacoesTablet sitio={null} caminho="/pecuaria/sanidade/tablet" />);
  expect(screen.getByText("Escolha um sítio")).toBeTruthy();
  expect(vi.mocked(reqSanidade)).not.toHaveBeenCalled();
});

it("admin cria, marca como do mês e exclui opções de uma doença", async () => {
  const catalogo = [{ id: "ban", nome: "Banamine", unidade: "ML", rastrearPartidas: false }, { id: "mas", nome: "Mastijet Forte", unidade: "UN", rastrearPartidas: false }];
  const existente = { id: "o1", doencaId: "mastite", nome: "Mastijet Forte + Banamine", ordem: 1, destaque: true, produtoIds: ["mas", "ban"], quantidades: { ban: { quantidade: 20, unidade: "ML" } } };
  vi.mocked(reqSanidade).mockImplementation(async (caminho, init) => {
    if (caminho.startsWith("/tablet/opcoes")) return { catalogo, doencas: [{ id: "mastite", nome: "Mastite" }], partidas: [], templates: [existente] } as never;
    if (caminho === "/tablet/templates") return { id: "o2", ordem: 2, ...JSON.parse(String(init?.body)) } as never;
    return {} as never;
  });
  render(<AplicacoesTablet sitio={1} caminho="/pecuaria/sanidade/tablet/templates" />);
  fireEvent.click(await screen.findByRole("combobox", { name: "Doença" }));
  fireEvent.click(await screen.findByRole("option", { name: /Mastite/ }));
  expect(screen.getByRole("list", { name: "Opções de tratamento" }).textContent).toContain("20 mL");
  fireEvent.click(screen.getByRole("button", { name: "Nova opção" }));
  fireEvent.change(screen.getByLabelText("Nome da opção"), { target: { value: "Só Banamine" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /Opção do mês/ }));
  fireEvent.click(screen.getByRole("button", { name: /Selecionar medicamentos/ }));
  fireEvent.click(await screen.findByRole("checkbox", { name: /Banamine/ }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar seleção (1)" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Dose padrão de Banamine" }), { target: { value: "15" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar opção" }));
  await waitFor(() => expect(screen.getAllByText("Opção do mês")).toHaveLength(1));
  const salvo = vi.mocked(reqSanidade).mock.calls.find(([c]) => c === "/tablet/templates")!;
  expect(JSON.parse(String(salvo[1]?.body))).toMatchObject({ nome: "Só Banamine", destaque: true, doencaId: "mastite", produtoIds: ["ban"], quantidades: { ban: { quantidade: 15, unidade: "ML" } } });
  expect(screen.getByRole("list", { name: "Opções de tratamento" }).querySelector("li")!.textContent).toContain("Só Banamine");
  fireEvent.click(screen.getByRole("button", { name: "Excluir Mastijet Forte + Banamine" }));
  fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Excluir Mastijet Forte + Banamine" })).toBeNull());
  expect(vi.mocked(reqSanidade)).toHaveBeenCalledWith("/tablet/templates/o1?propriedadeId=1", { method: "DELETE" }, 1);
});
