// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PessoasPage } from "./PessoasPage";

const json = (dados: unknown) => new Response(JSON.stringify(dados));
const pessoa = {
  id: "pessoa-1", nome: "Maria Exemplo", parceiroId: null,
  vinculos: [{ id: "vinculo-1", propriedadeId: 7, propriedadeNome: "Sítio A", admissao: "2024-02-03", saida: null,
    funcao: "Ordenha", remuneracoes: [{ id: "r1", inicio: "2024-02-03", fim: null, valor: "2700.00", unidade: "MES" }] }],
};
const argumentos = {
  propriedadeId: 7, podeVerSalarios: true, podeLancar: true, podeVerFolha: true, podeAbrirOperacao: true,
  onAbrirPessoa: vi.fn(), onVoltarPessoas: vi.fn(), onNav: vi.fn(),
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Pessoas", () => {
  it("faz a prévia multipart e preserva a identidade e o token aceitos pelo usuário", async () => {
    const sugestao = { funcionarioId: pessoa.id, parceiroId: "parceiro-1", nome: pessoa.nome, admissao: "2024-02-03", valor: "2700.00" };
    const linha = { id: "Dados:5", token: "a".repeat(64), aba: "Dados", linha: 5, nome: pessoa.nome, admissao: "2024-02-03", valor: "2850.00" };
    const fetcher = vi.fn((url: string, _init?: RequestInit) => {
      if (url.endsWith("/importacao/previa")) return Promise.resolve(json({ linhas: [{ ...linha, erros: [], avisos: ["O salário-base já registrado será preservado."],
        sugestoes: [sugestao], podeCriar: false, decisaoSugerida: "VINCULAR" }], ignoradas: 2 }));
      if (url.endsWith("/importacao/confirmacao")) return Promise.resolve(json({ criados: 0, vinculados: 1, ignorados: 0 }));
      return Promise.resolve(json({ itens: [pessoa], pagina: 1, porPagina: 25, total: 1, podeVerSalarios: true, podeLancar: true }));
    });
    vi.stubGlobal("fetch", fetcher);
    render(<PessoasPage {...argumentos} />);
    fireEvent.click(await screen.findByRole("button", { name: "Importar Excel" }));
    const modal = screen.getByRole("dialog", { name: "Importar pessoas" });
    const arquivo = new File(["planilha"], "funcionarios.xlsx");
    fireEvent.change(within(modal).getByLabelText("Planilha de funcionários"), { target: { files: [arquivo] } });
    fireEvent.click(within(modal).getByRole("button", { name: "Conferir planilha" }));
    expect(await within(modal).findByText("Dados, linha 5")).toBeTruthy();
    expect(within(modal).getByText("O salário-base já registrado será preservado.")).toBeTruthy();
    expect(within(modal).getByText("R$ 2.850,00")).toBeTruthy();
    expect(fetcher).toHaveBeenCalledWith("/api/pessoas/importacao/previa", expect.objectContaining({
      method: "POST", headers: { "X-Propriedade-Id": "7" }, body: expect.any(FormData),
    }));
    const requisicao = fetcher.mock.calls.find(([url]) => url.endsWith("/importacao/previa"))?.[1];
    expect((requisicao?.body as FormData).get("arquivo")).toEqual(arquivo);
    fireEvent.click(within(modal).getByRole("button", { name: "Confirmar importação" }));
    expect(await screen.findByText(/Importação concluída/)).toBeTruthy();
    const confirmacao = fetcher.mock.calls.find(([url]) => url.endsWith("/importacao/confirmacao"))?.[1];
    expect(JSON.parse(String(confirmacao?.body))).toEqual({
      chave: expect.any(String), linhas: [{ ...linha, decisao: "VINCULAR", funcionarioId: pessoa.id }],
    });
  });

  it("mostra vigências para o perfil salarial e só consulta pagamentos com acesso à folha", async () => {
    const fetcher = vi.fn(() => Promise.resolve(json(pessoa)));
    vi.stubGlobal("fetch", fetcher);
    render(<PessoasPage {...argumentos} pessoaId={pessoa.id} podeVerFolha={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver vigências" }));
    expect(screen.getByRole("table", { name: "Vigências de remuneração" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ver pagamentos" })).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("exige confirmação explícita do líquido da recorrência e mantém o salário-base", async () => {
    const fetcher = vi.fn((_url: string, init?: RequestInit) => Promise.resolve(json(init?.method === "POST"
      ? { habilitada: true, valorLiquido: "2500.00", vigencia: "2027-01-01" }
      : pessoa)));
    vi.stubGlobal("fetch", fetcher);
    render(<PessoasPage {...argumentos} pessoaId={pessoa.id} />);
    fireEvent.click(await screen.findByRole("button", { name: "Configurar participação na folha" }));
    const modal = within(screen.getByRole("dialog", { name: "Participação na folha" }));
    const valor = modal.getByRole("textbox", { name: /Líquido mensal confirmado/ }) as HTMLInputElement;
    expect(valor.value).toBe("");
    fireEvent.change(valor, { target: { value: "2.500,00" } });
    fireEvent.click(modal.getByRole("button", { name: "Salvar participação" }));
    expect(fetcher).toHaveBeenCalledWith("/api/pessoas/pessoa-1/vinculos/vinculo-1/recorrencia-folha", expect.objectContaining({ method: "POST" }));
    const corpo = fetcher.mock.calls.find(([, req]) => req?.method === "POST")?.[1]?.body;
    expect(JSON.parse(String(corpo))).toEqual({ habilitada: true, valorLiquido: "2500.00", vigencia: expect.stringMatching(/^\d{4}-\d{2}-01$/) });
    expect(await screen.findByText("R$ 2.700,00 por mês")).toBeTruthy();
  });

  it("envia somente a mudança efetiva do vínculo e o valor anterior do campo", async () => {
    const fetcher = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve(json(pessoa)));
    vi.stubGlobal("fetch", fetcher);
    render(<PessoasPage {...argumentos} pessoaId={pessoa.id} />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar vínculo" }));
    const modal = screen.getByRole("dialog", { name: "Editar vínculo" });
    const salvar = within(modal).getByRole("button", { name: "Salvar" }) as HTMLButtonElement;
    expect(salvar.disabled).toBe(true);
    fireEvent.change(within(modal).getByLabelText("Função"), { target: { value: "Manejo" } });
    fireEvent.click(salvar);
    const patch = fetcher.mock.calls.find(([, req]) => req?.method === "PATCH")?.[1];
    expect(JSON.parse(String(patch?.body))).toEqual({ funcao: "Manejo", anterior: { funcao: "Ordenha" } });
    expect(await screen.findByRole("button", { name: "Editar vínculo" })).toBeTruthy();
  });

  it("mantém o histórico de vigências e deixa de exibir remuneração vigente após a saída", async () => {
    const saiu = { ...pessoa, vinculos: [{ ...pessoa.vinculos[0], saida: "2024-02-04" }] };
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(json(saiu))));
    render(<PessoasPage {...argumentos} pessoaId={pessoa.id} />);
    expect(await screen.findByText("Desligado")).toBeTruthy();
    expect(screen.queryByText("R$ 2.700,00 por mês")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver vigências" }));
    expect(screen.getByText("R$ 2.700,00 por mês")).toBeTruthy();
  });

  it("identifica os itens retirados no histórico salarial da pessoa", async () => {
    vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(json(url.includes("/historico?") ? {
      pagina: 1, porPagina: 20, total: 1, itens: [{
        folhaItemId: "item-retirado", competencia: "2026-11", devido: "2200.00", pago: "0.00", emAberto: "0.00",
        operacoes: [], retiradoEm: "2026-12-02T14:30:00.000Z", situacao: "RETIRADO",
      }],
    } : pessoa))));
    render(<PessoasPage {...argumentos} pessoaId={pessoa.id} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver pagamentos" }));
    expect(await screen.findByText("Retirado em 02/12/2026")).toBeTruthy();
  });
});

describe("Nova pessoa", () => {
  async function abrir() {
    const enviados: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        enviados.push(JSON.parse(String(init.body)));
        return json(pessoa);
      }
      if (url.includes("/pessoas/parceiros")) return json([{ id: "parceiro-1", nome: "Parceiro original" }]);
      return json({ itens: [], pagina: 1, porPagina: 25, total: 0, podeVerSalarios: true, podeLancar: true });
    }));
    render(<PessoasPage {...argumentos} />);
    fireEvent.click(await screen.findByRole("button", { name: "Nova pessoa" }));
    return { modal: within(screen.getByRole("dialog")), enviados };
  }

  it("envia os dados de contato e do vínculo em um único cadastro sem seleção de papel", async () => {
    const { modal, enviados } = await abrir();
    expect(modal.queryByText("Papéis do parceiro")).toBeNull();
    expect(modal.getByText("Colaborador")).toBeTruthy();
    expect(modal.getByLabelText("CEP")).toBeTruthy();
    for (const [name, value] of [["Nome", "Maria Exemplo"], ["Telefone", "32999999999"], ["Cidade", "Juiz de Fora"], ["CPF/CNPJ", "529.982.247-25"]]) {
      fireEvent.change(modal.getByRole("textbox", { name }), { target: { value } });
    }
    fireEvent.click(modal.getByText("Este telefone possui WhatsApp"));
    fireEvent.change(modal.getByLabelText("Função"), { target: { value: "Ordenha" } });
    fireEvent.click(modal.getByRole("button", { name: "Salvar" }));
    await vi.waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({ nome: pessoa.nome, funcao: "Ordenha", cadastro: {
      documento: "52998224725", telefone: "32999999999", telefoneWhatsapp: true, cidade: "Juiz de Fora",
    } });
    expect(enviados[0].cadastro).not.toHaveProperty("papeis");
  });

  it("ao selecionar parceiro não cria nem altera seus dados", async () => {
    const { modal, enviados } = await abrir();
    fireEvent.change(modal.getByLabelText("Reutilizar parceiro existente"), { target: { value: "Parceiro" } });
    fireEvent.click(await modal.findByRole("button", { name: "Parceiro original" }));
    expect(modal.queryByLabelText("CPF/CNPJ")).toBeNull();
    fireEvent.click(modal.getByRole("button", { name: "Salvar" }));
    await vi.waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({ nome: "Parceiro original", parceiroId: "parceiro-1" });
    expect(enviados[0]).not.toHaveProperty("cadastro");
  });
});
