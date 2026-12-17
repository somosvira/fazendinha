import { textoIdeagri } from "@/pecuaria/textoIdeagri";
import { ArrowRight, Bell, CalendarCheck, CalendarClock, CalendarDays, Milk, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatBRDateISO } from "@/lib/hoje";
import { MenuAcoesFicha } from "../components/MenuAcoesFicha";
import { rotuloLactacao } from "../lib/lactacao";
import type { ContextoLactacaoFicha } from "../reproducao/AcoesReprodutivas";
import type { LactacaoReprodutiva } from "../reproducao/api";
import { DadoReprodutivo, GradeReprodutiva } from "../reproducao/GradeReprodutiva";
import { PesoSecagemLactacao } from "../reproducao/PesoSecagemLactacao";
import { diferencaDias, type SecagemPrevistaFicha } from "./afericoes-ficha";
import { revisaoLactacaoFicha, tituloLactacaoFicha } from "./AfericoesHistoricoFicha";
import { DialogoProducaoFicha } from "./ModalAfericaoFicha";
import { hojeOperacional } from "./modelo";

export function SituacaoProducaoFicha({ dados, planejamento, proxima, situacaoConsulta, controleDisponivel, propriedadeId, contexto, podeRegistrar, aoRegistrar, aoControle }: {
  dados: ContextoLactacaoFicha | null; planejamento?: SecagemPrevistaFicha | null; proxima?: string | null;
  situacaoConsulta: "carregando" | "indisponivel" | "concluida"; controleDisponivel: boolean;
  propriedadeId?: number | null; contexto?: string; podeRegistrar: boolean; aoRegistrar: () => void; aoControle?: () => void;
}) {
  const [retorno, setRetorno] = useState<HTMLElement | null>(null);
  const lactacoes = dados?.lactacoes ?? [];
  const acoes = dados?.acoes;
  const situacao = dados?.animal?.situacaoProdutiva;
  const atual = lactacoes.find(l => !l.encerradaEm);
  const ultima = lactacoes[0];
  const seca = situacao === "SECA";
  const lactacao = seca ? ultima : atual;
  const encerramento = seca && ultima && !revisaoLactacaoFicha(ultima) ? ultima.encerradaEm : null;
  const anteriorEmRevisao = lactacoes.find(l => !!l.encerradaEm && revisaoLactacaoFicha(l));
  const hoje = hojeOperacional();
  const parto = planejamento?.partoPrevisto ?? (dados?.gestacao?.status === "VALIDO" && !dados.gestacao.encerradaEm ? dados.gestacao.previsaoParto : null);
  const prevista = atual ? planejamento?.data : null;
  const alerta = !!prevista && prevista <= hoje && planejamento?.ativo === true;
  const inicio = lactacao?.inicio;
  const dias = seca ? encerramento ? Math.max(0, diferencaDias(encerramento, hoje)) : null
    : situacao === "LACTANTE" ? dados?.animal?.del ?? null : null;
  const comeco = seca ? encerramento : inicio;
  const marcoFinal = seca ? parto : prevista;
  const duracao = comeco && marcoFinal ? diferencaDias(comeco, marcoFinal) : 0;
  const arco = dias !== null && duracao > 0 ? Math.min(1, dias / duracao) : 0;
  const pontoX = 100 + 89 * Math.sin(2 * Math.PI * arco);
  const pontoY = 100 - 89 * Math.cos(2 * Math.PI * arco);
  const abrirDatas = () => setRetorno(document.activeElement instanceof HTMLElement ? document.activeElement : document.body);
  const executar = (acao: () => void) => { setRetorno(null); acao(); };
  const dataOu = (data: string | null | undefined, alternativa = "Sem previsão") => data ? formatBRDateISO(data) : alternativa;
  const corrigir = (l: LactacaoReprodutiva) => executar(() => acoes?.corrigir(l));
  const secar = () => { if (atual) executar(() => acoes?.encerrar(atual)); };
  const gerenciar = acoes ? <MenuAcoesFicha rotulo="Gerenciar lactação" itens={[
    ...(atual ? [
      { id: "corrigir", rotulo: "Corrigir lactação", onSelect: () => corrigir(atual) },
      ...(atual.partoId && atual.propriedadeId && (!propriedadeId || atual.propriedadeId === propriedadeId)
        ? [{ id: "reverter", rotulo: "Reverter abertura", onSelect: () => executar(() => acoes.reverter(atual)) }] : []),
      { id: "encerrar", rotulo: "Encerrar lactação", onSelect: secar },
    ] : []),
    { id: "historica", rotulo: "Informar lactação histórica", onSelect: () => executar(acoes.informarHistorica) },
  ]}/> : null;
  const primeiraAcao = acoes && anteriorEmRevisao ? { texto: "Conferir secagem", executar: () => corrigir(anteriorEmRevisao) }
    : seca ? { texto: "Resumo da lactação", executar: abrirDatas }
      : alerta && acoes ? { texto: "Registrar secagem", executar: secar }
        : podeRegistrar ? { texto: "Registrar aferição", executar: aoRegistrar }
          : null;
  const prazo = parto ? diferencaDias(hoje, parto) : null;
  const prazoParto = prazo === null ? "Sem previsão" : prazo === 0 ? "Hoje" : prazo < 0 ? `${Math.abs(prazo)} dias em atraso` : `${prazo} dias`;
  const alternativaPlanejamento = situacaoConsulta === "carregando" ? "Consultando…"
    : situacaoConsulta === "indisponivel" ? "Indisponível" : null;
  const aguardaPrimeira = controleDisponivel && !proxima;
  const proximoRotulo = anteriorEmRevisao ? "Lactação anterior"
    : seca ? "Até o parto previsto" : alerta ? "Secagem prevista para" : aguardaPrimeira ? "Primeira aferição" : "Próxima aferição";
  const proximoValor = anteriorEmRevisao ? "Secagem em revisão"
    : seca ? prazoParto : alerta ? prevista === hoje ? "Hoje" : dataOu(prevista) : dataOu(proxima, alternativaPlanejamento ?? (aguardaPrimeira ? "A programar" : "Indisponível"));

  return <section id="lactacao-atual-animal" className="ficha-producao-situacao" aria-label="Situação produtiva">
    <div className="ficha-producao-dial-grupo">
      <header><h2>Situação atual</h2></header>
      <button type="button" className="ficha-producao-dial" onClick={abrirDatas} aria-label={seca ? "Ver datas da secagem" : "Ver datas da lactação"}>
        <svg viewBox="0 0 200 200" aria-hidden="true"><circle r="89" cx="100" cy="100" fill="none" stroke="#cde7e2" strokeWidth="14"/>
          {arco > 0 && <><circle r="89" cx="100" cy="100" pathLength="100" fill="none" stroke="currentColor" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${arco * 100} 100`} transform="rotate(-90 100 100)" />
            <circle cx={pontoX} cy={pontoY} r="5" fill="white"/></>}
        </svg>
        <span className="ficha-producao-dial-texto">
          <span>{seca ? <CalendarDays size={19} aria-hidden="true"/> : <Milk size={19} aria-hidden="true"/>}{seca && dias !== null ? "Seca há" : rotuloLactacao(situacao)}</span>
          <strong>{dias ?? "—"}</strong>
          {dias !== null && <span>{seca ? "dias" : "dias em lactação"}</span>}
        </span>
      </button>
    </div>
    <div className="ficha-producao-datas">
      <button type="button" onClick={abrirDatas}><span>{seca ? "Secagem" : "Início da lactação"}</span><b>{dataOu(seca ? encerramento : inicio, seca && anteriorEmRevisao ? "Em revisão" : "Não informado")}</b></button>
      <button type="button" onClick={abrirDatas}><span>{seca ? "Parto previsto" : "Secagem prevista"}</span><b>{dataOu(seca ? parto : prevista, seca ? "Sem previsão" : alternativaPlanejamento ?? "Sem previsão")}</b></button>
    </div>
    {(seca || atual || anteriorEmRevisao) && <button type="button" className="ficha-producao-proxima" onClick={
      anteriorEmRevisao && acoes ? () => corrigir(anteriorEmRevisao) : !seca && !alerta && podeRegistrar ? aoRegistrar : abrirDatas
    }><span>{alerta ? <Bell size={17} aria-hidden="true"/> : <CalendarClock size={17} aria-hidden="true"/>}{proximoRotulo}</span><b>{proximoValor}</b></button>}
    {primeiraAcao ? <Button className="ficha-producao-acao" onClick={primeiraAcao.executar}>{primeiraAcao.texto}<ArrowRight size={16} aria-hidden="true"/></Button>
      : (acoes || aoControle) && <Button className="ficha-producao-acao" variant="outline" onClick={abrirDatas}>Datas e ações da lactação<ArrowRight size={16} aria-hidden="true"/></Button>}
    {podeRegistrar && primeiraAcao?.executar !== aoRegistrar && <Button className="ficha-producao-acao" variant="outline" onClick={aoRegistrar}><Plus size={16} aria-hidden="true"/>Registrar aferição</Button>}
    {retorno && <DialogoProducaoFicha titulo={seca ? "Resumo da última lactação" : "Datas da lactação"} icone={Milk} contexto={contexto}
      retornoFoco={retorno} onFechar={() => setRetorno(null)} rodape={<>
        <Button variant="outline" onClick={() => setRetorno(null)}>Fechar</Button>
        {aoControle && <Button variant="outline" onClick={() => executar(aoControle)}>Abrir controle individual</Button>}
        {atual && acoes && <Button onClick={secar}><CalendarCheck size={16} aria-hidden="true"/>Registrar secagem</Button>}
      </>}>
      <GradeReprodutiva titulo={seca ? "Lactação encerrada" : atual ? "Lactação em andamento" : "Situação produtiva"} icone={Milk} controle={gerenciar}>
        <DadoReprodutivo rotulo="Início" destaque>{dataOu(inicio, "Não informado")}</DadoReprodutivo>
        {seca && <DadoReprodutivo rotulo="Secagem" destaque>{dataOu(encerramento, anteriorEmRevisao ? "Em revisão" : "Não informada")}</DadoReprodutivo>}
        {seca && inicio && encerramento && <DadoReprodutivo rotulo="Duração">{diferencaDias(inicio, encerramento)} dias</DadoReprodutivo>}
        <DadoReprodutivo rotulo={seca ? "Período seco até hoje" : "Dias em lactação"}>{dias !== null ? `${dias} dias` : "Não informado"}</DadoReprodutivo>
      </GradeReprodutiva>
      {parto && <GradeReprodutiva titulo="Planejamento" icone={CalendarCheck}>
        <DadoReprodutivo rotulo="Previsão de parto">{dataOu(parto)}</DadoReprodutivo>
        {prevista && <><DadoReprodutivo rotulo="Secagem prevista">{dataOu(prevista)}</DadoReprodutivo>
          <DadoReprodutivo rotulo="Antecedência configurada">{planejamento?.antecedenciaDias} dias</DadoReprodutivo></>}
      </GradeReprodutiva>}
      {lactacoes.map((l, i) => l.encerradaEm && <GradeReprodutiva key={l.id} titulo={tituloLactacaoFicha(l, i)} icone={CalendarDays}>
        <DadoReprodutivo rotulo="Início">{dataOu(l.inicio)}</DadoReprodutivo>
        <DadoReprodutivo rotulo="Encerramento">{dataOu(l.encerradaEm)}{revisaoLactacaoFicha(l) && " · Em revisão"}</DadoReprodutivo>
        {l.motivoEncerramento && <DadoReprodutivo rotulo="Motivo" inteiro>{textoIdeagri(l.motivoEncerramento)}</DadoReprodutivo>}
        <DadoReprodutivo rotulo="Peso à secagem" inteiro><PesoSecagemLactacao lactacao={l} podeLancar={!!acoes} onGerenciar={() => executar(() => acoes?.pesoSecagem(l))}/></DadoReprodutivo>
        {acoes && <DadoReprodutivo rotulo="Correção" inteiro><Button variant="outline" onClick={() => corrigir(l)}>{revisaoLactacaoFicha(l) ? "Conferir secagem" : "Corrigir lactação"}</Button></DadoReprodutivo>}
      </GradeReprodutiva>)}
    </DialogoProducaoFicha>}
  </section>;
}
