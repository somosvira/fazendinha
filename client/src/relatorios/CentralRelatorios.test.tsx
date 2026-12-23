// @vitest-environment jsdom
import { useEffect, useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { UsuarioSessao } from "@/lib/auth";
import { executarComGuardaNavegacao } from "@/navegacaoGuardada";
import { setPropriedadeAtiva } from "@/propriedadeScope";
import { navegarPara } from "@/router";
import CentralRelatorios from "./CentralRelatorios";
import type { Catalogo, Definicao, Salvo, Valor } from "./dados";

const usuario: UsuarioSessao = {
  id: 5,
  nome: "Ana",
  email: "ana@example.test",
  papel: "consulta",
  status: "ATIVO",
  areas: ["pecuaria"],
  dono: false,
  abas: [],
  flags: [],
};

const catalogo: Catalogo = {
  propriedadeId: 7,
  sitios: [{ id: 7, nome: "Sítio Teste" }],
  podeExportar: false,
  salvos: [],
  emissoes: [],
  modelos: [
    {
      id: 1004,
      nome: "Animais ativos",
      descricao: "Animais na data final",
      fonte: "animais",
      campos: ["animal", "nome"],
    },
  ],
  fontes: [
    {
      id: "animais",
      nome: "Cadastro e situação atual",
      eixo: "Rebanho",
      linha: "Um animal ativo por linha",
      porAnimal: true,
      temData: false,
      padrao: ["animal", "nome"],
      campos: [
        { id: "animal", nome: "Brinco" },
        { id: "nome", nome: "Nome" },
      ],
    },
    {
      id: "pesagens",
      nome: "Histórico de pesagens",
      eixo: "Rebanho",
      linha: "Uma pesagem por linha",
      porAnimal: true,
      temData: true,
      padrao: ["gmd"],
      campos: [{ id: "gmd", nome: "Ganho médio diário", unidade: "kg/dia", tipo: "numero" }],
    },
    {
      id: "est-saldos",
      nome: "Saldos de estoque",
      eixo: "Estoque",
      linha: "produto",
      porAnimal: false,
      temData: false,
      padrao: ["produto", "unidade"],
      campos: [
        { id: "produto", nome: "Produto" },
        { id: "unidade", nome: "Unidade" },
        { id: "disponivel", nome: "Saldo disponível" },
      ],
    },
  ],
};
const dados: Record<string, Valor> = {
  animal: "B-125",
  nome: "Amora",
  gmd: 0.75,
  produto: "Farelo",
  unidade: "kg",
  disponivel: 32,
};
const modelo = "/relatorios/modelos/1004";

// O shell atualiza locationRevision ao navegar entre a lista, o editor e o modelo salvo.
function Rota() {
  const [revisao, atualizar] = useState(0);
  useEffect(() => {
    const mudar = () => {
      if (location.pathname.startsWith("/relatorios")) atualizar((n) => n + 1);
      else void executarComGuardaNavegacao(() => atualizar((n) => n + 1));
    };
    window.addEventListener("popstate", mudar);
    return () => window.removeEventListener("popstate", mudar);
  }, []);
  if (location.pathname === "/estoque") return <h1>Estoque aberto</h1>;
  return <CentralRelatorios propriedadeId={7} usuario={usuario} locationRevision={revisao} />;
}

function abrir(caminho: string, anterior?: string) {
  const salvos: Salvo[] = [];
  const requisicao = vi.fn(async (url: string, init: RequestInit) => {
    if (url === "/api/relatorios/catalogo") return Response.json({ ...catalogo, salvos });
    const { definicao, compartilhado } = JSON.parse(String(init.body)) as {
      definicao: Definicao;
      compartilhado: boolean;
    };
    if (url === "/api/relatorios/consulta") {
      return Response.json({
        tabelas: definicao.secoes.map((s) => ({
          linhas: [s.colunas.map((col) => dados[col.campo])],
          total: 1,
          avisos: [],
        })),
      });
    }
    if (url === "/api/relatorios/modelos" && init.method === "POST") {
      const id = "privado-1";
      salvos.push({ id, definicao, proprio: true, compartilhado, versao: 1 });
      return Response.json({ id });
    }
    throw new Error("Requisição inesperada: " + url);
  });
  vi.stubGlobal("fetch", requisicao);
  setPropriedadeAtiva(7);
  if (anterior) {
    history.replaceState({ anterior: true }, "", anterior);
    history.pushState(null, "", caminho);
  } else history.replaceState(null, "", caminho);
  render(<Rota />);
  return { requisicao, salvos };
}

beforeAll(() => {
  // O jsdom não implementa a rolagem até a nova seção.
  if (!("scrollIntoView" in HTMLElement.prototype)) {
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
    return () => {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    };
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setPropriedadeAtiva(null);
  history.replaceState(null, "", "/");
});

async function personalizar(anterior?: string) {
  const api = abrir(modelo, anterior);
  fireEvent.click(await screen.findByRole("button", { name: "Personalizar" }));
  const campos = within(screen.getByRole("complementary", { name: "Campos do relatório" }));
  const buscar = (value: string) =>
    fireEvent.change(campos.getByRole("textbox", { name: "Buscar campo" }), { target: { value } });
  return { ...api, campos, buscar };
}

describe("Central de relatórios", () => {
  it("abre o resultado do modelo por URL no sítio ativo sem exigir que a pessoa possa exportar", async () => {
    const { requisicao } = abrir(modelo);
    expect(await screen.findByRole("heading", { name: "Animais ativos" })).toBeTruthy();
    expect(await screen.findByRole("cell", { name: "B-125" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Gerar relatório" })).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(requisicao).toHaveBeenCalledWith(
      "/api/relatorios/consulta",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "X-Propriedade-Id": "7" }),
      }),
    );
  });

  it("localiza o modelo pelo campo e abre a rota do catálogo sem oferecer a área financeira", async () => {
    abrir("/relatorios");
    const busca = await screen.findByRole("textbox", { name: "Buscar modelo ou campo" });
    expect(screen.getByRole("button", { name: /^Modelos/, pressed: true })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /financeiros em PDF/i })).toBeNull();
    fireEvent.change(busca, { target: { value: "folha" } });
    expect(screen.getByText("Nenhum relatório encontrado")).toBeTruthy();
    fireEvent.change(busca, { target: { value: "BRINCO" } });
    fireEvent.click(screen.getByRole("button", { name: /^Animais ativos/ }));
    expect(location.pathname).toBe(modelo);
    expect(await screen.findByRole("cell", { name: "Amora" })).toBeTruthy();
  });

  it("vincula o ganho diário da última pesagem ao animal, separa o estoque e salva a versão privada", async () => {
    const { campos, buscar, salvos } = await personalizar();
    buscar("ganho medio");
    expect(campos.queryByRole("button", { name: "Brinco" })).toBeNull();
    fireEvent.click(campos.getByRole("button", { name: "Ganho médio diário (kg/dia)" }));
    expect(screen.getAllByRole("table")).toHaveLength(1);
    expect(screen.getByRole("columnheader", { name: /Ganho médio diário/ })).toBeTruthy();

    buscar("saldo disponivel");
    fireEvent.click(campos.getByRole("button", { name: "Saldo disponível" }));
    const vinculo = within(screen.getByRole("dialog", { name: "Como combinar estes dados?" }));
    fireEvent.click(vinculo.getByRole("button", { name: "Adicionar seção" }));
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(await screen.findByRole("cell", { name: "Farelo" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Amora" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Salvar modelo" }));
    const salvar = within(screen.getByRole("dialog", { name: "Salvar modelo" }));
    expect(salvar.getByRole("button", { name: /^Somente eu/, pressed: true })).toBeTruthy();
    const nome = "Rebanho e insumos";
    fireEvent.change(salvar.getByRole("textbox", { name: "Nome do relatório" }), { target: { value: nome } });
    fireEvent.click(salvar.getByRole("button", { name: "Salvar modelo" }));
    expect(await screen.findByRole("heading", { name: nome })).toBeTruthy();
    expect(location.pathname).toBe("/relatorios/modelos/privado-1");
    expect(salvos).toHaveLength(1);
    expect(salvos[0].compartilhado).toBe(false);
    expect(salvos[0].definicao.secoes).toEqual([
      {
        fonte: "animais",
        filtros: [],
        colunas: [
          { fonte: "animais", campo: "animal" },
          { fonte: "animais", campo: "nome" },
          { fonte: "pesagens", campo: "gmd", agregacao: "ultimo" },
        ],
      },
      {
        fonte: "est-saldos",
        filtros: [],
        colunas: [
          { fonte: "est-saldos", campo: "produto" },
          { fonte: "est-saldos", campo: "unidade" },
          { fonte: "est-saldos", campo: "disponivel" },
        ],
      },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Relatórios" }));
    expect(await screen.findByRole("button", { name: "Meus relatórios", pressed: true })).toBeTruthy();
    const cartao = within(screen.getByRole("button", { name: /^Rebanho e insumos/ }));
    expect(cartao.getByText("Somente eu")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Compartilhados" }));
    expect(screen.getByRole("heading", { name: "Nenhum modelo compartilhado" })).toBeTruthy();
  });

  it("mantém a coluna ao cancelar a saída da edição e deixa descartar a alteração", async () => {
    const { campos, buscar, salvos } = await personalizar();
    buscar("ganho");
    fireEvent.click(campos.getByRole("button", { name: /^Ganho médio diário/ }));
    act(() => navegarPara("/relatorios"));
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("dialog", { name: "Sair da edição?" })).getByRole("button", { name: "Cancelar" }),
      );
    });
    expect(location.pathname).toBe(modelo);
    expect(screen.getByRole("columnheader", { name: /Ganho médio diário/ })).toBeTruthy();
    act(() => navegarPara("/relatorios"));
    fireEvent.click(screen.getByRole("button", { name: "Descartar alterações" }));
    expect(await screen.findByRole("button", { name: "Criar do zero" })).toBeTruthy();
    expect(salvos).toHaveLength(0);
  });

  it("pede uma única confirmação ao descartar a edição pelo menu lateral", async () => {
    const { campos } = await personalizar();
    fireEvent.click(campos.getByRole("button", { name: /^Ganho médio diário/ }));
    let navegacao: ReturnType<typeof executarComGuardaNavegacao> = undefined;
    act(() => {
      navegacao = executarComGuardaNavegacao(() => navegarPara("/relatorios"));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Descartar alterações" }));
      await navegacao;
    });
    expect(location.pathname).toBe("/relatorios");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Criar do zero" })).toBeTruthy();
  });

  it("preserva a edição se o servidor recusar a gravação e volta ao resultado original após o descarte", async () => {
    const { campos, requisicao } = await personalizar();
    fireEvent.click(campos.getByRole("button", { name: /^Ganho médio diário/ }));
    await screen.findByRole("cell", { name: "Amora" });
    fireEvent.click(screen.getByRole("button", { name: "Salvar modelo" }));
    const salvar = within(screen.getByRole("dialog", { name: "Salvar modelo" }));
    requisicao.mockResolvedValueOnce(Response.json({ error: "Nome já utilizado." }, { status: 409 }));
    fireEvent.click(salvar.getByRole("button", { name: "Salvar modelo" }));
    expect((await salvar.findByRole("alert")).textContent).toBe("Nome já utilizado.");
    fireEvent.click(salvar.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("columnheader", { name: /Ganho médio diário/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao resultado" }));
    fireEvent.click(screen.getByRole("button", { name: "Descartar alterações" }));
    expect(await screen.findByRole("button", { name: "Personalizar" })).toBeTruthy();
    expect(location.pathname).toBe(modelo);
    expect(screen.queryByRole("columnheader", { name: /Ganho médio diário/ })).toBeNull();
  });

  it("descarta um relatório criado do zero pelo botão interno sem voltar a pedir confirmação", async () => {
    const { salvos } = abrir("/relatorios/novo");
    fireEvent.click(await screen.findByRole("button", { name: "Cadastro e situação atual" }));
    fireEvent.click(screen.getByRole("button", { name: "Relatórios" }));
    fireEvent.click(screen.getByRole("button", { name: "Descartar alterações" }));
    expect(await screen.findByRole("button", { name: "Criar do zero" })).toBeTruthy();
    expect(location.pathname).toBe("/relatorios");
    expect(salvos).toHaveLength(0);
  });

  it.each([false, true])(
    "Voltar para outra área respeita o cancelamento e preserva o histórico (indexado: %s)",
    async (indexado) => {
      if (indexado)
        vi.stubGlobal("navigation", {
          get currentEntry() {
            return { index: location.pathname === modelo ? 1 : 0 };
          },
        });
      const { campos } = await personalizar("/estoque");
      fireEvent.click(campos.getByRole("button", { name: /^Ganho médio diário/ }));
      history.back();
      const dialogo = await screen.findByRole("dialog", { name: "Sair da edição?" });
      expect(location.pathname).toBe(modelo);
      await act(async () => {
        fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
      });
      await waitFor(() => expect(location.pathname).toBe(modelo));
      expect(screen.getByRole("columnheader", { name: /Ganho médio diário/ })).toBeTruthy();
      history.back();
      fireEvent.click(await screen.findByRole("button", { name: "Descartar alterações" }));
      expect(await screen.findByRole("heading", { name: "Estoque aberto" })).toBeTruthy();
      expect(history.state).toEqual({ anterior: true });
      history.forward();
      expect(await screen.findByRole("heading", { name: "Animais ativos" })).toBeTruthy();
      expect(screen.queryByRole("columnheader", { name: /Ganho médio diário/ })).toBeNull();
    },
  );

  it("só permite buscar campos do catálogo autorizado ao criar do zero", async () => {
    abrir("/relatorios/novo");
    const busca = await screen.findByRole("textbox", { name: "Buscar campo" });
    fireEvent.change(busca, { target: { value: "salário" } });
    expect(screen.getByText("Nenhum campo encontrado.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Folha de pagamento/ })).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it.each([
    ["/relatorios/novo?fonte=fin-folha", "Esta fonte não está disponível para o seu acesso."],
    ["/relatorios/modelos/9999", "Este modelo não está disponível neste sítio."],
    [
      "/relatorios/novo?fonte=animais&propriedadeId=8",
      "Selecione na barra lateral o sítio do relatório original.",
    ],
  ])("não consulta dados quando o catálogo do sítio atual não atende ao link %s", async (rota, aviso) => {
    const { requisicao } = abrir(rota);
    expect(await screen.findByRole("heading", { name: aviso })).toBeTruthy();
    expect(requisicao.mock.calls.map(([url]) => url)).toEqual(["/api/relatorios/catalogo"]);
    expect(screen.queryByRole("button", { name: "Salvar modelo" })).toBeNull();
  });
});
