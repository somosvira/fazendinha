import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { useEffect, useState } from "react";
import { Button, ErrorBox, Panel } from "../../../financeiro/financeiro-ui";
import { EsqueletoTabela } from "../../../components/Esqueleto";
import { formatBRDateISO } from "../../../lib/hoje";
import { reqV4, type PainelReprodutivo } from "./api";
import { IdentificacaoReproducao, LinkReproducao } from "./ConsultaReproducaoUI";
import { ICONES_TABELA } from "../../../components/iconesTabela";
import { situacaoPrevisaoParto } from "./previsao-parto-api";

/** Previsão pertence à gestação vigente; nunca deriva da data de um parto realizado. */
export function PartosPrevistos({ propriedadeId, onRegistrar }: { propriedadeId: number; onRegistrar?: (animalId: string, painel: PainelReprodutivo) => void }) {
  const [consulta, setConsulta] = useState<{ sitio: number; painel: PainelReprodutivo } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [revisao, setRevisao] = useState(0);
  useEffect(() => {
    let ativo = true;
    setErro(null); setCarregando(true);
    void reqV4<PainelReprodutivo>("/reproducao", undefined, "GET", propriedadeId)
      .then(painel => { if (ativo) setConsulta({sitio:propriedadeId,painel}); })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível consultar as previsões de parto."); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [propriedadeId, revisao]);
  const animais = consulta?.sitio === propriedadeId ? (consulta.painel.animais ?? []).filter(a => a.situacao === "GESTANTE" && a.gestacao?.status === "VALIDO" && !a.gestacao.encerradaEm).sort((a,b) => (a.gestacao?.previsaoParto ?? "9999").localeCompare(b.gestacao?.previsaoParto ?? "9999") || a.brinco.localeCompare(b.brinco)) : [];
  return <Panel><section aria-label="Partos previstos"><header className="repro-consulta-titulo"><h2>Partos previstos</h2></header><ErrorBox erro={erro}/>{erro && <Button secondary onClick={() => setRevisao(v => v + 1)}>Consultar previsões novamente</Button>}{carregando ? <EsqueletoTabela label="Carregando previsões de parto"/> : !erro && <>{animais.length ? <ConsultaOperacional icone={ICONES_TABELA.parto} rotulo="Previsões de parto" itens={animais} chaveDe={a => a.animalId} colunas={[
    {chave:"matriz",titulo:"Matriz",principal:true,larguraFlexivel:true,larguraMinima:180,celula:a=><IdentificacaoReproducao id={a.animalId} brinco={a.brinco} nome={a.nome} sitio={propriedadeId}/>},
    {chave:"previsao",titulo:"Previsão de parto",larguraMinima:160,celula:a=>a.gestacao?.previsaoParto ? <><span>{formatBRDateISO(a.gestacao.previsaoParto)}</span><small className="block text-ink-3">{situacaoPrevisaoParto(a.gestacao.previsaoParto).texto}</small></> : "Não informada"},
    {chave:"acao",titulo:"Ações",acoes:true,larguraMinima:150,celula:a=><div className="flex flex-wrap items-center gap-2">
      <LinkReproducao botao sitio={propriedadeId} href={`/pecuaria/rebanho/animais/${encodeURIComponent(a.animalId)}#reproducao`}>Ver gestação</LinkReproducao>
      {onRegistrar && consulta && <Button secondary onClick={() => onRegistrar(a.animalId, consulta.painel)}>Registrar parto</Button>}
    </div>},
  ]}/> : <p className="p-4 text-sm text-muted-foreground">Nenhuma gestação vigente no sítio consultado.</p>}</>}</section></Panel>;
}
