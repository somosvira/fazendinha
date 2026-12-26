import { definirPeso, definirRetencao, definirOcorrencia } from "./edicaoPlanilhaParto";
import { useEffect } from "react";
import { DatePicker, interpretarDataDigitada } from "../../../components/DatePicker";
import { formatBRDateISO, getHojeISO } from "../../../lib/hoje";
import { Escolha, Texto } from "../manejo/CamposPlanilha";
import { escoreNumericoValido, useConsultasPosParto, type DadosParto } from "./PartoCampos";

export const colunasPosParto: [string, number][] = [
  ["ECC", 100],
  ["Peso da matriz (kg)", 152],
  ["Data da pesagem", 158],
  ["Pesagem existente", 230],
  ["Retenção de placenta", 155],
  ["Grau de retenção", 149],
  ["Ocorrência sanitária", 175],
  ["Doença / ocorrência", 235],
  ["Início da ocorrência", 158],
];

function pesoValido(valor: string) {
  const peso = Number(valor.replace(",", "."));
  return escoreNumericoValido(valor) && peso > 0 && peso <= 99999;
}
function dataValida(valor: string, parto: string) {
  return valor !== "" && interpretarDataDigitada(valor) === valor && valor >= parto && valor <= getHojeISO();
}
export function validarPosParto(dados: DadosParto, data: string): string | null {
  if (dados.pesoAcao === "REGISTRAR") {
    if (!pesoValido(dados.pesoKg)) return "Informe o peso da matriz, maior que zero e de até 99.999 kg.";
    if (!dataValida(dados.pesoData, data)) return "Informe a data real da pesagem, entre o dia do parto e hoje.";
  }
  if (dados.pesoAcao === "VINCULAR" && dados.pesagemId && dados.pesoData && !dataValida(dados.pesoData, data)) return "A pesagem existente deve ter sido registrada entre o dia do parto e hoje.";
  if (dados.retencaoPlacenta === "SIM" && dados.retencaoAcao === "CRIAR" && !dataValida(dados.retencaoData, data)) return "Informe o início real da ocorrência de retenção, entre o dia do parto e hoje.";
  if (dados.retencaoPlacenta === "SIM" && dados.retencaoAcao === "VINCULAR" && dados.ocorrenciaId && dados.retencaoData && !dataValida(dados.retencaoData, data)) return "A ocorrência existente não pode anteceder o parto ou estar no futuro.";
  return null;
}

function ErroConsulta({ mensagem, repetir }: { mensagem: string; repetir: () => void }) {
  return <div className="pm-erro" role="alert">
    <span>{mensagem}</span> <button type="button" className="underline" onClick={repetir}>Tentar novamente</button>
  </div>;
}

