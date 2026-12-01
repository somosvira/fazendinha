// Área Leilões: Arremates e vendas (lista + Registrar arremate) e Condomínios (lista + detalhe).
// As subpáginas vivem no pathname (router: isNovoArremate, parseCondominioId).
import { useCallback, useEffect, useState } from "react";
import { usePropriedades } from "../api/propriedades";
import { brl, Button, Empty, ErrorBox, PageHeader, PaginaCarregando, PaginaFinanceira, type ColunaTabela, TabelaFinanceira } from "../financeiro/financeiro-ui";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { isNovoArremate, navegarPara, parseCondominioId, URL_NOVO_ARREMATE } from "../router";
import { buscarCondominio, formatarPct, listarArremates, listarCondominios, opcoesLeiloes, type ArremateResumo, type Condominio, type OpcoesLeiloes } from "./api";
import { AjustarPercentuaisDialog } from "./AjustarPercentuaisDialog";
import { CondominioDetalhe } from "./CondominioDetalhe";
import { ListaCondominios } from "./Condominios";
import { RegistrarArremate } from "./RegistrarArremate";
import "./leiloes.css";

type Permissoes = { podeLancar: boolean; verValores: boolean; podeVerFinanceiro: boolean };

function usePathname() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => { const ouvir = () => setPath(window.location.pathname); window.addEventListener("popstate", ouvir); return () => window.removeEventListener("popstate", ouvir); }, []);
  return path;
}

function useSitioNome() {
  const { data } = usePropriedades();
  const ativa = getPropriedadeAtiva();
  return (data.find((p) => p.id === ativa) ?? data.find((p) => p.principal) ?? data[0])?.nome ?? "nosso sítio";
}

const dataBR = (iso: string) => iso.split("-").reverse().join("/");

export function ArrematesModulo({ podeLancar, verValores }: Permissoes) {
  const path = usePathname();
  const sitioNome = useSitioNome();
  const [arremates, setArremates] = useState<ArremateResumo[] | null>(null);
  const [opcoes, setOpcoes] = useState<OpcoesLeiloes | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(() => { setErro(null); listarArremates().then(setArremates).catch((e: Error) => setErro(e.message)); }, []);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { if (isNovoArremate(path) && !opcoes) opcoesLeiloes().then(setOpcoes).catch((e: Error) => setErro(e.message)); }, [path, opcoes]);

  if (isNovoArremate(path)) {
    if (!podeLancar) return <PaginaFinanceira><Empty>Seu acesso não permite registrar arremates.</Empty></PaginaFinanceira>;
    return <PaginaFinanceira>
      <PageHeader titulo="Registrar arremate" contexto={<button type="button" className="text-sm text-primary underline" onClick={() => navegarPara("/leiloes/arremates")}>Arremates e vendas</button>} />
      <ErrorBox erro={erro} />
      {opcoes ? <RegistrarArremate opcoes={opcoes} sitioNome={sitioNome} onCancelar={() => navegarPara("/leiloes/arremates")}
        onConcluir={(r) => { carregar(); navegarPara(r.condominioId ? `/leiloes/condominios/${r.condominioId}` : "/leiloes/arremates"); }} />
        : !erro && <PaginaCarregando label="Carregando cadastros" />}
    </PaginaFinanceira>;
  }

  const colunas: ColunaTabela<ArremateResumo>[] = [
    { chave: "animal", titulo: "Animal", principal: true, larguraFlexivel: true, larguraMinima: 200, celula: (a) => <span><strong>{a.animal.nome}</strong><small className="block text-ink-3">{a.leilao} · lote {a.lote}</small></span> },
    { chave: "data", titulo: "Data", larguraMinima: 110, celula: (a) => dataBR(a.data) },
    { chave: "leiloeira", titulo: "Leiloeira", larguraMinima: 160, celula: (a) => a.leiloeira },
    { chave: "parte", titulo: "Nossa parte", larguraMinima: 120, celula: (a) => a.condominioId ? formatarPct(a.nossaParte) : "Só nós" },
    ...(verValores ? [
      { chave: "nota", titulo: "Nota cheia", alinhamento: "direita" as const, larguraMinima: 140, celula: (a: ArremateResumo) => brl(a.notaCheia ?? null) },
      { chave: "nosso", titulo: "Nosso valor", alinhamento: "direita" as const, larguraMinima: 140, celula: (a: ArremateResumo) => brl(a.nossoValor ?? null) },
    ] : []),
    { chave: "situacao", titulo: "Situação", larguraMinima: 110, celula: (a) => a.operacao.status === "CANCELADA" ? "Estornado" : "Registrado" },
  ];
  return <PaginaFinanceira>
    <PageHeader titulo="Arremates e vendas" acao={podeLancar ? <Button onClick={() => navegarPara(URL_NOVO_ARREMATE)}>Registrar arremate</Button> : undefined} />
    <ErrorBox erro={erro} />
    {!arremates && !erro ? <PaginaCarregando label="Carregando arremates" />
      : arremates?.length
        ? <TabelaFinanceira rotulo="Arremates" colunas={colunas} itens={arremates} chaveDe={(a) => a.id}
          podeAbrir={(a) => !!a.condominioId} onAbrir={(a) => a.condominioId && navegarPara(`/leiloes/condominios/${a.condominioId}`)} />
        : <Empty acao={podeLancar ? <Button onClick={() => navegarPara(URL_NOVO_ARREMATE)}>Registrar arremate</Button> : undefined}>Nenhum arremate registrado. Registre a compra de um leilão para ver aqui a nota cheia e a nossa parte.</Empty>}
  </PaginaFinanceira>;
}

