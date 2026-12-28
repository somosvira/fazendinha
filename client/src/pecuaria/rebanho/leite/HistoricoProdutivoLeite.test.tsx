// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HistoricoProdutivoLeite } from "./HistoricoProdutivoLeite";
import { RegistrarAfericaoFicha } from "./ModalAfericaoFicha";
import { AfericoesHistoricoFicha, HISTORICO_TOTAL } from "./AfericoesHistoricoFicha";
import { afericoesComparaveis, type AfericaoFicha } from "./afericoes-ficha";
import { hojeOperacional } from "./modelo";
import type { LactacaoIndividualProps } from "../reproducao/LactacaoIndividual";

const atual = { id: "atual", animalId: "vaca", propriedadeId: 2, inicio: "2026-01-01", encerradaEm: null };
const previa = { id: "anterior", animalId: "vaca", propriedadeId: 2, inicio: "2025-01-01", encerradaEm: "2025-12-30" };
const contexto = {
  animal: { animalId: "vaca", brinco: "2271", nome: "Brisa", situacao: "VAZIA", situacaoProdutiva: "LACTANTE" as const, del: 16,
    partos: 1, tentativasCiclo: 0, restricoes: [], gestacao: null },
  lactacoes: [atual, previa], gestacao: null, acoes: null,
};
vi.mock("../reproducao/LactacaoIndividual", () => ({
  LactacaoIndividual: (props: LactacaoIndividualProps) => props.renderFicha?.(contexto, null, false),
}));
vi.mock("./CarenciaQualidadeV7", () => ({ CarenciaQualidadeV7: () => null }));

