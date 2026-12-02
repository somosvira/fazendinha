import { useEffect, useState, type FormEvent } from "react";
import { EsqueletoFormulario } from "../../../components/Esqueleto";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { ErrorBox } from "../../../financeiro/financeiro-ui";
import { CampoFormulario } from "../../../financeiro/PainelCadastro";
import { obterConfiguracaoPrevisaoParto, salvarConfiguracaoPrevisaoParto } from "./api";

export function ConfiguracaoPrevisaoParto({ propriedadeId, podeLancar }: {
  propriedadeId: number;
  podeLancar: boolean;
}) {
  const [diasAposTE, setDiasAposTE] = useState("");
  const [idade, setIdade] = useState("");
  const [estadoConsulta, setEstadoConsulta] = useState<"carregando" | "carregado" | "falhou">("carregando");
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [consulta, setConsulta] = useState(0);

  useEffect(() => {
    const controlador = new AbortController();
    obterConfiguracaoPrevisaoParto(propriedadeId, controlador.signal)
      .then((parametros) => {
        if (controlador.signal.aborted) return;
        setDiasAposTE(String(parametros.duracaoGestacaoDias - parametros.idadeEmbriaoReferenciaDias));
        setIdade(String(parametros.idadeEmbriaoReferenciaDias));
        setEstadoConsulta("carregado");
      })
      .catch((e: Error) => {
        if (controlador.signal.aborted) return;
        setErro(e.message);
        setEstadoConsulta("falhou");
      });
    return () => controlador.abort();
  }, [propriedadeId, consulta]);

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!podeLancar || salvando) return;
    const duracao = Number(diasAposTE) + Number(idade);
    if (duracao > 366) {
      setErro("A soma do prazo após a transferência e da idade de referência deve ser de até 366 dias.");
      return;
    }
    setSalvando(true);
    setErro(null);
    setSalvo(false);
    try {
      await salvarConfiguracaoPrevisaoParto(propriedadeId, {
        duracaoGestacaoDias: duracao,
        idadeEmbriaoReferenciaDias: Number(idade),
      });
      setSalvo(true);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar a configuração.");
    } finally {
      setSalvando(false);
    }
  }

  if (estadoConsulta === "carregando") return <EsqueletoFormulario label="Carregando parâmetros da previsão de parto" />;

  if (estadoConsulta === "falhou") return (
    <div className="grid justify-items-start gap-3">
      <ErrorBox erro={erro} />
      <Button variant="outline" onClick={() => {
        setEstadoConsulta("carregando");
        setErro(null);
        setConsulta(v => v + 1);
      }}>Tentar novamente</Button>
    </div>
  );

  return (
    <form className="max-w-3xl space-y-4 rounded-lg border border-border bg-card p-4" onSubmit={salvar}>
      <p className="text-sm text-muted-foreground">
        Na IA, a previsão é de 283 dias após a inseminação. Na TE, o prazo abaixo se aplica ao embrião com a idade de referência. A idade documentada na tentativa ajusta esse prazo para a nova gestação.
      </p>
      <ErrorBox erro={erro} />
      <fieldset className="grid gap-4 sm:grid-cols-2" disabled={!podeLancar || salvando}>
        <CampoFormulario id="previsao-duracao" rotulo="Prazo após a transferência de embrião (dias)">
          {props => <Input {...props} required type="number" min={1} max={366} step={1} value={diasAposTE} onChange={e => {
            setDiasAposTE(e.target.value);
            setSalvo(false);
          }} />}
        </CampoFormulario>
        <CampoFormulario id="previsao-idade" rotulo="Idade de referência do embrião na transferência (dias)">
          {props => <Input {...props} required type="number" min={0} max={365} step={1} value={idade} onChange={e => {
            setIdade(e.target.value);
            setSalvo(false);
          }} />}
        </CampoFormulario>
      </fieldset>
      {podeLancar && <Button type="submit" disabled={salvando}>{salvando ? "Salvando…" : "Salvar parâmetros"}</Button>}
      {salvo && <p role="status">Parâmetros salvos.</p>}
    </form>
  );
}
