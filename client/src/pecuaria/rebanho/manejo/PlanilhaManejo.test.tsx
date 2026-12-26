// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import "@/lib/controles.fixture";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { executarComGuardaNavegacao } from "@/navegacaoGuardada";
import { ProtecaoHistoricoManejo } from "./HistoricoManejo";
import { GuardaManejo, PlanilhaManejo, type ColunaManejo, type LinhaManejo } from "./PlanilhaManejo";

afterEach(cleanup);
const animais: LinhaManejo[] = [
  { id: "a", animal: "A-01", valores: { valor: "0" } },
  { id: "b", animal: "B-02", valores: { valor: "1,1" } },
  { id: "c", animal: "C-03", valores: {}, bloqueada: true },
];
const colunas: ColunaManejo[] = [
  { campo: "valor", titulo: "Volume", tipo: "decimal" },
  { campo: "tipo", titulo: "Situação", tipo: "lista", opcoes: [{ valor: "NAO", rotulo: "Não" }] },
  { campo: "data", titulo: "Data", tipo: "data", obrigatoria: true },
  { campo: "hora", titulo: "Hora", tipo: "hora" },
  { campo: "obs", titulo: "Motivo", limite: 8, bloqueada: l => l.valores.tipo !== "NAO" },
];

function grade(onEditar = vi.fn()) {
  function Lista() {
    const [linhas, setLinhas] = useState(animais);
    return <PlanilhaManejo titulo="Edição" linhas={linhas} colunas={colunas} onEditar={(edicoes, tipo) => {
      onEditar(edicoes, tipo);
      setLinhas(atual => atual.map(l => ({ ...l, valores: { ...l.valores, ...Object.fromEntries(
        edicoes.filter(e => l.id === e.id).map(e => [e.campo, e.valor])) } })));
    }}/>;
  }
  render(<Lista/>);
  return onEditar;
}
const campo = (linha: string, rotulo: string) => within(screen.getByRole("rowgroup", { name: linha })).getByLabelText(rotulo);
const colar = (texto: string) => fireEvent.paste(campo("A-01", "Volume"), { clipboardData: { getData: () => texto } });

it("não escreve fora do intervalo marcado com Shift, inclusive em ordem inversa", () => {
  const editar = grade();
  const b = campo("B-02", "Volume");
  act(() => b.focus());
  fireEvent.mouseDown(campo("A-01", "Volume"), { shiftKey: true });
  expect(screen.getByText("2 células selecionadas")).toBeTruthy();
  const colarNaFaixa = (texto: string) => fireEvent.paste(b, { clipboardData: { getData: () => texto } });
  colarNaFaixa("4\tNão\n6\tNão");
  expect(editar).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain("seleção");
  expect(campo("A-01", "Volume")).toHaveProperty("value", "0");
  colarNaFaixa("4\n6");
  expect(campo("A-01", "Volume")).toHaveProperty("value", "4");
  expect(b).toHaveProperty("value", "6");
});

it("não alcança outro animal com uma colagem maior que o intervalo marcado", () => {
  const editar = grade();
  act(() => campo("A-01", "Volume").focus());
  fireEvent.mouseDown(campo("A-01", "Situação"), { shiftKey: true });
  colar("2\tNão\n3\tNão");
  expect(editar).not.toHaveBeenCalled();
  expect(campo("B-02", "Volume")).toHaveProperty("value", "1,1");
});

it("mantém as setas de edição do horário e permite descer com Enter", () => {
  grade();
  const hora = campo("A-01", "Hora");
  act(() => hora.focus());
  expect(fireEvent.keyDown(hora, { key: "ArrowUp" })).toBe(true);
  expect(fireEvent.keyDown(hora, { key: "ArrowDown" })).toBe(true);
  expect(document.activeElement).toBe(hora);
  fireEvent.keyDown(hora, { key: "Enter" });
  expect(document.activeElement).toBe(campo("B-02", "Hora"));
});

