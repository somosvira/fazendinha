// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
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
