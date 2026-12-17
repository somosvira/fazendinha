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
  }} naFicha diagnosticoPrevisto="2026-12-30" onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()} />);
  expect(screen.queryByText("Origem do manejo")).toBeNull();
  expect(screen.getByText("Origem do material").nextElementSibling?.textContent).toBe("Estoque do sítio");
  expect(screen.getByText("Sêmen Holandês")).toBeTruthy();
  expect(screen.getByText("Dose Seleção")).toBeTruthy();
  expect(screen.getByText("L-0042")).toBeTruthy();
  expect(screen.getByText("2 dose")).toBeTruthy();
  const link = screen.getByRole<HTMLAnchorElement>("link", { name: /ver participação no protocolo/i });
  expect(within(link).getByText("IATF de dezembro")).toBeTruthy();
  expect(within(link).getByText("30/12/2026")).toBeTruthy();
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
  const destino = new URL(screen.getByRole<HTMLAnchorElement>("link", { name: /ver participação no protocolo/i }).href);
  expect(destino.pathname).toBe("/pecuaria/reproducao/participacoes/participacao");
  expect(destino.searchParams.get("sitio")).toBe("7");
  expect(destino.searchParams.get("etapaId")).toBe("etapa");
  expect(destino.searchParams.get("tarefaId")).toBe("tarefa-ia");
});

it("mantém a tentativa avulsa identificada quando ela foi associada à participação", () => {
  render(<DetalheFato naFicha fato={{
    id: "t", animalId: "a", data: "2026-12-01", grupo: "Tentativa", tipo: "IA", origemManejo: "AVULSA",
    vinculoProtocolo: { tarefaId: null, participacaoId: "individual", propriedadeId: 7, protocolo: { id: "protocolo", nome: "IATF de dezembro" }, programacao: null },
  }} onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()} />);
  expect(screen.getByText("Origem do manejo").nextElementSibling?.textContent).toBe("Avulsa");
  expect(screen.getByRole("link", { name: /ver participação no protocolo iatf de dezembro/i })).toBeTruthy();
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
  expect(within(dialogo.getByRole("region", { name: "Dados do registro" })).getByText(esperado)).toBeTruthy();
  expect(dialogo.queryByText("Ordem registrada da tentativa")).toBeNull();
  expect(dialogo.getByText("Situação do registro")).toBeTruthy();
  expect(Boolean(dialogo.queryByRole("button", { name: "Conferir anulação" }))).toBe(["Restrição", "Situação inicial"].includes(dados.grupo));
  fireEvent.click(dialogo.getByRole("button", { name: "Fechar" }));
  expect(fechar).toHaveBeenCalledOnce();
});

