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
  const [duracao, setDuracao] = useState("");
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
        setDuracao(String(parametros.duracaoGestacaoDias));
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
    if (Number(idade) >= Number(duracao)) {
      setErro("A idade do embrião deve ser menor que a duração da gestação.");
      return;
    }
    setSalvando(true);
    setErro(null);
    setSalvo(false);
    try {
      await salvarConfiguracaoPrevisaoParto(propriedadeId, {
        duracaoGestacaoDias: Number(duracao),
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
        Estes parâmetros valem para novos cálculos. A idade documentada na transferência prevalece sobre a referência do sítio.
      </p>
      <ErrorBox erro={erro} />
      <fieldset className="grid gap-4 sm:grid-cols-2" disabled={!podeLancar || salvando}>
        <CampoFormulario id="previsao-duracao" rotulo="Duração de referência da gestação (dias)">
          {props => <Input {...props} required type="number" min={1} max={366} step={1} value={duracao} onChange={e => {
            setDuracao(e.target.value);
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
