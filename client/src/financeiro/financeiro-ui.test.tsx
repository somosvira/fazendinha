// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { FiltroColunaConsulta } from "./FiltroColunaConsulta";
import type { CampoOrdenacao, EstadoOrdenacao } from "./OrdenarConsulta";
import { Button, brl, emDias, hoje, mesAtual, Paginacao, TabelaFinanceira } from "./financeiro-ui";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("tabela paginada compartilhada", () => {
  it("ordena pelo título e pela área da célula, alterna a direção e mantém os demais controles independentes", () => {
    const mudar = vi.fn();
    const iniciar = vi.fn();
    const campos: CampoOrdenacao[] = [{ chave: "nome", rotulo: "Nome", tipo: "texto" }, { chave: "valor", rotulo: "Valor", tipo: "numero" }];
    const filtro = <FiltroColunaConsulta titulo="Valor" ativo={false} iniciar={iniciar} aplicar={vi.fn()} limpar={vi.fn()} erro={null}>Filtro</FiltroColunaConsulta>;
    function Consulta() {
      const [estado, setEstado] = useState<EstadoOrdenacao>({ campo: "", direcao: "asc" });
      return <TabelaFinanceira rotulo="Registros" itens={[{ id: "1" }]} chaveDe={i => i.id}
        ordenacao={{ ...estado, campos, mudar: v => { mudar(v); setEstado(v); } }} colunas={[
          { chave: "nome", titulo: "Nome", celula: () => "Produto" },
          { chave: "valor", titulo: "Valor", celula: () => "10", cabecalho: filtro },
          { chave: "situacao", titulo: "Situação", celula: () => "Ativo" },
          { chave: "acao", titulo: "Selecionar", acoes: true, celula: () => null, cabecalho: <input type="checkbox" aria-label="Selecionar todos" /> },
        ]} />;
    }
    render(<Consulta />);
    const nome = screen.getByRole("columnheader", { name: "Nome" });
    const valor = screen.getByRole("columnheader", { name: "Valor" });
    const botaoNome = screen.getByRole("button", { name: "Ordenar por Nome: a–z" });
    expect(botaoNome.querySelector("svg")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Situação" }).hasAttribute("data-ordenavel")).toBe(false);
    botaoNome.focus();
    expect(document.activeElement).toBe(botaoNome);
    fireEvent.click(botaoNome);
    expect(nome.getAttribute("aria-sort")).toBe("ascending");
    fireEvent.click(nome);
    expect(nome.getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(valor);
    expect(valor.getAttribute("aria-sort")).toBe("ascending");
    expect(nome.hasAttribute("aria-sort")).toBe(false);
    expect(mudar.mock.calls).toEqual([[{ campo: "nome", direcao: "asc" }], [{ campo: "nome", direcao: "desc" }], [{ campo: "valor", direcao: "asc" }]]);
    fireEvent.click(screen.getByRole("button", { name: "Filtrar por valor" }));
    expect(iniciar).toHaveBeenCalledTimes(1);
    expect(mudar).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole("button", { name: "Fechar filtro da coluna" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar todos" }));
    fireEvent.click(screen.getByRole("columnheader", { name: "Situação" }));
    expect(mudar).toHaveBeenCalledTimes(3);
  });

  it("preserva a indicação quando o chamador fornece apenas o estado da ordenação", () => {
    render(<TabelaFinanceira rotulo="Registros" itens={[{ id: "1" }]} chaveDe={i => i.id} ordenacao={{ campo: "nome", direcao: "desc" }} colunas={[{ chave: "nome", titulo: "Nome", celula: () => "Produto" }]} />);
    const nome = screen.getByRole("columnheader", { name: "Nome" });
    expect(nome.getAttribute("aria-sort")).toBe("descending");
    expect(nome.querySelector("button")).toBeNull();
  });

  it("não insere setas nem rolagem vertical interna e mantém abertura por teclado", () => {
    const abrir = vi.fn();
    const { container } = render(<TabelaFinanceira compacta rotulo="Cadastros" itens={[{ id: "1", nome: "Cooperativa" }]} chaveDe={item => item.id} onAbrir={abrir} colunas={[{ chave: "nome", titulo: "Nome", principal: true, celula: item => item.nome }]} />);
    const linha = container.querySelector('tbody tr')!;
    fireEvent.keyDown(linha, { key: "Enter" });
    expect(abrir).toHaveBeenCalledWith({ id: "1", nome: "Cooperativa" });
    expect(container.querySelector('.lucide-chevron-right')).toBeNull();
    expect(container.innerHTML).not.toContain("overflow-y-auto");
    expect(container.innerHTML).not.toContain("max-h-");
  });
});


describe("datas locais financeiras", () => {
  it("não apresenta valor oculto como zero", () => {
    expect(brl(null)).toBe("—");
    expect(brl(undefined)).toBe("—");
    expect(brl("0")).toContain("0,00");
  });
  it("usa calendário local, inclusive após meia-noite UTC e na virada do mês", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 31, 23, 30));
    expect(hoje()).toBe("2026-10-31");
    expect(mesAtual()).toBe("2026-10");
    expect(emDias(1)).toBe("2026-11-01");
    expect(emDias(-31)).toBe("2026-09-30");
  });
});

it("permite focar e rolar as colunas de uma tabela explícita estreita pelo teclado", () => {
  let avisar = () => {};
  const observerOriginal = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(callback: () => void) { avisar = callback; }
    observe() {} unobserve() {} disconnect() {}
  } as unknown as typeof ResizeObserver;
  try {
    const { container } = render(<TabelaFinanceira rotulo="Volumes" itens={[{ id: "1" }]} chaveDe={item => item.id} colunas={[
      { chave: "dia", titulo: "Dia", larguraMinima: 400, celula: () => "26/10/2026" },
      { chave: "volume", titulo: "Total", larguraMinima: 400, celula: () => "100 L" },
    ]} />);
    const consulta = container.querySelector<HTMLElement>(".fin-consulta-responsiva")!;
    const tabela = container.querySelector<HTMLElement>(".fin-tabela-desktop")!;
    Object.defineProperty(consulta, "clientWidth", { get: () => 320 });
    Object.defineProperty(tabela, "clientWidth", { get: () => 320 });
    Object.defineProperty(tabela, "scrollWidth", { get: () => 800 });
    act(() => avisar());
    const regiao = screen.getByRole("region", { name: "Rolagem horizontal: Volumes" });
    regiao.focus();
    expect(document.activeElement).toBe(regiao);
    fireEvent.keyDown(regiao, { key: "ArrowRight" });
    expect(regiao.scrollLeft).toBe(96);
    fireEvent.keyDown(regiao, { key: "ArrowLeft" });
    expect(regiao.scrollLeft).toBe(0);
    expect(screen.queryByText("Role horizontalmente para ver todas as colunas.")).toBeNull();
    expect(regiao.className).not.toContain("scrollbar-width:none");
    expect(regiao.className).not.toContain("webkit-scrollbar");
  } finally { globalThis.ResizeObserver = observerOriginal; }
});

