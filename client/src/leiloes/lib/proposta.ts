// Proposta da caixa de arremates → estado inicial do "Registrar arremate", pendências e cadastros a criar.
import type { CamposProposta, CampoProposta, OrigemCampo } from "../api";
import type { EstadoInicialArremate } from "../RegistrarArremate";

export const ROTULO_CAMPO: Record<CampoProposta, string> = {
  "leilao.nome": "Leilão", "leilao.data": "Data do leilão", "leilao.lote": "Lote", "leilao.leiloeira": "Leiloeira",
  "leilao.vendedor": "Vendedor", "leilao.numeroNota": "Número da nota",
  "animal.nome": "Nome do animal", "animal.registro": "Registro (ABCZ)", "animal.sexo": "Sexo", "animal.nascimento": "Nascimento",
  "valores.lanceParcela": "Lance por parcela", "valores.parcelas": "Parcelas", "valores.comissaoPct": "Comissão",
  "valores.total": "Total", plano: "Plano de parcelas", compradores: "Quem comprou",
  objeto: "O que foi arrematado", "genetica.doadora": "Doadora", "genetica.touro": "Touro", "genetica.previsao": "Previsão de parto", "genetica.quantidade": "Quantidade de embriões",
};

export type Pendencia = { campo: CampoProposta; rotulo: string; origem: Exclude<OrigemCampo, "lido"> };
export type CadastroPendente = { tipo: "LEILOEIRA" | "SOCIO"; nome: string; documento: string | null; indice?: number };

const pct = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));
/** Tira chaves vazias: o formulário usa os próprios padrões no que o documento não trouxe. */
type SemNulo<T> = { [K in keyof T]?: Exclude<T[K], null | undefined> };
function limpo<T extends Record<string, unknown>>(o: T): SemNulo<T> | undefined {
  const r = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ""));
  return Object.keys(r).length ? (r as SemNulo<T>) : undefined;
}

export function estadoDaProposta(campos: CamposProposta): { inicial: EstadoInicialArremate; pendencias: Pendencia[]; cadastros: CadastroPendente[] } {
  const { leilao, animal, valores } = campos;
  const nos = campos.compradores.find((c) => c.papel === "NOS");
  const outros = campos.compradores.filter((c) => c.papel !== "NOS");
  const inicial: EstadoInicialArremate = {};
  const l = limpo({ nome: leilao.nome, data: leilao.data, lote: leilao.lote, leiloeiraId: leilao.leiloeiraId, vendedorId: leilao.vendedorId });
  if (l) inicial.leilao = l;
  const objeto = campos.objeto ?? "ANIMAL";
  if (objeto === "ANIMAL") {
    const a = limpo({ nome: animal.nome, sexo: animal.sexo, dataNascimento: animal.nascimento, registro: animal.registro });
    if (a) inicial.animal = a as EstadoInicialArremate["animal"];
  } else {
    // Lote de genética: o "Registrar arremate" abre com o objeto e os campos de genética (a receptora fica com o usuário).
    inicial.objeto = objeto;
    const g = campos.genetica;
    const gen = g && limpo({
      doadora: g.doadora?.nome, doadoraRegistro: g.doadora?.registro, touro: g.touro?.nome, touroRegistro: g.touro?.registro,
      previsao: g.previsaoParto, sexoPrevisto: g.sexoPrevisto, quantidade: g.quantidade == null ? null : String(g.quantidade),
      estado: g.estado, laboratorio: g.laboratorio, dataPrevista: g.dataAspiracao,
    });
    if (gen) inicial.genetica = gen as EstadoInicialArremate["genetica"];
  }
  const v = limpo({ valorParcela: valores.lanceParcela == null ? null : String(valores.lanceParcela), parcelas: valores.parcelas == null ? null : String(valores.parcelas), comissaoPct: valores.comissaoPct == null ? null : String(valores.comissaoPct) });
  if (v) inicial.lance = v;
  if (outros.length) {
    inicial.nossaParte = pct(nos?.percentual ?? null);
    inicial.socios = outros.map((c) => ({ parceiroId: c.parceiroId ?? "", percentual: pct(c.percentual) }));
  }
  if (campos.plano?.length) inicial.pagamento = { comissaoVencimento: leilao.data ?? undefined, grupos: campos.plano };

  const pendencias = (Object.entries(campos.origens) as [CampoProposta, OrigemCampo][])
    .filter(([campo, origem]) => origem !== "lido" && campo !== "valores.total")
    .map(([campo, origem]) => ({ campo, rotulo: ROTULO_CAMPO[campo], origem: origem as Pendencia["origem"] }));

  const cadastros: CadastroPendente[] = [];
  if (leilao.leiloeiraNome && !leilao.leiloeiraId) cadastros.push({ tipo: "LEILOEIRA", nome: leilao.leiloeiraNome, documento: leilao.leiloeiraDocumento });
  campos.compradores.forEach((c, indice) => { if (c.papel === "NOVO") cadastros.push({ tipo: "SOCIO", nome: c.nome, documento: c.documento, indice }); });
  return { inicial, pendencias, cadastros };
}
