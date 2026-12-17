import { Paginacao } from "../ui";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../financeiro/financeiro-ui";
import { classeInput } from "../../../financeiro/PainelCadastro";
import { escreverCustos, obterPreparatorios, type CustosDTO } from "./api";
import { SelectCampo } from "@/financeiro/SelectCampo";

type Candidato = Awaited<ReturnType<typeof obterPreparatorios>>["itens"][number];
type Props = {
  estatico: boolean;
  portalEnvio?: HTMLElement | null;
  emModal?: boolean;
  aoMudarPaginaVinculos?:(pagina:number)=>void;
  dados: CustosDTO | null;
  visivel: boolean;
  propriedadeId: number;
  tentativaId: string;
  chave: string;
  ocupado: boolean;
  motivo: string;
  aoMudarMotivo: (motivo: string) => void;
  aoAlterar: () => void;
  aoErro: (erro: string) => void;
  gravar: (acao: () => Promise<unknown>) => Promise<void>;
};

export function VinculosPreparatorios({ estatico, portalEnvio, emModal, dados, aoMudarPaginaVinculos,visivel, propriedadeId, tentativaId, chave, ocupado, motivo, aoMudarMotivo, aoAlterar, aoErro, gravar }: Props) {
  const formulario = useId();
  const [candidatos, setCandidatos] = useState<Candidato[]>([]);
  const [paginada,setPaginada]=useState({total:0,pagina:1,porPagina:10});
  const [preparo, setPreparo] = useState("");
  const [modo, setModo] = useState("INTEGRAL");
  const [material, setMaterial] = useState("");
  const [servico, setServico] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erroConsulta, setErroConsulta] = useState("");
  const sequencia = useRef(0);
  const consultaIniciada = useRef(false);
  useEffect(() => () => { sequencia.current++; consultaIniciada.current = false; }, []);

  const carregarPreparos = useCallback(async (pagina=1) => {
    const pedido = ++sequencia.current;
    setCarregando(true);
    setErroConsulta("");
    try {
      const r = await obterPreparatorios(tentativaId, propriedadeId,pagina);
      if (pedido === sequencia.current) {setCandidatos(r.itens);setPaginada({total:r.total??r.itens.length,pagina:r.pagina??1,porPagina:r.porPagina??10});setPreparo("");}
    } catch (e) {
      if (pedido === sequencia.current) {
        const mensagem = e instanceof Error ? e.message : String(e);
        if (estatico) setErroConsulta(mensagem);
        else aoErro(mensagem);
      }
    } finally {
      if (pedido === sequencia.current) setCarregando(false);
    }
  }, [aoErro, estatico, propriedadeId, tentativaId]);

  useEffect(() => {
    if (estatico && visivel && !consultaIniciada.current) {
      consultaIniciada.current = true;
      void carregarPreparos();
    }
  }, [carregarPreparos, estatico, visivel]);

  if (!visivel || !dados) return null;
  const titulo = "Vincular preparatório à tentativa";
  const envio = <Button type="submit" form={formulario} disabled={ocupado || (estatico && (carregando || !preparo))}>Confirmar vínculo</Button>;
  const conteudo = <>
    {estatico && carregando && <p role="status">Consultando preparatórios…</p>}
    {erroConsulta && <div role="alert" className="flex flex-wrap items-center gap-3"><p>{erroConsulta}</p><Button secondary onClick={() => void carregarPreparos(paginada.pagina)}>Tentar consultar preparatórios novamente</Button></div>}
    {emModal && !carregando && !erroConsulta && !candidatos.length && <p className="text-sm text-ink-3">Nenhum preparatório disponível para vincular.</p>}
    <form id={formulario} className="mt-3 grid gap-3" onChange={aoAlterar} onSubmit={e => {
      e.preventDefault();
      const f = candidatos.find(f => `${f.tipo}:${f.id}` === preparo);
      if (!f || ocupado) return;
      void gravar(() => escreverCustos("/preparatorios", { chave, propriedadeId, tentativaId, tipo: f.tipo, fonteId: f.id, modo, ...modo === "PARCELA" ? { valorMaterial: material || null, valorServico: servico || null } : {}, motivo }, propriedadeId));
    }}><fieldset className="grid gap-3" disabled={ocupado}>
      <label>Preparatório<SelectCampo required className={classeInput} value={preparo} onValueChange={valor => { setPreparo(valor); aoAlterar(); }}>
        <option value="">Selecione um fato realizado</option>{candidatos.map(f => <option key={`${f.tipo}:${f.id}`} value={`${f.tipo}:${f.id}`}>{f.data} · {f.descricao}</option>)}
      </SelectCampo></label>
      <Paginacao paginaAtual={paginada.pagina} totalPaginas={Math.max(1,Math.ceil(paginada.total/10))} totalItens={paginada.total} itensPorPagina={10} onPaginaChange={p=>void carregarPreparos(p)} rotulo="candidatos" idSelect="custos-candidatos-preparo"/>
      <label className="relative">Atribuição<SelectCampo className={classeInput} value={modo} onValueChange={valor => { setModo(valor); aoAlterar(); }}>
        <option value="INTEGRAL">Integral, exclusiva desta tentativa</option><option value="PARCELA">Parcelas explícitas compartilhadas</option>
      </SelectCampo></label>
      {modo === "PARCELA" && <>
        <label>Parcela do material (R$)<input className={classeInput} type="number" min="0" step="0.01" value={material} onChange={e => setMaterial(e.target.value)} /></label>
        <label>Parcela do Serviço (R$)<input className={classeInput} type="number" min="0" step="0.01" value={servico} onChange={e => setServico(e.target.value)} /></label>

      </>}
      <label>Motivo do vínculo<textarea className={classeInput} required minLength={5} maxLength={500} value={motivo} onChange={e => aoMudarMotivo(e.target.value)} /></label>
      {portalEnvio ? createPortal(envio, portalEnvio) : envio}
    </fieldset></form>
    {dados.atribuicoesPreparos.flatMap(a => a.vinculos.filter(v => v.tentativaId === tentativaId).map(v => <div key={v.id} className="mt-2">
      <span>{a.descricao} · {v.modo}</span>
      <Button secondary disabled={ocupado} onClick={() => {
        if (motivo.trim().length < 5) {
          aoErro("Informe o motivo do encerramento no campo Motivo do vínculo.");
          return;
        }
        void gravar(() => escreverCustos(`/preparatorios/${v.id}/encerramento`, { chave, propriedadeId, motivo }, propriedadeId));
      }}>Encerrar vínculo com motivo</Button>
    </div>))}
    {dados.atribuicoesPaginadas&&aoMudarPaginaVinculos&&<Paginacao paginaAtual={dados.atribuicoesPaginadas.pagina} totalPaginas={Math.max(1,Math.ceil(dados.atribuicoesPaginadas.total/10))} totalItens={dados.atribuicoesPaginadas.total} itensPorPagina={10} onPaginaChange={aoMudarPaginaVinculos} rotulo="vínculos" idSelect="custos-vinculos-preparo"/>}
  </>;
  return estatico ? <section className="space-y-3" aria-label={titulo}>{!emModal && <h4 className="font-semibold">{titulo}</h4>}{conteudo}</section>
    : <details onToggle={e => { if (e.currentTarget.open && !candidatos.length) void carregarPreparos(); }}>
      <summary className="cursor-pointer font-semibold">{titulo}</summary>{conteudo}
    </details>;
}
