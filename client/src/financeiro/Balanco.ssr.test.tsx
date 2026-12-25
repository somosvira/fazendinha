import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import Balanco from "./Balanco";

it("renderiza a consulta e o período padrão sem janela do navegador", () => {
  const consoleErro = vi.spyOn(console, "error");
  let html: string;
  try {
    html = renderToString(<Balanco propriedadeId={null} podeAbrirOperacao={false} />);
    expect(consoleErro.mock.calls.flat().join(" ")).not.toContain("useLayoutEffect");
  } finally {
    consoleErro.mockRestore();
  }
  expect(html).toContain("Balanço");
  expect(html).toContain("Período do balanço");
  expect(html).toContain("Carregando lançamentos do balanço");
});