const item = (attrs: Partial<AfericaoFicha> = {}): AfericaoFicha => ({
  id: "uma", animalId: "vaca", propriedadeId: 2, lactacaoId: "atual", data: "2026-01-17", del: 16,
  litros: 8.6, origem: "FICHA", estado: "MEDIDO", versao: 1, nomeOrdenha: null, comparabilidade: "FICHA", podeAlterar: true,
  ...attrs,
});
const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("abre a mesma aferição pelo resumo ou pela tabela e habilita o gráfico após gravar a segunda", async () => {
  const itens = [item()];
  const fetcher = vi.fn(async (_caminho: string, init: RequestInit) => {
    if (init.method === "POST") {
      const entrada = JSON.parse(String(init.body));
      expect(entrada).toEqual({ data: hojeOperacional(), litros: 9.2, chaveIdempotencia: expect.any(String) });
      itens.unshift(item({ id: "duas", data: entrada.data, litros: entrada.litros }));
      return json(itens[0], 201);
    }
    return json({ itens, pagina: 1, tamanho: 100, total: itens.length, controleIndividual: null, podeRegistrar: true,
      propriedadeIdParaRegistrar: 2, secagemPrevista: null, carenciaLeite: null });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<HistoricoProdutivoLeite animalId="vaca" propriedadeId={2} lactacao={{ propriedadeId: 2, podeLancar: true }} />);
  const tabela = await screen.findByRole("table", { name: /Aferições · Lactação atual/ });
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Gráfico" }).disabled).toBe(true);
  expect(screen.getByRole("button", { name: "Tabela" }).getAttribute("aria-pressed")).toBe("true");
  expect(within(tabela).getAllByRole("columnheader").map(c => c.textContent)).toEqual(["Data", "DEL", "Volume"]);
  fireEvent.click(within(tabela).getByRole("button", { name: "17/01/2026" }));
  let detalhe = await screen.findByRole("dialog", { name: "Aferição individual" });
  expect(within(detalhe).getByText("16 dias")).toBeTruthy();
  fireEvent.click(within(detalhe).getAllByRole("button", { name: "Fechar" })[0]);
  fireEvent.click(screen.getByRole("button", { name: /Última aferição/ }));
  detalhe = await screen.findByRole("dialog", { name: "Aferição individual" });
  expect(within(detalhe).getByText("8,6 L")).toBeTruthy();
  fireEvent.click(within(detalhe).getAllByRole("button", { name: "Fechar" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Registrar aferição" }));
  const modal = await screen.findByRole("dialog", { name: "Registrar aferição" });
  fireEvent.change(within(modal).getByRole("textbox", { name: /Volume medido/ }), { target: { value: "9,2" } });
  fireEvent.click(within(modal).getByRole("button", { name: "Salvar aferição" }));
  await screen.findByText("Aferição salva.");
  expect(await screen.findByText("+7,0 %")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Gráfico" }).disabled).toBe(false);
  expect(screen.getByRole("group", { name: "Volume por aferição em litros" })).toBeTruthy();
  expect(fetcher.mock.calls.filter(([url]) => url.includes("lactacaoId=atual"))).toHaveLength(2);
});

it("reenvia com a mesma chave quando o servidor pede confirmar outra aferição na data", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(json({ code: "AFERICAO_DUPLICADA", error: "Confira outra aferição na data." }, 409))
    .mockResolvedValueOnce(json(item({ litros: 0 }), 201));
  vi.stubGlobal("fetch", fetcher);
  const salvo = vi.fn();
  render(<RegistrarAfericaoFicha animalId="vaca" propriedadeId={2} inicio="2026-01-01" itens={[]} fechar={vi.fn()} salvo={salvo} />);
  const campo = screen.getByRole<HTMLInputElement>("textbox", { name: /Volume medido/ });
  fireEvent.change(campo, { target: { value: "0" } });
  const salvar = screen.getByRole<HTMLButtonElement>("button", { name: "Salvar aferição" });
  const data = screen.getByRole("textbox", { name: "Data da aferição" });
  fireEvent.change(data, { target: { value: "31/12/2025" } });
  fireEvent.click(salvar);
  expect(fetcher).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(data);
  fireEvent.change(data, { target: { value: "01/01/2026" } });
  fireEvent.click(salvar);
  await screen.findByRole("alert");
  expect(campo.value).toBe("0");
  expect(salvar.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: /Registrar outra/ }));
  fireEvent.click(salvar);
  await waitFor(() => expect(salvo).toHaveBeenCalledOnce());
  const [primeira, segunda] = fetcher.mock.calls.map(([, req]) => JSON.parse(req.body));
  expect(primeira.data).toBe("2026-01-01");
  expect(segunda).toEqual({ ...primeira, confirmarDuplicidade: true });
});

it("agrupa o histórico por lactação e só mostra o gráfico onde há dois pontos válidos", () => {
  const itens = [item(), item({ id: "anterior-a", lactacaoId: previa.id, data: "2025-02-10", litros: 0 })];
  const props = { lactacoes: [atual, previa], periodo: HISTORICO_TOTAL, selecionar: vi.fn(), abrir: vi.fn(),
    erro: null, carregando: false, tentarNovamente: vi.fn() };
  const { rerender } = render(<AfericoesHistoricoFicha {...props} itens={itens} />);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Gráfico" }).disabled).toBe(true);
  expect(screen.getAllByRole("table")).toHaveLength(2);
  rerender(<AfericoesHistoricoFicha {...props} itens={[...itens, item({ id: "anterior-b", lactacaoId: previa.id, data: "2025-02-01", litros: 1, comparabilidade: "ORDENHA:posicao" })]} />);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Gráfico" }).disabled).toBe(false);
  expect(within(screen.getByRole("region", { name: "Lactação anterior" })).getByRole("group", { name: /Volume por aferição/ })).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "Lactação atual" })).getByRole("table")).toBeTruthy();
});