export function CelulasPosParto({ dados, mudar, animalId, propriedadeId, data, informarPendencia }: {
  informarPendencia: (mensagem?: string) => void;
  dados: DadosParto;
  mudar: (alteracao: Partial<DadosParto>) => void;
  animalId: string;
  propriedadeId: number;
  data: string;
}) {
  const { doencas, ocorrencias, erroRp, lendoRp, repetirRp, pesagens, erro, carregando, repetirPeso } = useConsultasPosParto(dados, animalId, propriedadeId);
  const usandoPesagem = dados.pesoAcao === "VINCULAR";
  const registrandoPeso = dados.pesoAcao === "REGISTRAR";
  const retencao = dados.retencaoPlacenta === "SIM";
  const criarOcorrencia = retencao && dados.retencaoAcao === "CRIAR";
  const vincularOcorrencia = retencao && dados.retencaoAcao === "VINCULAR";
  const pesagensDoPeriodo = pesagens.filter(p => dataValida(p.data.slice(0, 10), data));
  const ocorrenciasDoPeriodo = ocorrencias.filter(o => dataValida(o.inicio.slice(0, 10), data));
  const dataPesagemInvalida = !!dados.pesoData && !dataValida(dados.pesoData, data);
  const dataOcorrenciaInvalida = !!dados.retencaoData && !dataValida(dados.retencaoData, data);
  // Uma consulta refeita ao voltar à página pode invalidar um vínculo escolhido anteriormente.
  const pesagemAusente = usandoPesagem && !!dados.pesagemId && !pesagensDoPeriodo.some(p => p.id === dados.pesagemId);
  const ocorrenciaAusente = vincularOcorrencia && !!dados.ocorrenciaId && !ocorrenciasDoPeriodo.some(o => o.id === dados.ocorrenciaId);
  const doencaAusente = criarOcorrencia && !!dados.doencaId && !doencas.some(d => d.id === dados.doencaId);
  const pendencia = pesagemAusente ? "Confira a pesagem vinculada para esta data."
    : ocorrenciaAusente ? "Confira a ocorrência vinculada para esta data."
    : doencaAusente ? "Confira a doença da ocorrência de retenção." : undefined;
  useEffect(() => { informarPendencia(pendencia); }, [pendencia, informarPendencia]);
  return <>
    <td data-campo="escoreValor">
      <Texto rotulo="ECC da matriz" valor={dados.escoreValor} decimal invalido={dados.escoreAtivo && !escoreNumericoValido(dados.escoreValor)} mudar={v => mudar({ escoreValor: v, escoreAtivo: !!v.trim() })}/>
    </td>
    {usandoPesagem ? <td className="pm-inativa">—</td> : <td data-campo="pesoKg">
      <Texto rotulo="Peso da matriz (kg)" valor={dados.pesoKg} decimal invalido={registrandoPeso && !pesoValido(dados.pesoKg)} mudar={v => mudar(definirPeso(v))}/>
    </td>}
    {registrandoPeso ? <td data-campo="pesoData">
      <DatePicker abrirNoCampo aria-label="Data real da pesagem" value={dados.pesoData} onChange={pesoData => mudar({ pesoData })} min={data || undefined} max={getHojeISO()} required aria-invalid={!dataValida(dados.pesoData, data)}/>
    </td> : <td className="pm-inativa" data-dependente="pesoData">—</td>}
    <td data-vinculo>
      {registrandoPeso ? <span className="pm-fixo" title="Apague o peso digitado para vincular uma pesagem existente.">Nova pesagem</span> : !usandoPesagem ? <Escolha rotulo="Pesagem existente" valor="" mudar={v => {
        if (v === "VINCULAR") mudar({ pesoAcao: "VINCULAR", pesoKg: "", pesoData: "", pesagemId: "", pesagemRotulo: undefined });
      }}><option value="VINCULAR">Usar existente</option></Escolha> : <>
        <Escolha rotulo="Pesagem existente" valor={dados.pesagemId} mudar={v => {
          const pesagem = pesagensDoPeriodo.find(p => p.id === v);
          if (v === "NAO_USAR") mudar({ pesoAcao: "", pesagemId: "", pesoData: "", pesagemRotulo: undefined });
          else mudar({ pesagemId: v, pesoData: pesagem?.data.slice(0, 10) ?? "", pesagemRotulo: pesagem ? `${pesagem.pesoKg} kg · ${formatBRDateISO(pesagem.data)}` : undefined });
        }} obrigatorio invalido={!dados.pesagemId || dataPesagemInvalida || pesagemAusente} desabilitado={carregando} vazio={carregando ? "Carregando…" : "Selecione"}>
          <option value="NAO_USAR">Não usar existente</option>
          {pesagensDoPeriodo.map(p => <option key={p.id} value={p.id}>{formatBRDateISO(p.data)} · {p.pesoKg} kg</option>)}
        </Escolha>
        {erro && <ErroConsulta mensagem={erro} repetir={repetirPeso}/>}
        {!erro && !carregando && !pesagensDoPeriodo.length && <span role="status" className="text-sm">Nenhuma pesagem no período.</span>}
      </>}
    </td>
    <td data-campo="retencaoPlacenta">
      <Escolha rotulo="Retenção de placenta" valor={dados.retencaoPlacenta} mudar={v => mudar(definirRetencao(v))}><option value="SIM">Sim</option><option value="NAO">Não</option></Escolha>
    </td>
    {retencao ? <td data-campo="grauRetencaoPlacenta">
      <Escolha rotulo="Grau de retenção" valor={dados.grauRetencaoPlacenta} mudar={grauRetencaoPlacenta => mudar({ grauRetencaoPlacenta })}>
        {[1, 2, 3].map(g => <option key={g} value={g}>{g}</option>)}
      </Escolha>
    </td> : <td className="pm-inativa" data-dependente="grauRetencaoPlacenta">—</td>}
    {retencao ? <td data-campo="retencaoAcao">
      <Escolha rotulo="Ocorrência sanitária de retenção" valor={dados.retencaoAcao} mudar={v => mudar(definirOcorrencia(v))} vazio="Só informar retenção">
        <option value="CRIAR">Criar ocorrência</option><option value="VINCULAR">Vincular existente</option>
      </Escolha>
    </td> : <td className="pm-inativa">—</td>}
    {criarOcorrencia || vincularOcorrencia ? <td data-vinculo={vincularOcorrencia || undefined} data-campo={criarOcorrencia ? "doencaId" : undefined}>
      {criarOcorrencia ? <Escolha rotulo="Doença da ocorrência" valor={dados.doencaId} mudar={doencaId => mudar({ doencaId, doencaRotulo: doencas.find(d => d.id === doencaId)?.nome })} obrigatorio invalido={!dados.doencaId || doencaAusente} desabilitado={lendoRp} vazio={lendoRp ? "Carregando…" : "Selecione"}>
        {doencas.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
      </Escolha> : <Escolha rotulo="Ocorrência existente" valor={dados.ocorrenciaId} mudar={ocorrenciaId => {
        const o = ocorrenciasDoPeriodo.find(o => o.id === ocorrenciaId);
        mudar({ ocorrenciaId, retencaoData: o?.inicio.slice(0, 10) ?? "", ocorrenciaRotulo: o ? `${o.doenca.nome} · ${formatBRDateISO(o.inicio)}` : undefined });
      }} obrigatorio invalido={!dados.ocorrenciaId || dataOcorrenciaInvalida || ocorrenciaAusente} desabilitado={lendoRp} vazio={lendoRp ? "Carregando…" : "Selecione"}>
        {ocorrenciasDoPeriodo.map(o => <option key={o.id} value={o.id}>{formatBRDateISO(o.inicio)} · {o.doenca.nome}</option>)}
      </Escolha>}
      {erroRp && <ErroConsulta mensagem={erroRp} repetir={repetirRp}/>}
      {!erroRp && !lendoRp && !(criarOcorrencia ? doencas.length : ocorrenciasDoPeriodo.length) && <span role="status" className="text-sm">{criarOcorrencia ? "Nenhuma doença disponível." : "Nenhuma ocorrência no período."}</span>}
    </td> : <td className="pm-inativa">—</td>}
    {criarOcorrencia ? <td data-campo="retencaoData">
      <DatePicker abrirNoCampo aria-label="Início real da ocorrência" value={dados.retencaoData} onChange={retencaoData => mudar({ retencaoData })} min={data || undefined} max={getHojeISO()} required aria-invalid={!dataValida(dados.retencaoData, data)}/>
    </td> : <td className="pm-inativa">—</td>}
  </>;
}
