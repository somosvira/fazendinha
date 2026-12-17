import { useEffect, useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/button";
import { ErrorBox } from "../../../financeiro/financeiro-ui";
import { classeInput } from "../../../financeiro/PainelCadastro";
import { avisarAlteracaoAlertas, requisicaoAlertas } from "./api";

type Regra = { versao: number; ativo: boolean; antecedenciaDias: number };
const caminho = "/secagem/configuracao";

export function ConfiguracaoAvisoSecagem({ podeEditar }: { podeEditar: boolean }) {
  const [regra, setRegra] = useState<Regra>();
  const [erro, setErro] = useState("");
  const [leitura, setLeitura] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const [salva, setSalva] = useState(false);

  useEffect(() => {
    const controle = new AbortController();
    setErro("");
    setRegra(undefined);
    requisicaoAlertas<Regra>(caminho, undefined, controle.signal, null)
      .then(dados => { if (!controle.signal.aborted) setRegra(dados); })
      .catch(e => { if (!controle.signal.aborted) setErro(e.message); });
    return () => controle.abort();
  }, [leitura]);

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!regra || !podeEditar || salvando) return;
    const campos = new FormData(evento.currentTarget);
    const dados = {
      versao: regra.versao, ativo: campos.has("ativo"),
      antecedenciaDias: Number(campos.get("dias")),
    };
    setSalvando(true);
    setErro("");
    setSalva(false);
    try {
      setRegra(await requisicaoAlertas<Regra>(
        caminho, { method: "POST", body: JSON.stringify(dados) }, undefined, null,
      ));
      setSalva(true);
      avisarAlteracaoAlertas();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar o aviso.");
    } finally {
      setSalvando(false);
    }
  }

  return <section className="mb-5" aria-label="Aviso de secagem">
    <h2 className="text-lg font-semibold">Aviso de secagem</h2>
    <p className="mb-3 text-sm">Vale para todos os sítios. Avisa sobre vacas de leite gestantes em lactação. A secagem exige registro do procedimento.</p>
    {regra ? <form key={regra.versao} onSubmit={salvar} onChange={() => setSalva(false)}>
      <fieldset disabled={!podeEditar || salvando} className="flex flex-wrap items-center gap-3">
        <label><input type="checkbox" name="ativo" defaultChecked={regra.ativo} /> Aviso ativo</label>
        <label className="flex items-center gap-2">
          <input className={classeInput} style={{ width: 90 }} type="number" name="dias"
            aria-label="Dias antes da previsão de parto" required min={1} max={365}
            step={1} defaultValue={regra.antecedenciaDias} />
          dias antes da previsão de parto
        </label>
        {podeEditar && <Button type="submit">{salvando ? "Salvando…" : "Salvar aviso"}</Button>}
      </fieldset>
    </form> : !erro && <p role="status">Carregando aviso…</p>}
    {salva && <p role="status">Aviso salvo. O prazo será aplicado na próxima avaliação dos alertas.</p>}
    {erro && <><ErrorBox erro={erro} /><Button type="button" variant="outline" onClick={() => setLeitura(v => v + 1)}>Recarregar aviso</Button></>}
  </section>;
}
