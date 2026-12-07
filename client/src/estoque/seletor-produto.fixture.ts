import { fireEvent, screen, waitFor, within } from "@testing-library/react";

/** Seleciona pelo mesmo fluxo de confirmação usado na interface. */
export async function selecionarProduto(rotulo: string, nome: string | RegExp) {
  const gatilho = await waitFor(() => {
    const botao = screen.getByRole("button", { name: rotulo }) as HTMLButtonElement;
    if (botao.disabled || botao.getAttribute("aria-disabled") === "true") throw new Error(`Campo ${rotulo} ainda indisponível`);
    return botao;
  });
  fireEvent.click(gatilho);
  const dialogo = await screen.findByRole("dialog", { name: "Selecionar produto" });
  if (typeof nome === "string") fireEvent.change(within(dialogo).getByRole("searchbox", { name: "Buscar produto" }), { target: { value: nome } });
  const escolha = await within(dialogo).findByRole("radio", { name: nome });
  fireEvent.click(escolha);
  fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar seleção" }));
  await waitFor(() => { if (screen.queryByRole("dialog", { name: "Selecionar produto" })) throw new Error("Seleção ainda aberta"); });
}