it("oferece custos na tentativa sem abrir uma aba sem registro vinculado", () => {
  setSessao("teste", { id: 1, nome: "Pessoa de teste", email: "", papel: "", abas: [], areas: ["financeiro"], flags: ["verValores"], status: "ATIVO", dono: false });
  render(<DetalheFato naFicha fato={{
    id: "t", animalId: "a", propriedadeId: 7, data: "2026-12-01", grupo: "Tentativa", tipo: "IA", responsavel: "Pessoa do manejo",
  }} onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()}/>);
  expect(screen.getByRole("button", { name: "Consultar composição dos custos" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Eventos relacionados" })).toBeNull();
  expect(screen.getByText("Pessoa do manejo")).toBeTruthy();
  expect(screen.getByText("01/12/2026")).toBeTruthy();
});

it("apresenta a transferência com genitores e idade documentada em zero dias sem mostrar custos protegidos", () => {
  setSessao("teste", { id: 1, nome: "Pessoa de teste", email: "", papel: "", abas: [], areas: ["financeiro"], flags: [], status: "ATIVO", dono: false });
  render(<DetalheFato naFicha fato={{
    id: "t", animalId: "a", propriedadeId: 7, data: "2026-12-01", grupo: "Tentativa", tipo: "TE",
    origemManejo: "AVULSA", numeroTentativa: 2, ordem: 2, idadeEmbriaoDias: 0, valorProdutoAtribuido: "12.34",
    geneticaSnapshot: {
      pai: { id: "p", nome: "Apolo", externo: true },
      mae: { id: "d", nome: "Terra", externo: false },
      receptora: { id: "a", brinco: "R-12", nome: "Lua" },
    },
  }} onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()}/>);
  const principal = within(screen.getByRole("region", { name: "Tentativa" }));
  expect(principal.getByText("2ª tentativa")).toBeTruthy();
  expect(principal.getByText("Apolo")).toBeTruthy();
  expect(principal.getByText("Terra")).toBeTruthy();
  expect(principal.getByText("R-12 · Lua")).toBeTruthy();
  expect(screen.getByText("0 dias")).toBeTruthy();
  expect(screen.queryByText("Ordem registrada da tentativa")).toBeNull();
  expect(screen.queryByText("12,34", { exact: false })).toBeNull();
  expect(screen.queryByRole("button", { name: /Consultar composição dos custos/ })).toBeNull();
});

it("mostra retorno e conduta da avaliação com o protocolo da tentativa relacionada", () => {
  render(<DetalheFato naFicha fato={{
    id: "a", animalId: "a", propriedadeId: 7, data: "2026-12-01", grupo: "Avaliação", resultado: "NEGATIVO",
    conduta: "IATF", retornoEm: "2026-12-11", observacao: "Agendar com a equipe", anotacaoOriginal: "DG negativo",
  }} tentativaVinculada={{
    id: "t", animalId: "a", grupo: "Tentativa", tipo: "IA", data: "2026-11-01", propriedadeId: 7,
    vinculoProtocolo: { tarefaId: "ia", participacaoId: "individual", propriedadeId: 7, protocolo: { id: "protocolo", nome: "IATF de novembro" }, programacao: null },
  }} onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()}/>);
  const link = screen.getByRole("link", { name: /ver participação no protocolo/i });
  expect(within(link).getByText("IATF de novembro")).toBeTruthy();
  expect(within(link).queryByText(/Diagnóstico previsto/)).toBeNull();
  expect(screen.getByText("11/12/2026")).toBeTruthy();
  expect(screen.getByText("Indicar protocolo IATF")).toBeTruthy();
  expect(screen.getByText("Agendar com a equipe")).toBeTruthy();
  expect(screen.getByText("DG negativo")).toBeTruthy();
});

it.each([true, false])("condiciona o atalho de diagnóstico à permissão de lançar (%s)", podeLancar => {
  const onRegistrarDiagnostico = vi.fn();
  render(<DetalheFato naFicha fato={{ id: "t", animalId: "a", grupo: "Tentativa", tipo: "IA", data: "2026-12-01" }}
    onFechar={vi.fn()} podeLancar={podeLancar} onMudou={vi.fn()} onRegistrarDiagnostico={onRegistrarDiagnostico}/>);
  const acao = screen.queryByRole("button", { name: "Registrar diagnóstico" });
  expect(Boolean(acao)).toBe(podeLancar);
  if (acao) fireEvent.click(acao);
  expect(onRegistrarDiagnostico).toHaveBeenCalledTimes(podeLancar ? 1 : 0);
});

it("usa o dia de São Paulo para o instante do lançamento e preserva a data civil do fato", () => {
  render(<DetalheFato fato={{
    id: "t", animalId: "a", data: "2026-12-14", grupo: "Tentativa", tipo: "IA",
    criadoEm: "2026-12-16T00:15:00.000Z",
  }} naFicha onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()} />);
  expect(screen.getByText("15/12/2026")).toBeTruthy();
  expect(screen.queryByText("16/12/2026")).toBeNull();
});

it("mostra a previsão uma única vez quando a observação repete a anotação importada", () => {
  render(<DetalheFato fato={{
    id: "e", animalId: "a", data: "2026-11-05", grupo: "Avaliação", resultado: "POSITIVO",
    observacao: "Previsão de parto informada pelo IDEAGRI: 2027-03-16",
    anotacaoOriginal: JSON.stringify({ CDREPRODUCAO: 1, DTPARTOPROVAVEL: "2027-03-16" }),
  }} onFechar={vi.fn()} podeLancar={false} onMudou={vi.fn()} />);
  expect(screen.getByText("Previsão de parto em 16/03/2027")).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/CDREPRODUCAO|2027-03-16/);
});
