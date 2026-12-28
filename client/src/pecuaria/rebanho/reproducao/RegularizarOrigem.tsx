import { Link2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { reqV4 } from "./api";
import { Paginacao } from "../ui";
import { SelectCampo } from "@/financeiro/SelectCampo";
type Substituto = { id: string; descricao: string; versao?: string };
export type EventoRegularizacao = { acao?: string; destinoConsumo?: string | null };
export function consumoMantidoUltimaAnulacao(historico?: EventoRegularizacao[]) {
  return [...(historico ?? [])].reverse().find(e => e.acao === "FATO_ANULADO")?.destinoConsumo === "MANTER_CONSUMO";
}
export function RegularizarOrigem({path, propriedadeId, consumoMantido, reabrirPermitido = true, aplicacaoAvulsa = false, onMudou}: {path:string;propriedadeId:number;consumoMantido:boolean;reabrirPermitido?:boolean;aplicacaoAvulsa?:boolean;onMudou:()=>Promise<void>}) {
  const [aberto,setAberto]=useState(false), [motivo,setMotivo]=useState(""), [fatoId,setFatoId]=useState("");
  const [acao,setAcao]=useState("ENCERRAR_SEM_SUBSTITUICAO"), [ciencia,setCiencia]=useState(false);
  const [erro,setErro]=useState<string|null>(null), [ocupado,setOcupado]=useState(false);
  const [chave,setChave]=useState(()=>crypto.randomUUID());
  const [substitutos, setSubstitutos] = useState<Substituto[]>([]);
  const [pagina,setPagina]=useState(1),[busca,setBusca]=useState(""),[total,setTotal]=useState(0);
  const [selecionado,setSelecionado]=useState<Substituto|null>(null);
  useEffect(()=>{setAberto(false);setFatoId("");setSelecionado(null);setPagina(1);setBusca("");},[path,propriedadeId]);
  const [carregando, setCarregando] = useState(false);
  const [erroConsulta, setErroConsulta] = useState<string|null>(null);
  const [revisao, setRevisao] = useState(0);
  useEffect(() => {
    if (!aberto || acao !== "VINCULAR_SUBSTITUTO") return;
    let vigente = true;
    setCarregando(true); setErroConsulta(null); setSubstitutos([]);
    reqV4<{itens:Substituto[];total:number;pagina:number;porPagina:number}>(path.replace(/\/regularizacao$/, "/substitutos") + `?${new URLSearchParams({propriedadeId:String(propriedadeId),paginado:"true",pagina:String(pagina),porPagina:"10",busca})}`, undefined, "GET", propriedadeId)
      .then(r => { if (vigente) {setSubstitutos(r.itens);setTotal(r.total);setPagina(r.pagina);} })
      .catch(e => { if (vigente) setErroConsulta(e.message); })
      .finally(() => { if (vigente) setCarregando(false); });
    return () => { vigente = false; };
  }, [aberto, acao, path, propriedadeId, revisao, pagina, busca]);
  const semSubstituto = acao === "VINCULAR_SUBSTITUTO" && (carregando || !!erroConsulta || !selecionado || selecionado.id!==fatoId);
  return <><Button secondary onClick={()=>{setChave(crypto.randomUUID());setMotivo("");setCiencia(false);setErro(null);setAcao(aplicacaoAvulsa ? "VINCULAR_SUBSTITUTO" : "ENCERRAR_SEM_SUBSTITUICAO");setFatoId("");setSelecionado(null);setPagina(1);setBusca("");setAberto(true);}}>{aplicacaoAvulsa ? "Regularizar administração" : "Regularizar origem do fato anulado"}</Button>
    {aberto && <PainelCadastro icon={Link2} aberto titulo={aplicacaoAvulsa ? "Regularizar administração" : "Regularizar origem"} onFechar={()=>setAberto(false)} bloqueado={ocupado}
      rodape={<><Button type="submit" form={`regularizar-${chave}`} disabled={ocupado || semSubstituto}>Confirmar regularização</Button></>}>
      <form id={`regularizar-${chave}`} className="grid gap-4" onChange={()=>setChave(crypto.randomUUID())} onSubmit={e=>{
        e.preventDefault();
        if (semSubstituto || ocupado) return;
        setOcupado(true);setErro(null);
        reqV4(path,{propriedadeId,chave,motivo,acao,...(acao === "REABRIR" ? {cienciaNaoExecutado:ciencia}:{}),...(acao === "VINCULAR_SUBSTITUTO"?{fatoId}:{}),...(aplicacaoAvulsa ? { versaoSubstituta: selecionado?.versao } : {})}, "POST", propriedadeId)
          .then(async()=>{setAberto(false);await onMudou();}).catch(e=>setErro(e.message)).finally(()=>setOcupado(false));
      }}>
        <ErrorBox erro={erro}/>{aplicacaoAvulsa && <p>Confira o registro clínico da mesma dose, do mesmo animal e dia. O consumo permanece no documento anulado. A nova evidência determina as carências.</p>}
        {consumoMantido && !aplicacaoAvulsa && <p className="text-sm">Consumo mantido: a origem não pode ser reaberta.</p>}
        {!aplicacaoAvulsa && <label>Ação<SelectCampo className={classeInput} value={acao} onValueChange={(valor) =>{setAcao(valor);setFatoId("");setSelecionado(null);setPagina(1);}}><option value="ENCERRAR_SEM_SUBSTITUICAO">Encerrar sem substituição</option><option value="REABRIR" disabled={consumoMantido || !reabrirPermitido}>Reabrir pendência</option><option value="VINCULAR_SUBSTITUTO">Vincular fato substituto comprovado</option></SelectCampo></label>}
        {acao === "REABRIR" && <label><input type="checkbox" required checked={ciencia} onChange={e=>setCiencia(e.target.checked)}/> Confirmo que o procedimento não foi executado fisicamente.</label>}
        {acao === "VINCULAR_SUBSTITUTO" && <>
          <label>Buscar procedimento<input className={classeInput} value={busca} onChange={e=>{setBusca(e.target.value);setPagina(1);}} /></label>
          {carregando && <p role="status">Consultando fatos disponíveis…</p>}
          <ErrorBox erro={erroConsulta}/>
          {erroConsulta && <Button secondary onClick={()=>setRevisao(v=>v+1)}>Tentar consulta novamente</Button>}
          {!carregando && !erroConsulta && !substitutos.length && <p>{aplicacaoAvulsa
            ? "Nenhuma aplicação compatível encontrada. Confira o medicamento e a data. Se precisar documentar a dose, use Origem não localizada, justifique com a referência do registro anulado e não faça nova saída."
            : "Nenhum fato substituto compatível disponível. Registre o procedimento comprovado antes de vinculá-lo."}</p>}
          <label>Fato substituto comprovado<SelectCampo className={classeInput} disabled={carregando || !!erroConsulta} value={substitutos.some(s=>s.id===fatoId)?fatoId:""} onValueChange={(valor) =>{setFatoId(valor);setSelecionado(substitutos.find(s=>s.id===valor)??null);}}>
            <option value="">Selecione o procedimento registrado</option>
            {substitutos.map(s=><option key={s.id} value={s.id}>{s.descricao}</option>)}
          </SelectCampo></label>
          {!erroConsulta&&total>10&&<Paginacao paginaAtual={pagina} totalPaginas={Math.max(1,Math.ceil(total/10))} totalItens={total} itensPorPagina={10} onPaginaChange={setPagina} rotulo="fatos substitutos" idSelect="pagina-substitutos"/>}
          {selecionado&&<p role="status">Fato selecionado: <strong>{selecionado.descricao}</strong></p>}
          
        </>}
        <label>{aplicacaoAvulsa ? "Motivo e evidência conferida" : "Motivo"}<textarea required minLength={5} className={classeInput} value={motivo} onChange={e=>setMotivo(e.target.value)}/></label>
      </form>
    </PainelCadastro>}
  </>;
}
