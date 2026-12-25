import { DatePicker } from "@/components/DatePicker";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { obterTotalDiario, salvarTotalDiario, type TotalDeclarado } from "./api";
import { hojeOperacional } from "./modelo";

export function TotalDiario({ sitio, dataInicial, podeLancar }: {
  sitio: number; dataInicial: string; podeLancar: boolean;
}) {
  const [aberto, abrir] = useState(false);
  const [data, mudarData] = useState(dataInicial);
  return <details onToggle={e => abrir(e.currentTarget.open)}>
    <summary>Total diário da planilha</summary>
    {aberto && <>
      <label>Data do total <DatePicker abrirNoCampo aria-label="Data do total" max={hojeOperacional()} value={data} onChange={mudarData} className="max-w-56" /></label>
      {data && data <= hojeOperacional() && <Declaracao key={`${sitio}:${data}`} sitio={sitio} data={data} podeLancar={podeLancar}/>}
    </>}
  </details>;
}

function Declaracao({ sitio, data, podeLancar }: { sitio: number; data: string; podeLancar: boolean }) {
  const [registro, carregar] = useState<TotalDeclarado>();
  const [erro, falha] = useState("");
  const [salvando, ocupar] = useState(false);
  const [salvo, confirmar] = useState(false);
  const tentativa = useRef({ chave: "", dados: "" });
  useEffect(() => {
    let ativo = true;
    obterTotalDiario(sitio, data).then(r => { if (ativo) carregar(r); })
      .catch(e => { if (ativo) falha(e.message); });
    return () => { ativo = false; };
  }, [sitio, data]);

  if (!registro) return erro ? <p role="alert">{erro}</p> : <p>Consultando total…</p>;
  const { versao, plantel } = registro;
  return <form key={versao} className="grid gap-2" onChange={() => confirmar(false)} onSubmit={async e => {
    e.preventDefault();
    if (!podeLancar || salvando) return;
    const form = new FormData(e.currentTarget);
    const campos = { propriedadeId: sitio, data, versaoEsperada: versao,
      litros: Number(form.get("litros")), litrosBezerreiro: form.get("bezerreiro") ? Number(form.get("bezerreiro")) : null,
      referencia: String(form.get("referencia")).trim() || null,
      ...(versao ? { motivo: String(form.get("motivo")).trim() } : {}),
    };
    const dados = JSON.stringify(campos);
    if (dados !== tentativa.current.dados) tentativa.current = { dados, chave: crypto.randomUUID() };
    ocupar(true); falha(""); confirmar(false);
    try {
      carregar(await salvarTotalDiario({ ...campos, chave: tentativa.current.chave }));
      confirmar(true);
    } catch (e) { falha(e instanceof Error ? e.message : "Falha ao salvar o total"); }
    finally { ocupar(false); }
  }}>
    <p>Informe o total sem colostro, incluindo o descarte destinado ao bezerreiro. O lançamento não movimenta estoque.</p>
    <fieldset disabled={!podeLancar || salvando} className="flex flex-wrap gap-3">
      <label>Total (L) <input name="litros" type="number" min="0" step="0.001" required defaultValue={registro.litros ?? ""}/></label>
      <label>Bezerreiro já incluído (L) <input name="bezerreiro" type="number" min="0" step="0.001" defaultValue={registro.litrosBezerreiro ?? ""}/></label>
      <label>Referência <input name="referencia" maxLength={200} defaultValue={registro.referencia ?? ""}/></label>
      {versao > 0 && podeLancar && <label>Motivo da correção <input name="motivo" minLength={5} maxLength={500} required/></label>}
      {podeLancar && <Button type="submit">{versao ? "Corrigir total" : "Salvar total"}</Button>}
    </fieldset>
    <p>{plantel.vacasLactantes} lactantes às 12h{plantel.horarioEstimado && " (horário estimado)"} · {plantel.emRevisao ? "Plantel em revisão" :
      plantel.mediaPorLactante === null ? "Sem média" : plantel.mediaPorLactante.toLocaleString("pt-BR", { maximumFractionDigits: 3 }) + " L por lactante"}</p>
    {erro && <p role="alert">{erro}</p>}
    {salvo && <p role="status">Total diário salvo.</p>}
  </form>;
}
