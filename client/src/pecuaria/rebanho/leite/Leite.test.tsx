import { selecionarCampoLeite } from "./select-campo-teste";
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Leite } from "./Leite";
import { reqV4 } from "../reproducao/api";
import { RebanhoApiError } from "../api";
import { prepararMedicao, prepararSecagem } from "./lancamentoColetivo";
vi.mock("../reproducao/api", () => ({ reqV4: vi.fn() }));
import { obterCandidatos, obterFolha, salvarFolha } from "./api";
import type { FolhaLeite, SalvarFolhaInput } from "./types";
import { setPropriedadeAtiva } from "../../../propriedadeScope";
vi.mock("./api", () => ({
  obterAvisosAplicacoes: vi.fn(async () => []),
  obterFolha: vi.fn(),
  salvarFolha: vi.fn(),
  salvarConfiguracao: vi.fn(),
  obterCandidatos: vi.fn(),
}));
vi.mock("../../../components/Toast", () => ({
  useToast: () => ({ success: vi.fn() }),
}));
const resumo = {
  litros: null,
  esperadas: 1,
  medidas: 0,
  naoOrdenhadas: 0,
  pendentes: 1,
  resolvidas: 0,
  completa: false,
};
function folha(versao = 0): FolhaLeite {
  return {
    id: null,
    propriedadeId: 1,
    dataOperacional: "2026-10-19",
    versao,
    congelada: false,
    configuracao: {
      id: null,
      propriedadeId: 1,
      vigenteDesde: "1900-01-01",
      inicial: true,
      ordenhas: [{ posicaoId: "p", nome: "Manhã", ordem: 1, horario: null }],
    },
    sessoes: [
      {
        id: null,
        versao: 0,
        posicaoId: "p",
        nome: "Manhã",
        ordem: 1,
        horario: null,
        totais: resumo,
      },
    ],
    animais: [
      {
        animalId: "a",
        brinco: "123",
        nome: "Aurora",
        participanteId: null,
        finalidade: { estado: "COMPROVADA", finalidadeId: "f", aptidao: "LEITE", dataOperacional: "2026-10-19", regra: "FINALIDADE_LEITE_V1" },
    lactacaoId: null,
        localizacaoId: "loc",
        excluidoEm: null,
        motivoExclusao: null,
        pendencias: [],
        medicoes: [
          {
            id: null,
            posicaoId: "p",
            estado: "PENDENTE",
            litros: null,
            motivo: null,
            versao: 0,
          },
        ],
        totais: resumo,
      },
    ],
    animaisExcluidos: [],
    impedimentos: [],
    totais: resumo,
  };
}
afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  history.replaceState(null, "", "/pecuaria/leite?dataOperacional=2026-10-19");
  setPropriedadeAtiva(1);
  vi.mocked(obterFolha).mockResolvedValue(folha());
});
describe("Folha de ordenha", () => {
  it("exige justificativa e envia a identidade do animal na exclusão", async () => {
    vi.mocked(obterFolha).mockResolvedValue({ ...folha(1), congelada: true });
    vi.mocked(salvarFolha).mockResolvedValue(folha(2));
    render(<Leite podeLancar />);
    await screen.findByLabelText("Litros de Aurora, brinco 123");
    fireEvent.click(screen.getByRole("button", { name: "Excluir do dia" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
    await screen.findByRole("alert");
    expect(salvarFolha).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Motivo da alteração/), {
      target: { value: "Animal fora da ordenha" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
    await waitFor(() => expect(salvarFolha).toHaveBeenCalled());
    expect(vi.mocked(salvarFolha).mock.calls[0][0]).toMatchObject({
      animaisExcluir: ["a"],
      motivoCorrecao: "Animal fora da ordenha",
    });
  });
  it("inclui fêmea sem lactação a partir dos candidatos da data", async () => {
    vi.mocked(obterCandidatos).mockResolvedValue({
      itens: [
        {
          animalId: "b",
          brinco: "456",
          nome: "Jasmim",
          finalidade: { estado: "COMPROVADA", finalidadeId: "f", aptidao: "LEITE", dataOperacional: "2026-10-19", regra: "FINALIDADE_LEITE_V1" },
    lactacaoId: null,
          pendencias: ["LACTACAO_NAO_INFORMADA"],
        },
      ],
      total: 1,
      pagina: 1,
      porPagina: 10,
      impedimentos: [],
    });
    vi.mocked(salvarFolha).mockResolvedValue(folha(1));
    render(<Leite podeLancar />);
    await screen.findByLabelText("Litros de Aurora, brinco 123");
    fireEvent.click(screen.getByRole("button", { name: "Incluir animal" }));
    await screen.findByRole("button", { name: "Incluir" });
    fireEvent.click(screen.getByRole("button", { name: "Incluir" }));
    await screen.findByLabelText("Litros de Jasmim, brinco 456");
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
    await waitFor(() => expect(salvarFolha).toHaveBeenCalled());
    expect(vi.mocked(salvarFolha).mock.calls[0][0].animaisAdicionar).toEqual([
      "b",
    ]);
    expect(obterCandidatos).toHaveBeenCalledWith("2026-10-19", "", 1, 1);
  });
  it("troca de dia preserva o rascunho somente na sua data", async () => {
    render(<Leite podeLancar />);
    fireEvent.change(
      await screen.findByLabelText("Litros de Aurora, brinco 123"),
      {
        target: { value: "8" },
      },
    );
    vi.mocked(obterFolha).mockResolvedValue({
      ...folha(),
      dataOperacional: "2026-10-18",
    });
    fireEvent.change(screen.getByLabelText("Data operacional"), {
      target: { value: "2026-10-18" },
    });
    await waitFor(() =>
      expect(
        (
          screen.getByLabelText(
            "Litros de Aurora, brinco 123",
          ) as HTMLInputElement
        ).value,
      ).toBe(""),
    );
    expect(sessionStorage.getItem("terrano:leite:1:2026-10-19")).toContain(
      '"litros":8',
    );
    expect(sessionStorage.getItem("terrano:leite:1:2026-10-18")).toBeNull();
  });

  it("salva com sucesso e remove o rascunho sem afirmar completude operacional", async () => {
    const retorno = folha(1);
    retorno.animais[0].medicoes[0] = {
      ...retorno.animais[0].medicoes[0],
      estado: "MEDIDO",
      litros: 4,
    };
    vi.mocked(salvarFolha).mockResolvedValue(retorno);
    render(<Leite podeLancar />);
    fireEvent.change(
      await screen.findByLabelText("Litros de Aurora, brinco 123"),
      {
        target: { value: "4" },
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Salvar ordenha",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true),
    );
    expect(sessionStorage.getItem("terrano:leite:1:2026-10-19")).toBeNull();
    expect(screen.queryByText("Concluída")).toBeNull();
  });
  it("reutiliza payload e chave do retry após reabrir a tela com resposta perdida", async () => {
    vi.mocked(salvarFolha).mockRejectedValue(new Error("Resposta perdida"));
    const primeira = render(<Leite podeLancar />);
    fireEvent.change(
      await screen.findByLabelText("Litros de Aurora, brinco 123"),
      {
        target: { value: "3" },
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
    await screen.findByRole("alert");
    const input = vi.mocked(salvarFolha).mock.calls[0][0];
    primeira.unmount();
    const atual = folha(1);
    atual.animais[0].medicoes[0] = {
      ...atual.animais[0].medicoes[0],
      estado: "MEDIDO",
      litros: 3,
    };
    vi.mocked(obterFolha).mockResolvedValue(atual);
    render(<Leite podeLancar />);
    await screen.findByLabelText("Litros de Aurora, brinco 123");
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
    await waitFor(() => expect(salvarFolha).toHaveBeenCalledTimes(2));
    expect(vi.mocked(salvarFolha).mock.calls[1][0]).toEqual(input);
  });

  it("salva zero explicitamente e conserva a chave ao repetir payload após erro", async () => {
    vi.mocked(salvarFolha).mockRejectedValue(new Error("Conexão perdida"));
    render(<Leite podeLancar />);
    const input = await screen.findByLabelText("Litros de Aurora, brinco 123");
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
    await screen.findByRole("alert");
    const primeiro = vi.mocked(salvarFolha).mock.calls[0][0];
    expect(primeiro.medicoes[0]).toMatchObject({ estado: "MEDIDO", litros: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
    await waitFor(() => expect(salvarFolha).toHaveBeenCalledTimes(2));
    expect(vi.mocked(salvarFolha).mock.calls[1][0].chave).toBe(primeiro.chave);
    expect(sessionStorage.getItem("terrano:leite:1:2026-10-19")).toContain(
      '"litros":0',
    );
  });
  it("renova a chave quando o conteúdo muda após falha", async () => {
    vi.mocked(salvarFolha).mockRejectedValue(new Error("Falha"));
    render(<Leite podeLancar />);
    const input = await screen.findByLabelText("Litros de Aurora, brinco 123");
    fireEvent.change(input, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
    await screen.findByRole("alert");
    fireEvent.change(input, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
    await waitFor(() => expect(salvarFolha).toHaveBeenCalledTimes(2));
    expect(vi.mocked(salvarFolha).mock.calls[1][0].chave).not.toBe(
      vi.mocked(salvarFolha).mock.calls[0][0].chave,
    );
  });
  it("salva um animal e conserva os outros rascunhos com a nova versão", async () => {
    const inicial = folha();
    inicial.animais.push({ ...inicial.animais[0], animalId: "b", brinco: "456", nome: "Jasmim", medicoes: inicial.animais[0].medicoes.map(m => ({ ...m })) });
    vi.mocked(obterFolha).mockResolvedValue(inicial);
    const retorno = structuredClone(inicial);
    retorno.versao = 1;
    retorno.animais[0].medicoes[0] = { ...retorno.animais[0].medicoes[0], id: "m-a", estado: "MEDIDO", litros: 4 };
    vi.mocked(salvarFolha).mockResolvedValue(retorno);
    const tela = render(<Leite podeLancar />);
    fireEvent.change(await screen.findByLabelText("Litros de Aurora, brinco 123"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Litros de Jasmim, brinco 456"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal · Aurora" }));
    await screen.findByText("Salvo no servidor");
    expect(vi.mocked(salvarFolha).mock.calls[0][0]).toMatchObject({ versaoEsperada: 0, medicoes: [{ animalId: "a", litros: 4 }] });
    expect(vi.mocked(salvarFolha).mock.calls[0][0].medicoes).toHaveLength(1);
    expect((screen.getByLabelText("Litros de Jasmim, brinco 456") as HTMLInputElement).value).toBe("7");
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem("terrano:leite:1:2026-10-19")!).versao).toBe(1));
    tela.unmount();
    vi.mocked(obterFolha).mockResolvedValue(retorno);
    render(<Leite podeLancar />);
    expect((await screen.findByLabelText("Litros de Aurora, brinco 123") as HTMLInputElement).value).toBe("4");
    expect((screen.getByLabelText("Litros de Jasmim, brinco 456") as HTMLInputElement).value).toBe("7");
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal · Jasmim" }));
    await waitFor(() => expect(salvarFolha).toHaveBeenCalledTimes(2));
    expect(vi.mocked(salvarFolha).mock.calls[1][0]).toMatchObject({ versaoEsperada: 1, medicoes: [{ animalId: "b", litros: 7 }] });
  });
  it("mostra falha por animal e reaproveita a tentativa ao reabrir", async () => {
    vi.mocked(salvarFolha).mockRejectedValue(new Error("Sem rede"));
    const tela = render(<Leite podeLancar />);
    fireEvent.change(await screen.findByLabelText("Litros de Aurora, brinco 123"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal · Aurora" }));
    await screen.findByText("Falha ao salvar · rascunho local");
    const enviado = vi.mocked(salvarFolha).mock.calls[0][0];
    tela.unmount();
    render(<Leite podeLancar />);
    await screen.findByLabelText("Litros de Aurora, brinco 123");
    fireEvent.click(screen.getByRole("button", { name: "Salvar animal · Aurora" }));
    await waitFor(() => expect(salvarFolha).toHaveBeenCalledTimes(2));
    expect(vi.mocked(salvarFolha).mock.calls[1][0]).toEqual(enviado);
  });
  it("preserva chave de A após tentar salvar B entre falhas e reabrir", async () => {
 const inicial=folha();
 inicial.animais.push({...inicial.animais[0],animalId:"b",brinco:"456",nome:"Jasmim",medicoes:inicial.animais[0].medicoes.map(m=>({...m}))});
 vi.mocked(obterFolha).mockResolvedValue(inicial);
 vi.mocked(salvarFolha).mockRejectedValue(new Error("Resposta perdida ou conflito"));
 const tela = render(<Leite podeLancar />);
 fireEvent.change(await screen.findByLabelText("Litros de Aurora, brinco 123"),{target:{value:"4"}});
 fireEvent.change(screen.getByLabelText("Litros de Jasmim, brinco 456"),{target:{value:"7"}});
 fireEvent.click(screen.getByRole("button",{name:"Salvar animal · Aurora"}));
 await screen.findByText("Falha ao salvar · rascunho local");
 const a=vi.mocked(salvarFolha).mock.calls[0][0];
 fireEvent.click(screen.getByRole("button",{name:"Salvar animal · Jasmim"}));
 await waitFor(()=>expect(screen.getAllByText("Falha ao salvar · rascunho local")).toHaveLength(2));
 tela.unmount();
 render(<Leite podeLancar />);
 await screen.findByLabelText("Litros de Aurora, brinco 123");
 fireEvent.click(screen.getByRole("button",{name:"Salvar animal · Aurora"}));
 await waitFor(()=>expect(salvarFolha).toHaveBeenCalledTimes(3));
 expect(vi.mocked(salvarFolha).mock.calls[2][0]).toEqual(a);
});

  it("perfil de consulta não recebe ações de escrita", async () => {
    render(<Leite podeLancar={false} />);
    await screen.findByLabelText("Litros de Aurora, brinco 123");
    expect(screen.queryByRole("button", { name: "Salvar ordenha" })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Configurar ordenhas" }),
    ).toBeNull();
    expect(
      (
        screen.getByLabelText(
          "Litros de Aurora, brinco 123",
        ) as HTMLInputElement
      ).disabled,
    ).toBe(true);
  });
  it("não substitui a data atual com uma resposta antiga", async () => {
    let resolver: ((f: FolhaLeite) => void) | undefined;
    vi.mocked(obterFolha)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolver = resolve;
          }),
      )
      .mockResolvedValueOnce({
        ...folha(),
        dataOperacional: "2026-10-18",
        animais: [],
      });
    render(<Leite podeLancar />);
    fireEvent.change(screen.getByLabelText("Data operacional"), {
      target: { value: "2026-10-18" },
    });
    await screen.findByText(/Nenhum animal na população/);
    resolver?.(folha());
    await waitFor(() =>
      expect(
        screen.queryByLabelText("Litros de Aurora, brinco 123"),
      ).toBeNull(),
    );
    expect(location.search).toContain("2026-10-18");
  });
  it("preserva a versão original do rascunho em conflito", async () => {
    sessionStorage.setItem(
      "terrano:leite:1:2026-10-19",
      JSON.stringify({
        versao: 1,
        celulas: [
          {
            animalId: "a",
            posicaoId: "p",
            estado: "MEDIDO",
            litros: 3,
            motivo: null,
          },
        ],
        excluir: [],
        motivo: "",
      }),
    );
    vi.mocked(obterFolha).mockResolvedValue(folha(2));
    vi.mocked(salvarFolha).mockRejectedValue(new Error("Conflito"));
    render(<Leite podeLancar />);
    await screen.findByLabelText("Litros de Aurora, brinco 123");
    fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
    await waitFor(() => expect(salvarFolha).toHaveBeenCalled());
    expect(vi.mocked(salvarFolha).mock.calls[0][0].versaoEsperada).toBe(1);
  });
  it("bloqueia números inválidos em vez de salvar o valor válido anterior", async () => {
    render(<Leite podeLancar />);
    const input = await screen.findByLabelText("Litros de Aurora, brinco 123");
    fireEvent.change(input, { target: { value: "2" } });
    fireEvent.change(input, { target: { value: "-2" } });
    expect(
      (
        screen.getByRole("button", {
          name: "Salvar ordenha",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(salvarFolha).not.toHaveBeenCalled();
  });
});
it("explica finalidade impeditiva sem interromper a folha dos elegíveis", async () => {
  vi.mocked(obterFolha).mockResolvedValue({ ...folha(), impedimentos: [
    { animalId: "reprodutora", brinco: "456", nome: "Lua", codigo: "FINALIDADE_REPRODUCAO", motivo: "Animal com finalidade Reprodução na data não participa da produção de leite" },
    { animalId: "conflito", brinco: "789", nome: null, codigo: "FINALIDADE_CONFLITANTE", motivo: "Há finalidades sobrepostas na data; concilie o cadastro antes de medir" },
  ] });
  render(<Leite podeLancar />);
  await screen.findByLabelText("Litros de Aurora, brinco 123");
  fireEvent.click(screen.getByRole("button", {name:"Ver animais"}));
  expect(screen.getByRole("dialog", {name:"Animais fora da ordenha"})).toBeTruthy();
  expect(screen.getByText("Lua")).toBeTruthy();
  expect(screen.getByText("Brinco 456")).toBeTruthy();
  expect(screen.getByText(/Há finalidades sobrepostas na data/)).toBeTruthy();
  expect(screen.queryByLabelText("Litros de Lua, brinco 456")).toBeNull();
});
it("identifica finalidade pendente preservando litros e modo consulta", async () => {
  const f = folha();
  f.animais[0].finalidade = { ...f.animais[0].finalidade, estado: "PENDENTE_CONCILIACAO", aptidao: null, regra: null };
  f.animais[0].pendencias = ["FINALIDADE_NAO_COMPROVADA"];
  f.animais[0].medicoes[0] = { ...f.animais[0].medicoes[0], estado: "MEDIDO", litros: 12 };
  vi.mocked(obterFolha).mockResolvedValue(f);
  render(<Leite podeLancar={false} />);
  await screen.findByText("Finalidade histórica a conciliar; litros registrados preservados");
  expect(screen.getAllByText("12 L").length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: "Salvar ordenha" })).toBeNull();
});
it("situação no seletor compartilhado conserva motivo e rascunho após falha do salvamento individual", async () => {
  vi.mocked(salvarFolha).mockRejectedValue(new Error("Falha na gravação individual"));
  render(<Leite podeLancar />);
  await screen.findByLabelText("Litros de Aurora, brinco 123");
  await selecionarCampoLeite("Situação de Aurora, brinco 123", "NAO_ORDENHADO");
  expect((screen.getByLabelText("Litros de Aurora, brinco 123") as HTMLInputElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Motivo de Aurora, brinco 123"), { target: { value: "Animal em descanso" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar animal · Aurora" }));
  await screen.findByText(/Falha na gravação individual/);
  expect(vi.mocked(salvarFolha).mock.calls[0][0].medicoes).toEqual([expect.objectContaining({ animalId: "a", estado: "NAO_ORDENHADO", litros: null, motivo: "Animal em descanso" })]);
  expect((screen.getByLabelText("Motivo de Aurora, brinco 123") as HTMLInputElement).value).toBe("Animal em descanso");
  expect(sessionStorage.getItem("terrano:leite:1:2026-10-19")).toContain("Animal em descanso");
});
it("seletor de situação mantém zero medido distinto de pendente", async () => {
  render(<Leite podeLancar />);
  await screen.findByLabelText("Litros de Aurora, brinco 123");
  await selecionarCampoLeite("Situação de Aurora, brinco 123", "MEDIDO");
  expect((screen.getByLabelText("Litros de Aurora, brinco 123") as HTMLInputElement).value).toBe("0");
  expect(screen.getByRole("combobox", { name: "Situação de Aurora, brinco 123" }).textContent).toContain("0 litro medido");
  await selecionarCampoLeite("Situação de Aurora, brinco 123", "PENDENTE");
  expect((screen.getByLabelText("Litros de Aurora, brinco 123") as HTMLInputElement).value).toBe("");
  expect(screen.getByRole("combobox", { name: "Situação de Aurora, brinco 123" }).textContent).toContain("Pendente");
});

for (const entrada of ["31/02/2026", "12/1", ""]) it(`não grava animal nem ordenha com data operacional digitada inválida (${entrada || "vazia"})`, async () => {
  vi.mocked(salvarFolha).mockResolvedValue(folha(1));
  render(<Leite podeLancar />);
  const litros = await screen.findByLabelText("Litros de Aurora, brinco 123") as HTMLInputElement;
  fireEvent.change(litros, { target: { value: "8" } });
  const campo = screen.getByLabelText("Data operacional") as HTMLInputElement;
  fireEvent.change(campo, { target: { value: entrada } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar animal · Aurora" }));
  expect(salvarFolha).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
  expect(salvarFolha).not.toHaveBeenCalled();
  expect(campo.value).toBe(entrada);
  expect(litros.value).toBe("8");
  fireEvent.change(campo, { target: { value: "19/10/2026" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar ordenha" }));
  await waitFor(() => expect(salvarFolha).toHaveBeenCalledTimes(1));
  expect(salvarFolha).toHaveBeenCalledWith(expect.objectContaining({ dataOperacional: "2026-10-19", medicoes: [expect.objectContaining({ animalId: "a", litros: 8 })] }));
});

it("o atalho da matriz usa o identificador mesmo quando a busca textual inclui outro brinco", async () => {
  const f = folha();
  f.animais.push({ ...f.animais[0], animalId: "b", nome: "Lua", brinco: "1234" });
  vi.mocked(obterFolha).mockResolvedValue(f);
  history.replaceState(null, "", "/pecuaria/leite?dataOperacional=2026-10-19&leiteAnimalId=a&leiteSitioId=1&leiteBusca=123");
  render(<Leite podeLancar />);
  await screen.findByLabelText("Litros de Aurora, brinco 123");
  expect(screen.queryByLabelText("Litros de Lua, brinco 1234")).toBeNull();
  fireEvent.change(screen.getByLabelText("Buscar animal"), { target: { value: "Lua" } });
  expect(screen.getByLabelText("Litros de Lua, brinco 1234")).toBeTruthy();
  expect(new URLSearchParams(location.search).has("leiteAnimalId")).toBe(false);
  expect(new URLSearchParams(location.search).has("leiteSitioId")).toBe(false);
});
it("um atalho de outro sítio não seleciona um brinco parecido na folha atual", async () => {
  history.replaceState(null, "", "/pecuaria/leite?dataOperacional=2026-10-19&leiteAnimalId=a&leiteSitioId=2&leiteBusca=123");
  render(<Leite podeLancar />);
  await screen.findByText(/O animal da ficha não está na ordenha/);
  expect(screen.queryByLabelText("Litros de Aurora, brinco 123")).toBeNull();
  expect(obterFolha).toHaveBeenCalledWith("2026-10-19", 1);
});

describe("Planilhas coletivas de produção", () => {
  function grupo() {
    const f = folha(3);
    f.animais[0].lactacaoId = "la";
    f.animais.push({ ...f.animais[0], animalId: "b", brinco: "456", nome: "Jasmim", lactacaoId: "lb" });
    f.animais.push({ ...f.animais[0], animalId: "c", brinco: "789", nome: "Lua", lactacaoId: null });
    vi.mocked(obterFolha).mockResolvedValue(f);
    return f;
  }
  function reciboFolha(f: FolhaLeite) {
    return async (pedido: SalvarFolhaInput) => ({
      ...f, versao: pedido.versaoEsperada + 1,
      animais: f.animais.map(a => ({ ...a, medicoes: a.medicoes.map(m => ({
        ...m, ...pedido.medicoes.find(item => item.animalId === a.animalId && item.posicaoId === m.posicaoId), id: "m-" + a.animalId,
      })) })),
    });
  }
  const reciboSecagem = (animalId: string, motivo = "Secagem planejada", horario: string | null = null, pesoKg?: number) => ({
    id: "l" + animalId, animalId, encerramentoPropriedadeId: 1, encerradaEm: "2026-10-19T00:00:00.000Z",
    motivoEncerramento: motivo, encerramentoHorario: horario,
    vinculosPesagemSecagem: pesoKg === undefined ? [] : [{
      id: "v-" + animalId, lactacaoId: "l" + animalId, propriedadeId: 1, revogadoEm: null,
      pesagem: { id: "p-" + animalId, animalId, propriedadeId: 1, data: "2026-10-19", pesoKg,
        origem: "MANUAL", precisao: "NAO_INFORMADO", tipo: "SECAGEM" },
    }],
  });
  const botao = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
  const campo = (animal: string, nome: string) => within(screen.getByRole("rowgroup", { name: animal })).getByLabelText(nome);
  const alterar = (animal: string, nome: string, value: string) => fireEvent.change(campo(animal, nome), { target: { value } });
  const detalhe = (animal: string) => screen.getByLabelText(animal, { selector: "summary" }).closest("details")!;
  function revisar(acao: "medições" | "secagens", quantidade: string) {
    const envios = () => [vi.mocked(salvarFolha).mock.calls.length, vi.mocked(reqV4).mock.calls.length];
    const antes = envios();
    expect(screen.queryByRole("button", { name: /^Salvar / })).toBeNull();
    fireEvent.click(botao("Revisar " + acao));
    expect(screen.getByRole("heading", { name: "Revisar " + acao })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(envios()).toEqual(antes);
    return botao("Salvar " + quantidade);
  }
  async function abrir(acao: string) {
    render(<Leite podeLancar />);
    fireEvent.click(await screen.findByLabelText("Marcar animais da página"));
    fireEvent.click(botao(acao));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: acao })).toBeTruthy();
  }

  it("só oferece ações após seleção e preserva o grupo e a busca ao voltar", async () => {
    grupo();
    render(<Leite podeLancar />);
    const primeira = await screen.findByLabelText("Marcar 123");
    expect(screen.queryByText("Registrar medições")).toBeNull();
    fireEvent.click(primeira);
    fireEvent.change(screen.getByLabelText("Buscar animal"), { target: { value: "Lua" } });
    fireEvent.click(screen.getByLabelText("Marcar 789"));
    expect(screen.getByText("2 marcadas · 1 fora do filtro")).toBeTruthy();
    fireEvent.click(botao("Registrar secagem"));
    expect(screen.getByText("Sem lactação na folha")).toBeTruthy();
    expect(screen.queryByText("Jasmim")).toBeNull();
    fireEvent.click(botao("Voltar aos animais"));
    expect((screen.getByLabelText("Buscar animal") as HTMLInputElement).value).toBe("Lua");
    expect(screen.getByLabelText("Marcar 789").getAttribute("aria-checked")).toBe("true");
    fireEvent.click(botao("Desmarcar"));
    expect(screen.queryByText("Registrar secagem")).toBeNull();
  });

  it("distingue zero, linha em branco e não ordenhado na gravação da folha", async () => {
    const f = grupo();
    vi.mocked(salvarFolha).mockImplementationOnce(reciboFolha(f));
    await abrir("Registrar medições");
    alterar("123", "Litros (L)", "0");
    alterar("456", "Situação", "NAO_ORDENHADO");
    expect(botao("Revisar medições").disabled).toBe(true);
    alterar("456", "Motivo", "Descanso");
    const salvar = revisar("medições", "2 medições");
    const aurora = detalhe("123 · Aurora");
    expect(aurora.open).toBe(false);
    fireEvent.click(within(aurora).getByLabelText("123 · Aurora"));
    expect(aurora.open).toBe(true);
    expect(aurora.textContent).toContain("0 L");
    expect(detalhe("456 · Jasmim").open).toBe(false);
    expect(detalhe("456 · Jasmim").textContent).toContain("Descanso");
    expect(screen.queryByLabelText("789 · Lua")).toBeNull();
    expect(screen.getByText("1 linha sem alteração.")).toBeTruthy();
    fireEvent.click(salvar);
    await waitFor(() => expect(salvarFolha).toHaveBeenCalledTimes(1));
    expect(vi.mocked(salvarFolha).mock.calls[0][0]).toMatchObject({
      propriedadeId: 1, versaoEsperada: 3, dataOperacional: f.dataOperacional,
      animaisAdicionar: [], animaisExcluir: [], motivoCorrecao: null,
      medicoes: [
        { animalId: "a", posicaoId: "p", litros: 0, estado: "MEDIDO" },
        { animalId: "b", posicaoId: "p", litros: null, estado: "NAO_ORDENHADO", motivo: "Descanso" },
      ],
    });
    expect((await screen.findByLabelText("Marcar 789")).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByLabelText("Marcar 123").getAttribute("aria-checked")).toBe("false");
  });

  it("mostra o motivo comum também na medição nova que acompanha uma correção", async () => {
    const f = grupo();
    f.animais[0].medicoes[0] = { ...f.animais[0].medicoes[0], estado: "MEDIDO", litros: 8 };
    await abrir("Registrar medições");
    alterar("123", "Litros (L)", "9");
    alterar("456", "Litros (L)", "5");
    fireEvent.change(screen.getByLabelText(/Motivo da correção/), { target: { value: "Conferência da folha" } });
    revisar("medições", "2 medições");
    expect(detalhe("123 · Aurora").textContent).toContain("Conferência da folha");
    expect(detalhe("456 · Jasmim").textContent).toContain("Conferência da folha");
  });

  it("preserva a chave na resposta perdida e pede o motivo de correção", async () => {
    const f = grupo();
    f.animais[0].medicoes[0] = { ...f.animais[0].medicoes[0], estado: "MEDIDO", litros: 8 };
    vi.mocked(salvarFolha).mockRejectedValueOnce(new Error("Sem rede")).mockImplementationOnce(reciboFolha(f));
    await abrir("Registrar medições");
    alterar("123", "Litros (L)", "9,1");
    fireEvent.click(botao("Revisar medições"));
    expect(salvarFolha).not.toHaveBeenCalled();
    expect(screen.getByText(/Informe um motivo da correção/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Motivo da correção/), { target: { value: "Revisão do caderno" } });
    const salvar = revisar("medições", "1 medição");
    const aurora = detalhe("123 · Aurora");
    expect(aurora.open).toBe(true);
    expect(aurora.textContent).toContain("8 L");
    expect(aurora.textContent).toContain("9,1 L");
    expect(aurora.textContent).toContain("Revisão do caderno");
    fireEvent.click(salvar);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(salvarFolha).toHaveBeenCalledTimes(2));
    const [primeira, segunda] = vi.mocked(salvarFolha).mock.calls;
    expect(segunda).toEqual(primeira);
    expect(primeira[0]).toMatchObject({ motivoCorrecao: "Revisão do caderno", medicoes: [{ litros: 9.1 }] });
  });

  it("sinaliza a conciliação na revisão e ignora a medição idêntica à anterior", async () => {
    const f = grupo();
    f.animais[0].medicoes = [{ ...f.animais[0].medicoes[0], estado: "MEDIDO", litros: 8 }];
    f.animais[1].finalidade = { ...f.animais[1].finalidade, estado: "PENDENTE_CONCILIACAO", finalidadeId: null, aptidao: null, regra: null };
    f.animais[1].pendencias = ["FINALIDADE_NAO_COMPROVADA"];
    await abrir("Registrar medições");
    alterar("123", "Litros (L)", "8,00");
    expect(botao("Revisar medições").disabled).toBe(true);
    alterar("456", "Litros (L)", "7");
    fireEvent.change(screen.getByLabelText(/Motivo da correção/), { target: { value: "Conferência da folha" } });
    revisar("medições", "1 medição");
    expect(screen.queryByLabelText("123 · Aurora")).toBeNull();
    const jasmim = detalhe("456 · Jasmim");
    expect(jasmim.textContent).toContain("Conciliação");
    expect(jasmim.textContent).toContain("Finalidade histórica a conciliar");
    expect(jasmim.textContent).toContain("Conferência da folha");
    expect(salvarFolha).not.toHaveBeenCalled();
  });

  it("permite corrigir só a secagem recusada sem repetir a bem-sucedida", async () => {
    grupo();
    vi.mocked(reqV4).mockResolvedValueOnce(reciboSecagem("a", "Secagem de rotina", null, 421.5))
      .mockRejectedValueOnce(new RebanhoApiError("Confira o horário", 409)).mockResolvedValueOnce(reciboSecagem("b", "Secagem de rotina", "15:00"));
    await abrir("Registrar secagem");
    alterar("123", "Motivo da secagem", "Secagem de rotina");
    alterar("123", "Peso (kg)", "421,5");
    alterar("456", "Motivo da secagem", "Secagem de rotina");
    const salvar = revisar("secagens", "2 secagens");
    expect(detalhe("123 · Aurora").textContent).toContain("421,5 kg · 19/10/2026");
    expect(detalhe("456 · Jasmim").textContent).toContain("Sem nova pesagem");
    expect(screen.queryByLabelText("789 · Lua")).toBeNull();
    fireEvent.click(salvar);
    await screen.findByText(/1 de 2 secagens salvas/);
    expect(vi.mocked(reqV4).mock.calls[0]).toEqual([
      "/reproducao/lactacoes/la/encerramento",
      expect.objectContaining({ propriedadeId: 1, data: "2026-10-19", motivo: "Secagem de rotina",
        pesoSecagem: expect.objectContaining({ acao: "REGISTRAR", pesoKg: 421.5, data: "2026-10-19" }) }),
      "POST", 1,
    ]);
    alterar("456", "Horário", "15:00");
    const corrigir = revisar("secagens", "1 secagem");
    expect(detalhe("456 · Jasmim").textContent).toContain("15:00");
    expect(screen.queryByLabelText("123 · Aurora")).toBeNull();
    fireEvent.click(corrigir);
    await waitFor(() => expect(reqV4).toHaveBeenCalledTimes(3));
    expect(vi.mocked(reqV4).mock.calls[2][0]).toBe("/reproducao/lactacoes/lb/encerramento");
    expect(vi.mocked(reqV4).mock.calls[2][1]).toMatchObject({ horario: "15:00", pesoSecagem: { acao: "NAO_INFORMAR" } });
    expect(salvarFolha).not.toHaveBeenCalled();
  });

  it("bloqueia grupo sobre uma edição da folha e data inválida", async () => {
    grupo();
    render(<Leite podeLancar />);
    fireEvent.click(await screen.findByLabelText("Marcar 123"));
    fireEvent.change(screen.getByLabelText("Data operacional"), { target: { value: "31/02/2026" } });
    fireEvent.click(botao("Registrar medições"));
    expect(screen.queryByRole("heading", { name: "Registrar medições" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Litros de Aurora, brinco 123"), { target: { value: "12" } });
    expect(botao("Registrar medições").disabled).toBe(true);
    expect(botao("Registrar secagem").disabled).toBe(true);
  });

  it("volta da revisão sem perder as células e salva apenas os valores revisados por último", async () => {
    const f = grupo();
    vi.mocked(salvarFolha).mockImplementationOnce(reciboFolha(f));
    await abrir("Registrar medições");
    alterar("123", "Litros (L)", "8,5");
    alterar("456", "Litros (L)", "4");
    revisar("medições", "2 medições");
    fireEvent.click(botao("Voltar à planilha"));
    expect((campo("123", "Litros (L)") as HTMLInputElement).value).toBe("8,5");
    expect((campo("456", "Litros (L)") as HTMLInputElement).value).toBe("4");
    fireEvent.click(botao("Limpar 456"));
    expect((campo("456", "Litros (L)") as HTMLInputElement).value).toBe("");
    alterar("123", "Litros (L)", "9,5");
    const salvar = revisar("medições", "1 medição");
    expect(detalhe("123 · Aurora").textContent).toContain("9,5 L");
    expect(screen.queryByLabelText("456 · Jasmim")).toBeNull();
    fireEvent.click(salvar);
    await screen.findByLabelText("Marcar 123");
    expect(vi.mocked(salvarFolha).mock.calls[0][0].medicoes).toEqual([expect.objectContaining({ animalId: "a", litros: 9.5 })]);
  });

  it("retira da seleção inclusive a matriz sem lactação e confirma se a linha estiver iniciada", async () => {
    grupo();
    await abrir("Registrar secagem");
    fireEvent.click(botao("Retirar 789 da seleção"));
    expect(screen.queryByRole("rowgroup", { name: "789" })).toBeNull();
    alterar("456", "Motivo da secagem", "Secagem de rotina");
    fireEvent.click(botao("Retirar 456 da seleção"));
    fireEvent.click(await screen.findByRole("button", { name: "Retirar animal" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("rowgroup", { name: "456" })).toBeNull();
    expect(botao("Revisar secagens").disabled).toBe(true);
    fireEvent.click(botao("Voltar aos animais"));
    expect((await screen.findByLabelText("Marcar 123")).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByLabelText("Marcar 456").getAttribute("aria-checked")).toBe("false");
    expect(screen.getByLabelText("Marcar 789").getAttribute("aria-checked")).toBe("false");
    expect(reqV4).not.toHaveBeenCalled();
  });

  it("mantém os dados e a chave quando a resposta não comprova todas as medições", async () => {
    const f = grupo();
    vi.mocked(salvarFolha).mockResolvedValueOnce({ ...f, versao: 4, animais: [] }).mockImplementationOnce(reciboFolha(f));
    await abrir("Registrar medições");
    alterar("123", "Litros (L)", "11");
    fireEvent.click(revisar("medições", "1 medição"));
    await screen.findByText(/não confirmou todas as medições/);
    expect((campo("123", "Litros (L)") as HTMLInputElement).value).toBe("11");
    fireEvent.click(botao("Tentar novamente"));
    await screen.findByLabelText("Marcar 123");
    expect(vi.mocked(salvarFolha).mock.calls[1]).toEqual(vi.mocked(salvarFolha).mock.calls[0]);
  });

  it("não envia a próxima matriz antes de confirmar a secagem incerta", async () => {
    grupo();
    vi.mocked(reqV4).mockResolvedValueOnce({ id: "la" }).mockResolvedValueOnce(reciboSecagem("a")).mockResolvedValueOnce(reciboSecagem("b"));
    await abrir("Registrar secagem");
    alterar("123", "Motivo da secagem", "Secagem planejada");
    alterar("456", "Motivo da secagem", "Secagem planejada");
    fireEvent.click(revisar("secagens", "2 secagens"));
    await screen.findByText(/Envio sem confirmação/);
    expect(reqV4).toHaveBeenCalledTimes(1);
    fireEvent.click(botao("Tentar novamente"));
    await screen.findByLabelText("Marcar 123");
    const [primeiro, repetido, segundo] = vi.mocked(reqV4).mock.calls;
    expect(repetido).toEqual(primeiro);
    expect(segundo[0]).toBe("/reproducao/lactacoes/lb/encerramento");
  });

  it("repete só o envio incerto e mantém a recusa anterior para revisar novamente", async () => {
    grupo();
    vi.mocked(reqV4).mockRejectedValueOnce(new RebanhoApiError("Confira o horário", 409))
      .mockRejectedValueOnce(new Error("Sem rede")).mockResolvedValueOnce(reciboSecagem("b")).mockResolvedValueOnce(reciboSecagem("a", "Secagem planejada", "17:00"));
    await abrir("Registrar secagem");
    alterar("123", "Motivo da secagem", "Secagem planejada");
    alterar("456", "Motivo da secagem", "Secagem planejada");
    fireEvent.click(revisar("secagens", "2 secagens"));
    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    await screen.findByText(/1 de 2 secagens salvas/);
    expect(reqV4).toHaveBeenCalledTimes(3);
    expect(vi.mocked(reqV4).mock.calls[2]).toEqual(vi.mocked(reqV4).mock.calls[1]);
    expect(screen.queryByRole("button", { name: "Retirar 456 da seleção" })).toBeNull();
    alterar("123", "Horário", "17:00");
    fireEvent.click(revisar("secagens", "1 secagem"));
    await screen.findByLabelText("Marcar 123");
    expect(vi.mocked(reqV4).mock.calls[3][0]).toBe("/reproducao/lactacoes/la/encerramento");
  });

  it("cola litros em bloco e desfaz inclusive a situação derivada", async () => {
    grupo();
    await abrir("Registrar medições");
    const colar = (texto: string) => fireEvent.paste(campo("123", "Litros (L)"), { clipboardData: { getData: () => texto } });
    colar("4,5\n-1");
    expect((campo("123", "Litros (L)") as HTMLInputElement).value).toBe("");
    colar("4,5\n3");
    expect((campo("456", "Situação") as HTMLSelectElement).value).toBe("MEDIDO");
    expect(botao("Revisar medições").disabled).toBe(false);
    fireEvent.click(botao("Desfazer"));
    expect((campo("123", "Litros (L)") as HTMLInputElement).value).toBe("");
    expect((campo("456", "Situação") as HTMLSelectElement).value).toBe("");
    expect(botao("Revisar medições").disabled).toBe(true);
  });

  it("protege a edição ao voltar e descarta só após confirmar", async () => {
    grupo();
    await abrir("Registrar secagem");
    alterar("123", "Motivo da secagem", "Secagem planejada");
    fireEvent.click(botao("Voltar aos animais"));
    fireEvent.click(await screen.findByRole("button", { name: "Continuar editando" }));
    expect((campo("123", "Motivo da secagem") as HTMLInputElement).value).toBe("Secagem planejada");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(botao("Voltar aos animais"));
    fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
    expect((await screen.findByLabelText("Marcar 123")).getAttribute("aria-checked")).toBe("true");
    expect(reqV4).not.toHaveBeenCalled();
  });

  it("reconsulta a folha ao descartar uma medição com envio incerto", async () => {
    const f = grupo();
    const atualizada = await reciboFolha(f)({ propriedadeId: 1, dataOperacional: f.dataOperacional,
      chave: "chave", versaoEsperada: 3, animaisAdicionar: [], animaisExcluir: [],
      medicoes: [{ animalId: "a", posicaoId: "p", litros: 11, estado: "MEDIDO", motivo: null }] });
    vi.mocked(salvarFolha).mockRejectedValueOnce(new Error("Sem rede"));
    await abrir("Registrar medições");
    alterar("123", "Litros (L)", "11");
    fireEvent.click(revisar("medições", "1 medição"));
    await screen.findByText(/Envio sem confirmação/);
    vi.mocked(obterFolha).mockResolvedValue(atualizada);
    fireEvent.click(botao("Voltar aos animais"));
    fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
    await screen.findByLabelText("Marcar 123");
    expect(obterFolha).toHaveBeenCalledTimes(2);
    expect((screen.getByLabelText("Litros de Aurora, brinco 123") as HTMLInputElement).value).toBe("11");
    expect(salvarFolha).toHaveBeenCalledTimes(1);
  });

  it("preserva a medição confirmada sem resposta quando outra tela envia a versão antiga e recarrega", async ({ onTestFinished }) => {
    onTestFinished(() => { vi.mocked(salvarFolha).mockReset(); });
    let atual = grupo();
    const recibos = new Map<string, FolhaLeite>();
    vi.mocked(obterFolha).mockImplementation(async () => atual);
    vi.mocked(salvarFolha).mockImplementation(async pedido => {
      const salvo = recibos.get(pedido.chave);
      if (salvo) return salvo;
      if (pedido.versaoEsperada !== atual.versao)
        throw new RebanhoApiError("A folha mudou", 409, "CONFLITO", "versaoEsperada");
      atual = await reciboFolha(atual)(pedido);
      recibos.set(pedido.chave, atual);
      if (recibos.size === 1) throw new TypeError("Resposta perdida após a gravação");
      return atual;
    });

    async function iniciarOperador(brinco: string, litros: string) {
      const tela = render(<Leite podeLancar />);
      const ui = within(tela.container);
      fireEvent.click(await ui.findByLabelText("Marcar animais da página"));
      fireEvent.click(ui.getByText("Registrar medições", { selector: "button" }));
      const campo = within(ui.getByRole("rowgroup", { name: brinco })).getByLabelText("Litros (L)");
      fireEvent.change(campo, { target: { value: litros } });
      fireEvent.click(ui.getByText("Revisar medições", { selector: "button" }));
      return { ui, campo, salvar: ui.getByText("Salvar 1 medição", { selector: "button" }), fechar: tela.unmount };
    }
    const primeira = await iniciarOperador("123", "11");
    const segunda = await iniciarOperador("456", "0");
    fireEvent.click(primeira.salvar);
    await primeira.ui.findByText(/Envio sem confirmação/);
    fireEvent.click(segunda.salvar);
    await segunda.ui.findByText(/Volte aos animais para consultar a folha atualizada/);
    expect((segunda.campo as HTMLInputElement).value).toBe("0");
    expect((segunda.campo as HTMLInputElement).disabled).toBe(true);
    expect((segunda.ui.getByText("Revisar medições", { selector: "button" }) as HTMLButtonElement).disabled).toBe(true);
    expect(segunda.ui.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
    fireEvent.click(primeira.ui.getByText("Tentar novamente", { selector: "button" }));
    await primeira.ui.findByLabelText("Marcar 123");
    primeira.fechar();
    expect(recibos.size).toBe(1);

    fireEvent.click(botao("Voltar aos animais"));
    fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
    expect(atual.animais.map(a => a.medicoes[0].litros)).toEqual([11, null, null]);
    const litrosAurora = await screen.findByLabelText("Litros de Aurora, brinco 123");
    expect((litrosAurora as HTMLInputElement).value).toBe("11");
    expect((screen.getByLabelText("Litros de Jasmim, brinco 456") as HTMLInputElement).value).toBe("");
    fireEvent.click(botao("Registrar medições"));
    alterar("456", "Litros (L)", "0");
    fireEvent.click(revisar("medições", "1 medição"));
    await screen.findByLabelText("Marcar 123");

    const pedidos = vi.mocked(salvarFolha).mock.calls.map(([pedido]) => pedido);
    expect(pedidos.map(p => p.versaoEsperada)).toEqual([3, 3, 3, 4]);
    expect(pedidos[2]).toEqual(pedidos[0]);
    expect(pedidos[3].chave).not.toBe(pedidos[1].chave);
    expect(pedidos[3].medicoes).toEqual([expect.objectContaining({ animalId: "b", litros: 0 })]);
    expect(recibos.size).toBe(2);
    expect(atual.animais.map(a => a.medicoes[0].litros)).toEqual([11, 0, null]);
  }, 15_000);

  it.each([408, 429])("mantém a chave e o corpo diante de HTTP %i", async status => {
    const f = grupo();
    vi.mocked(salvarFolha).mockRejectedValueOnce(new RebanhoApiError("Tente novamente", status))
      .mockImplementationOnce(reciboFolha(f));
    await abrir("Registrar medições");
    alterar("123", "Litros (L)", "11");
    fireEvent.click(revisar("medições", "1 medição"));
    await screen.findByText(/Envio sem confirmação/);
    expect((campo("123", "Litros (L)") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(botao("Tentar novamente"));
    await screen.findByLabelText("Marcar 123");
    expect(vi.mocked(salvarFolha).mock.calls[1]).toEqual(vi.mocked(salvarFolha).mock.calls[0]);
  });

  it.each([401, 403])("preserva o envio incerto de medição após HTTP %i no reenvio", async status => {
    const f = grupo();
    vi.mocked(salvarFolha).mockRejectedValueOnce(new Error("Sem rede"))
      .mockRejectedValueOnce(new RebanhoApiError("Acesso indisponível", status))
      .mockImplementationOnce(reciboFolha(f));
    await abrir("Registrar medições");
    alterar("123", "Litros (L)", "11");
    fireEvent.click(revisar("medições", "1 medição"));
    await screen.findByText(/Envio sem confirmação/);
    fireEvent.click(botao("Tentar novamente"));
    await screen.findByText("Acesso indisponível");
    expect(screen.getByText(/Envio sem confirmação/)).toBeTruthy();
    expect((campo("123", "Litros (L)") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Revisar medições" })).toBeNull();
    fireEvent.click(botao("Tentar novamente"));
    await screen.findByLabelText("Marcar 123");
    const chamadas = vi.mocked(salvarFolha).mock.calls;
    expect(chamadas).toHaveLength(3);
    expect(chamadas[1]).toEqual(chamadas[0]);
    expect(chamadas[2]).toEqual(chamadas[0]);
  });

  it.each([401, 403])("preserva a secagem incerta e aguarda para enviar a próxima após HTTP %i no reenvio", async status => {
    grupo();
    vi.mocked(reqV4).mockRejectedValueOnce(new Error("Sem rede"))
      .mockRejectedValueOnce(new RebanhoApiError("Acesso indisponível", status))
      .mockResolvedValueOnce(reciboSecagem("a")).mockResolvedValueOnce(reciboSecagem("b"));
    await abrir("Registrar secagem");
    alterar("123", "Motivo da secagem", "Secagem planejada");
    alterar("456", "Motivo da secagem", "Secagem planejada");
    fireEvent.click(revisar("secagens", "2 secagens"));
    await screen.findByText(/Envio sem confirmação/);
    fireEvent.click(botao("Tentar novamente"));
    await waitFor(() => expect(reqV4).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(botao("Tentar novamente").disabled).toBe(false));
    expect(screen.getByText(/Envio sem confirmação/)).toBeTruthy();
    expect((campo("123", "Motivo da secagem") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Revisar secagens" })).toBeNull();
    fireEvent.click(botao("Tentar novamente"));
    await screen.findByLabelText("Marcar 123");
    const chamadas = vi.mocked(reqV4).mock.calls;
    expect(chamadas).toHaveLength(4);
    expect(chamadas[1]).toEqual(chamadas[0]);
    expect(chamadas[2]).toEqual(chamadas[0]);
    expect(chamadas[3][0]).toBe("/reproducao/lactacoes/lb/encerramento");
  });

  it("atualiza a folha e desmarca as secagens confirmadas ao sair pelo histórico", async () => {
    grupo();
    vi.mocked(reqV4).mockResolvedValueOnce(reciboSecagem("a"))
      .mockRejectedValueOnce(new RebanhoApiError("Confira o horário", 409));
    await abrir("Registrar secagem");
    alterar("123", "Motivo da secagem", "Secagem planejada");
    alterar("456", "Motivo da secagem", "Secagem planejada");
    fireEvent.click(revisar("secagens", "2 secagens"));
    await screen.findByText(/1 de 2 secagens salvas/);
    window.dispatchEvent(new PopStateEvent("popstate"));
    fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
    expect((await screen.findByLabelText("Marcar 123")).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByLabelText("Marcar 456").getAttribute("aria-checked")).toBe("true");
    expect(obterFolha).toHaveBeenCalledTimes(2);
    expect(reqV4).toHaveBeenCalledTimes(2);
  });

  it("repete a secagem com a mesma chave se o recibo omitir o peso solicitado", async () => {
    grupo();
    vi.mocked(reqV4).mockResolvedValueOnce(reciboSecagem("a"))
      .mockResolvedValueOnce(reciboSecagem("a", "Secagem planejada", null, 425));
    await abrir("Registrar secagem");
    alterar("123", "Motivo da secagem", "Secagem planejada");
    alterar("123", "Peso (kg)", "425");
    fireEvent.click(revisar("secagens", "1 secagem"));
    await screen.findByText(/Não foi possível confirmar a pesagem vinculada/);
    expect(reqV4).toHaveBeenCalledTimes(1);
    fireEvent.click(botao("Tentar novamente"));
    await screen.findByLabelText("Marcar 123");
    expect(vi.mocked(reqV4).mock.calls[1]).toEqual(vi.mocked(reqV4).mock.calls[0]);
  });

  it("rejeita estados contraditórios, litros inválidos e secagem sem lactação", () => {
    const f = grupo();
    const [a, , c] = f.animais;
    expect(() => prepararMedicao(a, "p", { litros: "0", estado: "NAO_ORDENHADO" })).toThrow(/litros/);
    expect(() => prepararMedicao(a, "p", { litros: "-2" })).toThrow(/litros/);
    expect(() => prepararMedicao(a, "p", { estado: "MEDIDO" })).toThrow(/litros/);
    expect(() => prepararSecagem(c, 1, f.dataOperacional, { motivo: "Secagem" })).toThrow(/lactação/);
    expect(() => prepararSecagem(a, 1, f.dataOperacional, { motivo: "Secagem", pesoKg: "0" })).toThrow(/peso/);
    expect(() => prepararSecagem(a, 1, f.dataOperacional, { motivo: "Secagem", horario: "24:00" })).toThrow(/horário/);
  });
});
