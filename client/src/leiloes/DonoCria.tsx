// "Quem é dono da cria": herança de participação (mockup: docs/design/ativos-geneticos/mockup-v1).
// Vem herdado de onde a cria veio; "Só nós" e "Ajustar" ficam ao lado. Ajustar exige motivo e 100%.
import { useEffect, useState } from "react";
import type { CotaEnvio, DecisaoDono } from "./api";
import { percentualEmUnidades, UM_INTEIRO } from "./lib/rateio";
import "./leiloes.css";

export type OrigemDono = { titulo: string; descricao: string; cotas: { nome: string; parceiroId: string | null; percentual: string; propria: boolean }[] };

const exibir = (p: string) => Number(p).toLocaleString("pt-BR", { maximumFractionDigits: 4, useGrouping: false });
const unidades = (t: string) => { try { return t.trim() ? percentualEmUnidades(t) : null; } catch { return null; } };

/** Mensagem do que falta para a decisão valer (null = pode registrar). */
export function donoCriaPendente(d: DecisaoDono): string | null {
  if (d.modo !== "AJUSTAR") return null;
  if ((d.motivo?.trim().length ?? 0) < 5) return "Explique o motivo do ajuste.";
  const soma = (d.cotas ?? []).reduce<bigint | null>((s, c) => { const u = unidades(c.percentual); return s == null || u == null || u <= 0n ? null : s + u; }, 0n);
  return soma === UM_INTEIRO ? null : "Os percentuais precisam somar 100%.";
}

export function DonoCria({ origem, valor, onChange, rotuloHerdar = "Como a origem" }: { origem: OrigemDono; valor: DecisaoDono; onChange: (d: DecisaoDono) => void; rotuloHerdar?: string }) {
  const [textos, setTextos] = useState(() => origem.cotas.map((c) => exibir(c.percentual)));
  const [motivo, setMotivo] = useState(valor.motivo ?? "");
  useEffect(() => { setTextos(origem.cotas.map((c) => exibir(c.percentual))); }, [origem]);
  const cotasEnvio = (t: string[]): CotaEnvio[] => origem.cotas.map((c, i) => (c.propria ? { propria: true, percentual: t[i] } : { parceiroId: c.parceiroId!, percentual: t[i] }));
  const escolher = (modo: DecisaoDono["modo"]) => onChange(modo === "AJUSTAR" ? { modo, cotas: cotasEnvio(textos), motivo } : { modo });
  const titulo = valor.modo === "NOS" ? "Só nós" : valor.modo === "AJUSTAR" ? "Ajustado no registro" : origem.titulo;
  const linhas = valor.modo === "NOS" ? origem.cotas.filter((c) => c.propria) : origem.cotas;
  const pendente = donoCriaPendente(valor);

  return <div className="lei-dono-cria">
    <div className="lei-dono-topo"><strong>{titulo}</strong><span>{origem.descricao}</span></div>
    <div className="lei-dono-modos" role="radiogroup" aria-label="Dono da cria">
      {([["HERDAR", rotuloHerdar], ["NOS", "Só nós"], ["AJUSTAR", "Ajustar"]] as const).map(([modo, rotulo]) =>
        <label key={modo}><input type="radio" name="dono-cria" checked={valor.modo === modo} onChange={() => escolher(modo)} aria-label={rotulo} /> {rotulo}</label>)}
    </div>
    <div className="lei-dono-cotas">
      {linhas.map((c) => { const i = origem.cotas.indexOf(c); return <div key={`${c.parceiroId ?? "nos"}-${i}`} className={c.propria ? "nossa" : ""}>
        <span>{c.propria ? <strong>Nós</strong> : c.nome}</span>
        <input type="text" inputMode="decimal" aria-label={`Participação de ${c.nome}`} readOnly={valor.modo !== "AJUSTAR"}
          value={valor.modo === "NOS" ? "100" : textos[i]} onChange={(e) => {
            const t = textos.map((x, j) => (j === i ? e.target.value : x)); setTextos(t);
            onChange({ modo: "AJUSTAR", cotas: cotasEnvio(t), motivo });
          }} /><span aria-hidden>%</span>
      </div>; })}
    </div>
    {valor.modo === "AJUSTAR" && <label className="lei-dono-motivo">Motivo do ajuste *<textarea aria-label="Motivo do ajuste" value={motivo} maxLength={500} placeholder="Ex.: pelo acordo do condomínio, esta cria é do João"
      onChange={(e) => { setMotivo(e.target.value); onChange({ modo: "AJUSTAR", cotas: cotasEnvio(textos), motivo: e.target.value }); }} /></label>}
    {pendente && valor.modo === "AJUSTAR" && <p role="status" className="lei-dono-pendente">{pendente}</p>}
    <p className="lei-dono-nota">Herdar não gera lançamento no Financeiro.</p>
  </div>;
}