it("indica pendências fora da busca e só retira uma linha editada após confirmação", async () => {
  const retirar = vi.fn();
  const linhas = Array.from({ length: 13 }, (_, i) => ({
    id: String(i), animal: "M-" + i, detalhe: i === 1 ? "Dália" : undefined,
    valores: { valor: String(i) }, iniciada: i === 0, erro: i === 0 ? "Confira o volume" : undefined,
    protegida: i === 2, bloqueada: i === 2,
  }));
  render(<PlanilhaManejo titulo="Teste" linhas={linhas} colunas={[colunas[0]]} onEditar={vi.fn()} onRetirar={retirar}/>);
  fireEvent.change(screen.getByLabelText("Buscar no grupo"), { target: { value: "dalia" } });
  expect(campo("M-1", "Volume")).toHaveProperty("value", "1");
  expect(screen.getByText(/revisão também considera as linhas fora da busca/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Pendência de M-0" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Mostrar pendências fora da busca" }));
  expect(screen.queryByRole("button", { name: "Retirar M-2 da seleção" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Pendência de M-0" }));
  fireEvent.click(await screen.findByRole("button", { name: "Retirar da seleção" }));
  fireEvent.click(await screen.findByRole("button", { name: "Manter na planilha" }));
  expect(retirar).not.toHaveBeenCalled();
  expect(campo("M-0", "Volume")).toHaveProperty("value", "0");
  fireEvent.click(screen.getByRole("button", { name: "Retirar M-0 da seleção" }));
  fireEvent.click(await screen.findByRole("button", { name: "Retirar animal" }));
  expect(retirar.mock.calls).toEqual([["0"]]);
});

it("cola um bloco em português, habilita o campo dependente e desfaz sem perder o zero", () => {
  grade();
  expect(campo("A-01", "Motivo")).toHaveProperty("disabled", true);
  colar("8,5\tnão\t20/12/2026\t10:30\n3\tNão\t2026-12-18\t00:00");
  expect(campo("A-01", "Volume")).toHaveProperty("value", "8,5");
  expect(campo("A-01", "Motivo")).toHaveProperty("disabled", false);
  expect(campo("B-02", "Situação")).toHaveProperty("value", "NAO");
  expect(campo("B-02", "Data")).toHaveProperty("value", "18/12/2026");
  expect(campo("B-02", "Hora")).toHaveProperty("value", "00:00");
  fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
  expect(campo("A-01", "Volume")).toHaveProperty("value", "0");
  expect(campo("B-02", "Volume")).toHaveProperty("value", "1,1");
});
it.each(["2\n3\n4", "2\nX", "1\tSim", "1\tNão\t31/02/2026", "1\t\t\t24:00", "1\t\t\t\tabc"])("recusa todo o bloco inválido %s", texto => {
  const editar = grade();
  colar(texto);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(editar).not.toHaveBeenCalled();
});
it("mostra só os títulos, destaca a coluna ativa e indica animal e campo ao recusar a colagem", () => {
  grade();
  const tabela = screen.getByRole("table", { name: "Edição" }) as HTMLTableElement;
  expect(tabela.tHead?.rows).toHaveLength(1);
  act(() => campo("A-01", "Situação").focus());
  expect(screen.getByRole("columnheader", { name: "Situação" }).hasAttribute("data-ativa")).toBe(true);
  colar("1\tNão\n2\tInválido");
  expect(screen.getByRole("alert").textContent).toContain("B-02 · Situação · Escolha uma opção válida.");
});

it("Enter abre o seletor e mantém o foco sem alterar valores", () => {
  const editar = grade();
  const lista = campo("A-01", "Situação");
  const abrir = vi.fn();
  Object.defineProperty(lista, "showPicker", { value: abrir });
  act(() => lista.focus());
  expect(fireEvent.keyDown(lista, { key: "Enter" })).toBe(false);
  expect(abrir).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(lista);
  expect(editar).not.toHaveBeenCalled();
});

it("preserva os comandos nativos se o seletor estiver aberto ou o navegador restringir a abertura", () => {
  grade();
  const lista = campo("A-01", "Situação");
  const abrir = vi.fn(() => { throw new DOMException("Gesto necessário", "NotAllowedError"); });
  Object.defineProperty(lista, "showPicker", { value: abrir });
  act(() => lista.focus());
  expect(fireEvent.keyDown(lista, { key: "Enter" })).toBe(true);
  expect(abrir).toHaveBeenCalledTimes(1);
  vi.stubGlobal("CSS", { supports: () => true });
  const original = lista.matches.bind(lista);
  const matches = vi.spyOn(lista, "matches").mockImplementation(seletor => seletor === ":open" || original(seletor));
  try {
    expect(fireEvent.keyDown(lista, { key: "Enter" })).toBe(true);
    expect(fireEvent.keyDown(lista, { key: "ArrowDown" })).toBe(true);
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(lista);
  } finally {
    matches.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("pula linhas protegidas e desloca o foco para o mesmo campo com Enter", () => {
  grade();
  const volume = campo("A-01", "Volume");
  fireEvent.keyDown(volume, { key: "Enter" });
  expect(document.activeElement).toBe(campo("B-02", "Volume"));
  fireEvent.keyDown(document.activeElement!, { key: "Enter" });
  expect(document.activeElement).toBe(campo("B-02", "Volume"));
});
it("conserva o rascunho quando o usuário cancela e bloqueia a saída durante a gravação", async () => {
  const guarda = (ocupado: boolean) => <ProtecaoHistoricoManejo><GuardaManejo alterado ocupado={ocupado}/></ProtecaoHistoricoManejo>;
  const view = render(guarda(false));
  const sair = vi.fn();
  const pedido = executarComGuardaNavegacao(sair);
  fireEvent.click(await screen.findByRole("button", { name: "Continuar editando" }));
  expect(await pedido).toBe(false);
  view.rerender(guarda(true));
  expect(await executarComGuardaNavegacao(sair)).toBe(false);
  expect(sair).not.toHaveBeenCalled();
  view.rerender(guarda(false));
  const saida = executarComGuardaNavegacao(sair);
  fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
  await saida;
  await waitFor(() => expect(sair).toHaveBeenCalledTimes(1));
});

it("distingue envio incerto de edição local e permite manter a tentativa original", async () => {
  render(<GuardaManejo alterado={false} ocupado={false} envioPendente/>);
  const sair = vi.fn();
  const pedido = executarComGuardaNavegacao(sair);
  expect(await screen.findByText(/O servidor pode ter gravado os dados/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Manter rascunho" }));
  expect(await pedido).toBe(false);
  expect(sair).not.toHaveBeenCalled();
});

it("considera o valor à esquerda antes de aceitar o motivo na mesma colagem", () => {
  grade();
  colar("2\tNão\t\t\tAjuste");
  expect(campo("A-01", "Motivo")).toHaveProperty("value", "Ajuste");
  fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
  expect(campo("A-01", "Motivo")).toHaveProperty("disabled", true);
  expect(campo("A-01", "Motivo")).toHaveProperty("value", "");
});

const produtos: ColunaManejo = {
  campo: "produto", titulo: "Medicamento", tipo: "lista", pesquisavel: true,
  opcoes: [{ valor: "a", rotulo: "Produto A" }, { valor: "b", rotulo: "Solução B" }],
};
const unidades: ColunaManejo = {
  campo: "unidade", titulo: "Unidade", tipo: "lista",
  opcoes: l => l.valores.produto === "a" ? [{ valor: "G", rotulo: "g" }] : [{ valor: "ML", rotulo: "mL" }],
};

function Aplicacoes() {
  const [linhas, setLinhas] = useState<LinhaManejo[]>(animais.slice(0, 2).map(l =>
    ({ ...l, valores: { produto: "a", unidade: "G", lote: "L-" + l.id } })));
  const extras = linhas.some(l => l.valores.produto === "a") ? [{ campo: "lote", titulo: "Lote" }] : [];
  return <form><PlanilhaManejo titulo="Aplicações" linhas={linhas} colunas={[produtos, unidades, ...extras]}
    onEditar={edicoes => {
      setLinhas(linhas.map(l => {
        const ajustes = Object.fromEntries(edicoes.filter(e => e.id === l.id).map(e => [e.campo, e.valor]));
        return { ...l, valores: { ...(ajustes.produto ? {} : l.valores), ...ajustes } };
      }));
      return () => setLinhas(linhas);
    }}/></form>;
}

it("busca por teclado sem alterar o produto e restaura os campos dependentes com Ctrl+Z", async () => {
  render(<Aplicacoes/>);
  const a = campo("A-01", "Medicamento");
  const b = campo("B-02", "Medicamento");
  act(() => a.focus());
  fireEvent.keyDown(a, { key: "ArrowDown" });
  expect(document.activeElement).toBe(b);
  expect(screen.queryByRole("listbox")).toBeNull();
  fireEvent.keyDown(b, { key: "Enter" });
  const busca = await screen.findByRole("searchbox", { name: "Buscar opções" });
  fireEvent.change(busca, { target: { value: "solucao" } });
  expect(b).toHaveProperty("value", "a");
  fireEvent.keyDown(busca, { key: "ArrowDown" });
  const segunda = screen.getByRole("option", { name: "Solução B" });
  expect(document.activeElement).toBe(segunda);
  fireEvent.keyDown(segunda, { key: "Enter" });
  await waitFor(() => expect(document.activeElement).toBe(b));
  expect(b).toHaveProperty("value", "b");
  expect(campo("B-02", "Lote")).toHaveProperty("value", "");
  fireEvent.keyDown(b, { key: "Enter" });
  const filtro = await screen.findByRole("searchbox");
  fireEvent.keyDown(filtro, { key: "z", ctrlKey: true });
  fireEvent.keyDown(filtro, { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(b));
  expect(b).toHaveProperty("value", "b");
  fireEvent.keyDown(b, { key: "z", ctrlKey: true });
  expect(b).toHaveProperty("value", "a");
  expect(campo("B-02", "Lote")).toHaveProperty("value", "L-b");
});

it("cola o rótulo da lista pesquisável e valida as novas opções à direita antes de alterar o grupo", () => {
  render(<Aplicacoes/>);
  const a = campo("A-01", "Medicamento");
  const colar = (texto: string) => fireEvent.paste(a, { clipboardData: { getData: () => texto } });
  colar("Solução B\tmL\nSolução B\tg");
  expect(screen.getByRole("alert").textContent).toContain("B-02 · Unidade");
  expect(a).toHaveProperty("value", "a");
  colar("solucao b\tml\nSolução B\tmL");
  expect(a).toHaveProperty("value", "b");
  expect(campo("A-01", "Unidade")).toHaveProperty("value", "ML");
  expect(screen.queryByLabelText("Lote")).toBeNull();
  const copiar = vi.fn();
  fireEvent.copy(a, { clipboardData: { setData: copiar } });
  expect(copiar).toHaveBeenCalledWith("text/plain", "Solução B");
  fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
  expect(campo("A-01", "Lote")).toHaveProperty("value", "L-a");
  expect(campo("B-02", "Lote")).toHaveProperty("value", "L-b");
});

it("marca o intervalo com Shift sem abrir a lista e repete o produto nas linhas selecionadas", () => {
  render(<Aplicacoes/>);
  const a = campo("A-01", "Medicamento");
  const b = campo("B-02", "Medicamento");
  act(() => a.focus());
  fireEvent(b, new MouseEvent("pointerdown", { shiftKey: true, bubbles: true, cancelable: true }));
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(screen.getByText("2 células selecionadas")).toBeTruthy();
  fireEvent.paste(a, { clipboardData: { getData: () => "Solução B" } });
  expect(a).toHaveProperty("value", "b");
  expect(b).toHaveProperty("value", "b");
});

it("permite saltar para grupos pelo teclado mesmo com filtro, preservando as colunas fixas", () => {
  const linhas = Array.from({ length: 13 }, (_, n) => ({ id: String(n), animal: "M-" + n, valores: { data: "2026-12-24" } }));
  const { container } = render(<PlanilhaManejo titulo="Aplicações" linhas={linhas} colunas={colunas}
    grupos={[{ campo: "valor", titulo: "Aplicação" }, { campo: "data", titulo: "Origem" }, { campo: "extra", titulo: "Oculto" }]}
    onEditar={vi.fn()}/>);
  const painel = container.querySelector(".pm-rolagem")!;
  const larguras = Array.from(painel.querySelectorAll("col"), c => c.style.width);
  expect(larguras.slice(2, 6)).toEqual(["165px", "165px", "165px", "125px"]);
  Object.defineProperty(painel, "scrollWidth", { value: 1000 });
  Object.defineProperty(screen.getByRole("columnheader", { name: "Volume" }), "offsetLeft", { value: 200 });
  Object.defineProperty(screen.getByRole("columnheader", { name: "Data" }), "offsetLeft", { value: 580 });
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar no grupo" }), { target: { value: "M-7" } });
  expect(screen.getByText("1 de 13")).toBeTruthy();
  const nav = within(screen.getByRole("navigation", { name: "Ir para as colunas" }));
  expect(nav.queryByRole("button", { name: "Oculto" })).toBeNull();
  const origem = nav.getByRole("button", { name: "Origem" });
  fireEvent.click(origem, { detail: 0 });
  expect(document.activeElement).toBe(campo("M-7", "Data"));
  expect(painel.scrollLeft).toBe(380);
  expect(origem.getAttribute("aria-current")).toBe("true");
  fireEvent.scroll(painel, { target: { scrollLeft: 0 } });
  expect(nav.getByRole("button", { name: "Aplicação" }).getAttribute("aria-current")).toBe("true");
});

it("uma mudança de padrão encerra o desfazer sem apagar a busca", () => {
  const linhas = Array.from({ length: 13 }, (_, n) => ({ id: String(n), animal: "M-" + n, valores: {} }));
  const restaurar = vi.fn();
  const grade = (padrao: string) => <PlanilhaManejo titulo="Teste" linhas={linhas} colunas={[colunas[0]]}
    contextoEdicao={padrao} onEditar={() => restaurar}/>;
  const { rerender } = render(grade("primeiro"));
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "M-7" } });
  fireEvent.change(campo("M-7", "Volume"), { target: { value: "20" } });
  expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
  rerender(grade("segundo"));
  expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
  expect(screen.getByRole("searchbox")).toHaveProperty("value", "M-7");
  fireEvent.keyDown(campo("M-7", "Volume"), { metaKey: true, key: "z" });
  expect(restaurar).not.toHaveBeenCalled();
});
