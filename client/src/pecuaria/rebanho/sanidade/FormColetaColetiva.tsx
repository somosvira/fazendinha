import { recusaConfirmada, AVISO_ENVIO_PENDENTE, reciboCompleto } from "./recibo-coletivo";
import { Check, ClipboardCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorBox, hoje } from "@/financeiro/financeiro-ui";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { CampoFormulario, classeInput } from "@/financeiro/PainelCadastro";
import { EsqueletoLinhas } from "@/components/Esqueleto";
import { DatePicker } from "@/components/DatePicker";
import { CampoResponsavel, RESPONSAVEL_VAZIO, responsavelIncompleto, type Responsavel } from "../components/CampoResponsavel";
import { PlanilhaManejo, type LinhaManejo } from "../manejo/PlanilhaManejo";
import { listarServicos, reqSanidade, type ServicoSanitario } from "./api";
import type { TipoExame } from "./CadastrosSanitarios";
import type { PropsColetivoSanitario } from "./FormColetivoSanitario";
import { camposColeta, colunasColeta, temResultado, validarColeta } from "./coleta-planilha";
import { nomeExame } from "./nomeExame";
import { PaginaColetivoSanitario } from "./PaginaColetivoSanitario";
import { prepararRevisaoColetas } from "./RevisaoColetas";

type Props = PropsColetivoSanitario & { contexto: string; propriedadeId: number };

