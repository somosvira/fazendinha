import { describe, expect, it } from "vitest";
import type { CamposProposta } from "../api";
import { estadoDaProposta } from "./proposta";

const campos = (extra: Partial<CamposProposta> = {}): CamposProposta => ({
  tipos: ["NOTA_LEILAO"],
  leilao: { nome: "Leilão Elite", data: "2026-11-28", lote: "12", leiloeiraNome: "Leilões Vale do Cedro", leiloeiraDocumento: "11222333000144", leiloeiraId: "p-leil", vendedorNome: null, numeroNota: "004812" },
  animal: { nome: "Aurora FIV do Cedro", registro: "VCED 1287", sexo: "F", nascimento: null },
  valores: { lanceParcela: 18000, parcelas: 30, comissaoPct: 8 },
  plano: [{ quantidade: 10, vencimento: "2026-11-28", mensal: false }, { quantidade: 20, vencimento: "2027-04-27", mensal: true }],
  compradores: [
    { nome: "Fazenda Boa Vista", documento: "12345678909", percentual: 50, papel: "NOS" },
    { nome: "João Batista", documento: "11122233396", percentual: 33.3333, papel: "SOCIO", parceiroId: "p-joao" },
    { nome: "Serra Azul Ltda", documento: "22333444000155", percentual: 16.6667, papel: "NOVO" },
  ],
  origens: { "leilao.nome": "lido", "animal.nascimento": "faltando", "animal.registro": "conferir", "valores.total": "faltando" },
  avisos: [],
  chaveDedupe: "x",
  ...extra,
});

describe("estadoDaProposta", () => {
  it("preenche o formulário com leilão, animal, lance, sócios e plano em grupos", () => {
    const { inicial } = estadoDaProposta(campos());
    expect(inicial.leilao).toEqual({ nome: "Leilão Elite", data: "2026-11-28", lote: "12", leiloeiraId: "p-leil" });
    expect(inicial.animal).toEqual({ nome: "Aurora FIV do Cedro", sexo: "F", registro: "VCED 1287" });
    expect(inicial.lance).toEqual({ valorParcela: "18000", parcelas: "30", comissaoPct: "8" });
    expect(inicial.nossaParte).toBe("50");
    expect(inicial.socios).toEqual([{ parceiroId: "p-joao", percentual: "33,3333" }, { parceiroId: "", percentual: "16,6667" }]);
    expect(inicial.pagamento).toEqual({ comissaoVencimento: "2026-11-28", grupos: campos().plano });
  });

  it("lista as pendências (faltando e conferir), sem o total que o formulário calcula", () => {
    const { pendencias } = estadoDaProposta(campos());
    expect(pendencias).toEqual([
      { campo: "animal.nascimento", rotulo: "Nascimento", origem: "faltando" },
      { campo: "animal.registro", rotulo: "Registro (ABCZ)", origem: "conferir" },
    ]);
  });

  it("aponta cadastros a criar: leiloeira não reconhecida e sócio novo", () => {
    const { cadastros } = estadoDaProposta(campos({ leilao: { ...campos().leilao, leiloeiraId: undefined } }));
    expect(cadastros).toEqual([
      { tipo: "LEILOEIRA", nome: "Leilões Vale do Cedro", documento: "11222333000144" },
      { tipo: "SOCIO", nome: "Serra Azul Ltda", documento: "22333444000155", indice: 2 },
    ]);
  });

  it("só nós (ou documento sem arrematantes): nenhum sócio", () => {
    expect(estadoDaProposta(campos({ compradores: [] })).inicial.socios).toBeUndefined();
    expect(estadoDaProposta(campos({ compradores: [{ nome: "Nós", documento: "1", percentual: 100, papel: "NOS" }] })).inicial.socios).toBeUndefined();
  });

  it("documento ilegível: formulário vazio, sem pendências inventadas", () => {
    const vazio = estadoDaProposta(campos({ leilao: { nome: null, data: null, lote: null, leiloeiraNome: null, leiloeiraDocumento: null, vendedorNome: null, numeroNota: null }, animal: { nome: null, registro: null, sexo: null, nascimento: null }, valores: { lanceParcela: null, parcelas: null, comissaoPct: null }, plano: null, compradores: [], origens: {} }));
    expect(vazio.inicial).toEqual({});
    expect(vazio.pendencias).toEqual([]);
    expect(vazio.cadastros).toEqual([]);
  });

  it("lote de genética: abre com o objeto e a doadora, o touro e a previsão; o animal não é preenchido", () => {
    const { inicial, pendencias } = estadoDaProposta(campos({ objeto: "PRENHEZ", genetica: { doadora: { nome: "Imperatriz FIV da Serra", registro: "SAUS 410" }, touro: { nome: "Landau", registro: null }, previsaoParto: "2027-06-12", sexoPrevisto: "F", quantidade: null, estado: null, laboratorio: null, dataAspiracao: null }, animal: { nome: null, registro: null, sexo: null, nascimento: null }, origens: { "genetica.touro": "conferir" } }));
    expect(inicial.objeto).toBe("PRENHEZ");
    expect(inicial.animal).toBeUndefined();
    expect(inicial.genetica).toEqual({ doadora: "Imperatriz FIV da Serra", doadoraRegistro: "SAUS 410", touro: "Landau", previsao: "2027-06-12", sexoPrevisto: "F" });
    expect(pendencias).toEqual([{ campo: "genetica.touro", rotulo: "Touro", origem: "conferir" }]);
  });

  it("proposta antiga, sem tipo do lote, continua abrindo como animal", () => {
    expect(estadoDaProposta(campos()).inicial.objeto).toBeUndefined();
  });

  it("embriões levam quantidade, estado e laboratório", () => {
    const { inicial } = estadoDaProposta(campos({ objeto: "EMBRIOES", genetica: { doadora: { nome: "Greta", registro: null }, touro: { nome: "Landau", registro: null }, previsaoParto: null, sexoPrevisto: null, quantidade: 6, estado: "FRESCO", laboratorio: "Canto Porto", dataAspiracao: null } }));
    expect(inicial.genetica).toEqual({ doadora: "Greta", touro: "Landau", quantidade: "6", estado: "FRESCO", laboratorio: "Canto Porto" });
  });
});
