// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { csvProducaoLeite, ExportacaoProducaoLeite } from "./ExportacaoProducaoLeite";
import { consultarLeite } from "./operacoes-api";
vi.mock("./operacoes-api", () => ({consultarLeite:vi.fn()}));
afterEach(cleanup);
it("exportação preserva zero, desconhecido e escapa fórmulas no CSV", () => {
  const csv=csvProducaoLeite([{data:"2026-10-01",brinco:"=1+1",nome:null,ordenha:"Manhã",natureza:"COLOSTRO",estado:"MEDIDA",litros:0,confirmada:false}]);
  expect(csv).toContain('"\'=1+1"'); expect(csv).toContain('"0"'); expect(csv).toContain('"Não informado"'); expect(csv).toContain('"Colostro"');
});
it("consulta sem exportar não oferece comando nem requisita arquivos", () => {
  render(<ExportacaoProducaoLeite podeExportar={false} />);
  expect(screen.queryByRole("button",{name:"Exportar produção do período"})).toBeNull(); expect(consultarLeite).not.toHaveBeenCalled();
});

it("descarta a exportação em andamento ao trocar de sítio", async () => {
  const baixar = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(()=>{});
  vi.stubGlobal("URL",Object.assign(class extends URL {}, { createObjectURL: vi.fn(()=>"blob:teste") }));
  try {
    let concluir!: (v: {itens:[]}) => void;
    vi.mocked(consultarLeite).mockImplementationOnce(()=>new Promise<{itens:[]}>(resolver=>{ concluir = resolver; }));
    const {rerender} = render(<ExportacaoProducaoLeite propriedadeId={1} podeExportar/>);
    fireEvent.click(screen.getByRole("button",{name:"Exportar produção do período"}));
    rerender(<ExportacaoProducaoLeite propriedadeId={2} podeExportar/>);
    await act(async()=>concluir({itens:[]}));
    expect(baixar).not.toHaveBeenCalled();
    expect(screen.getByRole("button",{name:"Exportar produção do período"})).toHaveProperty("disabled",false);
  } finally { baixar.mockRestore(); vi.unstubAllGlobals(); }
});
