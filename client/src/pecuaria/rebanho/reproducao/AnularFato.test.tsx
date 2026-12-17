// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AnularFato } from "./AnularFato";
import { reqV4 } from "./api";
vi.mock("./api",()=>({reqV4:vi.fn()}));afterEach(cleanup);
it("anulação de tentativa com dose exige escolher manter consumo ou devolver sem default",async()=>{
 vi.mocked(reqV4).mockResolvedValueOnce({fingerprint:"f",impedimentos:[],efeitos:["Consumo exige conferência"],criasIds:[],exigeDestinoConsumo:true}).mockResolvedValueOnce({});
 render(<AnularFato tipo="tentativas" id="t" propriedadeId={1} onFechar={vi.fn()} onSalvo={vi.fn()}/>);
 await screen.findByText("Destino do material consumido");const confirmar=screen.getByRole("button",{name:"Confirmar anulação"}) as HTMLButtonElement;expect(confirmar.disabled).toBe(true);
 expect(screen.getAllByRole("radio").every(r=>!(r as HTMLInputElement).checked)).toBe(true);
 fireEvent.change(screen.getByLabelText("Motivo"),{target:{value:"Correção do vínculo ao animal"}});fireEvent.click(screen.getByRole("radio",{name:/Manter o consumo/}));fireEvent.click(confirmar);
 await waitFor(()=>expect(reqV4).toHaveBeenCalledTimes(2));expect(vi.mocked(reqV4).mock.calls[1][1]).toMatchObject({destinoConsumo:"MANTER_CONSUMO",fingerprint:"f"});
});

it("mantém a escolha e o motivo ao voltar da revisão da ficha e grava somente ao confirmar", async () => {
  vi.clearAllMocks();
  vi.mocked(reqV4)
    .mockResolvedValueOnce({ fingerprint: "f", impedimentos: [], efeitos: ["Atualiza a ficha"], criasIds: [], exigeDestinoConsumo: true })
    .mockResolvedValueOnce({});
  const onSalvo = vi.fn();
  const onFechar = vi.fn();
  render(<AnularFato tipo="tentativas" id="t" propriedadeId={7} sobreDetalhe
    animal="R-277 · Olívia" contexto="Inseminação · 18/11/2026" onFechar={onFechar} onSalvo={onSalvo} />);
  const motivo = await screen.findByRole("textbox", { name: "Motivo" });
  const revisar = screen.getByRole("button", { name: "Revisar anulação" }) as HTMLButtonElement;
  expect(revisar.disabled).toBe(true);
  fireEvent.change(motivo, { target: { value: "Tentativa registrada na matriz errada" } });
  expect(revisar.disabled).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: /Devolver ao estoque/ }));
  fireEvent.click(revisar);
  expect(screen.getByText("Tentativa registrada na matriz errada")).toBeTruthy();
  expect(reqV4).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Voltar à anulação" }));
  expect((screen.getByRole("radio", { name: /Devolver ao estoque/ }) as HTMLInputElement).checked).toBe(true);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await screen.findByRole("dialog", { name: "Descartar alterações?" });
  fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
  expect(onFechar).not.toHaveBeenCalled();
  expect((screen.getByRole("textbox", { name: "Motivo" }) as HTMLTextAreaElement).value).toBe("Tentativa registrada na matriz errada");
  fireEvent.click(screen.getByRole("button", { name: "Revisar anulação" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar anulação" }));
  await waitFor(() => expect(onSalvo).toHaveBeenCalledOnce());
  expect(reqV4).toHaveBeenLastCalledWith("/reproducao/tentativas/t/anulacao",
    expect.objectContaining({ propriedadeId: 7, destinoConsumo: "DEVOLVER_ESTOQUE", fingerprint: "f" }), "POST", 7);
});

it("impedimento da prévia bloqueia a revisão e a gravação na ficha", async () => {
  vi.clearAllMocks();
  vi.mocked(reqV4).mockResolvedValueOnce({ fingerprint: "f", impedimentos: ["Há uma gestação vinculada"], efeitos: [], criasIds: [] });
  render(<AnularFato tipo="tentativas" id="t" propriedadeId={7} sobreDetalhe onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await screen.findByText("Há uma gestação vinculada");
  expect(screen.queryByRole("button", { name: "Revisar anulação" })).toBeNull();
  expect(screen.getByRole("button", { name: "Voltar ao registro" })).toBeTruthy();
  fireEvent.submit(document.getElementById("anular-fato-v4")!);
  expect(reqV4).toHaveBeenCalledTimes(1);
});

it("bloqueia a confirmação se a prévia de anulação vier incompleta", async () => {
  vi.mocked(reqV4).mockReset().mockResolvedValueOnce({ fingerprint: "f", efeitos: [] });
  render(<AnularFato tipo="tentativas" id="t" propriedadeId={7} sobreDetalhe onFechar={vi.fn()} onSalvo={vi.fn()} />);
  await screen.findByText(/A prévia está incompleta/);
  fireEvent.submit(document.getElementById("anular-fato-v4")!);
  expect(reqV4).toHaveBeenCalledTimes(1);
});
