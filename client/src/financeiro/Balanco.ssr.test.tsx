import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import Balanco from "./Balanco";

it("renderiza a consulta e o período padrão sem janela do navegador", () => {
  const html = renderToString(<Balanco propriedadeId={null} podeAbrirOperacao={false} />);
  expect(html).toContain("Balanço");
  expect(html).toContain("Período do balanço");
  expect(html).toContain("Carregando lançamentos do balanço");
});
