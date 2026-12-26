import { ConfirmDialog } from "@/components/ConfirmDialog";
import { criaComDados, LIMITE_CRIAS, type CriaLinha } from "./criasPartoManejo";
import { alterarDados } from "./edicaoPlanilhaParto";
import { CheckCircle2, Plus, RotateCcw, TriangleAlert, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { ConfirmacaoCiencia } from "../../../components/ConfirmacaoCiencia";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { DatePicker } from "../../../components/DatePicker";
import { ErrorBox } from "../../../financeiro/financeiro-ui";
import { getHojeISO } from "../../../lib/hoje";
import { RebanhoApiError } from "../api";
import type { Lote } from "../types";
import { AvisoDataParto, avisoDataParto } from "./AvisoDataParto";
import { StatusParto } from "./StatusParto";
import { CelulasCria, QuantidadeCrias } from "./CelulasCria";
import { CelulasContextoParto } from "./CelulasContextoParto";
import { CelulasPosParto } from "./CelulasPosParto";
import { Escolha, SimNao, Texto } from "../manejo/CamposPlanilha";
import type { DadosParto } from "./PartoCampos";
import { totalColunas, type Extras } from "./TabelaPartos";
import { consultarContextoParto, listarPartosDeclarados } from "./maternidade-api";
import {
  criaPreenchida, dataBR, nomeMatriz, novaCria, novoRascunho, SEM_TENTATIVA, temRegistro, vinculoInicial,
  type Atualizar, type Destinos, type MatrizPartoManejo, type Rascunho,
} from "./rascunhoPartoManejo";

export function LinhaParto({ matriz, numero, pendencia, destacar, onRetirar, rascunho, atualizar, dataComum, propriedadeId, lotes, coletivo, destinos, extras }: {
  coletivo: boolean; numero: number; pendencia?: string; destacar: boolean; onRetirar?: () => void; destinos: Destinos; extras: Extras;
  matriz: MatrizPartoManejo; rascunho: Rascunho; atualizar: Atualizar; dataComum: string; propriedadeId: number; lotes: Lote[];
}) {
  const r = destacar && pendencia ? { ...rascunho, erro: pendencia } : rascunho;
  const data = r.data ?? dataComum;
  const prefixo = useId();
  const [reducao, setReducao] = useState<{ manter: CriaLinha[]; retirar: number[] }>();
  const [revisao, setRevisao] = useState(0);
  const [erroConsulta, setErroConsulta] = useState<{ mensagem: string; repetir: boolean }>();
  const atual = r.dataContexto === data ? r.contexto : undefined;
  useEffect(() => {
    setErroConsulta(undefined);
    if (r.salvo || r.enviado || !data || (atual && r.declaracoes)) return;
    let ativo = true;
    void Promise.all([consultarContextoParto(matriz.animalId, propriedadeId, data), listarPartosDeclarados(matriz.animalId, propriedadeId)]).then(([contexto, declaracoes]) => {
      if (!ativo) return;
      atualizar(antes => ({ contexto, declaracoes, dataContexto: data,
        vinculo: antes.dataContexto === undefined ? vinculoInicial(contexto) : undefined, vinculoManual: false,
        declaracao: undefined,
        secagem: undefined, secagemSitio: undefined,
      }));
    }).catch((e: unknown) => {
      if (!ativo) return;
      setErroConsulta({
        mensagem: e instanceof Error ? e.message : "Não foi possível consultar a matriz.",
        repetir: !(e instanceof RebanhoApiError) || e.status >= 500 || [408, 409, 429].includes(e.status),
      });
    });
    return () => { ativo = false; };
  }, [matriz.animalId, propriedadeId, data, revisao, atual, r.declaracoes, r.enviado, r.salvo]);
  function mudar(alteracao: Partial<Rascunho>) { atualizar({ erro: undefined, ...alteracao }); }
  function mudarDados(campos: Partial<DadosParto>) {
    mudar(alterarDados(r, campos));
  }
  function limpar() {
    mudar({ ...novoRascunho(), data: undefined, pendenciaPosParto: undefined, pesosDeclarados: undefined, observacaoNascimento: undefined, explicacaoAborto: undefined, vinculo: vinculoInicial(r.contexto), vinculoManual: false, declaracao: undefined,
      lactacao: undefined, secagem: undefined, secagemSitio: undefined, previa: undefined, cienciaImpacto: undefined, motivoImpacto: undefined });
  }
  const d = r.dados;
  const registrada = temRegistro(r);
  const mesmaData = r.secagem === "SECAGEM_REAL" && data === r.secagemData;
  const naPagina = !!onRetirar;
  function mudarCrias(manter: CriaLinha[]) {
    const retirar = r.crias.flatMap((c, i) => manter.includes(c) ? [] : [i + 1]);
    if (naPagina && retirar.some(n => criaComDados(r.crias[n - 1]))) {
      setReducao({ manter, retirar });
      return;
    }
    mudar({ crias: manter });
  }
  const colunas = totalColunas(coletivo, extras, naPagina);
  const fixas = naPagina ? 2 : 1;
  const tentativa = atual?.tentativas.find(t => t.id === r.vinculo);
  const genetica = tentativa?.geneticaSnapshot;
  const tituloVinculo = tentativa ? [
    (tentativa.tipo ?? "") + " · " + dataBR(tentativa.data),
    "Mãe genética: " + (genetica?.mae?.nome || genetica?.mae?.brinco || genetica?.mae?.codigo || (tentativa.tipo !== "TE" ? nomeMatriz(matriz) : "Não informada")),
    "Pai genético: " + (genetica?.pai?.nome || genetica?.pai?.brinco || genetica?.pai?.codigo || "Não informado"),
    tentativa.tipo === "TE" && "Receptora: " + nomeMatriz(matriz),
    genetica?.material?.nome, genetica?.material?.partida?.codigo,
    tentativa.tarefa?.execucao?.protocolo?.nome ?? tentativa.tarefa?.nomeSnapshot,
  ].filter(Boolean).join(" · ") : undefined;
  const previsao = atual?.gestacao?.previsaoParto;
  const aviso = atual && avisoDataParto(atual, data);
  const identidade = <><th className="pm-matriz" scope="row" title={[nomeMatriz(matriz), previsao && "Previsão de parto " + dataBR(previsao)].filter(Boolean).join(" · ")}>
    <div><span className="pm-numero">{numero}</span>
      <div><strong>{matriz.brinco}</strong>{matriz.nome && <span>{matriz.nome}</span>}
      </div>
    </div>
    {!registrada && <span className="sr-only">Sem lançamento</span>}
  </th>
    {naPagina && <td className="pm-status">
      <StatusParto brinco={matriz.brinco} propriedadeId={propriedadeId} iniciado={registrada} salvo={!!r.salvo}
        aviso={r.enviado ? undefined : aviso} erro={r.enviado ? "Aguardando confirmação do envio." : erroConsulta?.mensagem ?? pendencia}
        onRetirar={r.salvo || r.enviado ? undefined : onRetirar}
        repetir={erroConsulta?.repetir ? () => setRevisao(v => v + 1) : undefined}/>
    </td>}
  </>;
  return <tbody aria-label={nomeMatriz(matriz)} tabIndex={r.erro ? -1 : undefined}
    data-estado={r.salvo ? "salvo" : r.erro ? "erro" : registrada ? "marcado" : undefined}>
    {r.salvo || r.enviado ? <tr data-indisponivel>{identidade}<td colSpan={colunas - fixas}>
      <div className="pm-mensagem">
      {r.salvo ? <div className="pm-resultado">
        <strong><CheckCircle2 aria-hidden/>Parto registrado</strong>
      {r.salvo.lactacaoAberta && <span>Nova lactação aberta</span>}
      <a className="underline" target="_blank" rel="noopener" href={`/pecuaria/rebanho/animais/${encodeURIComponent(matriz.animalId)}?sitio=${propriedadeId}#reproducao`}>Ver ficha</a>
      {r.salvo.lactacaoAberta && <a className="underline" target="_blank" rel="noopener" href={`/pecuaria/rebanho/animais/${encodeURIComponent(matriz.animalId)}?sitio=${propriedadeId}#producao`}>Ver produção</a>}
    </div>
        : <ErrorBox erro={r.erro ?? "A confirmação ficou pendente. Repita o mesmo envio para recuperar o resultado."}/>}
      </div>
    </td></tr> : <>
      <tr data-matriz={matriz.animalId} data-cria={0}>
        {identidade}
        {naPagina && <QuantidadeCrias r={r} mudar={mudarCrias}/>}
        <CelulasCria indice={0} r={r} mudar={mudar} lotes={lotes} destinos={destinos}/>
        <td data-vinculo>
          <Escolha rotulo="Tentativa compatível" valor={atual ? r.vinculo ?? "" : ""} obrigatorio={registrada}
            titulo={tituloVinculo} vazio={atual ? "Conferir" : erroConsulta ? "Indisponível" : data ? "Consultando…" : "Sem data"}
            desabilitado={!atual} invalido={registrada && !r.vinculo}
            mudar={v => mudar({ vinculo: v || undefined, vinculoManual: !!v && v !== vinculoInicial(atual) })}>
            {atual?.tentativas.map(t => <option key={t.id} value={t.id}>{t.tipo === "COBERTURA" ? "Cob." : t.tipo} · {dataBR(t.data)}</option>)}
            {atual?.tentativaVinculadaForaDoSitio && atual.gestacao?.tentativaId && <option value={atual.gestacao.tentativaId}>Outro sítio</option>}
            {!atual?.gestacao?.tentativaId && <option value={SEM_TENTATIVA}>Sem tentativa</option>}
          </Escolha>
        </td>
        {coletivo && <td data-campo="data">
          <DatePicker abrirNoCampo aria-label="Data desta matriz" value={data} max={getHojeISO()} aria-invalid={registrada && !data}
            onChange={v => mudar({ data: v === dataComum ? undefined : v })}/>
          {r.data !== undefined && <button type="button" className="pm-restaurar" onClick={() => mudar({ data: undefined })}>Usar data comum</button>}
        </td>}
        <CelulasContextoParto r={r} mudar={mudar} data={data} extras={extras} propriedadeId={propriedadeId}/>
        <td data-campo="hora"><Texto hora rotulo="Hora do parto" obrigatorio={mesmaData} invalido={mesmaData && !d.hora} valor={d.hora} mudar={hora => mudarDados({ hora, horarioEstimado: !!hora && d.horarioEstimado })}/></td>
        {d.hora ? <td data-campo="horarioEstimado"><SimNao rotulo="Horário estimado" valor={d.horarioEstimado ? "SIM" : "NAO"}
          mudar={v => mudarDados({ horarioEstimado: v === "SIM" })}/></td> : <td className="pm-inativa" data-dependente="horarioEstimado">—</td>}
        <td data-campo="induzido"><SimNao rotulo="Parto induzido" valor={d.induzido} mudar={induzido => mudarDados({ induzido })}/></td>
        <td data-campo="dificuldade"><SimNao rotulo="Dificuldade no parto" valor={d.dificuldade} mudar={dificuldade => mudarDados({ dificuldade })}/></td>
        <td data-campo="assistenciaDescricao"><Texto rotulo="Assistência" valor={d.assistenciaDescricao} limite={1000} multilinha mudar={assistenciaDescricao => mudarDados({ assistenciaDescricao })}/></td>
        {d.desfecho === "ABORTO" ? <td className="pm-inativa">Ver explicação</td>
          : <td data-campo="observacao"><Texto rotulo="Observações do parto" valor={d.observacao} limite={1000} multilinha mudar={observacao => mudarDados({ observacao })}/></td>}
        <CelulasPosParto dados={d} mudar={mudarDados}
          informarPendencia={pendenciaPosParto => {
            if (r.pendenciaPosParto !== pendenciaPosParto) atualizar({ pendenciaPosParto });
          }} animalId={matriz.animalId} propriedadeId={propriedadeId} data={data}/>
        <td className="pm-acoes">
          {!naPagina && d.desfechoEscolhido && d.desfecho === "NASCIMENTO" && r.crias.length < LIMITE_CRIAS &&
            <button type="button" className="pm-outra-cria" aria-label="Adicionar cria" title="Adicionar outra cria ao mesmo parto (gêmeos)"
              onClick={() => mudar({ crias: [...r.crias, novaCria()] })}><Plus aria-hidden/>Cria</button>}
          {registrada && <button type="button" aria-label="Limpar" title="Limpar linha" onClick={limpar}><RotateCcw aria-hidden/></button>}
          {onRetirar && <button type="button" className="pm-retirar" aria-label={`Retirar ${matriz.brinco} da seleção`}
            title="Retirar da seleção" onClick={onRetirar}><X aria-hidden/></button>}
        </td>
      </tr>
      {r.crias.slice(1).map((c, i) => <tr data-matriz={matriz.animalId} data-cria={i + 1} key={c.animalExistenteId ?? i}>
        <th scope="row" className="pm-matriz"><span className="pm-fixo">{matriz.brinco} · Cria {i + 2}</span></th>
        {naPagina && <><td className="pm-status"/><td className="pm-inativa"/></>}
        <CelulasCria indice={i + 1} r={r} mudar={mudar} lotes={lotes} destinos={destinos}/>
        <td colSpan={colunas - fixas - Number(naPagina) - 7} className="pm-inativa"/>
        <td className="pm-acoes">{!c.animalExistenteId &&
          <button type="button" aria-label={"Remover cria " + (i + 2)} title={"Remover cria " + (i + 2)}
            onClick={() => mudarCrias(r.crias.filter((_, j) => j !== i + 1))}><X aria-hidden/></button>}
        </td>
      </tr>)}
      {reducao && <ConfirmDialog open tone="danger" focoInicial="cancelar" contexto={nomeMatriz(matriz)}
        title={reducao.retirar.length === 1 ? "Remover cria " + reducao.retirar[0] + "?" : "Remover " + reducao.retirar.length + " crias?"}
        message={reducao.retirar.length === 1 ? "Os dados preenchidos para esta cria serão perdidos."
          : "Os dados preenchidos para as crias " + reducao.retirar.join(", ") + " serão perdidos."}
        confirmLabel={reducao.retirar.length === 1 ? "Remover cria" : "Remover crias"} cancelLabel="Manter dados"
        onCancel={() => setReducao(undefined)}
        onConfirm={() => { mudar({ crias: reducao.manter }); setReducao(undefined); }}/>}
      {!naPagina && aviso && <tr className="[--pm-linha:auto]"><td colSpan={colunas}>
        <AvisoDataParto aviso={aviso} propriedadeId={propriedadeId} brinco={matriz.brinco} naPlanilha/>
      </td></tr>}
      {d.desfecho === "ABORTO" && (r.crias.some(criaPreenchida) || r.observacaoNascimento?.trim()) &&
        <tr><td colSpan={colunas}><div className="pm-mensagem" role="status">Ao salvar o aborto, os dados de nascimento desta linha serão ignorados.</div></td></tr>}
      {((!naPagina && (erroConsulta || r.erro)) || r.previa?.exigeConfirmacao) && <tr><td colSpan={colunas}><div className="pm-mensagem">
        {!naPagina && erroConsulta && <ErrorBox erro={erroConsulta.mensagem}/>}
        {!naPagina && erroConsulta?.repetir && <Button type="button" variant="outline" onClick={() => setRevisao(v => v + 1)}>Repetir consulta</Button>}
        {!naPagina && <ErrorBox erro={r.erro ?? null}/>}
        {r.previa?.exigeConfirmacao && <section className="modal-terrano-secao"><h3><TriangleAlert aria-hidden/>Conferir impactos nos protocolos</h3>
          {r.previa.itens.map(i => <div key={i.participacaoId}>{i.protocolo.nome} · {i.efeito} · {i.regras.map(regra => regra.motivo).join("; ")} · {i.tarefas.length} tarefas, {i.automacoes.length} automações</div>)}
          <label className="grid gap-1">Motivo<Input value={r.motivoImpacto ?? ""} onChange={e => mudar({ motivoImpacto: e.target.value })}/></label>
          <ConfirmacaoCiencia id={`${prefixo}-ciencia`} checked={r.cienciaImpacto ?? false} onChange={v => mudar({ cienciaImpacto: v })}>Confirmo os impactos desta ocorrência</ConfirmacaoCiencia>
        </section>}

      </div></td></tr>}
    </>}
  </tbody>;
}
