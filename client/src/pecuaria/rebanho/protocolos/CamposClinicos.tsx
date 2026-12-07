import { origemTentativaVazia } from "../reproducao/origem-tentativa";
import { CampoResponsavel, comoResponsavel } from "../components/CampoResponsavel";
import { CamposOrigemTentativa, OpcaoComCampos } from "../reproducao/CamposOrigemTentativa";
import { camposExameParaExibicao } from "../sanidade/nomeExame";
import { AvaliacaoContextualCampos, type DadosFormularioContextual } from "../reproducao/AvaliacaoContextualCampos";
import { contextoAvaliacao } from "../reproducao/avaliacao-contextual-api";
import { DatePicker } from "../../../components/DatePicker";
import { CamposAptidao } from "../reproducao/CamposAptidao";
import { useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { classeInput } from "../../../financeiro/PainelCadastro";
import { CamposResultadoExame } from "../sanidade/CamposExame";
import type { TarefaOperacional } from "./api";
import { SeletorClinico } from "./SeletorClinico";
import { obterOpcoesClinicas, type DadosClinicos, type AcompanhamentoClinico } from "./clinica-api";
import { SelectCampo } from "@/financeiro/SelectCampo";
export type TarefaClinica = TarefaOperacional & { acompanhamento?: AcompanhamentoClinico | null; acoes: TarefaOperacional["acoes"] & { reavaliar?: boolean } };
type Props = { tarefa: TarefaOperacional; dados: DadosClinicos; onChange: (patch: Partial<DadosClinicos>) => void; identificacao?: string };
export function CamposTentativaClinica({ tarefa, dados, onChange, identificacao, permiteIdadeEmbriao = true }: Props & { permiteIdadeEmbriao?: boolean }) {
  const [informarServico, setInformarServico] = useState(Boolean(dados.operacaoServicoId));
  const rotulo = (nome: string) => identificacao ? `${nome} · ${identificacao}` : nome;
  function mudarOrigem(origem: DadosClinicos["origem"], tipoTentativa = dados.tipoTentativa) {
    setInformarServico(false);
    onChange({ ...origemTentativaVazia, tipoTentativa, origem, operacaoServicoId: "", touroId: "", touroExternoId: "", cienciaSanitaria: false });
  }
  const servico = (nome: string) => <SeletorClinico tarefaId={tarefa.id} propriedadeId={tarefa.propriedadeId}
    opcao="SERVICO" rotulo={rotulo(nome)} valor={dados.operacaoServicoId}
    onChange={operacaoServicoId => onChange({ operacaoServicoId })} />;

  return <div className="clinica-campos-tentativa grid gap-3">
    <div className="grid gap-3 sm:grid-cols-2">
      <label>{rotulo("Procedimento")}<SelectCampo className={classeInput} value={dados.tipoTentativa}
        onValueChange={valor => mudarOrigem(valor === "COBERTURA" && dados.origem === "ESTOQUE" ? "DOCUMENTADA" : dados.origem, valor as DadosClinicos["tipoTentativa"])}>
        <option value="IA">Inseminação artificial</option>
        <option value="TE">Transferência de embrião</option>
        <option value="COBERTURA">Cobertura</option>
      </SelectCampo></label>
      <label>{rotulo(dados.tipoTentativa === "COBERTURA" ? "Origem do reprodutor" : "Origem do material")}
        <SelectCampo className={classeInput} value={dados.origem} onValueChange={valor => mudarOrigem(valor as DadosClinicos["origem"])}>
          {dados.tipoTentativa !== "COBERTURA" && <option value="ESTOQUE">Estoque do sítio</option>}
          <option value="SERVICO">{dados.tipoTentativa === "COBERTURA" ? "Cobertura incluída no serviço" : "Material incluído no serviço"}</option>
          <option value="DOCUMENTADA">Origem documentada</option>
        </SelectCampo>
      </label>
    </div>
    {permiteIdadeEmbriao && dados.tipoTentativa === "TE" && (
      <label>
        {rotulo("Idade documentada do embrião (dias)")}
        <input className={classeInput} type="number" min={0} max={365} step={1}
          value={dados.idadeEmbriaoDias ?? ""}
          onChange={e => onChange({ idadeEmbriaoDias: e.target.value })} />
      </label>
    )}
    {dados.tipoTentativa === "COBERTURA" && <>
      <label>{rotulo("Cadastro do reprodutor")}<SelectCampo className={classeInput} value={String(dados.reprodutorExterno)}
        onValueChange={valor => onChange({ reprodutorExterno: valor === "true", touroId: "", touroExternoId: "" })}>
        <option value="true">Reprodutor externo</option>
        <option value="false">Animal do rebanho</option>
      </SelectCampo></label>
      <SeletorClinico tarefaId={tarefa.id} propriedadeId={tarefa.propriedadeId} opcao="REPRODUTOR" rotulo={rotulo("reprodutor")}
        valor={dados.reprodutorExterno ? dados.touroExternoId : dados.touroId} externo={dados.reprodutorExterno}
        data={dados.momento.slice(0, 10)}
        onChange={id => onChange(dados.reprodutorExterno ? { touroExternoId: id, touroId: "" } : { touroId: id, touroExternoId: "" })} />
    </>}
    <CamposOrigemTentativa tipo={dados.tipoTentativa} origem={dados.origem} propriedadeId={tarefa.propriedadeId}
      dados={dados} data={dados.momento.slice(0, 10)} onChange={onChange} identificacao={identificacao} />
    {!identificacao && <CampoResponsavel id={`clinico-responsavel-${tarefa.id}`} rotulo="Responsável" classeInput={classeInput} valor={comoResponsavel(dados.responsavel)} onChange={v => onChange({ responsavel: v })} />}
    {dados.origem === "SERVICO" ? servico(dados.tipoTentativa === "COBERTURA" ? "serviço que realizou a cobertura" : "serviço que forneceu o material") : <OpcaoComCampos rotulo={rotulo("Informar serviço contratado")}
      ativo={informarServico} onChange={ativo => {
        setInformarServico(ativo);
        if (!ativo) onChange({ operacaoServicoId: "" });
      }}>{servico("serviço financeiro")}</OpcaoComCampos>}
  </div>;
}
export function CamposAvaliacaoClinica({
  tarefa: t,
  dados: d,
  onChange,
}: Props) {
  const rotulo = (v: string) => `${v} · ${t.animal.brinco}`;
  const [coberturaId, setCoberturaId] = useState("");
  const mudarContextuais = (patch: Partial<DadosFormularioContextual>) => {
    const { sexoFetal, finalidade, ...resto } = patch;
    onChange({
      ...resto,
      ...(sexoFetal !== undefined ? { sexoFetal: sexoFetal ?? "" } : {}),
      ...(finalidade !== undefined
        ? { finalidade: finalidade as DadosClinicos["finalidade"] }
        : {}),
      ...(patch.avaliacaoContextual && !d.avaliacaoContextual
        ? { decisaoIatf: null, retornoEm: "" }
        : {}),
    });
  };
  const acompanhamento = (t as TarefaClinica).acompanhamento;
  const necessidades =
    acompanhamento?.estado === "PENDENTE" ? [acompanhamento] : [];
  async function adotarTipo(id: string) {
    if (id === d.tipoExameId && d.formato?.formatoExameHash) return;
    const pagina = await obterOpcoesClinicas(
      t.id,
      t.propriedadeId,
      "TIPO_EXAME",
      1,
      "",
      id,
    );
    const tipo = pagina.itens.find((v) => v.id === id);
    if (!tipo?.formatoExameHash)
      throw new Error(
        "O tipo de exame do catálogo não está disponível para esta tarefa.",
      );
    onChange({
      tipoExameId: id,
      formato: {
        tipoResultado: tipo.tipoResultado ?? "MULTIPLO",
        campos: tipo.campos,
        versaoFormato: tipo.versaoFormato,
        formatoExameHash: tipo.formatoExameHash,
      },
    });
  }
  return (
    <div className="grid gap-3">
      <AvaliacaoContextualCampos
        propriedadeId={t.propriedadeId}
        contexto={contextoAvaliacao({
          gestacaoId: d.gestacaoId,
          tentativaId: d.tentativaId,
        })}
        dados={d}
        campos={d.formato?.campos ?? []}
        necessidades={necessidades}
        onChange={mudarContextuais}
        onTipoExame={adotarTipo}
        identificacao={t.animal.brinco}
      />
      {!d.avaliacaoContextual && (
        <>
          <label>
            {rotulo("Resultado da avaliação")}
            <SelectCampo
              className={classeInput}
              value={d.resultado}
              onValueChange={(valor) =>
                onChange({
                  resultado: valor,
                  finalidade:
                    valor === "SEXAGEM"
                      ? "SEXAGEM"
                      : valor === "RECONFIRMACAO"
                        ? "RECONFIRMACAO"
                        : valor === "INCONCLUSIVO"
                          ? d.finalidade
                          : "DIAGNOSTICO",
                  decisaoIatf: null,
                  ...(valor === "NEGATIVO" ? { sexoFetal: "" } : {}),
                })
              }
            >
              <option value="">Informe o resultado observado</option>
              <option value="POSITIVO">Gestação confirmada</option>
              <option value="NEGATIVO">Gestação não confirmada</option>
              <option value="INCONCLUSIVO">Inconclusivo</option>
              <option value="RECONFIRMACAO">
                Gestação conhecida reconfirmada
              </option>
              <option value="SEXAGEM">Sexagem de gestação conhecida</option>
            </SelectCampo>
          </label>
          {d.resultado === "NEGATIVO" && (
            <section className="grid gap-3 rounded-lg border border-border p-4">
              <label>
                {rotulo("Indicação para nova IATF")}
                <SelectCampo
                  className={classeInput}
                  value={d.decisaoIatf ?? ""}
                  onValueChange={(valor) =>
                    onChange({
                      decisaoIatf: (valor ||
                        null) as DadosClinicos["decisaoIatf"],
                    })
                  }
                >
                  <option value="">Decidir depois</option>
                  <option value="INDICAR">Indicar para nova IATF</option>
                  <option value="NAO_INDICAR">
                    Não indicar neste atendimento
                  </option>
                </SelectCampo>
              </label>
            </section>
          )}
          <label>
            {rotulo("Finalidade do exame")}
            <SelectCampo
              className={classeInput}
              value={d.finalidade}
              onValueChange={(valor) =>
                onChange({
                  finalidade: valor as DadosClinicos["finalidade"],
                  resultado:
                    d.resultado === "INCONCLUSIVO"
                      ? "INCONCLUSIVO"
                      : valor === "SEXAGEM"
                        ? "SEXAGEM"
                        : valor === "RECONFIRMACAO" &&
                            ["POSITIVO", "SEXAGEM", "RECONFIRMACAO"].includes(
                              d.resultado,
                            )
                          ? "RECONFIRMACAO"
                          : ["SEXAGEM", "RECONFIRMACAO"].includes(d.resultado)
                            ? "POSITIVO"
                            : d.resultado,
                  decisaoIatf: null,
                })
              }
            >
              <option value="DIAGNOSTICO">Diagnóstico</option>
              <option value="RECONFIRMACAO">Reconfirmação</option>
              <option value="SEXAGEM">Sexagem</option>
            </SelectCampo>
          </label>
          {d.formato?.campos && (
            <CamposResultadoExame
              campos={camposExameParaExibicao(d.tipoExameId, d.formato.campos).filter(
                (c) =>
                  !["CONCLUSAO_GESTACIONAL", "SEXO_FETAL"].includes(c.codigo),
              )}
              valores={d.resultados}
              onChange={(resultados) => onChange({ resultados })}
            />
          )}
        </>
      )}
      <SeletorClinico
        tarefaId={t.id}
        propriedadeId={t.propriedadeId}
        opcao="TENTATIVA"
        rotulo={rotulo("tentativa de origem")}
        valor={d.tentativaId}
        onHidratar={opcao => setCoberturaId(opcao.tipo === "COBERTURA" ? opcao.id : "")}
        onChange={(tentativaId, opcao) => {
          setCoberturaId(opcao?.tipo === "COBERTURA" ? tentativaId : "");
          onChange({ tentativaId, previsaoParto: "" });
        }}
      />
      <SeletorClinico
        tarefaId={t.id}
        propriedadeId={t.propriedadeId}
        opcao="GESTACAO"
        rotulo={rotulo("gestação conhecida")}
        valor={d.gestacaoId}
        onChange={(gestacaoId) => onChange({ gestacaoId })}
      />
      <label>
        {rotulo("Motivo de vínculo desconhecido, se necessário")}
        <textarea
          className={classeInput}
          minLength={5}
          maxLength={1000}
          value={d.motivoVinculoDesconhecido}
          onChange={(e) =>
            onChange({ motivoVinculoDesconhecido: e.target.value })
          }
        />
      </label>
      {!d.avaliacaoContextual && d.resultado !== "NEGATIVO" && (
        <label>
          {rotulo("Sexo fetal observado")}
          <SelectCampo
            className={classeInput}
            value={d.sexoFetal}
            onValueChange={(valor) => onChange({ sexoFetal: valor })}
          >
            <option value="">Não informado</option>
            <option value="F">Fêmea</option>
            <option value="M">Macho</option>
          </SelectCampo>
        </label>
      )}
      <label>
        {rotulo("Retorno definido pelo responsável (opcional)")}
        <DatePicker
          className="mt-1.5"
          value={d.retornoEm}
          onChange={(valor) => onChange({ retornoEm: valor })}
        />
      </label>
      {(!d.tentativaId || d.tentativaId === coberturaId) && <label>
        {rotulo("Previsão de parto informada (opcional)")}
        <DatePicker
          className="mt-1.5"
          value={d.previsaoParto}
          onChange={(valor) => onChange({ previsaoParto: valor })}
        />
      </label>}
      {!d.avaliacaoContextual && (
        <CamposAptidao dados={d} onChange={onChange} />
      )}
      <ReavaliacaoClinica tarefa={t} dados={d} onChange={onChange} />
    </div>
  );
}
function ReavaliacaoClinica({ tarefa, dados, onChange }: Props) {
  const t = tarefa as TarefaClinica;
  const [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<string | null>(null);
  if (!t.acoes.reavaliar && t.acompanhamento?.estado !== "PENDENTE") return null;
  async function vincular() {
    if (ocupado) return; setOcupado(true); setErro(null);
    try {
      const pagina = await obterOpcoesClinicas(t.id, t.propriedadeId, "TIPO_EXAME", 1, "", dados.tipoExameId || undefined);
      const demanda = pagina.acompanhamento;
      if (!demanda || demanda.estado !== "PENDENTE") throw new Error("O acompanhamento mudou. Feche o editor e atualize esta tarefa.");
      onChange({ demandaAcompanhamentoId: demanda.id, reavaliacao: true, finalidade: demanda.finalidade as DadosClinicos["finalidade"], tentativaId: demanda.tentativaId ?? "", gestacaoId: demanda.gestacaoId ?? "" });
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { setOcupado(false); }
  }
  return <section className="grid gap-2 border-t border-border pt-3"><p>Há acompanhamento pendente deste animal. A reavaliação cria outro exame e conserva o procedimento anterior.</p><a className="text-sm underline" href={`/pecuaria/reproducao?animalId=${t.animal.id}&participacaoId=${t.participacaoId}&propriedadeId=${t.propriedadeId}`}>Consultar histórico do acompanhamento</a><ErrorBox erro={erro} />{dados.demandaAcompanhamentoId ? <p role="status">Nova avaliação vinculada ao acompanhamento pendente.</p> : <Button secondary type="button" disabled={ocupado} onClick={() => void vincular()}>{ocupado ? "Conferindo acompanhamento…" : "Vincular esta reavaliação"}</Button>}</section>;
}
