// @vitest-environment jsdom
import { useEffect, useLayoutEffect, useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { alterarControle } from "@/lib/controles.fixture";
import type { UsuarioSessao } from "@/lib/auth";
import { executarComGuardaNavegacao, instalarGuardaHistorico } from "@/navegacaoGuardada";
import { setPropriedadeAtiva } from "@/propriedadeScope";
import { navegarPara } from "@/router";
import CentralRelatorios from "./CentralRelatorios";
import { Impressao } from "./Tabelas";
import { Janelas } from "./Janelas";
import type { Catalogo, Definicao, Resultado, Salvo, Valor } from "./dados";
import type { PedidoArquivo, RespostaArquivo } from "./exportacao";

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
  usuarioId: 5,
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
      variacoes: [
        { id: 1049, nome: "Animais chamados Amora", filtro: { campo: "nome", op: "igual", valor: "Amora" } },
      ],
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
  registro: "2026-06-20",
  ordenha: "2026-06-19",
  litros: 48,
  entregues: 41,
};
const leite: Catalogo["fontes"][number] = {
  id: "leite",
  nome: "Produção de leite",
  eixo: "Produção",
  linha: "Uma ordenha por linha",
  porAnimal: false,
  temData: true,
  padrao: ["registro", "ordenha", "litros", "entregues"],
  campos: [
    { id: "registro", nome: "Data de registro", tipo: "data" },
    { id: "ordenha", nome: "Data da ordenha", tipo: "data" },
    { id: "litros", nome: "Produção", tipo: "numero", unidade: "L" },
    { id: "entregues", nome: "Volume entregue", tipo: "numero", unidade: "L" },
  ],
};
const modelo = "/relatorios/modelos/1004";

