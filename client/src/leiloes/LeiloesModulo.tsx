// Área Leilões: Arremates e vendas (lista + Registrar arremate) e Condomínios (lista + detalhe).
// As subpáginas vivem no pathname (router: isNovoArremate, parsePropostaId, parseCondominioId).
import { useEffect, useState } from "react";
import { usePropriedades } from "../api/propriedades";
import { SelectCampo } from "../financeiro/SelectCampo";
import { EsqueletoTabela } from "@/components/Esqueleto";
import { brl, Button, Empty, ErrorBox, PageHeader, PaginaCarregando, PaginaFinanceira, type ColunaTabela, TabelaFinanceira } from "../financeiro/financeiro-ui";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { isNovoArremate, navegarPara, parseCondominioId, parsePropostaId, URL_NOVO_ARREMATE, urlConferirProposta } from "../router";
import { buscarCondominio, formatarPct, listarArremates, listarCondominios, listarPropostas, opcoesLeiloes, type ArremateResumo, type Condominio, type OpcoesLeiloes, type PropostaResumo } from "./api";
import { EnviarDocumento, NossosDocumentosDialog, ParaConferir } from "./CaixaArremates";
import { ConferirProposta } from "./ConferirProposta";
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

const dataBR = (iso: string) => iso.split("-").reverse().join("/");

