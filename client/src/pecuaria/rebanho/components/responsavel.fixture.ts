// Testes (#404): o responsável é escolhido no campo; "Pessoa de fora da fazenda" abre o nome.
import "../../../lib/controles.fixture";
import { fireEvent, screen, within } from "@testing-library/react";

export async function responsavelDeFora(nome: string, rotulo: string | RegExp = /^Responsável/, escopo: HTMLElement = document.body) {
  const campo = within(escopo).getByRole("combobox", { name: rotulo });
  // Alguns testes trocam o SelectCampo por um <select> nativo.
  if (campo instanceof HTMLSelectElement) fireEvent.change(campo, { target: { value: "externo" } });
  else {
    fireEvent.click(campo);
    fireEvent.click(await screen.findByRole("option", { name: "Pessoa de fora da fazenda…" }));
  }
  fireEvent.change(await within(escopo).findByLabelText("Nome do responsável"), { target: { value: nome } });
}