export function CondominiosModulo({ podeLancar, verValores, podeVerFinanceiro }: Permissoes) {
  const path = usePathname();
  const id = parseCondominioId(path);
  const [lista, setLista] = useState<Condominio[] | null>(null);
  const [situacao, setSituacao] = useState<"ativos" | "encerrados" | "todos">("ativos");
  const [detalhe, setDetalhe] = useState<Condominio | null>(null);
  const [opcoes, setOpcoes] = useState<OpcoesLeiloes | null>(null);
  const [ajustando, setAjustando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => { if (id) return; setErro(null); setLista(null); listarCondominios(situacao).then(setLista).catch((e: Error) => setErro(e.message)); }, [id, situacao]);
  useEffect(() => { if (!id) return; setErro(null); setDetalhe(null); buscarCondominio(id).then(setDetalhe).catch((e: Error) => setErro(e.message)); }, [id]);

  if (id) return <PaginaFinanceira>
    <PageHeader titulo="Condomínio" contexto={<button type="button" className="text-sm text-primary underline" onClick={() => navegarPara("/leiloes/condominios")}>Condomínios</button>} />
    <ErrorBox erro={erro} />
    {aviso && <p role="status" className="mb-3 rounded-lg bg-[var(--fin-positive-bg)] p-3 text-sm">{aviso}</p>}
    {detalhe ? <CondominioDetalhe condominio={detalhe} verValores={verValores} podeLancar={podeLancar} podeVerFinanceiro={podeVerFinanceiro}
      onAjustar={() => { setAviso(null); setAjustando(true); if (!opcoes) opcoesLeiloes().then(setOpcoes).catch((e: Error) => setErro(e.message)); }} />
      : !erro && <PaginaCarregando label="Carregando condomínio" />}
    {ajustando && detalhe && opcoes && <AjustarPercentuaisDialog condominio={detalhe} parceiros={opcoes.parceiros} onFechar={() => setAjustando(false)}
      onSalvo={(novo) => { setDetalhe(novo); setAjustando(false); setAviso("Nova composição salva. A anterior continua no histórico."); }} />}
  </PaginaFinanceira>;

  return <PaginaFinanceira>
    <PageHeader titulo="Condomínios" acao={podeLancar ? <Button onClick={() => navegarPara(URL_NOVO_ARREMATE)}>Registrar arremate</Button> : undefined}
      extra={<label className="text-sm">Situação <select className="ml-1 rounded-lg border border-input bg-card px-2 py-1.5" value={situacao} onChange={(e) => setSituacao(e.target.value as typeof situacao)}><option value="ativos">Ativos</option><option value="encerrados">Encerrados</option><option value="todos">Todos</option></select></label>} />
    <ErrorBox erro={erro} />
    {!lista && !erro ? <PaginaCarregando label="Carregando condomínios" />
      : lista?.length ? <ListaCondominios condominios={lista} verValores={verValores} onAbrir={(c) => navegarPara(`/leiloes/condominios/${c.id}`)} />
        : situacao === "ativos"
          ? <Empty acao={podeLancar ? <Button onClick={() => navegarPara(URL_NOVO_ARREMATE)}>Registrar arremate</Button> : undefined}>Nenhum condomínio ativo. Quando você registrar um arremate com outros sócios, o animal, os percentuais e a nossa parte aparecem aqui. Os encerrados ficam em Situação → Encerrados.</Empty>
          : <Empty>{situacao === "encerrados" ? "Nenhum condomínio encerrado." : "Nenhum condomínio registrado."}</Empty>}
  </PaginaFinanceira>;
}