export function FormColetaColetiva({ contexto, propriedadeId, animais, onFechar, onSalvo, onRetirar }: Props) {
  const [cadastros, setCadastros] = useState<TipoExame[]>([]);
  const [servicos, setServicos] = useState<ServicoSanitario[]>([]);
  const [cadastroId, setCadastroId] = useState("");
  const [servicoId, setServicoId] = useState("");
  const [dataInicial] = useState(hoje);
  const [data, setData] = useState(dataInicial);
  const [ajustes, setAjustes] = useState<Record<string, LinhaManejo["valores"]>>({});
  const [responsavel, setResponsavel] = useState<Responsavel>(RESPONSAVEL_VAZIO);
  const [conferencia, setConferencia] = useState<ReturnType<typeof prepararRevisaoColetas>>();
  const [envioPendente, setEnvioPendente] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [tentativa, setTentativa] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [linhaErro, setLinhaErro] = useState<number>();
  const trava = useRef(false);

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setErro(null);
    Promise.all([reqSanidade<TipoExame[]>("/tipos-exame", undefined, propriedadeId), listarServicos(propriedadeId)])
      .then(([tipos, lista]) => {
        if (!vivo) return;
        setCadastros(tipos.filter(v => v.ativo && v.contexto !== "REPRODUTIVO"));
        setServicos(lista);
      })
      .catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [propriedadeId, tentativa]);

  const tipo = cadastros.find(c => c.id === cadastroId);
  const campos = camposColeta(tipo);
  const dataAtual = hoje();
  const validar = (valores: LinhaManejo["valores"]) => validarColeta(tipo, campos, valores, dataAtual);
  const linhas: LinhaManejo[] = animais.map((animal, indice) => {
    const valores = { data, ...ajustes[animal.id] };
    return {
      id: animal.id, animal: animal.brinco, detalhe: animal.nome ?? undefined, valores,
      iniciada: ajustes[animal.id]?.data !== undefined || temResultado(campos, valores),
      erro: indice === linhaErro ? erro ?? undefined : validar(valores),
      estado: !tipo ? "Em branco" : temResultado(campos, valores) ? "Com resultado" : "Só coleta",
    };
  });
  const comResultado = linhas.filter(l => temResultado(campos, l.valores)).length;
  const alterado = !!(cadastroId || data !== dataInicial || servicoId || responsavel.tipo !== "nenhum" || linhas.some(l => l.iniciada));
  function editar() { setErro(null); setLinhaErro(undefined); setConferencia(undefined); }
  function limpar(id: string) {
    editar();
    setAjustes(atuais => {
      const novos = { ...atuais };
      delete novos[id];
      return novos;
    });
  }
  function revisar() {
    if (!tipo || trava.current || carregando || conferencia || !linhas.length) return;
    if (responsavelIncompleto(responsavel)) { setErro("Informe o nome do responsável de fora da fazenda."); return; }
    const servico = servicos.find(s => s.id === servicoId);
    if (servicoId && !servico) { setErro("Confira o serviço associado à coleta."); return; }
    const pendente = linhas.find(l => validar(l.valores));
    setLinhaErro(undefined);
    if (pendente) {
      setErro(pendente.animal + " · " + validar(pendente.valores));
      return;
    }
    setErro(null);
    setConferencia(prepararRevisaoColetas({ linhas, propriedadeId, tipo, campos, servico, responsavel }));
  }
  async function confirmar() {
    if (!conferencia || trava.current) return;
    trava.current = true;
    setOcupado(true);
    setErro(null);
    setLinhaErro(undefined);
    try {
      const resposta = await reqSanidade<{ resultados: unknown }>("/exames/coletivos", {
        method: "POST", body: conferencia.corpo,
      }, propriedadeId);
      if (!reciboCompleto(resposta?.resultados, conferencia.itens)) throw new Error(AVISO_ENVIO_PENDENTE);
      onSalvo();
    } catch (e) {
      if (!recusaConfirmada(e, envioPendente)) {
        setEnvioPendente(true);
        setErro(AVISO_ENVIO_PENDENTE);
        return;
      }
      setEnvioPendente(false);
      setConferencia(undefined);
      const indice = e.campo?.match(/^itens\.(\d+)\./)?.[1];
      if (indice) setLinhaErro(Number(indice));
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }

  return <PaginaColetivoSanitario titulo="Coleta coletiva de exames" contexto={contexto} onFechar={onFechar} ocupado={ocupado} alterado={alterado}
    revisao={conferencia && { titulo: "Revisar coletas", itens: conferencia.revisao, onVoltar: envioPendente ? undefined : editar }}
    rodape={<>
      {conferencia && erro ? <p role="alert" className="text-destructive">{erro}</p> :
        <div role="status"><strong>{comResultado} com resultado</strong><p>{linhas.length - comResultado} aguardando resultado</p></div>}
      {conferencia
        ? <Button type="button" disabled={ocupado} onClick={() => void confirmar()}>
            <Check aria-hidden/>{ocupado ? "Salvando…" : envioPendente ? "Tentar novamente" : "Confirmar coletas"}
          </Button>
        : <Button type="submit" form="coletivo-sanidade" disabled={ocupado || carregando || !tipo || !linhas.length}>
            <ClipboardCheck aria-hidden/>Revisar coletas
          </Button>}
    </>}>
    <form data-pec-formulario id="coletivo-sanidade" onSubmit={e => { e.preventDefault(); revisar(); }}>
      {!conferencia && <ErrorBox erro={erro} />}
      {carregando ? <EsqueletoLinhas label="Carregando cadastros" linhas={2} /> :
        !cadastros.length ? (erro ? <Button secondary onClick={() => setTentativa(v => v + 1)}>Tentar novamente</Button> : <p>Nenhum tipo de exame ativo neste sítio.</p>) :
        <>
          <fieldset disabled={ocupado || !!conferencia} className="san-dados-comuns">
            <CampoFormulario id="coleta-tipo" rotulo="Tipo de exame" obrigatorio>{p =>
              <SelectCampo {...p} required disabled={comResultado > 0} className={classeInput} value={cadastroId}
                onValueChange={v => { editar(); setCadastroId(v); }}>
                <option value="">Selecione</option>
                {cadastros.map(c => <option key={c.id} value={c.id}>{nomeExame(c.id, c.nome)}</option>)}
              </SelectCampo>}
            </CampoFormulario>
            <CampoFormulario id="coleta-data" rotulo="Data comum" obrigatorio>{p =>
              <DatePicker {...p} abrirNoCampo required value={data} max={hoje()} onChange={v => { editar(); setData(v); }} />}
            </CampoFormulario>
            <CampoFormulario id="coleta-servico" rotulo="Serviço associado">{p =>
              <SelectCampo {...p} className={classeInput} value={servicoId} onValueChange={v => { editar(); setServicoId(v); }}>
                <option value="">Sem serviço</option>
                {servicos.map(s => <option key={s.id} value={s.id}>#{s.numero} · {s.descricao ?? "Serviço"}</option>)}
              </SelectCampo>}
            </CampoFormulario>
            <CampoResponsavel id="coletivo-responsavel" rotulo="Responsável" classeInput={classeInput}
              valor={responsavel} onChange={v => { editar(); setResponsavel(v); }} />
          </fieldset>
          <p className="text-sm text-muted-foreground">{comResultado ? "Para trocar o tipo de exame, limpe os resultados. Datas individuais prevalecem sobre a data comum."
            : "A coleta será registrada para cada animal selecionado. Resultados podem ser informados depois."}</p>
          <PlanilhaManejo key={cadastroId + data} titulo="Coletas por animal" colunas={colunasColeta(campos)} linhas={linhas}
            onLimpar={limpar} onRetirar={onRetirar && (id => { limpar(id); onRetirar(id); })}
            bloqueada={ocupado || !!conferencia} onEditar={edicoes => {
              editar();
              setAjustes(atuais => {
                const novos = { ...atuais };
                for (const { id, campo, valor } of edicoes) {
                  novos[id] = { ...novos[id], [campo]: valor };
                  if (campo === "data" && valor === data) delete novos[id].data;
                }
                return novos;
              });
            }} />
        </>}
    </form>
  </PaginaColetivoSanitario>;
}