export function ArrematesModulo({ podeLancar, verValores }: Permissoes) {
  const path = usePathname();
  const { data: sitios, erro: erroSitios, recarregar: recarregarSitios } = usePropriedades();
  const sitioNome = (id: number) => sitios.find(s => s.id === id)?.nome ?? `sítio ${id}`;
  const sitioManual = getPropriedadeAtiva() ?? (sitios.length === 1 ? sitios[0].id : null);
  const propostaId = parsePropostaId(path);
  const [arremates, setArremates] = useState<ArremateResumo[] | null>(null);
  const [propostas, setPropostas] = useState<PropostaResumo[] | null>(null);
  const [erroPropostas, setErroPropostas] = useState<string | null>(null);
  const [tentativa, repetir] = useState(0);
  const [cadastros, setCadastros] = useState<{ path: string; dados: OpcoesLeiloes } | null>(null);
  const opcoes = cadastros?.path === path ? cadastros.dados : null;
  const [configurando, setConfigurando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let ativo = true;
    const falhou = (e: Error) => { if (ativo) setErro(e.message); };
    setErro(null);
    setErroPropostas(null);
    if (isNovoArremate(path) || propostaId) {
      if (!propostaId && !podeLancar) return;
      // O cadastro de um sócio durante a conferência deve aparecer no próximo formulário.
      opcoesLeiloes().then((dados) => { if (ativo) setCadastros({ path, dados }); }).catch(falhou);
    } else {
      setCadastros(null);
      setArremates(null);
      setPropostas(null);
      listarArremates().then((dados) => { if (ativo) setArremates(dados); })
        .catch((e: Error) => { if (ativo) setErro("Não foi possível carregar os arremates. " + e.message); });
      listarPropostas().then((dados) => { if (ativo) setPropostas(dados); })
        .catch((e: Error) => { if (ativo) setErroPropostas("Não foi possível carregar as propostas. " + e.message); });
    }
    return () => { ativo = false; };
  }, [path, propostaId, tentativa, podeLancar, verValores]);
  const tentar = <Button secondary className="my-3" onClick={() => repetir(n => n + 1)}>Tentar novamente</Button>;
  const voltar = () => navegarPara("/leiloes/arremates");
  const concluir = (r: { condominioId: string | null }) => {
    setAviso(null);
    navegarPara(r.condominioId ? `/leiloes/condominios/${r.condominioId}` : "/leiloes/arremates");
  };

  if (propostaId) {
    return <PaginaFinanceira>
      <PageHeader titulo="Conferir arremate" contexto={<button type="button" className="text-sm text-primary underline" onClick={voltar}>Arremates e vendas</button>} />
      {aviso && <p role="status" className="mb-3 rounded-lg bg-[var(--fin-positive-bg)] p-3 text-sm">{aviso}</p>}
      <ErrorBox erro={erro} />
      {erro ? tentar : <ConferirProposta key={propostaId} id={propostaId} opcoes={opcoes} sitioNome={sitioNome} verValores={verValores} podeLancar={podeLancar}
        onVoltar={voltar} onDescartado={() => { setAviso(null); voltar(); }}
        onConcluir={concluir} />}
    </PaginaFinanceira>;
  }

  if (isNovoArremate(path)) {
    if (!podeLancar) return <PaginaFinanceira><Empty>Seu acesso não permite registrar arremates.</Empty></PaginaFinanceira>;
    return <PaginaFinanceira>
      <PageHeader titulo="Registrar arremate" contexto={<button type="button" className="text-sm text-primary underline" onClick={() => navegarPara("/leiloes/arremates")}>Arremates e vendas</button>} />
      <ErrorBox erro={erro} />
      {erro && tentar}
      {erroSitios && <><ErrorBox erro={erroSitios} /><Button secondary onClick={recarregarSitios}>Recarregar sítios</Button></>}
      {opcoes ? <RegistrarArremate opcoes={opcoes} sitioNome={sitioManual == null ? "sítio selecionado" : sitioNome(sitioManual)}
        bloqueio={sitioManual == null ? "Escolha um sítio no seletor de sítio antes de registrar." : null}
        onCancelar={() => navegarPara("/leiloes/arremates")}
        onConcluir={concluir} />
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
    <PageHeader titulo="Arremates e vendas" acao={podeLancar ? <span className="flex flex-wrap items-start gap-2">
      <Button secondary onClick={() => setConfigurando(true)}>Nossos CPF/CNPJ</Button>
      <EnviarDocumento onEnviado={(r) => { setAviso(r.duplicado ? "Este arquivo já tinha sido enviado. Abrimos a proposta dele." : null); navegarPara(urlConferirProposta(r.propostaId)); }} />
      <Button onClick={() => navegarPara(URL_NOVO_ARREMATE)}>Registrar arremate</Button>
    </span> : undefined} />
    <ErrorBox erro={erroPropostas} />
    <ErrorBox erro={erro} />
    {(erro || erroPropostas) && tentar}
    {propostas && propostas.length > 0 && <section aria-labelledby="lei-para-conferir">
      <div className="mb-2.5 flex flex-wrap items-baseline gap-2.5">
        <h2 id="lei-para-conferir" className="text-base font-semibold text-ink">Para conferir</h2>
        <span className="lei-contador">{propostas.length}</span>
        <span className="text-sm text-ink-3">Documentos recebidos. Nada foi registrado ainda.</span>
      </div>
      <ParaConferir propostas={propostas} verValores={verValores} onAbrir={(id) => { setAviso(null); navegarPara(urlConferirProposta(id)); }} />
      <h2 className="mb-2.5 text-base font-semibold text-ink">Registrados</h2>
    </section>}
    {configurando && <NossosDocumentosDialog onFechar={() => setConfigurando(false)} />}
    {!propostas && !erroPropostas && (arremates || erro) && (
      arremates?.length
        ? <p role="status" aria-label="Carregando propostas" className="text-sm text-muted-foreground">Carregando propostas…</p>
        : <EsqueletoTabela label="Carregando propostas" />
    )}
    {!arremates ? !erro && <EsqueletoTabela label="Carregando arremates" />
      : arremates.length
        ? <TabelaFinanceira rotulo="Arremates" colunas={colunas} itens={arremates} chaveDe={(a) => a.id}
          podeAbrir={(a) => !!a.condominioId} onAbrir={(a) => a.condominioId && navegarPara(`/leiloes/condominios/${a.condominioId}`)} />
        : (propostas || erroPropostas) && <Empty acao={podeLancar && !propostas?.length ? <Button onClick={() => navegarPara(URL_NOVO_ARREMATE)}>Registrar arremate</Button> : undefined}>Nenhum arremate registrado.</Empty>}
  </PaginaFinanceira>;
}

type AcessoCondominio = Permissoes & { podeVerRebanho: boolean };

export function CondominiosModulo(acesso: AcessoCondominio) {
  const id = parseCondominioId(usePathname());
  const [situacao, setSituacao] = useState<"ativos" | "encerrados" | "todos">("ativos");
  const [lista, setLista] = useState<Condominio[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (id) return;
    let ativo = true;
    setErro(null);
    setLista(null);
    listarCondominios(situacao).then((dados) => {
      if (ativo) setLista(dados);
    }).catch((e: Error) => { if (ativo) setErro(e.message); });
    return () => { ativo = false; };
  }, [id, situacao]);

  // Mudar de animal descarta o diálogo, as mensagens e as consultas do anterior.
  if (id) return <PaginaCondominio key={id} id={id} {...acesso} />;
  const { podeLancar, verValores } = acesso;
  return <PaginaFinanceira>
    <PageHeader titulo="Condomínios" acao={podeLancar ? <Button onClick={() => navegarPara(URL_NOVO_ARREMATE)}>Registrar arremate</Button> : undefined}
      extra={<label className="inline-flex items-center gap-2 text-sm">Situação
        <SelectCampo aria-label="Situação" className="w-[116px] rounded-lg border-input px-2 py-1.5 text-sm" pesquisavel={false}
          value={situacao} onValueChange={(valor) => setSituacao(valor as typeof situacao)}>
          <option value="ativos">Ativos</option>
          <option value="encerrados">Encerrados</option>
          <option value="todos">Todos</option>
        </SelectCampo>
      </label>} />
    <ErrorBox erro={erro} />
    {!lista ? !erro && <PaginaCarregando label="Carregando condomínios" />
      : lista.length ? <ListaCondominios condominios={lista} verValores={verValores} onAbrir={(c) => navegarPara(`/leiloes/condominios/${c.id}`)} />
        : situacao === "ativos"
          ? <Empty acao={podeLancar ? <Button onClick={() => navegarPara(URL_NOVO_ARREMATE)}>Registrar arremate</Button> : undefined}>Nenhum condomínio ativo. Quando você registrar um arremate com outros sócios, o animal, os percentuais e a nossa parte aparecem aqui. Os encerrados ficam em Situação → Encerrados.</Empty>
          : <Empty>{situacao === "encerrados" ? "Nenhum condomínio encerrado." : "Nenhum condomínio registrado."}</Empty>}
  </PaginaFinanceira>;
}

