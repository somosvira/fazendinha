import { ConsultaOperacional } from "@/components/ConsultaOperacional";
import { OrdenarConsulta, useOrdenacaoTabela } from "@/financeiro/OrdenarConsulta";
import { useEffect, useState } from "react";
import { Button, ErrorBox, Panel } from "../../../financeiro/financeiro-ui";
import { Skeleton } from "@/components/ui/skeleton";
import { EsqueletoTabela } from "../../../components/Esqueleto";
import { formatBRDateISO } from "../../../lib/hoje";
import { reqV4, type AnimalReprodutivo } from "./api";
import { IdentificacaoReproducao, LinkReproducao } from "./ConsultaReproducaoUI";
import { ICONES_TABELA } from "../../../components/iconesTabela";
import { situacaoPrevisaoParto } from "./previsao-parto-api";

type Matriz = Pick<AnimalReprodutivo, "animalId" | "brinco" | "nome" | "situacao" | "gestacao">;
type Previsoes = { animais: Matriz[] };

/** Previsão pertence à gestação vigente; nunca deriva da data de um parto realizado. */
export function PartosPrevistos({ propriedadeId, onRegistrar, abrindo }: { propriedadeId: number; onRegistrar?: (animalId: string) => void; abrindo?: boolean }) {
  const [consulta, setConsulta] = useState<{ sitio: number; painel: Previsoes } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [revisao, setRevisao] = useState(0);
  useEffect(() => {
    let ativo = true;
    setErro(null); setCarregando(true);
    void reqV4<Previsoes>("/reproducao?recorte=partos-previstos", undefined, "GET", propriedadeId)
      .then(painel => { if (ativo) setConsulta({sitio:propriedadeId,painel}); })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível consultar as previsões de parto."); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [propriedadeId, revisao]);
  const ordem = useOrdenacaoTabela<Matriz>([
    { chave: "matriz", rotulo: "Matriz", tipo: "texto", obter: a => `${a.brinco} ${a.nome ?? ""}` },
    { chave: "previsao", rotulo: "Previsão de parto", tipo: "data", obter: a => a.gestacao?.previsaoParto?.slice(0, 10) },
  ], "previsaoPartosOrdem");
  const controle = ordem.controle.campos.some(c => c.chave === ordem.controle.campo) ? ordem.controle
    : { ...ordem.controle, campo: "previsao", direcao: "asc" as const };
  const animais = consulta?.sitio === propriedadeId ? ordem.ordenar((consulta.painel.animais ?? [])
    .filter(a => a.situacao === "GESTANTE" && a.gestacao?.status === "VALIDO" && !a.gestacao.encerradaEm)
    .sort((a, b) => (a.gestacao?.previsaoParto ?? "9999").localeCompare(b.gestacao?.previsaoParto ?? "9999") || a.brinco.localeCompare(b.brinco))) : [];
  return <Panel><section aria-label="Partos previstos">
    <header className="repro-consulta-titulo flex flex-wrap items-center justify-between gap-3">
      <h2>Partos previstos</h2>
      {carregando ? <Skeleton aria-hidden="true" className="h-10 w-72 max-w-full" />
        : !erro && animais.length > 0 && <OrdenarConsulta controle={controle} />}
    </header>
    <ErrorBox erro={erro} />
    {erro && <Button secondary onClick={() => setRevisao(v => v + 1)}>Consultar previsões novamente</Button>}
    {/* As linhas de previsão têm ações e uma segunda linha de identificação.
        Reserve o espaço antes de mostrar o atalho de registro que vem a seguir. */}
    {carregando ? <EsqueletoTabela label="Carregando previsões de parto" colunas={3} linhas={10} /> : !erro && <>{animais.length ? <ConsultaOperacional icone={ICONES_TABELA.parto} ordenacao={controle} rotulo="Previsões de parto" itens={animais} chaveDe={a => a.animalId} colunas={[
    {chave:"matriz",titulo:"Matriz",principal:true,larguraFlexivel:true,larguraMinima:180,celula:a=><IdentificacaoReproducao id={a.animalId} brinco={a.brinco} nome={a.nome} sitio={propriedadeId}/>},
    {chave:"previsao",titulo:"Previsão de parto",larguraMinima:160,celula:a=>a.gestacao?.previsaoParto ? <><span>{formatBRDateISO(a.gestacao.previsaoParto)}</span><small className="block text-ink-3">{situacaoPrevisaoParto(a.gestacao.previsaoParto).texto}</small></> : "Não informada"},
    {chave:"acao",titulo:"Ações",acoes:true,larguraMinima:150,celula:a=><div className="flex flex-wrap items-center gap-2">
      <LinkReproducao botao sitio={propriedadeId} href={`/pecuaria/rebanho/animais/${encodeURIComponent(a.animalId)}#reproducao`}>Ver gestação</LinkReproducao>
      {onRegistrar && consulta && <Button secondary disabled={abrindo} onClick={() => onRegistrar(a.animalId)}>Registrar parto</Button>}
    </div>},
  ]}/> : <p className="p-4 text-sm text-muted-foreground">Nenhuma gestação vigente no sítio consultado.</p>}</>}</section></Panel>;
}
