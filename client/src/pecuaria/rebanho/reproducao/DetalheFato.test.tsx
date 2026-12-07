// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DetalheFato } from "./DetalheFato";
import { clearSessao, setSessao } from "../../../lib/auth";
afterEach(() => { cleanup(); clearSessao(); history.replaceState(null, "", "/"); });

it.each(["DOCUMENTADA", "SERVICO", "ESTOQUE"])("interpreta o nome comercial no retrato anterior do material de origem %s", origemMaterial => {
  render(<DetalheFato fato={{
    id: "t", animalId: "receptora", data: "2026-12-01", grupo: "Tentativa", tipo: "TE", origemMaterial,
    geneticaSnapshot: { material: { id: "m", tipo: "EMBRIAO", produtoId: "p", nomeProduto: "Embrião da central" },
      pai: { id: "touro", nome: null, externo: false }, receptoraId: "receptora" },
  }} onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()} />);
  expect(screen.getByText("Embrião da central")).toBeTruthy();
  expect(screen.getByText("Animal da fazenda")).toBeTruthy();
  expect(Boolean(screen.queryByText("Produto utilizado"))).toBe(origemMaterial === "ESTOQUE");
  expect(Boolean(screen.queryByText("Material no estoque"))).toBe(origemMaterial === "ESTOQUE");
});

it("distingue o protocolo da origem do material e abre a participação e o lote registrados", () => {
  const retorno = "/pecuaria/rebanho/animais/a?sitio=7&historicoCiclo=ciclo-3&historicoVisual=tabela&tentativaId=t#reproducao";
  history.replaceState(null, "", retorno);
  render(<DetalheFato fato={{
    id: "t", animalId: "a", propriedadeId: 7, data: "2026-12-01", grupo: "Tentativa", tipo: "IA", origemMaterial: "ESTOQUE", origemManejo: "PROTOCOLO",
    quantidade: "2", movimentoEstoqueId: "mov", partidaId: "p1",
    materialUtilizado: { nome: "Sêmen Holandês", nomeProduto: "Dose Seleção", unidade: "dose", partida: { id: "p1", codigo: "L-0042" } },
    vinculoProtocolo: { tarefaId: "ia", participacaoId: "individual", propriedadeId: 2, protocolo: { id: "protocolo", nome: "IATF de dezembro" }, programacao: { id: "prog", nome: "Lote 1" } },
    geneticaSnapshot: { material: { id: "m", tipo: "SEMEN", produtoId: "prod" } },
  }} naFicha onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()} />);
  expect(screen.getByText("Origem do manejo").nextElementSibling?.textContent).toBe("IATF de dezembro");
  expect(screen.getByText("Origem do material").nextElementSibling?.textContent).toBe("Estoque do sítio");
  expect(screen.getByText("Sêmen Holandês")).toBeTruthy();
  expect(screen.getByText("Dose Seleção")).toBeTruthy();
  expect(screen.getByText("L-0042")).toBeTruthy();
  expect(screen.getByText("2 dose")).toBeTruthy();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Vínculos" }), { button: 0 });
  const link = screen.getByRole<HTMLAnchorElement>("link", { name: /Ver participação no protocolo/ });
  const destino = new URL(link.href);
  expect(destino.pathname).toBe("/pecuaria/reproducao/participacoes/individual");
  expect(destino.searchParams.get("tarefaId")).toBe("ia");
  expect(destino.searchParams.get("sitio")).toBe("7");
  expect(destino.searchParams.get("retorno")).toBe(retorno);
  expect(screen.getByRole("link", { name: /Ver movimento de estoque/ }).getAttribute("href")).toBe("/estoque?movimentoId=mov&propriedadeId=7");
  fireEvent.click(screen.getByRole("link", { name: /Material no estoque/ }));
  expect(location.pathname + location.search).toBe("/estoque/produtos/prod?partidaId=p1");
  expect(screen.queryByRole("button", { name: "Conferir anulação" })).toBeNull();
});

