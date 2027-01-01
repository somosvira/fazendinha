// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState, type FormEvent } from "react";
import { DatePicker, formatarDataDigitada, interpretarDataDigitada } from "./DatePicker";

afterEach(cleanup);

describe("interpretarDataDigitada", () => {
  it("aceita dd/mm/aaaa e aaaa-mm-dd", () => {
    expect(interpretarDataDigitada("01/05/2025")).toBe("2025-05-01");
    expect(interpretarDataDigitada("2025-05-01")).toBe("2025-05-01");
  });
  it("recusa incompleta ou inexistente", () => {
    expect(interpretarDataDigitada("01/05/20")).toBeNull();
    expect(interpretarDataDigitada("31/02/2025")).toBeNull();
    expect(interpretarDataDigitada("")).toBeNull();
  });
  it("formata ISO para exibição", () => {
    expect(formatarDataDigitada("2025-05-01")).toBe("01/05/2025");
    expect(formatarDataDigitada("")).toBe("");
  });
});

function Controlado({ inicial = "", onChange }: { inicial?: string; onChange: (v: string) => void }) {
  const [valor, setValor] = useState(inicial);
  return <DatePicker aria-label="Nascimento" value={valor} onChange={(v) => { setValor(v); onChange(v); }} />;
}

describe("DatePicker", () => {
  it("preserva a abertura só pelo ícone nos formulários comuns", () => {
    render(<Controlado inicial="2025-05-01" onChange={vi.fn()} />);
    const campo = screen.getByLabelText("Nascimento");
    fireEvent.click(campo);
    expect(fireEvent.keyDown(campo, { key: "Enter" })).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("abre no clique sem perder a digitação e Enter permite escolher o dia da secagem", async () => {
    const alterar = vi.fn();
    render(<DatePicker abrirNoCampo aria-label="Data real da secagem" onChange={alterar}
      value="2025-05-15" min="2025-05-14" max="2025-05-16"/>);
    const campo = screen.getByLabelText("Data real da secagem");
    fireEvent.click(campo);
    const dia = await screen.findByRole("button", { name: "15 de maio de 2025" });
    expect(document.activeElement).toBe(campo);
    expect(fireEvent.keyDown(campo, { key: "Enter" })).toBe(false);
    expect(document.activeElement).toBe(dia);
    fireEvent.keyDown(dia, { key: "ArrowRight" });
    const seguinte = screen.getByRole("button", { name: "16 de maio de 2025" });
    expect(document.activeElement).toBe(seguinte);
    expect(screen.getByRole("button", { name: "17 de maio de 2025" })).toHaveProperty("disabled", true);
    fireEvent.click(seguinte);
    expect(alterar).toHaveBeenCalledWith("2025-05-16");
    expect(document.activeElement).toBe(campo);
  });

  it("digita sem trocar o foco e fecha o calendário ao começar a editar", () => {
    const alterar = vi.fn();
    render(<DatePicker abrirNoCampo aria-label="Data do parto" onChange={alterar} value=""/>);
    const campo = screen.getByLabelText("Data do parto");
    fireEvent.click(campo);
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.change(campo, { target: { value: "14052025" } });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(alterar).toHaveBeenCalledWith("2025-05-14");
    expect(document.activeElement).toBe(campo);
  });

  it("insere as barras ao digitar e só emite quando a data está completa", () => {
    const onChange = vi.fn();
    render(<Controlado onChange={onChange} />);
    const campo = screen.getByLabelText("Nascimento") as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "0105" } });
    expect(campo.value).toBe("01/05");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(campo, { target: { value: "01052025" } });
    expect(campo.value).toBe("01/05/2025");
    expect(onChange).toHaveBeenLastCalledWith("2025-05-01");
  });

  it("mantém a entrada incompleta e bloqueia o formulário até a correção", () => {
    render(<Controlado inicial="2025-05-01" onChange={vi.fn()} />);
    const campo = screen.getByLabelText("Nascimento") as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "12/1" } });
    fireEvent.blur(campo);
    expect(campo.value).toBe("12/1");
    expect(campo.validity.customError).toBe(true);
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Informe uma data válida no formato dd/mm/aaaa.")).toBeTruthy();
    fireEvent.change(campo, { target: { value: "12/11/2025" } });
    expect(campo.validity.valid).toBe(true);
    expect(campo.getAttribute("aria-invalid")).not.toBe("true");
  });

  it("não troca data inexistente pela anterior ao sair do campo", () => {
    const onChange = vi.fn();
    render(<form><Controlado inicial="2026-10-26" onChange={onChange}/></form>);
    const campo = screen.getByLabelText("Nascimento") as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "31/02/2026" } });
    fireEvent.blur(campo);
    expect(campo.value).toBe("31/02/2026");
    expect(campo.form?.checkValidity()).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("respeita os limites também na digitação e permite corrigir pelo calendário", async () => {
    const onChange = vi.fn();
    render(<DatePicker aria-label="Data limitada" value="2025-05-15" min="2025-05-10" max="2025-05-20" onChange={onChange}/>);
    const campo = screen.getByLabelText("Data limitada") as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "09/05/2025" } });
    expect(campo.checkValidity()).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(campo, { target: { value: "21/05/2025" } });
    expect(campo.checkValidity()).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Abrir calendário" }));
    fireEvent.click(await screen.findByRole("button", { name: "16 de maio de 2025" }));
    expect(campo.checkValidity()).toBe(true);
    expect(campo.value).toBe("16/05/2025");
    expect(onChange).toHaveBeenLastCalledWith("2025-05-16");
  });

  it.each([
    ["Fim", "Início", "31/12/2026", "2026-12-31"],
    ["Início", "Fim", "02/01/2027", "2027-01-02"],
  ])("envia o dia digitado em %s quando a correção de %s passa a permiti-lo", (primeiro, segundo, texto, iso) => {
    const enviar = vi.fn();
    function Periodo() {
      const [inicio, setInicio] = useState("2027-01-01");
      const [fim, setFim] = useState("2027-01-01");
      return <form onSubmit={e => { e.preventDefault(); enviar({ inicio, fim }); }}>
        <DatePicker aria-label="Início" value={inicio} max={fim} onChange={setInicio} />
        <DatePicker aria-label="Fim" value={fim} min={inicio} onChange={setFim} />
        <button type="submit">Aplicar</button>
      </form>;
    }
    render(<Periodo />);
    const campo = screen.getByLabelText(primeiro) as HTMLInputElement;
    fireEvent.change(campo, { target: { value: texto } });
    expect(campo.checkValidity()).toBe(false);
    fireEvent.change(screen.getByLabelText(segundo), { target: { value: texto } });
    expect(campo.checkValidity()).toBe(true);
    fireEvent.click(screen.getByText("Aplicar"));
    expect(enviar).toHaveBeenCalledWith({ inicio: iso, fim: iso });
  });

  it("descarta a data pendente se o valor externo mudar junto com o limite, inclusive ao voltar ao inicial", () => {
    const onChange = vi.fn();
    const seletor = (value: string, min?: string) => <DatePicker aria-label="Fim" value={value} min={min} onChange={onChange} />;
    const { rerender } = render(seletor("2027-01-01", "2027-01-01"));
    const campo = screen.getByLabelText("Fim") as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "31/12/2026" } });
    rerender(seletor("2027-01-02"));
    expect(campo.value).toBe("02/01/2027");
    rerender(seletor("2027-01-01"));
    expect(campo.value).toBe("01/01/2027");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("não reaplica a data fora do limite após o usuário redigitar o valor inicial", () => {
    const onChange = vi.fn();
    const props = { value: "2027-01-01", onChange, "aria-label": "Fim" };
    const { rerender } = render(<DatePicker {...props} min="2027-01-01" />);
    const campo = screen.getByLabelText("Fim") as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "31/12/2026" } });
    fireEvent.change(campo, { target: { value: "01/01/2027" } });
    rerender(<DatePicker {...props} />);
    expect(campo.value).toBe("01/01/2027");
    expect(onChange.mock.calls).toEqual([["2027-01-01"]]);
  });

  it.each(["31/02/2026", "31/12/20"])("não emite %s nem recupera uma data pendente após limpar por fora", texto => {
    const onChange = vi.fn();
    const seletor = (value: string, min?: string) => <DatePicker aria-label="Fim" value={value} min={min} onChange={onChange} />;
    const { rerender } = render(seletor("2027-01-01", "2027-01-01"));
    const campo = screen.getByLabelText("Fim") as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "31/12/2026" } });
    fireEvent.change(campo, { target: { value: texto } });
    rerender(seletor("2027-01-01"));
    expect(campo.checkValidity()).toBe(false);
    expect(campo.value).toBe(texto);
    rerender(seletor(""));
    expect(campo.value).toBe("");
    expect(campo.checkValidity()).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("na grade preserva o rascunho ao limpar o valor controlado e emite a correção uma só vez", () => {
    const onChange = vi.fn();
    function Grade({ min }: { min?: string }) {
      const [data, setData] = useState("2027-01-01");
      return <DatePicker abrirNoCampo aria-label="Fim" value={data} min={min} onChange={iso => { setData(iso); onChange(iso); }} />;
    }
    const { rerender } = render(<Grade min="2027-01-01" />);
    const campo = screen.getByLabelText("Fim") as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "31/12/2026" } });
    expect(campo.value).toBe("31/12/2026");
    expect(onChange.mock.calls).toEqual([[""]]);
    rerender(<Grade min="2026-12-31" />);
    rerender(<Grade />);
    expect(onChange.mock.calls).toEqual([[""], ["2026-12-31"]]);
    expect(campo.checkValidity()).toBe(true);
  });

  it("escolher um dia no calendário preenche o campo", async () => {
    const onChange = vi.fn();
    render(<Controlado inicial="2025-05-01" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir calendário" }));
    fireEvent.click(await screen.findByRole("button", { name: "15 de maio de 2025" }));
    expect(onChange).toHaveBeenLastCalledWith("2025-05-15");
    expect((screen.getByLabelText("Nascimento") as HTMLInputElement).value).toBe("15/05/2025");
  });
});

