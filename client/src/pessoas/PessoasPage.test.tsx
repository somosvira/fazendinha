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
  it("aguarda o fim da digitação e consulta somente o termo final sem pedir histórico salarial", async () => {
    const consultar = vi.fn(async (url: string) => {
      const q = new URL(url, window.location.origin).searchParams.get("q");
      return json({ itens: q ? [pessoa] : [], pagina: 1, porPagina: 20, total: q ? 1 : 0, podeVerSalarios: true, podeLancar: true });
    });
    vi.stubGlobal("fetch", consultar);
    render(<PessoasPage {...argumentos} />);
    await screen.findByText("Nenhuma pessoa encontrada.");
    const busca = screen.getByRole("searchbox", { name: "Buscar pessoas" });
    for (const value of ["M", "Ma", "Maria", " Maria Exemplo "]) fireEvent.change(busca, { target: { value } });
    expect(await screen.findByText(pessoa.nome)).toBeTruthy();
    const consultas = () => consultar.mock.calls.map(([url]) => new URL(url, window.location.origin).searchParams);
    expect(consultas().map(p => p.get("q"))).toEqual(["", "Maria Exemplo"]);
    expect(consultas().every(p => p.get("historico") === "nenhum")).toBe(true);
    fireEvent.change(busca, { target: { value: "" } });
    await screen.findByText("Nenhuma pessoa encontrada.");
    expect(consultas().map(p => p.get("q"))).toEqual(["", "Maria Exemplo", ""]);
  });

  it("abre a ficha pelo resumo móvel sem repetir o botão ou reservar um valor vazio", async () => {
    vi.stubGlobal("innerWidth", 320);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(json({
      itens: [pessoa], pagina: 1, porPagina: 25, total: 1, podeVerSalarios: true, podeLancar: true,
    }))));
    const abrir = vi.fn();
    render(<PessoasPage {...argumentos} propriedadeId={null} onAbrirPessoa={abrir} />);
    const lista = within(await screen.findByRole("list", { name: "Pessoas" }));
    const linha = lista.getByRole("button", { name: /Maria Exemplo/ });
    expect(linha.textContent).toContain("Ordenha · Sítio A");
    expect(linha.closest("li")?.textContent).toContain("Fora da folha");
    expect(lista.queryByText(/Ver ficha|—|R\$/)).toBeNull();
    fireEvent.click(linha);
    expect(abrir).toHaveBeenCalledWith(pessoa.id);
  });

  it.each([
    { podeVerSalarios: true, podeVerFolha: true, autorizadoNaLista: true, exibe: true },
    { podeVerSalarios: false, podeVerFolha: true, autorizadoNaLista: true, exibe: false },
    { podeVerSalarios: true, podeVerFolha: false, autorizadoNaLista: true, exibe: false },
    { podeVerSalarios: true, podeVerFolha: true, autorizadoNaLista: false, exibe: false },
  ])("respeita as permissões do líquido mensal no celular %o", async ({ podeVerSalarios, podeVerFolha, autorizadoNaLista, exibe }) => {
    vi.stubGlobal("innerWidth", 360);
    const vinculo = { ...pessoa.vinculos[0], recorrenciaFolhaAtual: { habilitada: true, valorLiquido: "2450.00" } };
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(json({
      itens: [{ ...pessoa, vinculos: [vinculo] }], pagina: 1, porPagina: 25, total: 1, podeVerSalarios: autorizadoNaLista,
    }))));
    render(<PessoasPage {...argumentos} podeVerSalarios={podeVerSalarios} podeVerFolha={podeVerFolha} />);
    const lista = within(await screen.findByRole("list", { name: "Pessoas" }));
    expect(lista.queryByText("R$ 2.450,00") !== null).toBe(exibe);
    expect(lista.queryByText("Na folha") !== null).toBe(exibe);
    expect(lista.queryByText(/Sítio A|2\.700,00/)).toBeNull();
  });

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

  it("preserva a alteração da participação na folha até o descarte explícito", async () => {
    const consulta = vi.fn(async () => json(pessoa));
    vi.stubGlobal("fetch", consulta);
    render(<PessoasPage {...argumentos} pessoaId={pessoa.id} />);
    fireEvent.click(await screen.findByRole("button", { name: /Configurar participação/ }));
    const modal = within(await screen.findByRole("dialog", { name: "Participação na folha" }));
    const valor = modal.getByLabelText(/Líquido mensal confirmado/);
    fireEvent.change(valor, { target: { value: "1500" } });
    fireEvent.click(modal.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continuar editando" }));
    expect((valor as HTMLInputElement).value).toBe("1500");
    expect(consulta).toHaveBeenCalledOnce();
  });

  it.each([false, true])("controla o atalho do histórico ao pagamento no celular (acesso %s)", async podeAbrirOperacao => {
    const endereco = window.location.href;
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(url.includes("/historico?") ? {
      pagina: 1, porPagina: 15, total: 1, itens: [{
        folhaItemId: "item", competencia: "2026-11", devido: "1140.35", pago: "1140.35", emAberto: "0.00", situacao: "LIQUIDADO",
        operacoes: [{ id: "salario", numero: 103, data: "2026-12-03", valor: "1140.35", status: "CONFIRMADA" }],
      }],
    } : pessoa)));
    try {
      render(<PessoasPage {...argumentos} pessoaId={pessoa.id} podeAbrirOperacao={podeAbrirOperacao} />);
      fireEvent.click(await screen.findByRole("button", { name: "Ver pagamentos" }));
      fireEvent.click((await screen.findAllByText("R$ 1.140,35"))[0]);
      if (!podeAbrirOperacao) expect(window.location.href).toBe(endereco);
      else {
        expect(window.location.pathname).toBe("/financeiro/operacoes/salario");
        expect(new URLSearchParams(window.location.search).get("returnTo")).toBe("/gestao/pessoas/pessoa-1?propriedadeId=7&pagamentos=vinculo-1");
      }
    } finally { window.history.replaceState(null, "", endereco); }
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

describe("Novo colaborador", () => {
  async function abrir() {
    const enviados: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        enviados.push(JSON.parse(String(init.body)));
        return json(pessoa);
      }
      return json({ itens: [], pagina: 1, porPagina: 25, total: 0, podeVerSalarios: true, podeLancar: true });
    }));
    render(<PessoasPage {...argumentos} />);
    fireEvent.click(await screen.findByRole("button", { name: "Novo colaborador" }));
    return { modal: within(screen.getByRole("dialog", { name: "Novo colaborador" })), enviados };
  }

  it("fecha um cadastro vazio sem perguntar, mas conserva nome e remuneração ao cancelar o descarte", async () => {
    const { modal, enviados } = await abrir();
    fireEvent.click(modal.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Novo colaborador" }));
    const novo = within(await screen.findByRole("dialog", { name: "Novo colaborador" }));
    const nome = novo.getByRole("textbox", { name: "Nome" });
    const valor = novo.getByLabelText(/Valor combinado/);
    fireEvent.change(nome, { target: { value: "Dora Exemplo" } });
    fireEvent.change(valor, { target: { value: "1900,30" } });
    fireEvent.keyDown(valor, { key: "Escape" });
    const aviso = await screen.findByRole("dialog", { name: "Descartar alterações?" });
    fireEvent.click(within(aviso).getByRole("button", { name: "Continuar editando" }));
    expect((nome as HTMLInputElement).value).toBe("Dora Exemplo");
    expect((valor as HTMLInputElement).value).toBe("1900,30");
    fireEvent.click(novo.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Descartar alterações" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(enviados).toHaveLength(0);
  });

  it("envia os dados de contato e do vínculo em um único cadastro sem seleção de papel", async () => {
    const { modal, enviados } = await abrir();
    expect(modal.queryByText("Papéis do parceiro")).toBeNull();
    expect(modal.queryByText("Colaborador")).toBeNull();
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
    expect(enviados[0].cadastro).not.toHaveProperty("pessoaContato");
  });

  it("começa pela identificação e mantém apenas o contato do próprio colaborador", async () => {
    const { modal } = await abrir();
    expect(modal.getAllByRole("textbox")[0]).toBe(modal.getByRole("textbox", { name: "Nome" }));
    expect(modal.queryByText(/Papel ·|Reutilizar parceiro existente|Pessoa de contato/)).toBeNull();
    expect(modal.getByLabelText("E-mail")).toBeTruthy();
    expect(modal.getByLabelText("Telefone")).toBeTruthy();
    expect(modal.getByText("Este telefone possui WhatsApp")).toBeTruthy();
  });
});
