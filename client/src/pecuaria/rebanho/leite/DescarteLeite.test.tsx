// @vitest-environment jsdom
import { selecionarProduto } from "../../../estoque/seletor-produto.fixture";
import { selecionarCampoLeite } from "./select-campo-teste";
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { DescarteLeite } from "./DescarteLeite";
import { consultarLeite, registrarLeite } from "./operacoes-api";
import { listarProdutos } from "../../../estoque/api";
import { responsavelDeFora } from "../components/responsavel.fixture";
vi.mock("../components/responsaveis-api", () => ({ listarResponsaveis: vi.fn().mockResolvedValue({ itens: [] }) }));
vi.mock("./operacoes-api", () => ({
  consultarLeite: vi.fn(),
  registrarLeite: vi.fn(),
}));
vi.mock("../../../estoque/api", () => ({ listarProdutos: vi.fn() }));
vi.mock("../../../propriedadeScope", () => ({
  getPropriedadeAtiva: () => null,
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("descarta uma quantidade explícita da origem sem atribuir destinatário ou repetir saída", async () => {
  vi.mocked(listarProdutos).mockResolvedValue([
    {
      id: "leite",
      nome: "Leite",
      unidade: "L",
      ativo: true,
      rastrearPartidas: false,
    },
  ]);
  vi.mocked(consultarLeite).mockImplementation(async (p) =>
    p.startsWith("/destinos/origens")
      ? {
          itens: [
            {
              entradaId: "origem",
              data: "2026-10-19",
              nomeOrdenha: "Tarde",
              quantidadeDisponivelLitros: 10,
            },
          ],
        }
      : { propriedadeId: 2, itens: [], total: 0, tamanho: 20 },
  );
  render(<DescarteLeite podeLancar />);
  fireEvent.click(screen.getByRole("button", { name: "Registrar descarte" }));
  await selecionarProduto("Produto para descarte", "Leite");
  await selecionarCampoLeite("Origem descartada", "origem");
  fireEvent.change(screen.getByLabelText("Litros descartados"), {
    target: { value: "3,5" },
  });
  fireEvent.change(screen.getByLabelText("Motivo do descarte"), {
    target: { value: "Derramamento conferido no manejo" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Confirmar descarte físico" }),
  );
  await waitFor(() =>
    expect(registrarLeite).toHaveBeenCalledWith(
      "/descartes",
      2,
      expect.objectContaining({
        entradaId: "origem",
        quantidadeLitros: 3.5,
        quantidadeDisponivelEsperadaLitros: 10,
      }),
    ),
  );
  expect(vi.mocked(registrarLeite).mock.calls[0][2]).not.toHaveProperty(
    "parcelas",
  );
});

it("registra Casa com responsável e origem comercial sem criar descarte físico",async()=>{
 vi.mocked(listarProdutos).mockResolvedValue([{id:"leite",nome:"Leite",unidade:"L",ativo:true,rastrearPartidas:false}]);
 vi.mocked(consultarLeite).mockImplementation(async p=>p.startsWith("/destinos/origens")?{itens:[{entradaId:"origem",data:"2026-10-19",nomeOrdenha:"Tarde",natureza:"COMERCIAL",quantidadeDisponivelLitros:10}]}:{propriedadeId:2,itens:[],total:0,tamanho:20});
 render(<DescarteLeite podeLancar modo="retirada"/>);fireEvent.click(screen.getByRole("button",{name:"Registrar retirada interna"}));
 await selecionarProduto("Produto de leite", "Leite");await selecionarCampoLeite("Origem do leite","origem");
 await responsavelDeFora("Maria");fireEvent.change(screen.getByLabelText("Volume (L)"),{target:{value:"2,125"}});fireEvent.change(screen.getByLabelText("Motivo da saída"),{target:{value:"Retirada para a casa"}});
 fireEvent.click(screen.getByRole("button",{name:"Confirmar retirada interna"}));await waitFor(()=>expect(registrarLeite).toHaveBeenCalledWith("/retiradas-internas",2,expect.objectContaining({destino:"CASA",responsavel:"Maria",quantidadeLitros:2.125,entradaId:"origem"})));
 expect(vi.mocked(registrarLeite).mock.calls.some(c=>c[0]==="/descartes")).toBe(false);
});
it("em Consolidado lista descartes de todos os sítios com a coluna Sítio e sem registrar", async () => {
  vi.mocked(listarProdutos).mockResolvedValue([]);
  vi.mocked(consultarLeite).mockImplementation(async () => ({ propriedadeId: null, consolidado: true, itens: [{ id: "d1", propriedadeId: 3, entradaId: "e", nomeOrdenha: "Manhã", data: "2026-10-19", produtoNome: "Leite", quantidadeLitros: 2, saldoOrigemAntes: 10, saldoOrigemDepois: 8, motivo: "Mastite", status: "CONFIRMADO", versao: 1, motivoEstorno: null, sitio: "Arrendado" }], total: 1, tamanho: 20 }));
  render(<DescarteLeite podeLancar />);
  expect(await screen.findByText("Arrendado")).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Sítio" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Registrar descarte" })).toBeNull();
});