it("impede submit inválido mesmo quando o formulário usa validação própria", () => {
  const salvar = vi.fn((evento: FormEvent) => evento.preventDefault());
  render(<form noValidate onSubmit={salvar}><Controlado inicial="2026-10-26" onChange={vi.fn()}/><button type="submit">Salvar</button></form>);
  const campo = screen.getByLabelText("Nascimento") as HTMLInputElement;
  fireEvent.change(campo, { target: { value: "31/02/2026" } });
  fireEvent.submit(campo.form!);
  expect(salvar).not.toHaveBeenCalled();
  expect(campo.value).toBe("31/02/2026");
  expect(screen.getByText("Informe uma data válida no formato dd/mm/aaaa.")).toBeTruthy();
  fireEvent.change(campo, { target: { value: "25/10/2026" } });
  fireEvent.submit(campo.form!);
  expect(salvar).toHaveBeenCalledTimes(1);
});

describe("DatePicker somenteIcone", () => {
  it("mostra só o botão do calendário, com o dia no nome, e escolhe pelo calendário", () => {
    const onChange = vi.fn();
    render(<DatePicker somenteIcone aria-label="Dia das ordenhas" value="2026-12-04" onChange={onChange} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    const botao = screen.getByRole("button", { name: "Dia das ordenhas: 04/12/2026" });
    fireEvent.click(botao);
    fireEvent.click(screen.getByRole("button", { name: "Hoje" }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

it("abre no primeiro dia permitido se a data mínima ainda está no futuro", async () => {
  render(<DatePicker aria-label="Vencimento" value="" min="2098-03-02" max="2098-03-05" onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Abrir calendário" }));
  expect((await screen.findByRole("button", { name: "2 de março de 2098" }) as HTMLButtonElement).disabled).toBe(false);
});