// O shell atualiza locationRevision ao navegar entre a lista, o editor e o modelo salvo.
function Rota() {
  useLayoutEffect(instalarGuardaHistorico, []);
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

function abrir(caminho: string, anterior?: string, extras: Partial<Catalogo> = {}) {
  const salvos: Salvo[] = [];
  const emitidas: Resultado[] = [];
  const requisicao = vi.fn(async (url: string, init: RequestInit) => {
    if (url === "/api/relatorios/catalogo") {
      const emissoes = emitidas.map(({ id, definicao, criadoEm }) => ({ id, definicao, criadoEm }));
      return Response.json({ ...catalogo, salvos, emissoes, ...extras });
    }
    if (init.method === "GET" && url.startsWith("/api/relatorios/emissoes/")) {
      const resultado = emitidas.find((r) => url.endsWith("/" + r.id));
      if (resultado) return Response.json(resultado);
    }
    const { definicao, compartilhado } = JSON.parse(String(init.body)) as {
      definicao: Definicao;
      compartilhado: boolean;
    };
    if (init.method === "POST" && (url === "/api/relatorios/consulta" || url === "/api/relatorios/emissoes")) {
      const tabelas = definicao.secoes.map((s) => ({
        linhas: [s.colunas.map((col) => dados[col.campo])],
        total: 1,
        avisos: [],
        graficos: s.graficos?.map((g) => ({
          semEixo: 0,
          pontos: [{ rotulo: "06/2026", valores: g.valores.map((i) => Number(dados[s.colunas[i].campo])) }],
        })),
      }));
      if (url.endsWith("/consulta")) return Response.json({ tabelas });
      const resultado = {
        id: "emissao-" + (emitidas.length + 1),
        criadoEm: "2026-06-20T12:00:00Z",
        definicao,
        tabelas,
      };
      emitidas.push(resultado);
      return Response.json(resultado);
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
  return { requisicao, salvos, emitidas };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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

function simularDownloads(falhaInicial?: string) {
  const pedidos: PedidoArquivo[] = [];
  const baixados: string[] = [];
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = () => "blob:relatorio";
    static revokeObjectURL = vi.fn();
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    baixados.push(this.download);
  });
  vi.stubGlobal("Worker", class {
    onmessage?: (e: { data: RespostaArquivo }) => void;
    terminate = vi.fn();
    postMessage(pedido: PedidoArquivo) {
      pedidos.push(pedido);
      const data = pedidos.length === 1 && falhaInicial ? { erro: falhaInicial } : { bytes: new Uint8Array([1]) };
      queueMicrotask(() => this.onmessage?.({ data }));
    }
  });
  return { pedidos, baixados };
}

describe("Central de relatórios", () => {
  it("retorna à página válida quando os registros da última página saem do recorte", async () => {
    const { requisicao } = abrir(modelo);
    requisicao.mockResolvedValueOnce(Response.json({
      tabelas: [{ linhas: [["B-125", "Amora"]], total: 11, avisos: [] }],
    }));
    const proxima = await screen.findByLabelText("Próxima");
    requisicao.mockResolvedValueOnce(Response.json({
      tabelas: [{ linhas: [], total: 1, avisos: [] }],
    }));
    fireEvent.click(proxima);
    await waitFor(() => expect(screen.getByRole("table").getAttribute("aria-busy")).toBe("true"));
    await screen.findByRole("cell", { name: "Amora" }, { timeout: 3000 });
    expect(screen.queryByLabelText("Próxima")).toBeNull();
    const paginas = requisicao.mock.calls.filter(([url]) => url.endsWith("/consulta"))
      .map(([, init]) => JSON.parse(String(init.body)).paginas);
    expect(paginas).toEqual([[], [2], [1]]);
  });

  it("mostra espera, falha e nova tentativa dentro da tabela ampliada", async () => {
    const { requisicao } = abrir(modelo);
    await screen.findByRole("cell", { name: "Amora" });
    fireEvent.click(screen.getByRole("button", { name: "Ampliar tabela" }));
    const ampliada = within(await screen.findByRole("dialog"));
    requisicao.mockResolvedValueOnce(Response.json({ error: "Consulta interrompida" }, { status: 503 }));
    fireEvent.click(ampliada.getByRole("button", { name: "Brinco" }));
    expect((await ampliada.findByRole("status")).textContent).toContain("Consultando");
    expect((await ampliada.findByRole("alert")).textContent).toContain("Consulta interrompida");
    fireEvent.click(ampliada.getByRole("button", { name: "Tentar novamente" }));
    await ampliada.findByRole("cell", { name: "Amora" });
    expect(ampliada.queryByRole("alert")).toBeNull();
  });

  it("guarda no modelo privado o gráfico de duas medidas e protege as colunas usadas ao reabrir", async () => {
    vi.stubGlobal("ResizeObserver", class {
      constructor(private notificar: (entradas: { contentRect: DOMRect }[]) => void) {}
      observe() {
        this.notificar([{ contentRect: new DOMRect(0, 0, 820, 220) }]);
      }
      unobserve = vi.fn();
      disconnect = vi.fn();
    });
    const { salvos } = abrir("/relatorios/novo?fonte=leite", undefined, { fontes: [...catalogo.fontes, leite] });
    expect((await screen.findByRole("cell", { name: "41" })).classList.contains("cr-numero")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar gráfico" }));
    const configurar = within(screen.getByRole("dialog", { name: "Adicionar gráfico" }));
    const titulo = "Produção e entrega mensais";
    fireEvent.change(configurar.getByRole("textbox", { name: /Título do gráfico/ }), { target: { value: titulo } });
    fireEvent.change(configurar.getByRole("combobox", { name: "Eixo horizontal" }), { target: { value: "1" } });
    fireEvent.change(configurar.getByRole("combobox", { name: "Agrupar por" }), { target: { value: "mes" } });
    fireEvent.click(configurar.getByRole("checkbox", { name: "Produção (L)", checked: true }));
    const aplicar = configurar.getByRole("button", { name: "Aplicar gráfico" });
    expect(aplicar.hasAttribute("disabled")).toBe(true);
    fireEvent.click(configurar.getByRole("checkbox", { name: "Produção (L)" }));
    fireEvent.click(configurar.getByRole("checkbox", { name: "Volume entregue (L)" }));
    fireEvent.click(aplicar);
    const grafico = within(await screen.findByRole("figure", { name: titulo }));
    await grafico.findByText("06/2026", {}, { timeout: 2500 });
    expect(grafico.getByText("Produção (L)")).toBeTruthy();
    expect(grafico.getByText("Volume entregue (L)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Salvar modelo" }));
    const salvar = within(screen.getByRole("dialog", { name: "Salvar modelo" }));
    fireEvent.change(salvar.getByRole("textbox", { name: "Nome do relatório" }), {
      target: { value: "Leite mensal" },
    });
    fireEvent.click(salvar.getByRole("button", { name: "Salvar modelo" }));
    await screen.findByRole("heading", { name: "Leite mensal" });
    expect(salvos).toHaveLength(1);
    expect(salvos[0].compartilhado).toBe(false);
    expect(salvos[0].definicao.secoes[0].graficos).toEqual([
      { titulo, tipo: "linha", eixo: 1, valores: [2, 3], calculo: "soma", intervalo: "mes" },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Relatórios" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Leite mensal/ }));
    await screen.findByRole("figure", { name: titulo });
    expect(screen.queryByRole("button", { name: "Editar gráfico" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Personalizar" }));

    const campos = within(screen.getByRole("complementary", { name: "Campos do relatório" }));
    fireEvent.click(campos.getByRole("button", { name: /^Selecionados/ }));
    for (const campo of ["Data da ordenha", "Volume entregue (L)"]) {
      fireEvent.click(campos.getByRole("button", { name: "Remover " + campo }));
      const coluna = within(screen.getByRole("dialog"));
      expect(coluna.getByRole("button", { name: "Remover coluna" }).hasAttribute("disabled")).toBe(true);
      expect(coluna.getByRole("status").textContent).toMatch(/gráfico/);
      fireEvent.click(coluna.getByRole("button", { name: "Cancelar" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Editar gráfico" }));
    const editar = within(screen.getByRole("dialog", { name: "Editar gráfico" }));
    expect(editar.getByRole("option", { name: "Data da ordenha", selected: true })).toBeTruthy();
    expect(editar.getByRole("option", { name: "Mês", selected: true })).toBeTruthy();
    expect(editar.getAllByRole("checkbox", { checked: true })).toHaveLength(2);
    fireEvent.click(editar.getByRole("button", { name: "Remover gráfico" }));
    fireEvent.click(campos.getByRole("button", { name: "Remover Data da ordenha" }));
    expect(screen.queryByRole("columnheader", { name: /Data da ordenha/ })).toBeNull();
    expect(screen.queryByRole("figure", { name: titulo })).toBeNull();
  }, 15000);

  it.each([
    [/^Excel editável/, "Baixar Excel", "xlsx"],
    [/^PDF/, "Baixar PDF", "pdf"],
  ] as const)("permite baixar novamente %s sem duplicar a emissão após falha na conversão", async (opcao, botao, formato) => {
    const falha = "Falha simulada na conversão.";
    const { pedidos, baixados } = simularDownloads(falha);
    const { requisicao, emitidas } = abrir(modelo, undefined, { podeExportar: true });
    await screen.findByRole("cell", { name: "Amora" });
    fireEvent.click(screen.getByRole("button", { name: "Gerar relatório" }));
    const gerar = within(screen.getByRole("dialog", { name: "Gerar relatório" }));
    expect(gerar.getByRole("button", { name: /^CSV/ })).toBeTruthy();
    expect(gerar.getByRole("button", { name: "Guardar em Emissões" })).toBeTruthy();
    fireEvent.click(gerar.getByRole("button", { name: opcao }));
    expect((await screen.findByRole("alert")).textContent).toContain(falha);
    expect(baixados).toEqual([]);
    expect(screen.getByRole("cell", { name: "Amora" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Baixar CSV" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Gerar relatório" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: botao }));
    await waitFor(() => expect(baixados).toEqual(["Terrano - Animais ativos." + formato]));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(emitidas).toHaveLength(1);
    expect(pedidos.map((p) => p.formato)).toEqual([formato, formato]);
    expect(pedidos.map((p) => p.resultado)).toEqual([emitidas[0], emitidas[0]]);
    expect(requisicao).toHaveBeenCalledWith(
      "/api/relatorios/emissoes/" + emitidas[0].id,
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("guarda sem baixar e recusa a conversão se o acesso à emissão for revogado", async () => {
    const { pedidos, baixados } = simularDownloads();
    const { requisicao, emitidas } = abrir(modelo, undefined, { podeExportar: true });
    await screen.findByRole("cell", { name: "Amora" });
    fireEvent.click(screen.getByRole("button", { name: "Gerar relatório" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar em Emissões" }));
    const baixar = await screen.findByRole("button", { name: "Baixar PDF" });
    expect(emitidas).toHaveLength(1);
    expect(baixados).toEqual([]);
    requisicao.mockResolvedValueOnce(Response.json({ error: "Permissão revogada." }, { status: 403 }));
    fireEvent.click(baixar);
    expect((await screen.findByRole("alert")).textContent).toContain("Permissão revogada.");
    expect(pedidos).toEqual([]);
    expect(baixados).toEqual([]);
    expect(emitidas).toHaveLength(1);
  });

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
        headers: expect.objectContaining({
          "X-Propriedade-Id": "7",
          "X-Relatorio-Sitios": "7",
          "X-Relatorio-Usuario": "5",
        }),
      }),
    );
  });

  it.each([
    { secoes: 1, colunas: 200, fonte: 1, aviso: /200 colunas/ },
    { secoes: 40, colunas: 1, fonte: 2, aviso: /40 seções/ },
    { secoes: 1, colunas: 200, fonte: 2, aviso: null },
    { secoes: 40, colunas: 1, fonte: 1, aviso: null },
  ])("confere se a fonte $fonte cabe no relatório com $secoes seções de $colunas colunas", ({ secoes, colunas, fonte, aviso }) => {
    const f = catalogo.fontes[fonte];
    const d: Definicao = {
      versao: 1, nome: "Rebanho", descricao: "", inicio: "2026-01-01", fim: "2026-10-31",
      secoes: Array.from({ length: secoes }, () => ({
        fonte: "animais", filtros: [],
        colunas: Array.from({ length: colunas }, () => ({ fonte: "animais", campo: "nome" })),
      })),
    };
    render(<Janelas c={catalogo} d={d} janela={{ tipo: "info", fonte: f, campo: f.campos[0] }}
      indice={0} ocupado={false} erro="" abrangencia="" ampliada={null} alterar={vi.fn()} fechar={vi.fn()}
      selecionar={vi.fn()} adicionar={vi.fn()} salvar={vi.fn()} excluir={vi.fn()} emitir={vi.fn()} sair={vi.fn()} />);
    const adicionar = screen.queryByRole("button", { name: "Adicionar coluna" });
    if (aviso) {
      expect(adicionar).toBeNull();
      expect(screen.getByRole("alert").textContent).toMatch(aviso);
    } else expect(adicionar).toBeTruthy();
  });

  it("reabre filtros de data, booleano e zero nos controles sem alterar a definição salva", () => {
    const c = { ...catalogo, fontes: [{ ...leite, campos: [
      ...leite.campos,
      { id: "descartado", nome: "Descartado", tipo: "booleano" },
    ] }] };
    const d: Definicao = {
      versao: 1, nome: "Produção", descricao: "", inicio: "2026-01-01", fim: "2026-10-31",
      secoes: [{
        fonte: "leite",
        colunas: ["descartado", "registro", "litros"].map((campo) => ({ fonte: "leite", campo })),
        filtros: [
          { indice: 0, op: "igual", valor: "false" },
          { indice: 1, op: "igual", valor: "23/05/2026" },
          { indice: 2, op: "igual", valor: "0" },
        ],
      }],
    };
    const alterar = vi.fn();
    render(<Janelas c={c} d={d} janela={{ tipo: "filtros" }}
      indice={0} ocupado={false} erro="" abrangencia="" ampliada={null} alterar={alterar} fechar={vi.fn()}
      selecionar={vi.fn()} adicionar={vi.fn()} salvar={vi.fn()} excluir={vi.fn()} emitir={vi.fn()} sair={vi.fn()} />);
    const campos = screen.getAllByLabelText<HTMLInputElement | HTMLSelectElement>("Valor do filtro");
    expect(campos.map((el) => el.value)).toEqual(["Não", "2026-05-23", "0"]);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    expect(alterar).toHaveBeenCalledWith(d);
  });

  it.each([null, 7])("só pede área para arrobas quando há sítio selecionado (%s)", (propriedadeId) => {
    const alterar = vi.fn();
    const d: Definicao = {
      versao: 1, modelo: 62, nome: "Produção", descricao: "", inicio: "2026-01-01", fim: "2026-10-31",
      secoes: [{ fonte: "arrobas", colunas: [{ fonte: "arrobas", campo: "porHa" }], filtros: [] }],
    };
    render(<Janelas c={{ ...catalogo, propriedadeId }} d={d} janela={{ tipo: "periodo" }}
      indice={0} ocupado={false} erro="" abrangencia="" ampliada={null} alterar={alterar} fechar={vi.fn()}
      selecionar={vi.fn()} adicionar={vi.fn()} salvar={vi.fn()} excluir={vi.fn()} emitir={vi.fn()} sair={vi.fn()} />);
    if (propriedadeId == null) {
      expect(screen.queryByLabelText("Área considerada (ha)")).toBeNull();
      expect(screen.getByText(/Selecione um sítio para informar a área/)).toBeTruthy();
    } else fireEvent.change(screen.getByLabelText("Área considerada (ha)"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar período" }));
    expect(alterar).toHaveBeenCalledWith(propriedadeId == null ? d : { ...d, areaHa: 20 });
  });

  it("reaplicar o mesmo período preserva dados, emissão e saída sem confirmação indevida", async () => {
    const { requisicao } = abrir(modelo, undefined, { podeExportar: true });
    await screen.findByRole("cell", { name: "Amora" });
    fireEvent.click(screen.getByRole("button", { name: "Personalizar" }));
    fireEvent.click(screen.getByRole("button", { name: "30 dias" }));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar período" }));
    expect(screen.getByRole("cell", { name: "Amora" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gerar relatório" }).hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao resultado" }));
    expect(await screen.findByRole("button", { name: "Personalizar" })).toBeTruthy();
    expect(requisicao.mock.calls.filter(([url]) => url.endsWith("consulta"))).toHaveLength(1);
  });
  it("renomear mantém a prévia e ao sair preserva a ordenação que precedia a edição", async () => {
    const { requisicao } = abrir(modelo);
    await screen.findByRole("cell", { name: "Amora" });
    fireEvent.click(screen.getByRole("button", { name: "Brinco" }));
    await screen.findByRole("cell", { name: "Amora" });
    fireEvent.click(screen.getByRole("button", { name: "Personalizar" }));
    fireEvent.click(screen.getByRole("button", { name: "Renomear relatório" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Nome do relatório" }), {
      target: { value: "Rebanho de teste" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(screen.getByRole("cell", { name: "Amora" })).toBeTruthy();
    expect(requisicao.mock.calls.filter(([url]) => url.endsWith("consulta"))).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao resultado" }));
    fireEvent.click(
      await screen.findByRole("button", { name: /Descartar e sair|Sair sem salvar|Descartar alterações/ }),
    );
    expect(await screen.findByRole("heading", { name: "Animais ativos" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /Brinco/ }).getAttribute("aria-sort")).toBe("ascending");
  });
  it("a busca de uma variação entra no resultado filtrado e o link identifica essa variação", async () => {
    const { requisicao } = abrir("/relatorios");
    const busca = await screen.findByRole("textbox", { name: "Buscar modelo ou campo" });
    fireEvent.change(busca, { target: { value: "1049" } });
    fireEvent.click(screen.getByRole("button", { name: /^Animais chamados Amora/ }));
    expect(location.search).toBe("?variacao=1049");
    await screen.findByRole("cell", { name: "Amora" });
    const [, init] = requisicao.mock.calls.find(([url]) => url.endsWith("consulta"))!;
    expect(JSON.parse(String(init.body)).definicao).toMatchObject({
      modelo: 1049,
      secoes: [{ filtros: [{ indice: 1, op: "igual", valor: "Amora" }] }],
    });
  });
  it("favorita a variação sem marcar o modelo geral e conserva o link exibido", async () => {
    localStorage.removeItem("terrano:central:favoritos:5:7");
    try {
      abrir(modelo);
      fireEvent.change(await screen.findByRole("combobox", { name: "Variação" }), { target: { value: "1049" } });
      fireEvent.click(screen.getByRole("button", { name: /Favoritar · Animais chamados/ }));
      expect(location.search).toBe("?variacao=1049");
      fireEvent.click(screen.getByRole("button", { name: "Relatórios" }));
      fireEvent.click(await screen.findByRole("button", { name: "Favoritos" }));
      expect(screen.getByRole("button", { name: /^Animais chamados Amora/ })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /^Animais ativos/ })).toBeNull();
    } finally {
      localStorage.removeItem("terrano:central:favoritos:5:7");
    }
  });
  it("reabre a emissão, imprime as linhas guardadas e retorna ao histórico selecionado", async () => {
    vi.stubGlobal("scrollTo", vi.fn());
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {
      expect(document.querySelector(".cr-papel table")?.textContent).toContain("Amora");
    });
    const { emitidas } = abrir(modelo, undefined, { podeExportar: true });
    await screen.findByRole("cell", { name: "Amora" });
    fireEvent.click(screen.getByRole("button", { name: "Gerar relatório" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar em Emissões" }));
    fireEvent.click(await screen.findByRole("button", { name: "Voltar ao resultado" }));
    fireEvent.click(screen.getByRole("button", { name: "Relatórios" }));
    fireEvent.click(await screen.findByRole("button", { name: "Emissões" }));
    fireEvent.click(await screen.findByRole("button", { name: /Animais ativos/ }));
    await screen.findByRole("cell", { name: "Amora" });
    fireEvent.click(screen.getByRole("button", { name: "Imprimir" }));
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Relatórios" }));
    expect(await screen.findByRole("button", { name: "Emissões", pressed: true })).toBeTruthy();
    expect(emitidas).toHaveLength(1);
  });
  it("carrega páginas do histórico e oculta o catálogo se perder acesso ao voltar", async () => {
    const { requisicao } = abrir("/relatorios", undefined, { proxima: "anterior", podeExportar: true });
    fireEvent.click(await screen.findByRole("button", { name: "Emissões" }));
    const definicao = {
      nome: "Arquivado",
      descricao: "",
      inicio: "2026-01-01",
      fim: "2026-02-01",
      versao: 1,
      secoes: [{ fonte: "animais", colunas: [{ fonte: "animais", campo: "nome" }], filtros: [] }],
    };
    requisicao.mockResolvedValueOnce(
      Response.json({ emissoes: [{ id: "teste", definicao, criadoEm: "2026-02-02" }], proxima: null }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Carregar emissões anteriores" }));
    fireEvent.click(await screen.findByRole("button", { name: /Arquivado/ }));
    await screen.findByRole("heading", { name: "Arquivado" });
    await screen.findByRole("alert");
    requisicao.mockResolvedValueOnce(Response.json({ error: "Acesso encerrado" }, { status: 403 }));
    fireEvent.click(screen.getByRole("button", { name: "Relatórios" }));
    expect(await screen.findByText("Acesso encerrado")).toBeTruthy();
    expect(screen.queryByText("Arquivado")).toBeNull();
  });
  it("favoritos sem nenhuma estrela não pedem páginas de modelos que não podem estar marcados", async () => {
    abrir("/relatorios", undefined, { proximosModelos: "outra" });
    fireEvent.click(await screen.findByRole("button", { name: "Favoritos" }));
    expect(screen.getByText("Nenhum favorito")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Carregar mais modelos" })).toBeNull();
  });
  it("cadastros sem recorte temporal não oferecem um filtro de período inócuo", async () => {
    abrir("/relatorios/novo?fonte=est-saldos", undefined, {
      fontes: catalogo.fontes.map((f) => (f.id === "est-saldos" ? { ...f, periodo: false } : f)),
    });
    expect(await screen.findByRole("cell", { name: "Farelo" })).toBeTruthy();
    expect(screen.getByText(/Posição atual · sem filtro de período/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "30 dias" })).toBeNull();
  });
  it("imprime um relatório largo em blocos com identificação e filtros, sem perder a última coluna", () => {
    const colunas = Array.from({ length: 18 }, (_, i) => ({
      fonte: "animais",
      campo: "nome",
      titulo: "Coluna " + (i + 1),
    }));
    const d: Definicao = {
      versao: 1,
      inicio: "2026-10-01",
      fim: "2026-10-31",
      nome: "Largo",
      descricao: "",
      secoes: [{ fonte: "animais", colunas, filtros: [{ indice: 0, op: "igual", valor: "Matriz" }] }],
    };
    render(
      <Impressao
        c={catalogo}
        d={d}
        tabelas={[{ total: 1, linhas: [colunas.map((_, i) => "Valor " + (i + 1))], avisos: ["Nota de origem"] }]}
        criadoEm="2026-10-31"
      />,
    );
    expect(screen.getAllByRole("table")).toHaveLength(3);
    expect(screen.getAllByRole("cell", { name: "Valor 1" })).toHaveLength(3);
    expect(screen.getByRole("cell", { name: "Valor 18" })).toBeTruthy();
    expect(screen.getByText("Coluna 1 · é igual a Matriz")).toBeTruthy();
    expect(screen.getByText("Nota de origem")).toBeTruthy();
  });
  it("filtra os modelos por eixo, combina a busca e volta a todos sem alterar o acesso", async () => {
    abrir("/relatorios", undefined, {
      modelos: [
        ...catalogo.modelos,
        { id: 1011, nome: "Saldos por produto", descricao: "", fonte: "est-saldos", campos: ["produto"] },
      ],
    });
    const eixo = await screen.findByRole("combobox", { name: "Filtrar por eixo" });
    expect(eixo.textContent).toBe("Todos os eixos");
    await alterarControle(eixo, { target: { value: "Estoque" } });
    expect(screen.queryByText("Animais ativos")).toBeNull();
    expect(screen.getByText("Saldos por produto")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar modelo ou campo" }), { target: { value: "Brinco" } });
    expect(screen.getByText("Nenhum relatório encontrado")).toBeTruthy();
    await alterarControle(eixo, { target: { value: "" } });
    expect(eixo.textContent).toBe("Todos os eixos");
    expect(screen.getByText("Animais ativos")).toBeTruthy();
    expect(screen.queryByText("Saldos por produto")).toBeNull();
    expect(screen.queryByRole("button", { name: /financeiros em PDF/i })).toBeNull();
    await alterarControle(eixo, { target: { value: "Rebanho" } });
    fireEvent.click(screen.getByRole("button", { name: "Meus relatórios" }));
    expect(eixo.textContent).toBe("Todos os eixos");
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

  it("personaliza com as colunas exibidas na ordem da consulta e com seu período fixo", async () => {
    const { requisicao } = abrir(
      "/relatorios/novo?fonte=animais&campo=nome&campo=animal&campo=nome&inicio=2025-01-02&fim=2025-01-31",
    );
    await screen.findByText("Amora");
    const { definicao } = JSON.parse(
      String(requisicao.mock.calls.find(([u]) => u.endsWith("/consulta"))![1].body),
    );
    expect(definicao).toMatchObject({ inicio: "2025-01-02", fim: "2025-01-31" });
    expect(definicao.dias).toBeUndefined();
    expect(definicao.secoes[0].colunas).toEqual([
      { fonte: "animais", campo: "nome" },
      { fonte: "animais", campo: "animal" },
    ]);
  });

  it.each(["campo=campoRestrito", "revisar=1"])(
    "aguarda revisão se algum critério ou coluna ficou de fora (%s)",
    async (motivo) => {
      const { requisicao } = abrir("/relatorios/novo?fonte=animais&campo=nome&" + motivo);
      const revisar = await screen.findByRole("button", { name: "Usar filtros atuais" });
      expect(requisicao.mock.calls.map(([url]) => url)).toEqual(["/api/relatorios/catalogo"]);
      expect(screen.getByRole("button", { name: "Salvar modelo" }).hasAttribute("disabled")).toBe(true);
      fireEvent.click(revisar);
      await screen.findByText("Amora");
      expect(screen.queryByText("B-125")).toBeNull();
    },
  );

  it("libera o menu temporário se a fonte do novo relatório não puder ser aberta", async () => {
    const onEdicao = vi.fn();
    history.replaceState(null, "", "/relatorios/novo?fonte=indisponivel");
    setPropriedadeAtiva(7);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(catalogo)));
    render(<CentralRelatorios propriedadeId={7} usuario={usuario} locationRevision={0} onEdicao={onEdicao} />);
    await screen.findByRole("heading", { name: "Esta fonte não está disponível para o seu acesso." });
    expect(onEdicao).toHaveBeenCalledWith(false);
  });

  it.each([
    [
      "/relatorios/novo?fonte=animais&campo=salario",
      "Nenhuma coluna do relatório original está disponível neste sítio.",
    ],
    [
      "/relatorios/novo?fonte=animais&inicio=2026-02-30&fim=2026-03-01",
      "O período do relatório original é inválido. Confira as datas na consulta de origem.",
    ],
    [
      "/relatorios/novo?fonte=animais&inicio=0000-01-01&fim=2026-01-01",
      "O período do relatório original é inválido. Confira as datas na consulta de origem.",
    ],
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
