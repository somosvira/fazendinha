// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ContextoModaisFicha } from "@/components/ModalTerrano";
import { ColostroCria } from "./ColostroCria";
import { RebanhoApiError } from "../api";
import { reqV4 } from "./api";
import { mudarCampo } from "@/lib/controles.fixture";
vi.mock("../components/responsaveis-api", () => ({ listarResponsaveis: vi.fn().mockResolvedValue({ itens: [] }) }));
vi.mock("./api",()=>({reqV4:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
it("registra fornecimento à cria com unidade explícita, Brix zero e retry idempotente",async()=>{
  const post=vi.fn().mockRejectedValueOnce(new Error("Tente novamente")).mockResolvedValueOnce({});
  vi.mocked(reqV4).mockImplementation((_path,body)=>body?post(body):Promise.resolve([]));
  render(<ColostroCria criaId="cria" propriedadeId={1} dataParto="2026-10-13" podeLancar onMudou={vi.fn()}/>);
  await screen.findByText("Nenhum fornecimento informado.");
  fireEvent.click(screen.getByRole("button",{name:"Adicionar fornecimento"}));
  mudarCampo(screen.getByLabelText("Quantidade (opcional)"),{target:{value:"1500"}});
  mudarCampo(screen.getByLabelText("Unidade"),{target:{value:"ML"}});
  mudarCampo(screen.getByLabelText("Método de qualidade"),{target:{value:"REFRATOMETRO_BRIX"}});
  mudarCampo(screen.getByLabelText("Leitura Brix (%)"),{target:{value:"0"}});
  fireEvent.click(screen.getByRole("button",{name:"Salvar fornecimento"}));
  await screen.findByText("Tente novamente");
  expect(post.mock.calls[0][0]).toMatchObject({criaId:"cria",quantidade:1500,unidade:"ML",metodoQualidade:"REFRATOMETRO_BRIX",qualidadeBrix:0,qualidadeClassificacao:null});
  fireEvent.click(screen.getByRole("button",{name:"Salvar fornecimento"}));
  await waitFor(()=>expect(post).toHaveBeenCalledTimes(2));
  expect(post.mock.calls[1][0]).toEqual(post.mock.calls[0][0]);
  expect(vi.mocked(reqV4).mock.calls.filter(([, body]) => body).every(([, , method, sitio]) => method === "POST" && sitio === 1)).toBe(true);
});
it("corrige com versão e motivo sem transformar mL em litros informados",async()=>{
  const item={id:"f",versao:3,status:"VALIDO",data:"2026-10-13",ocorridoEm:null,horarioEstimado:false,quantidadeLitros:"1.5",unidadeInformada:"ML",metodoQualidade:null,qualidadeBrix:null,qualidadeClassificacao:null,tipo:null,forma:null,responsavel:null,observacao:null};
  vi.mocked(reqV4).mockImplementation((_path,body)=>Promise.resolve(body?{}:[item]));
  render(<ColostroCria criaId="cria" propriedadeId={1} dataParto="2026-10-13" podeLancar onMudou={vi.fn()}/>);
  fireEvent.click(await screen.findByRole("button",{name:"Corrigir fornecimento"}));
  expect((screen.getByLabelText("Quantidade (opcional)") as HTMLInputElement).value).toBe("1500");
  mudarCampo(screen.getByLabelText("Motivo da correção"),{target:{value:"Correção do responsável"}});
  fireEvent.click(screen.getByRole("combobox",{name:"Responsável pelo fornecimento"}));
  fireEvent.click(await screen.findByRole("option",{name:"Pessoa de fora da fazenda…"}));
  mudarCampo(screen.getByLabelText("Nome do responsável"),{target:{value:"Maria"}});
  fireEvent.click(screen.getByRole("button",{name:"Salvar fornecimento"}));
  await waitFor(()=>expect(reqV4).toHaveBeenCalledWith("/reproducao/colostro/f",expect.objectContaining({versaoEsperada:3,motivo:"Correção do responsável",quantidade:1500,unidade:"ML",responsavel:"Maria"}),"PATCH",1));
});


it("mantém consulta e formulário no mesmo diálogo com ações no rodapé", async () => {
  vi.mocked(reqV4).mockResolvedValue([]);
  const fechar = vi.fn();
  render(<ColostroCria criaId="cria" propriedadeId={1} dataParto="2026-10-13" podeLancar onMudou={vi.fn()}
    modal={{ titulo: "Fornecimento de colostro", cria: "Cria 2", matriz: "101 · Brisa", fechar }} />);
  await screen.findByText("Nenhum fornecimento informado.");
  const adicionar = screen.getByRole("button", { name: "Adicionar fornecimento" });
  expect(adicionar.closest(".modal-terrano-rodape")).toBeTruthy();
  fireEvent.click(adicionar);
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Salvar fornecimento" }).closest(".modal-terrano-rodape")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(screen.getByText("Nenhum fornecimento informado.")).toBeTruthy();
  expect(fechar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Voltar ao parto" }));
  expect(fechar).toHaveBeenCalledTimes(1);
});

it("descarta uma edição e mantém apenas a consulta da mesma cria", async () => {
  vi.mocked(reqV4).mockResolvedValue([]);
  const fechar = vi.fn();
  render(<ContextoModaisFicha.Provider value="101 · Brisa"><ColostroCria criaId="cria" propriedadeId={1} dataParto="2026-10-13" podeLancar onMudou={vi.fn()}
    modal={{ titulo: "Fornecimento de colostro", cria: "Cria 2", matriz: "101 · Brisa", fechar }} /></ContextoModaisFicha.Provider>);
  fireEvent.click(await screen.findByRole("button", { name: "Adicionar fornecimento" }));
  fireEvent.change(screen.getByLabelText("Quantidade (opcional)"), { target: { value: "2" } });
  const cancelar = screen.getByRole("button", { name: "Cancelar" });
  cancelar.focus();
  fireEvent.click(cancelar);
  fireEvent.click(await screen.findByRole("button", { name: "Descartar alterações" }));
  await waitFor(() => expect(screen.queryByText("Descartar alterações?")).toBeNull());
  expect(screen.getByRole("dialog", { name: "Fornecimento de colostro", description: "Cria 2" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Adicionar fornecimento" })).toBeTruthy();
  const consulta = screen.getByRole("dialog", { name: "Fornecimento de colostro" });
  await waitFor(() => expect(consulta.contains(document.activeElement)).toBe(true));
  expect(fechar).not.toHaveBeenCalled();
  expect(reqV4).toHaveBeenCalledTimes(1);
});

it("aguarda a leitura e não oferece edição ao receber acesso restrito", async () => {
  vi.mocked(reqV4).mockRejectedValue(new RebanhoApiError("Sem acesso à cria", 403));
  render(<ColostroCria criaId="cria" propriedadeId={1} dataParto="2026-10-13" podeLancar onMudou={vi.fn()}/>);
  expect(screen.queryByRole("button", { name: "Adicionar fornecimento" })).toBeNull();
  await screen.findByText("Sem acesso à cria");
  expect(screen.queryByRole("button", { name: "Adicionar fornecimento" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
  expect(reqV4).toHaveBeenCalledTimes(1);
});
