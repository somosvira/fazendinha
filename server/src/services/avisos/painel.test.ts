import { describe, expect, it } from "vitest";
import { consultaAvisos, montarPainel, periodo, type Consulta } from "./painel.js";
import type { Aviso } from "./tipos.js";

const base: Aviso = {
  chave: "1", eixo: "pecuaria", subeixo: "Reprodução", origem: "Matriz 1",
  data: "2026-12-31", propriedadeId: 1, titulo: "Previsão de parto", resumo: "Em aberto",
  situacao: "Previsto", detalhes: [],
};
function consultar(itens: Aviso[], filtro: Partial<Consulta> = {}, busca = "") {
  const q = consultaAvisos.parse(filtro);
  return montarPainel(itens, q, periodo(q, new Date("2026-12-25T02:59:59Z")), new Map([[1, "Sítio A"]]), busca);
}
describe("Painel de avisos", () => {
  it("mantém a data civil e o mesmo cartão em D−7, D−1, D0 e após a previsão", () => {
    const q = consultaAvisos.parse({});
    for (const [dia, grupo] of [["2026-12-23", null], ["2026-12-24", "proximos"], ["2026-12-30", "amanha"], ["2026-12-31", "hoje"], ["2027-01-01", "anteriores"]]) {
      const cal = periodo(q, new Date(dia + "T03:00:00Z"));
      expect(montarPainel([base], q, cal, new Map(), "").resposta.blocos.filter(b => b.total).map(b => b.grupo)).toEqual(grupo ? [grupo] : []);
    }
    expect(consultar([base]).resposta.hoje).toBe("2026-12-24");
  });
  it("só lista a ocorrência na data do evento e respeita a semana escolhida", () => {
    const dia = consultar([base], { visao: "agenda" }).resposta;
    expect(dia.totais.dia).toBe(0);
    expect(dia.dias["2026-12-24"]).toBe(0);
    const proxima = consultar([base], { visao: "agenda", data: "2026-12-31" }).resposta;
    expect(proxima.dias["2026-12-31"]).toBe(1);
    expect(proxima.blocos[0].itens).toHaveLength(1);
    expect(Object.keys(proxima.dias)).toContain("2027-01-03");
  });
  it("não antecipa a folha no quadro e permite consultar a data da parcela na agenda", () => {
    for (const dias of [0, 5, 30]) {
      const item = { ...base, antecedencia: dias };
      const p = consultar([item], { visao: "agenda", data: base.data! }).resposta;
      expect(p.totais.dia).toBe(1);
      expect(p.totais.proximos).toBe(dias < 7 ? 0 : 1);
    }
  });
  it("mostra em Amanhã a parcela com prazo zero, mantendo o quadro na janela configurada", () => {
    const itens = [{ ...base, data: "2026-12-25", antecedencia: 0 }];
    const quadro = consultar(itens).resposta;
    expect(quadro.totais.amanha).toBe(1);
    expect(quadro.blocos.find(b => b.grupo === "amanha")?.total).toBe(0);
    const consulta = consultar(itens, { visao: "amanha" });
    expect(consulta.resposta.blocos[0].total).toBe(1);
    expect(consulta.detalhe("1")).toBeTruthy();
  });
  it("une somente saldos da mesma origem e respeita a busca e o subeixo", () => {
    const estoque: Aviso = { ...base, chave: "s", produtoSaldo: "1:sal", titulo: "Sal", data: null, eixo: "estoque", subeixo: "Reposição" };
    const dieta: Aviso = { ...estoque, chave: "d", eixo: "pecuaria", subeixo: "Nutrição", atencao: "critica", resumo: "Cobertura de 0 dias" };
    const itens = [estoque, dieta, { ...estoque, chave: "s2", propriedadeId: 2, produtoSaldo: "2:sal" }];
    const geral = consultar(itens);
    expect(geral.resposta.contagens).toEqual({ geral: 2, estoque: 2, financeiro: 0, pecuaria: 1 });
    expect(geral.detalhe("s")?.resumo).toContain("Cobertura");
    expect(geral.resposta.totais.atuais).toBe(2);
    expect(geral.resposta.totais.hoje).toBe(0);
    expect(consultar(itens, { subeixo: "Nutrição" }).detalhe("s")).toBeNull();
    expect(consultar(itens, {}, "sitio a").resposta.totais.atuais).toBe(1);
    expect(consultar(itens, { filtro: "estoque" }).detalhe("s")?.resumo).not.toContain("Cobertura");
  });
  it("conta tudo antes de paginar e inclui atrasos de outros meses", () => {
    const itens = Array.from({length: 33}, (_, i) => ({ ...base, chave: String(i), data: "2025-03-03" }));
    const primeira = consultar(itens).resposta.blocos[0];
    expect(primeira.total).toBe(33);
    expect(primeira.itens.length).toBe(25);
    const segunda = consultar(itens, { grupo: "anteriores", cursor: primeira.cursor! }).resposta.blocos[0];
    expect(segunda.cursor).toBeNull();
    expect(new Set([...primeira.itens, ...segunda.itens].map(a => a.chave)).size).toBe(33);
  });
});