it("abre a participação da etapa comprovada no sítio da execução", () => {
  history.replaceState(null, "", "/pecuaria/rebanho/animais/a?historicoVisual=tabela#reproducao");
  render(<DetalheFato fato={{
    id: "t", animalId: "a", propriedadeId: 7, data: "2026-12-01", grupo: "Tentativa", tipo: "IA", origemManejo: "PROTOCOLO",
    participacao: { id: "participacao", programacao: null, propriedadeId: 2 },
    etapa: { id: "etapa", tarefaId: "tarefa-ia", nome: "Inseminar", vinculo: { tipo: "TENTATIVA", id: "t" } },
  }} naFicha onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()} />);
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Vínculos" }), { button: 0 });
  const destino = new URL(screen.getByRole<HTMLAnchorElement>("link", { name: /Ver participação no protocolo/ }).href);
  expect(destino.pathname).toBe("/pecuaria/reproducao/participacoes/participacao");
  expect(destino.searchParams.get("sitio")).toBe("7");
  expect(destino.searchParams.get("etapaId")).toBe("etapa");
  expect(destino.searchParams.get("tarefaId")).toBe("tarefa-ia");
});

it.each([["AVULSA", "Avulsa"], ["DESCONHECIDA", "Origem não informada"]] as const)("exibe manejo %s sem inferir protocolo da origem do material", (origemManejo, rotulo) => {
  render(<DetalheFato fato={{ id: "t", animalId: "a", data: "2026-12-01", grupo: "Tentativa", tipo: "IA", origemMaterial: "MANUAL", origemManejo }} onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()} />);
  expect(screen.getByText("Origem do manejo").nextElementSibling?.textContent).toBe(rotulo);
  expect(screen.queryByRole("link", { name: "Ver participação no protocolo" })).toBeNull();
});


it.each([
  { grupo: "Protocolo", titulo: "Entrada em protocolo", registro: "IATF de novembro", esperado: "IATF de novembro" },
  { grupo: "Gestação", titulo: "Gestação confirmada", confirmadaEm: "2026-11-03", esperado: "Confirmação" },
  { grupo: "Restrição", titulo: "Restrição reprodutiva", ate: "2026-12-15", esperado: "Vigência até" },
  { grupo: "Situação inicial", titulo: "Situação inicial registrada", classeReprodutiva: "VACA", esperado: "Vaca" },
])("mostra a informação de $grupo no diálogo padronizado", ({ titulo, esperado, ...dados }) => {
  const fechar = vi.fn();
  render(<DetalheFato naFicha titulo={titulo} fato={{ id: "f", animalId: "a", data: "2026-12-01", status: "VALIDO", ...dados }}
    onFechar={fechar} podeLancar onMudou={vi.fn()}/>);
  const dialogo = within(screen.getByRole("dialog", { name: titulo }));
  expect(within(dialogo.getByRole("tabpanel")).getByText(esperado)).toBeTruthy();
  expect(dialogo.queryByText("Ordem registrada da tentativa")).toBeNull();
  fireEvent.mouseDown(dialogo.getByRole("tab", { name: "Registro" }), { button: 0 });
  expect(dialogo.getByText("Situação do registro")).toBeTruthy();
  expect(Boolean(dialogo.queryByRole("button", { name: "Conferir anulação" }))).toBe(["Restrição", "Situação inicial"].includes(dados.grupo));
  fireEvent.click(dialogo.getByRole("button", { name: "Fechar registro" }));
  expect(fechar).toHaveBeenCalledOnce();
});

it("oferece custos na tentativa sem abrir uma aba sem registro vinculado", () => {
  setSessao("teste", { id: 1, nome: "Pessoa de teste", email: "", papel: "", abas: [], areas: ["financeiro"], flags: ["verValores"], status: "ATIVO", dono: false });
  render(<DetalheFato naFicha fato={{
    id: "t", animalId: "a", propriedadeId: 7, data: "2026-12-01", grupo: "Tentativa", tipo: "IA", responsavel: "Pessoa do manejo",
  }} onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()}/>);
  expect(screen.getByRole("button", { name: "Consultar composição dos custos" })).toBeTruthy();
  expect(screen.queryByRole("tab", { name: "Vínculos" })).toBeNull();
  expect(screen.queryByText("Pessoa do manejo")).toBeNull();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Registro" }), { button: 0 });
  expect(screen.getByText("Pessoa do manejo")).toBeTruthy();
  expect(screen.getByText("Inseminação realizada · 01/12/2026")).toBeTruthy();
});
