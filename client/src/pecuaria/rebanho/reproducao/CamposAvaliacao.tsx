import { ChevronDown, ClipboardCheck } from "lucide-react";
import { CamposAptidao, type DadosAptidaoExame, type ConclusaoAptidao } from "./CamposAptidao";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { useEffect, useId, useState, type ReactNode } from "react";
import { rotulosCondutaAvaliacao, rotulosResultadoAvaliacao } from "./visitas-transcricao";
import { classeInput } from "../../../financeiro/PainelCadastro";
import "./campos-avaliacao.css";

type Dados = DadosAptidaoExame & { resultado?: unknown; finalidade?: unknown; sexoFetal?: unknown; conduta?: unknown; realizadoSemDG?: boolean };
export type AlteracaoAvaliacao = { resultadoAptidao?: ConclusaoAptidao | null; retornoAptidaoEm?: string | null; resultado?: string; finalidade?: string; sexoFetal?: string | null; conduta?: string | null; realizadoSemDG?: boolean };
/** Finalidade, observações e conduta são independentes; as siglas da fazenda não são resultados obrigatórios. */
export function CamposAvaliacao({ dados, onChange, secao, identificacao, administrativo, indicacaoExplicita = false, incluirAptidao = true, emModalMatriz = false, dataExame, aposResultado, fixarFinalidade = false, diagnosticoPositivoFixo = false }: {
  dados: Dados;
  indicacaoExplicita?: boolean;
  incluirAptidao?: boolean;
  onChange: (dados: AlteracaoAvaliacao) => void;
  secao?: "resultado" | "conduta" | "detalhes";
  identificacao?: string;
  administrativo?: { status?: string; onChange: (status: "ADIADO" | "NAO_ATENDIDO") => void };
  emModalMatriz?: boolean;
  dataExame?: ReactNode;
  aposResultado?: ReactNode;
  fixarFinalidade?: boolean;
  diagnosticoPositivoFixo?: boolean;
}) {
  const resultado = typeof dados.resultado === "string" ? dados.resultado : "";
  const [realizacao, setRealizacao] = useState(resultado === "NAO_AVALIADO" ? "NAO_REALIZADO" : resultado ? "REALIZADO" : "");
  useEffect(() => { if (resultado) setRealizacao(resultado === "NAO_AVALIADO" ? "NAO_REALIZADO" : "REALIZADO"); }, [resultado]);
  const finalidade = typeof dados.finalidade === "string" && dados.finalidade ? dados.finalidade : ["RECONFIRMACAO", "SEXAGEM"].includes(resultado) ? resultado : "DIAGNOSTICO";
  const conclusao = resultado === "RECONFIRMACAO" ? "POSITIVO" : ["POSITIVO", "NEGATIVO", "INCONCLUSIVO"].includes(resultado) ? resultado : "";
  function mudarConclusao(valor: string) { onChange({ resultado: finalidade === "RECONFIRMACAO" && valor === "POSITIVO" ? "RECONFIRMACAO" : valor, ...(valor === "NEGATIVO" ? { sexoFetal: null } : {}), ...(valor !== "NEGATIVO" && dados.conduta === "IATF" ? { conduta: null } : {}) }); }
  const rotulo = (nome: string) => identificacao ? `${nome} · ${identificacao}` : nome;
  if (secao === "resultado") return (
    <SelectCampo
      aria-label={rotulo("Resultado")}
      className={classeInput}
      value={administrativo && ["ADIADO", "NAO_ATENDIDO"].includes(administrativo.status ?? "") ? administrativo.status : resultado}
      onValueChange={valor => {
        if (administrativo && (valor === "ADIADO" || valor === "NAO_ATENDIDO")) { administrativo.onChange(valor); return; }
        onChange({
          resultado: valor,
          ...(valor === "NAO_AVALIADO" ? { resultadoAptidao: null, retornoAptidaoEm: null } : {}),
          finalidade: valor === "RECONFIRMACAO" ? "RECONFIRMACAO" : valor === "SEXAGEM" ? "SEXAGEM" : "DIAGNOSTICO",
          ...(["NEGATIVO", "NAO_AVALIADO"].includes(valor) ? { sexoFetal: null } : {}),
          ...(valor !== "NEGATIVO" && dados.conduta === "IATF" ? { conduta: null } : {}),
        });
      }}
    >
      <option value="">Selecionar resultado</option>
      {Object.entries(rotulosResultadoAvaliacao).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
      {administrativo && <><option value="ADIADO">Adiado</option><option value="NAO_ATENDIDO">Não atendido</option></>}
    </SelectCampo>
  );
  if (secao === "conduta") return (
    <SelectCampo aria-label={rotulo("Conduta")} className={classeInput}
      value={typeof dados.conduta === "string" ? dados.conduta : ""}
      onValueChange={valor => onChange({ conduta: valor || null })}>
      <option value="">Sem conduta informada</option>
      {Object.entries(rotulosCondutaAvaliacao).filter(([valor]) => valor !== "IATF" || resultado === "NEGATIVO" && !indicacaoExplicita)
        .map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
    </SelectCampo>
  );
  if (secao === "detalhes") return (
    <div className="col-span-full grid min-w-0 gap-3 sm:grid-cols-2">
      {resultado && resultado !== "NAO_AVALIADO" && <>
        <label>Finalidade do exame
          <SelectCampo aria-label={rotulo("Finalidade do exame")} className={classeInput} value={finalidade}
            onValueChange={valor => {
              const nova = valor;
              onChange({ finalidade: nova,
                resultado: resultado === "INCONCLUSIVO" ? "INCONCLUSIVO" : nova === "SEXAGEM" ? "SEXAGEM"
                  : nova === "RECONFIRMACAO" && ["POSITIVO", "SEXAGEM"].includes(resultado) ? "RECONFIRMACAO"
                    : nova === "DIAGNOSTICO" && ["RECONFIRMACAO", "SEXAGEM"].includes(resultado) ? "POSITIVO" : resultado,
              });
            }}>
            <option value="DIAGNOSTICO">Diagnóstico de gestação</option>
            <option value="RECONFIRMACAO">Reconfirmação de gestação conhecida</option>
            <option value="SEXAGEM">Sexagem fetal de gestação conhecida</option>
          </SelectCampo>
        </label>
        {resultado !== "NEGATIVO" && <label>Sexo fetal {resultado === "SEXAGEM" ? "(obrigatório)" : "(se observado)"}
          <SelectCampo aria-label={rotulo("Sexo fetal")} className={classeInput}
            value={typeof dados.sexoFetal === "string" ? dados.sexoFetal : ""}
            onValueChange={valor => onChange({ sexoFetal: valor || null })}>
            <option value="">Não informado</option><option value="F">Fêmea</option><option value="M">Macho</option>
          </SelectCampo>
        </label>}
      </>}
      {incluirAptidao && resultado && resultado !== "NAO_AVALIADO" && <CamposAptidao dados={dados} onChange={onChange}/>}
    </div>
  );
  if (emModalMatriz) return <CamposAvaliacaoMatriz dados={dados} onChange={onChange}
    incluirAptidao={incluirAptidao} dataExame={dataExame} aposResultado={aposResultado}
    fixarFinalidade={fixarFinalidade} diagnosticoPositivoFixo={diagnosticoPositivoFixo}/>;
  return <div className="grid gap-3">
    <label>Atendimento<SelectCampo className={classeInput} value={realizacao} onValueChange={valor => { setRealizacao(valor); onChange(valor === "NAO_REALIZADO" ? { resultado: "NAO_AVALIADO", resultadoAptidao: null, retornoAptidaoEm: null, sexoFetal: null, ...(dados.conduta === "IATF" ? { conduta: null } : {}) } : { resultado: "", finalidade }); }}><option value="">Informe o atendimento</option><option value="REALIZADO">Exame realizado</option><option value="NAO_REALIZADO">Exame não realizado</option></SelectCampo></label>
    {realizacao === "REALIZADO" && <>
      <label>Finalidade do exame<SelectCampo className={classeInput} value={finalidade} onValueChange={valor => onChange({ finalidade: valor, resultado: valor === "SEXAGEM" ? "SEXAGEM" : "", ...(dados.conduta === "IATF" ? { conduta: null } : {}) })}><option value="DIAGNOSTICO">Diagnóstico de gestação</option><option value="RECONFIRMACAO">Reconfirmação de gestação conhecida</option><option value="SEXAGEM">Sexagem fetal de gestação conhecida</option></SelectCampo></label>
      {finalidade === "SEXAGEM" && <label>Resultado da sexagem<SelectCampo className={classeInput} value={resultado} onValueChange={valor => onChange({ resultado: valor, ...(valor === "INCONCLUSIVO" ? { sexoFetal: null } : {}) })}><option value="SEXAGEM">Sexo observado</option><option value="INCONCLUSIVO">Inconclusivo</option></SelectCampo></label>}{finalidade !== "SEXAGEM" && <label>Conclusão sobre a gestação<SelectCampo className={classeInput} value={conclusao} onValueChange={valor => mudarConclusao(valor)}><option value="">Informe a conclusão</option><option value="POSITIVO">Gestação confirmada</option><option value="NEGATIVO">Gestação não confirmada</option><option value="INCONCLUSIVO">Inconclusivo</option></SelectCampo></label>}
      {conclusao !== "NEGATIVO" && <label>Sexo fetal {resultado === "SEXAGEM" ? "(obrigatório)" : "(se observado)"}<SelectCampo className={classeInput} value={typeof dados.sexoFetal === "string" ? dados.sexoFetal : ""} onValueChange={valor => onChange({ sexoFetal: valor || null })}><option value="">Não informado</option><option value="F">Fêmea</option><option value="M">Macho</option></SelectCampo></label>}
    </>}
    {realizacao === "REALIZADO" && <CamposAptidao dados={dados} onChange={onChange}/>}
    <label>Conduta<SelectCampo className={classeInput} value={typeof dados.conduta === "string" ? dados.conduta : ""} onValueChange={valor => onChange({ conduta: valor || null })}><option value="">Sem conduta informada</option><option value="AGUARDAR">Aguardar / organizar retorno</option>{resultado === "NEGATIVO" && !indicacaoExplicita && <option value="IATF">Indicar protocolo IATF</option>}<option value="DESCARTE">Restringir reprodução / descarte</option></SelectCampo></label>
  </div>;
}

function CamposAvaliacaoMatriz({ dados, onChange, incluirAptidao, dataExame, aposResultado, fixarFinalidade, diagnosticoPositivoFixo }: {
  dados: Dados;
  onChange: (dados: AlteracaoAvaliacao) => void;
  incluirAptidao: boolean;
  dataExame?: ReactNode;
  aposResultado?: ReactNode;
  fixarFinalidade: boolean;
  diagnosticoPositivoFixo: boolean;
}) {
  const nomeResultado = useId();
  const resultado = typeof dados.resultado === "string" ? dados.resultado : "";
  const somenteAptidao = dados.realizadoSemDG === true;
  const [atendimento, setAtendimento] = useState(
    resultado === "NAO_AVALIADO" && !somenteAptidao ? "NAO_REALIZADO" : "REALIZADO",
  );
  useEffect(() => {
    if (resultado) setAtendimento(resultado === "NAO_AVALIADO" && !somenteAptidao ? "NAO_REALIZADO" : "REALIZADO");
  }, [resultado, somenteAptidao]);
  const realizado = atendimento === "REALIZADO";
  const finalidade = typeof dados.finalidade === "string" && dados.finalidade ? dados.finalidade : "DIAGNOSTICO";
  const sexagemIsolada = finalidade === "SEXAGEM";
  const opcoes = sexagemIsolada
    ? [["SEXAGEM", "Sexo observado"], ["INCONCLUSIVO", "Inconclusivo"]]
    : [[finalidade === "RECONFIRMACAO" ? "RECONFIRMACAO" : "POSITIVO", "Positivo"], ["NEGATIVO", "Negativo"], ["INCONCLUSIVO", "Inconclusivo"]];
  const limparConclusao = { sexoFetal: null, resultadoAptidao: null, retornoAptidaoEm: null, conduta: null };
  const sexoVisivel = ["POSITIVO", "RECONFIRMACAO", "SEXAGEM"].includes(resultado);

  return <div className="repro-modal-campos-avaliacao">
    <div className="modal-terrano-grade">
      {dataExame}
      {diagnosticoPositivoFixo ? <dl className="situacao-diagnostico">
        <dt>Diagnóstico de gestação</dt><dd>Positivo</dd>
      </dl> : <label>Atendimento
        <SelectCampo className={classeInput} value={atendimento} onValueChange={valor => {
          setAtendimento(valor);
          onChange({ ...limparConclusao, resultado: valor === "NAO_REALIZADO" ? "NAO_AVALIADO" : "", realizadoSemDG: false });
        }}>
          <option value="REALIZADO">Exame realizado</option>
          <option value="NAO_REALIZADO">Exame não realizado</option>
        </SelectCampo>
      </label>}
    </div>
    {realizado && <>
      {!diagnosticoPositivoFixo && !fixarFinalidade && <label>Finalidade do exame
        <SelectCampo className={classeInput} value={somenteAptidao ? "APTIDAO" : finalidade} onValueChange={valor => {
          const aptidao = valor === "APTIDAO";
          onChange({ ...limparConclusao, finalidade: aptidao ? "DIAGNOSTICO" : valor, resultado: aptidao ? "NAO_AVALIADO" : "", realizadoSemDG: aptidao });
        }}>
          <option value="DIAGNOSTICO">Diagnóstico de gestação</option>
          <option value="APTIDAO">Avaliação de aptidão</option>
          <option value="RECONFIRMACAO">Reconfirmação com sexagem opcional</option>
          {sexagemIsolada && <option value="SEXAGEM">Sexagem fetal de gestação conhecida</option>}
        </SelectCampo>
      </label>}
      {!diagnosticoPositivoFixo && !somenteAptidao && <fieldset className="repro-avaliacao-resultado">
        <legend>Resultado</legend>
        <div className="repro-avaliacao-opcoes">
          {opcoes.map(([valor, rotulo]) => <label key={valor}>
            <input type="radio" name={nomeResultado} value={valor} checked={resultado === valor}
              onChange={() => onChange({ resultado: valor, sexoFetal: null, ...(dados.conduta === "IATF" ? { conduta: null } : {}) })}/>
            {rotulo}
          </label>)}
        </div>
      </fieldset>}
      {!somenteAptidao && sexoVisivel && <label>{sexagemIsolada ? "Sexo fetal observado" : "Sexagem fetal (opcional)"}
        <SelectCampo className={classeInput} value={typeof dados.sexoFetal === "string" ? dados.sexoFetal : ""}
          onValueChange={valor => onChange({ sexoFetal: valor || null })}>
          <option value="">{sexagemIsolada ? "Selecione o sexo fetal" : "Não observado"}</option>
          <option value="F">Fêmea</option>
          <option value="M">Macho</option>
        </SelectCampo>
      </label>}
      {somenteAptidao && <CamposAptidao dados={dados} onChange={onChange} conclusaoPrincipal/>}
    </>}
    {aposResultado}
    {realizado && !somenteAptidao && resultado && incluirAptidao && <details className="repro-painel-opcional">
      <summary><ClipboardCheck aria-hidden="true"/>Aptidão reprodutiva<ChevronDown aria-hidden="true"/></summary>
      <div><CamposAptidao dados={dados} onChange={onChange}/></div>
    </details>}
  </div>;
}