describe("linha compacta no celular", () => {
  function simularLargura(celular: boolean) {
    vi.stubGlobal("matchMedia", (consulta: string) => ({ matches: celular, media: consulta, addEventListener: () => {}, removeEventListener: () => {} }));
  }
  afterEach(() => vi.unstubAllGlobals());
  const props = (abrir: (item: { id: string; nome: string; valor: string }) => void, pagar: () => void) => ({
    rotulo: "Compromissos",
    itens: [{ id: "1", nome: "Compra de feno", valor: "R$ 3.000,00" }],
    chaveDe: (item: { id: string }) => item.id,
    onAbrir: abrir,
    colunas: [{ chave: "nome", titulo: "Nome", principal: true, celula: (item: { nome: string }) => item.nome }],
    movel: { titulo: (item: { nome: string }) => item.nome, valor: (item: { valor: string }) => item.valor, estado: () => "Vencido em 04/11", acao: () => <button onClick={pagar}>Pagar</button> },
  });

  it("troca a tabela por lista; o corpo abre o item e a ação não", () => {
    simularLargura(true);
    const abrir = vi.fn(); const pagar = vi.fn();
    const { container } = render(<TabelaFinanceira {...props(abrir, pagar)} />);
    expect(container.querySelector("table")).toBeNull();
    const lista = screen.getByRole("list", { name: "Compromissos" });
    expect(lista.textContent).toContain("R$ 3.000,00");
    fireEvent.click(screen.getByRole("button", { name: "Pagar" }));
    expect(pagar).toHaveBeenCalledTimes(1);
    expect(abrir).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Compra de feno/ }));
    expect(abrir).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
  });

  it("agrupa nome e valor acima do vencimento e da ação", () => {
    simularLargura(true);
    const { container } = render(<TabelaFinanceira {...props(vi.fn(), vi.fn())} />);
    const corpo = container.querySelector(".fin-linha-resumo")!;
    expect(Array.from(corpo.children, el => el.textContent)).toEqual(["Compra de feno", "R$ 3.000,00", "Vencido em 04/11Pagar"]);
    expect(corpo.querySelector(".fin-linha-contexto")?.children).toHaveLength(2);
    expect(screen.getByText("R$ 3.000,00").getAttribute("tabindex")).toBe("-1");
  });

  it("reúne detalhe e situação se não há atalho, mantendo o toque na linha", () => {
    simularLargura(true);
    const abrir = vi.fn();
    const tabela = props(abrir, vi.fn());
    const { container } = render(<TabelaFinanceira {...tabela} movel={{
      ...tabela.movel, detalhe: () => "Banco do Brasil", estado: () => "Inativa", acao: () => null,
    }} />);
    const contexto = container.querySelector(".fin-linha-contexto")!;
    expect(Array.from(contexto.children, el => el.textContent)).toEqual(["Banco do Brasil", "Inativa"]);
    fireEvent.click(screen.getByText("Banco do Brasil"));
    expect(abrir).toHaveBeenCalledOnce();
  });

  it("mantém o complemento à direita da situação e preserva o detalhe do título", () => {
    simularLargura(true);
    const tabela = props(vi.fn(), vi.fn());
    const { container } = render(<TabelaFinanceira {...tabela} movel={{
      ...tabela.movel, detalhe: () => "Sítio A", estado: () => "Parcial", complemento: () => "de R$ 4.000,00", acao: () => null,
    }} />);
    expect(screen.getByRole("button", { name: /Compra de feno Sítio A/ })).toBeTruthy();
    const contexto = container.querySelector(".fin-linha-contexto")!;
    expect(Array.from(contexto.children, el => el.textContent)).toEqual(["Parcial", "de R$ 4.000,00"]);
  });

  it("mantém a identificação, o aviso e o atalho independentes no resumo", () => {
    simularLargura(true);
    const abrir = vi.fn(); const pagar = vi.fn(); const aviso = vi.fn();
    const tabela = props(abrir, pagar);
    render(<TabelaFinanceira {...tabela} rotuloLinha={item => item.nome} movel={{
      ...tabela.movel,
      indicador: () => <button type="button" onClick={aviso}>Ver aviso</button>,
    }} />);
    const linha = screen.getByRole("listitem", { name: "Compra de feno" });
    expect(linha.querySelector("button button")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver aviso" }));
    expect(aviso).toHaveBeenCalledOnce();
    expect(abrir).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("R$ 3.000,00"));
    expect(abrir).toHaveBeenCalledOnce();
    expect(pagar).not.toHaveBeenCalled();
  });

  it("sem configuração, monta a linha das colunas: rótulos, ação fora da área que abre e totais", () => {
    simularLargura(true);
    const abrir = vi.fn(); const ver = vi.fn();
    const { container } = render(<TabelaFinanceira rotulo="Cuidados" itens={[{ id: "1", nome: "Diagnóstico", origem: "Reprodução", qtd: "3" }]} chaveDe={i => i.id} onAbrir={abrir} rodape={{ qtd: "3" }} colunas={[
      { chave: "nome", titulo: "Cuidado", principal: true, celula: i => i.nome },
      { chave: "origem", titulo: "Origem", celula: i => i.origem },
      { chave: "qtd", titulo: "Público", alinhamento: "direita", celula: i => `${i.qtd} animais` },
      { chave: "acao", titulo: "", acoes: true, celula: () => <button onClick={e => { e.stopPropagation(); ver(); }}>Ver animais</button> },
    ]} />);
    expect(container.querySelector("table")).toBeNull();
    const item = screen.getByRole("list", { name: "Cuidados" }).querySelector("li")!;
    expect(item.querySelector(".fin-lista-movel-valor")!.textContent).toBe("3 animais");
    expect(item.querySelector("dt")!.textContent).toBe("Origem");
    expect(container.querySelector("button button")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver animais" }));
    expect(ver).toHaveBeenCalled(); expect(abrir).not.toHaveBeenCalled();
    fireEvent.keyDown(item.querySelector(".fin-lista-movel-corpo")!, { key: "Enter" });
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".fin-lista-movel-rodape")!.textContent).toContain("Público3");
  });

  it("o valor sem rótulo é a coluna marcada; contagens com valor: false ficam como pares", () => {
    simularLargura(true);
    const { container } = render(<TabelaFinanceira rotulo="Custos" itens={[{ id: "1" }]} chaveDe={i => i.id} colunas={[
      { chave: "fato", titulo: "Fato", principal: true, celula: () => "Inseminação" },
      { chave: "crias", titulo: "Crias", alinhamento: "direita", valor: false, celula: () => "2" },
      { chave: "material", titulo: "Material", alinhamento: "direita", celula: () => "R$ 10,00" },
      { chave: "total", titulo: "Total", alinhamento: "direita", valor: true, celula: () => "R$ 30,00" },
    ]} />);
    expect(container.querySelector(".fin-lista-movel-valor")!.textContent).toBe("R$ 30,00");
    const pares = [...container.querySelectorAll(".fin-lista-movel-campo dt")].map(dt => dt.textContent);
    expect(pares).toEqual(["Crias", "Material"]);
  });

  it("preserva o rótulo e separa ações dos campos que precisam da linha inteira no celular", () => {
    simularLargura(true);
    const { container } = render(<TabelaFinanceira rotulo="Dietas" itens={["Dieta A"]} chaveDe={i => i} colunas={[
      { chave: "nome", titulo: "Nome", principal: true, celula: i => i },
      { chave: "total", titulo: "Total", valor: true, celula: () => "3 kg" },
      { chave: "itens", titulo: "Composição", linhaInteira: true, celula: () => "Milho e sal" },
      { chave: "acao", titulo: "", acoes: true, celula: () => <button>Abrir dieta</button> },
    ]} />);
    const campo = container.querySelector("[data-linha-inteira]")!;
    expect(campo.querySelector("dt")!.textContent).toBe("Composição");
    expect(campo.querySelector("dd")!.textContent).toBe("Milho e sal");
    expect(screen.getByText("Abrir dieta").closest("[data-linha-propria]")).not.toBeNull();
  });

  it("sem valor, a ação sobe para a linha do título; resumo em texto corrido e selo ao lado do título", () => {
    simularLargura(true);
    const abrir = vi.fn(); const ver = vi.fn();
    const { container } = render(<TabelaFinanceira rotulo="Agenda" itens={[{ id: "1", brinco: "DEV-061" }]} chaveDe={i => i.id} onAbrir={abrir} colunas={[
      { chave: "data", titulo: "Data prevista", resumo: true, celula: () => "09/12/2026" },
      { chave: "brinco", titulo: "Animal", principal: true, celula: i => i.brinco },
      { chave: "tipo", titulo: "Acompanhamento", resumo: true, celula: () => "Tarefa IATF" },
      { chave: "situacao", titulo: "Situação", noTitulo: true, celula: () => <span className="fin-selo">Pendente</span> },
      { chave: "acao", titulo: "", acoes: true, celula: () => <button onClick={ver}>Ver ação</button> },
    ]} />);
    const corpo = container.querySelector(".fin-lista-movel-corpo")!;
    expect(corpo.querySelector(".fin-lista-movel-resumo")!.textContent).toBe("09/12/2026 · Tarefa IATF");
    expect(corpo.querySelector(".fin-lista-movel-titulo")!.textContent).toBe("DEV-061Pendente");
    expect(corpo.querySelector("dl")).toBeNull();
    expect(corpo.querySelector(".fin-lista-movel-acoes-linha:not(.fin-lista-movel-acoes-fim)")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver ação" }));
    expect(ver).toHaveBeenCalledTimes(1); expect(abrir).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("button", { name: "Ver ação" }), { key: "Enter" });
    expect(abrir).not.toHaveBeenCalled();
    fireEvent.click(corpo);
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("paginação do celular cabe numa linha, com setas nomeadas", () => {
    simularLargura(true);
    const ir = vi.fn();
    render(<Paginacao pagina={2} totalPaginas={6} total={53} porPagina={10} rotulo="Paginação" substantivo="acompanhamentos" idSelect="pg" onPagina={ir} />);
    const nav = screen.getByRole("navigation", { name: "Paginação" });
    expect(nav.textContent).toContain("11–20 de 53");
    // No modo compacto o substantivo só aparece com largura sobrando.
    expect(screen.getByText("acompanhamentos", { exact: false }).className).toContain("hidden");
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    expect(ir.mock.calls).toEqual([[3], [1]]);
  });

  type Ordenha = { id: string; dia: string; nome: string; litros: number };
  const ordenhas: Ordenha[] = [{ id: "1", dia: "05/12", nome: "Manhã", litros: 640 }, { id: "2", dia: "05/12", nome: "Tarde", litros: 586 }, { id: "3", dia: "04/12", nome: "Manhã", litros: 628 }];
  const colunasOrdenha = [
    { chave: "nome", titulo: "Ordenha", principal: true, celula: (o: Ordenha) => o.nome },
    { chave: "litros", titulo: "Total", alinhamento: "direita" as const, celula: (o: Ordenha) => `${o.litros} L` },
  ];
  const grupos = { de: (o: Ordenha) => o.dia, titulo: (d: string) => `Dia ${d}`, resumo: (_: string, l: Ordenha[]) => `${l.reduce((s, o) => s + o.litros, 0)} L` };

  it.each([true, false])("agrupa as linhas sob o título do grupo (celular: %s)", (celular) => {
    simularLargura(celular);
    const { container } = render(<TabelaFinanceira rotulo="Ordenhas" itens={ordenhas} chaveDe={o => o.id} colunas={colunasOrdenha} grupos={grupos} />);
    const texto = container.textContent!;
    expect(texto.indexOf("Dia 05/12")).toBeLessThan(texto.indexOf("Tarde"));
    expect(texto.indexOf("Tarde")).toBeLessThan(texto.indexOf("Dia 04/12"));
    expect(texto).toContain("1226 L");
  });

  it.each([true, false])("abre e fecha o detalhe da linha sem abrir o item (celular: %s)", (celular) => {
    simularLargura(celular);
    const abrir = vi.fn();
    render(<TabelaFinanceira rotulo="Procedimentos" itens={ordenhas.slice(0, 2)} chaveDe={o => o.id} onAbrir={abrir} colunas={colunasOrdenha}
      detalhe={{ conteudo: o => o.id === "1" ? `Via intravaginal ${o.nome}` : null, rotulo: o => `Detalhes de ${o.nome}` }} />);
    expect(screen.getAllByRole("button", { expanded: false })).toHaveLength(1);
    expect(screen.queryByText("Via intravaginal Manhã")).toBeNull();
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    expect(screen.getByText("Via intravaginal Manhã")).toBeTruthy();
    expect(abrir).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { expanded: true }));
    expect(screen.queryByText("Via intravaginal Manhã")).toBeNull();
  });

  it.each([true, false])("mostra a mensagem quando não há linhas (celular: %s)", (celular) => {
    simularLargura(celular);
    render(<TabelaFinanceira rotulo="Animais" itens={[] as Ordenha[]} chaveDe={o => o.id} colunas={colunasOrdenha} vazio="Nenhum animal corresponde aos filtros." />);
    expect(screen.getByRole("note").textContent).toContain("Nenhum animal corresponde aos filtros.");
  });

  it("documento continua tabela no celular, sem clique na linha", () => {
    simularLargura(true);
    const abrir = vi.fn();
    const { container } = render(<TabelaFinanceira documento rotulo="Folha de visita" itens={ordenhas} chaveDe={o => o.id} onAbrir={abrir} colunas={colunasOrdenha} />);
    expect(container.querySelector("table[data-fin-documento]")).not.toBeNull();
    fireEvent.click(container.querySelector("tbody tr")!);
    expect(abrir).not.toHaveBeenCalled();
  });

  it("editável vira um formulário curto no celular, com o rótulo acima do campo", () => {
    simularLargura(true);
    const abrir = vi.fn();
    const { container } = render(<TabelaFinanceira editavel rotulo="Tanques" itens={ordenhas.slice(0, 1)} chaveDe={o => o.id} onAbrir={abrir} colunas={[
      ...colunasOrdenha, { chave: "medido", titulo: "Medido", celula: (o: Ordenha) => <input aria-label={`Medido ${o.nome}`} defaultValue="2395" /> },
    ]} />);
    const campo = container.querySelector(".fin-lista-movel-campo-form")!;
    expect(campo.textContent).toContain("Medido");
    fireEvent.click(screen.getByRole("textbox", { name: "Medido Manhã" }));
    expect(abrir).not.toHaveBeenCalled();
  });

  it("com movel={false} mantém a tabela no celular", () => {
    simularLargura(true);
    const { container } = render(<TabelaFinanceira {...props(vi.fn(), vi.fn())} movel={false} />);
    expect(container.querySelector("table")).not.toBeNull();
  });

  it("mantém a tabela em telas largas", () => {
    simularLargura(false);
    const { container } = render(<TabelaFinanceira {...props(vi.fn(), vi.fn())} />);
    expect(container.querySelector("table")).not.toBeNull();
    expect(container.querySelector(".fin-lista-movel")).toBeNull();
  });
});

