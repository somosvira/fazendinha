// @vitest-environment jsdom
import { selecionarProduto } from "../../../estoque/seletor-produto.fixture";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NovaVendaAvulsaLeite } from "./NovaVendaAvulsaLeite";
import { consultarLeite,registrarLeite } from "./operacoes-api";
import { obterConfiguracaoGastos, type ConfiguracoesFinanceiras } from "../../../financeiro/novo-api";
import { esperarOpcoes, mudarCampo } from "@/lib/controles.fixture";
vi.mock("./operacoes-api", () => ({consultarLeite:vi.fn(),registrarLeite:vi.fn()}));
vi.mock("../../../financeiro/novo-api", () => ({ obterConfiguracaoGastos: vi.fn() }));
const config: ConfiguracoesFinanceiras={parceiros:[{id:"p",nome:"Comprador",ativo:true,documento:null,tipo:"CLIENTE",telefone:null,email:null,referencias:0}],contas:[],categorias:[],centrosCusto:[],produtos:[]};
afterEach(() => {cleanup();vi.resetAllMocks();});
async function escolher(label: string, opcao: string) {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  fireEvent.keyDown(screen.getByLabelText(label), {key:"ArrowDown"});
  fireEvent.click(await screen.findByRole("option", {name:opcao}));
}
it("registra avulsa pelo executor existente com retirada e parcela únicas", async () => {
  vi.mocked(consultarLeite).mockResolvedValue({comercial:{confiavel:true,quantidadeLitros:"100",motivoNaoAferivel:null}});
  vi.mocked(registrarLeite).mockResolvedValue({});const onSalvar=vi.fn();
  render(<NovaVendaAvulsaLeite sitio={2} config={config} produtos={[{id:"leite",nome:"Leite"}]} onSalvar={onSalvar} onCancelar={vi.fn()} />);
  await selecionarProduto("Produto de leite", "Leite");
  await escolher("Comprador", "Comprador");
  fireEvent.change(screen.getByLabelText("Data da retirada"),{target:{value:"2026-10-01"}});
  fireEvent.change(screen.getByLabelText("Litros retirados"),{target:{value:"10,5"}});
  fireEvent.change(screen.getByLabelText("Valor total acordado (R$)"),{target:{value:"25,00"}});
  fireEvent.change(screen.getByLabelText("Vencimento"),{target:{value:"2026-11-01"}});
  await screen.findByText("Saldo comercial de 100 L.");fireEvent.click(screen.getByRole("button",{name:"Confirmar retirada e venda"}));
  await vi.waitFor(() => expect(registrarLeite).toHaveBeenCalledWith("/estoque/vendas",2,{produtoId:"leite",data:"2026-10-01",quantidadeLitros:10.5,descricao:"Retirada de leite",parceiroId:"p",valorTotal:25,financeiro:{condicao:"A_PRAZO",parcelas:[{valor:25,dataVencimento:"2026-11-01"}]}}));
  expect(onSalvar).toHaveBeenCalledOnce();
});
it("mantém confirmação indisponível enquanto saldo comercial não é confiável", async () => {
  vi.mocked(consultarLeite).mockResolvedValue({comercial:{confiavel:false,quantidadeLitros:null,motivoNaoAferivel:"Origem pendente"}});
  render(<NovaVendaAvulsaLeite sitio={2} config={config} produtos={[{id:"leite",nome:"Leite"}]} onSalvar={vi.fn()} onCancelar={vi.fn()} />);
  await selecionarProduto("Produto de leite", "Leite");await screen.findByText("Origem pendente");
  expect((screen.getByRole("button",{name:"Confirmar retirada e venda"}) as HTMLButtonElement).disabled).toBe(true);expect(registrarLeite).not.toHaveBeenCalled();
});
it("troca de sítio descarta a referência anterior e permite receber sem banco", async () => {
  vi.mocked(consultarLeite).mockImplementation(async (_caminho, sitio) => ({
    comercial: { confiavel: true, quantidadeLitros: sitio === 2 ? "50" : "100", motivoNaoAferivel: null },
  }));
  vi.mocked(registrarLeite).mockResolvedValue({});
  vi.mocked(obterConfiguracaoGastos).mockImplementation(async sitio => ({ versao: "v1", modo: "GASTOS", bancos: sitio === 2 ? ["Banco Dois"] : ["Banco Três"] }));
  const props = {
    config: { ...config, modosPorPropriedade: { 2: "GASTOS", 3: "GASTOS" } } satisfies ConfiguracoesFinanceiras,
    produtos: [{ id: "leite", nome: "Leite" }], onSalvar: vi.fn(), onCancelar: vi.fn(),
  };
  const tela = render(<NovaVendaAvulsaLeite sitio={2} {...props} />);
  await selecionarProduto("Produto de leite", "Leite");
  await screen.findByText("Saldo comercial de 50 L.");
  mudarCampo(screen.getByLabelText("Comprador"), { target: { value: "p" } });
  fireEvent.change(screen.getByLabelText("Litros retirados"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("Valor total acordado (R$)"), { target: { value: "25" } });
  mudarCampo(screen.getByLabelText("Recebimento"), { target: { value: "A_VISTA" } });
  await esperarOpcoes(() => screen.getByLabelText("Banco (opcional)"), opcoes => opcoes.some(opcao => opcao.valor === "Banco Dois"));
  mudarCampo(screen.getByLabelText("Banco (opcional)"), { target: { value: "Banco Dois" } });
  expect(screen.getByLabelText("Banco (opcional)").textContent).toContain("Banco Dois");

  tela.rerender(<NovaVendaAvulsaLeite sitio={3} {...props} />);
  await screen.findByText("Saldo comercial de 100 L.");
  expect(consultarLeite).toHaveBeenLastCalledWith("/estoque?produtoId=leite", 3);
  expect(screen.getByLabelText("Banco (opcional)").textContent).toContain("Nenhum informado");
  expect(screen.queryByText("Banco Dois")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar retirada e venda" }));
  await waitFor(() => expect(registrarLeite).toHaveBeenCalledWith("/estoque/vendas", 3, expect.objectContaining({
    financeiro: { condicao: "A_VISTA" },
  })));
});

it("permite consultar o saldo de novo sem perder os litros ou enviar a venda", async () => {
  vi.mocked(consultarLeite).mockRejectedValueOnce(new Error("Falha ao consultar"))
    .mockResolvedValueOnce({ comercial: { confiavel: true, quantidadeLitros: "9", motivoNaoAferivel: null } });
  render(<NovaVendaAvulsaLeite sitio={2} config={config} produtos={[{ id: "leite", nome: "Leite" }]} onSalvar={vi.fn()} onCancelar={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Litros retirados"), { target: { value: "2" } });
  await selecionarProduto("Produto de leite", "Leite");
  await screen.findByText("Falha ao consultar");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Confirmar retirada e venda" }).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Consultar saldo novamente" }));
  await screen.findByText("Saldo comercial de 9 L.");
  expect(screen.getByText("As carências das ordenhas serão verificadas na confirmação.")).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>("Litros retirados").value).toBe("2");
  expect(screen.queryByText("Falha ao consultar")).toBeNull();
  expect(consultarLeite).toHaveBeenCalledTimes(2);
  expect(registrarLeite).not.toHaveBeenCalled();
});