function PaginaCondominio({ id, podeLancar, verValores, podeVerFinanceiro, podeVerRebanho }: AcessoCondominio & { id: string }) {
  const [detalhe, setDetalhe] = useState<Condominio | null>(null);
  const [opcoes, setOpcoes] = useState<OpcoesLeiloes | null>(null);
  const [ajustando, setAjustando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    buscarCondominio(id).then((dados) => {
      if (ativo) setDetalhe(dados);
    }).catch((e: Error) => { if (ativo) setErro(e.message); });
    return () => { ativo = false; };
  }, [id]);

  return <PaginaFinanceira>
    <PageHeader titulo="Condomínio" contexto={<button type="button" className="text-sm text-primary underline" onClick={() => navegarPara("/leiloes/condominios")}>Condomínios</button>} />
    <ErrorBox erro={erro} />
    {aviso && <p role="status" className="mb-3 rounded-lg bg-[var(--fin-positive-bg)] p-3 text-sm">{aviso}</p>}
    {detalhe ? <CondominioDetalhe condominio={detalhe} verValores={verValores} podeLancar={podeLancar} podeVerFinanceiro={podeVerFinanceiro} podeVerRebanho={podeVerRebanho}
      carregandoSocios={ajustando && !opcoes}
      onAjustar={() => {
        setAviso(null);
        setErro(null);
        setAjustando(true);
        if (!opcoes) opcoesLeiloes().then(setOpcoes).catch((e: Error) => {
          setAjustando(false);
          setErro(e.message);
        });
      }} />
      : !erro && <PaginaCarregando label="Carregando condomínio" />}
    {ajustando && detalhe && opcoes && <AjustarPercentuaisDialog condominio={detalhe} parceiros={opcoes.parceiros} onFechar={() => setAjustando(false)}
      onSalvo={(novo) => { setDetalhe(novo); setAjustando(false); setAviso("Nova composição salva. A anterior continua no histórico."); }} />}
  </PaginaFinanceira>;
}