it("mede a rolagem da tabela depois de voltar da lista móvel para o desktop", () => {
  let trocar = () => {};
  const media = { matches: true, addEventListener: (_: string, fn: () => void) => { trocar = fn; }, removeEventListener: vi.fn() };
  vi.stubGlobal("matchMedia", () => media);
  try {
    const observar = vi.fn();
    vi.stubGlobal("ResizeObserver", class { observe = observar; disconnect() {} });
    const { container } = render(<TabelaFinanceira rotulo="Estoque" itens={[{ id: 1 }]} chaveDe={i => i.id}
      colunas={[{ chave: "produto", titulo: "Produto", celula: () => "Feno" }]} />);
    expect(container.querySelector("table")).toBeNull();
    act(() => { media.matches = false; trocar(); });
    const tabela = container.querySelector("table");
    expect(tabela).toBeTruthy();
    expect(observar).toHaveBeenCalledWith(tabela);
  } finally { vi.unstubAllGlobals(); }
});

it("repassa o estado e os eventos do gatilho de menu ao botão da tabela", async () => {
  const { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } = await import("@/components/ui/dropdown-menu");
  render(<DropdownMenu>
    <DropdownMenuTrigger asChild><Button secondary>Opções da linha</Button></DropdownMenuTrigger>
    <DropdownMenuContent><DropdownMenuItem>Detalhar</DropdownMenuItem></DropdownMenuContent>
  </DropdownMenu>);
  const acao = screen.getByRole("button", { name: "Opções da linha" });
  expect(acao.getAttribute("aria-haspopup")).toBe("menu");
  fireEvent.keyDown(acao, { key: "ArrowDown" });
  expect(await screen.findByRole("menuitem", { name: "Detalhar" })).toBeTruthy();
});