it("preserva a diferença em litros com base zero e omite variação entre origens incompatíveis", () => {
  const anterior = item({ id: "anterior", data: "2026-01-04", litros: 0 });
  const props = { lactacoes: [atual], periodo: atual.id, selecionar: vi.fn(), abrir: vi.fn(),
    erro: null, carregando: false, tentarNovamente: vi.fn() };
  const { rerender } = render(<AfericoesHistoricoFicha {...props} itens={[item(), anterior]} />);
  expect(screen.getByText("Base de 0 L")).toBeTruthy();
  rerender(<AfericoesHistoricoFicha {...props} itens={[item(), { ...anterior, comparabilidade: "ORDENHA:posicao" }]} />);
  expect(screen.getByText("Sem comparação equivalente")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Gráfico" }).disabled).toBe(false);
});

it("compara as duas últimas medições válidas e não converte ausência em zero", () => {
  const props = { lactacoes: [atual], periodo: atual.id, selecionar: vi.fn(), abrir: vi.fn(),
    erro: null, carregando: false, tentarNovamente: vi.fn() };
  const pendentes = [
    item({ id: "pendente", data: "2026-01-18", estado: "PENDENTE", litros: null }),
    item({ id: "excluida", data: "2026-01-16", estado: "EXCLUIDO", litros: 999 }),
  ];
  const { rerender } = render(<AfericoesHistoricoFicha {...props} itens={pendentes} />);
  expect(screen.queryByText("Última aferição")).toBeNull();
  expect(screen.queryByText("Variação")).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Gráfico" }).disabled).toBe(true);
  rerender(<AfericoesHistoricoFicha {...props} itens={[
    pendentes[0], item({ litros: 24 }), pendentes[1],
    item({ id: "anterior", data: "2026-01-11", litros: 30 }),
    item({ id: "primeira", data: "2026-01-01", litros: 5 }),
  ]} />);
  expect(screen.getByText("−6,0").textContent).toContain("−6,0 L");
  expect(screen.getByText("−20,0 %")).toBeTruthy();
});

it("não compara aferições de lactações distintas ou sem lactação identificada", () => {
  const anterior = item({ id: "anterior", data: "2026-01-04", lactacaoId: previa.id });
  expect(afericoesComparaveis(item(), anterior)).toBe(false);
  expect(afericoesComparaveis(item({ lactacaoId: null }), { ...anterior, lactacaoId: null })).toBe(false);
});

it("mantém o escopo, carrega a lactação em páginas e distingue falha de ausência", async () => {
  const diaInicial = item({ id: "inicio", data: "2026-01-01", del: 0, litros: 0 });
  let falha = true;
  const fetcher = vi.fn(async (caminho: string, req: RequestInit) => {
    expect((req.headers as Record<string, string>)["X-Propriedade-Id"]).toBe("3");
    expect(caminho).toContain("lactacaoId=atual");
    if (falha) return json({ error: "Consulta indisponível" }, 500);
    const pagina = caminho.includes("pagina=1") ? 1 : 2;
    return json({ itens: pagina === 1 ? [item()] : [diaInicial], pagina, tamanho: 1, total: 2, podeRegistrar: false });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<HistoricoProdutivoLeite animalId="vaca" propriedadeId={2} sitioConsulta={3} lactacao={{ propriedadeId: 3, podeLancar: false }} />);
  expect((await screen.findByRole("alert")).textContent).toBe("Consulta indisponível");
  expect(screen.queryByText("Sem aferições nesta lactação")).toBeNull();
  const situacao = within(screen.getByRole("region", { name: "Situação produtiva" }));
  expect(situacao.queryByText("Primeira aferição")).toBeNull();
  expect(situacao.queryByText("A programar")).toBeNull();
  expect(situacao.queryByText("Sem previsão")).toBeNull();
  expect(situacao.getAllByText("Indisponível")).toHaveLength(2);
  falha = false;
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await screen.findByRole("group", { name: /Volume por aferição/ });
  fireEvent.click(screen.getByRole("button", { name: "Tabela" }));
  const antiga = screen.getByRole("button", { name: "01/01/2026" });
  expect(within(antiga.closest("tr")!).getAllByRole("cell").map(c => c.textContent)).toEqual(["01/01/2026", "0", "0,0 L"]);
  expect(screen.queryByRole("button", { name: "Registrar aferição" })).toBeNull();
});

it("anula a aferição da ficha com versão e motivo e volta ao modo tabela quando resta um ponto", async () => {
  let itens = [item(), item({ id: "outra", data: "2026-01-01", del: 0 })];
  const fetcher = vi.fn(async (_caminho: string, req: RequestInit) => {
    if (req.method === "DELETE") {
      expect(JSON.parse(String(req.body))).toEqual({ versaoEsperada: 1, motivo: "Aferição duplicada" });
      const removida = { ...itens[0], estado: "EXCLUIDO" as const, versao: 2 };
      itens = [removida, itens[1]];
      return json(removida);
    }
    return json({ itens, pagina: 1, tamanho: 100, total: itens.length, podeRegistrar: false });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<HistoricoProdutivoLeite animalId="vaca" propriedadeId={2} lactacao={{ propriedadeId: 2, podeLancar: true }}/>);
  fireEvent.click(await screen.findByRole("button", { name: /Última aferição/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Anular aferição" }));
  fireEvent.change(screen.getByRole("textbox", { name: /Motivo/ }), { target: { value: "Aferição duplicada" } });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar anulação" }));
  await screen.findByText("Aferição anulada.");
  expect((await screen.findByRole<HTMLButtonElement>("button", { name: "Gráfico" })).disabled).toBe(true);
  expect(screen.getByText("Excluída")).toBeTruthy();
});

it("oferece os pontos de uma série densa e limita o número de rótulos", () => {
  const itens = Array.from({ length: 100 }, (_, i) => {
    const dia = new Date(Date.UTC(2026, 0, 100 - i)).toISOString().slice(0, 10);
    return item({ id: `amostra-${i}`, data: dia, del: 99 - i, litros: 8 + i / 10 });
  });
  render(<AfericoesHistoricoFicha lactacoes={[atual]} periodo={atual.id} selecionar={vi.fn()} itens={itens}
    abrir={vi.fn()} erro={null} carregando={false} tentarNovamente={vi.fn()}/>);
  const grafico = screen.getByRole("group", { name: "Volume por aferição em litros" });
  expect(within(grafico).getAllByRole("button")).toHaveLength(100);
  expect(grafico.querySelectorAll('time[data-rotulo-estreito="true"]')).toHaveLength(4);
  expect(grafico.querySelectorAll('time[data-rotulo="true"]').length).toBeLessThanOrEqual(8);
});

it("identifica aferições repetidas na tabela, no detalhe e na anulação", async () => {
  const itens = [item({ id: "aaaaaaaa-1" }), item({ id: "bbbbbbbb-2" })];
  vi.stubGlobal("fetch", vi.fn(async () => json({ itens, pagina: 1, tamanho: 100, total: 2 })));
  render(<HistoricoProdutivoLeite animalId="vaca" propriedadeId={2} lactacao={{ propriedadeId: 2, podeLancar: true }}/>);
  fireEvent.click(await screen.findByRole("button", { name: "Tabela" }));
  expect(screen.getByRole("button", { name: /17\/01\/2026 Ref\. aaaaaaaa/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /17\/01\/2026 Ref\. bbbbbbbb/ }));
  expect(within(await screen.findByRole("dialog", { name: "Aferição individual" })).getByText("bbbbbbbb")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Anular aferição" }));
  expect(within(await screen.findByRole("dialog", { name: "Anular aferição" })).getByText("bbbbbbbb")).toBeTruthy();
});

it.each(["total", "duplicidade"] as const)("descarta o histórico parcial se houver inconsistência de %s durante a paginação", async (inconsistencia) => {
  const primeira = item();
  const segunda = item({ id: "dois", data: "2026-01-03", del: 2, litros: 0 });
  let consistente = false;
  vi.stubGlobal("fetch", vi.fn(async (caminho: string) => {
    if (caminho.includes("pagina=1")) return json({ itens: [primeira], pagina: 1, tamanho: 1, total: 2 });
    return json({ itens: [!consistente && inconsistencia === "duplicidade" ? primeira : segunda], pagina: 2, tamanho: 1,
      total: !consistente && inconsistencia === "total" ? 3 : 2 });
  }));
  render(<HistoricoProdutivoLeite animalId="vaca" propriedadeId={2} lactacao={{ propriedadeId: 2, podeLancar: true }}/>);
  expect((await screen.findByRole("alert")).textContent).toMatch(/histórico foi alterado durante a consulta/);
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.queryByRole("button", { name: /Última aferição/ })).toBeNull();
  consistente = true;
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  const grafico = await screen.findByRole("group", { name: "Volume por aferição em litros" });
  expect(within(grafico).getAllByRole("button")).toHaveLength(2);
});
