import { contasVisiveis, modoFinanceiroVigente, revisaoFinanceira, usePrivacidadeFinanceira } from "./privacidadeFinanceira";
import { ConfiguracaoEstoqueFazenda } from "@/estoque/ConfiguracaoEstoqueFazenda";
import { ConfiguracaoModoFinanceiro } from "./ConfiguracaoModoFinanceiro";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { possuiSitioComContas } from "./lib/modo-financeiro";
import { Settings2 } from "lucide-react";
import { InstituicaoFinanceira } from "./InstituicaoFinanceira";
import { Dica } from "@/components/Dica";
import { navegarPara } from "../router";
import { Button as BotaoUI } from "@/components/ui/button";
import { useRascunhoConsulta } from "./useRascunhoConsulta";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ListaCadastroFinanceiro } from "./ListaCadastroFinanceiro";
import { useCallback, useEffect, useRef, useState } from "react";
import { Building2, Package, Plus, Tags, Target, Users } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ApiError, atualizarGrupoCategoria, type GrupoCategoria, atualizarCategoria, atualizarCentroCusto, atualizarConta, atualizarParceiro, atualizarProduto, obterConfiguracoesFinanceiras, type Categoria, type CentroCusto, type Conta, type ContasSemelhantes, type ConfiguracoesFinanceiras as Config, type Parceiro, type Produto } from "./novo-api";
import { AcoesLinha, brl, Button, type ColunaTabela, dataBR, ErrorBox, PageHeader, PaginaFinanceira, PaginaSemDados, Pill, SelectFiltro } from "./financeiro-ui";
import { FormConta, TIPO_CONTA } from "./FormConta";
import { ContaSemelhanteDialog } from "./ContaSemelhanteDialog";
import { podeVerValoresFinanceiros } from "./permissoes";
import { DetalheParceiroConsulta } from "./ContextoOperacao";
import "./operacoes-consulta.css";
import "./configuracoes-financeiras.css";
import { FormParceiro } from "./FormParceiro";
import { PAPEIS_PARCEIRO, papeisDoParceiro } from "./lib/parceiros";
import { formatarDocumento } from "./lib/validacao";
import { FormGrupoCategoria, FormCategoria, FormCentroCusto } from "./FormCadastrosGerenciais";
import { rotuloUnidade } from "../lib/unidades";
import { FormProduto } from "./FormProduto";
import { ICONES_TABELA } from "@/components/iconesTabela";

type Aba = "modo" | "contas" | "parceiros" | "produtos" | "categorias" | "grupos" | "centros";
type EntidadePainel = "conta" | "parceiro" | "produto" | "categoria" | "grupo" | "centro";
type Painel = { entidade: EntidadePainel; modo: "novo" } | { entidade: EntidadePainel; modo: "editar"; id: string } | null;
type Confirmacao =
  | { tipo: "conta"; item: Conta }
  | { tipo: "parceiro"; item: Parceiro }
  | { tipo: "produto"; item: Produto }
  | { tipo: "grupo"; item: GrupoCategoria }
  | { tipo: "categoria"; item: Categoria }
  | { tipo: "centro"; item: CentroCusto }
  | null;

const colunasContas = (editar: (c: Conta) => void, alternar: (c: Conta) => void): ColunaTabela<Conta>[] => [
  { chave: "conta", titulo: "Conta", larguraMinima: 210, principal: true, celula: (c) => <strong className="break-words">{c.nome}</strong> },
  { chave: "tipo", titulo: "Tipo", larguraMinima: 110, celula: (c) => <span className="whitespace-nowrap">{TIPO_CONTA[c.tipo] ?? c.tipo}</span> },
  { chave: "instituicao", titulo: "Instituição", larguraMinima: 150, celula: (c) => <InstituicaoFinanceira nome={c.instituicao} /> },
  { chave: "abertura", titulo: "Abertura", alinhamento: "direita", larguraMinima: 120, celula: (c) => <span className="whitespace-nowrap">{dataBR(c.dataSaldoAbertura)}</span> },
  { chave: "saldo", titulo: "Saldo atual", alinhamento: "direita", larguraMinima: 130, celula: (c) => <strong data-fin-tom={Number(c.saldoAtual) < 0 ? "saida" : "entrada"} className="fin-valor whitespace-nowrap font-semibold tabular-nums">{brl(c.saldoAtual)}</strong> },
  { chave: "situacao", titulo: "Situação", alinhamento: "direita", larguraMinima: 100, celula: (c) => <Pill tone={c.ativo ? "green" : "neutral"}>{c.ativo ? "Ativa" : "Inativa"}</Pill> },
  { chave: "acoes", titulo: "Ações", alinhamento: "direita", larguraMinima: 110, acoes: true, celula: (c) => <AcoesLinha nome={c.nome} ativo={c.ativo} onEditar={() => editar(c)} onAlternar={() => alternar(c)} /> },
];

const colunasParceiros = (editar: (p: Parceiro) => void, alternar: (p: Parceiro) => void): ColunaTabela<Parceiro>[] => [
  { chave: "nome", titulo: "Nome", larguraMinima: 200, principal: true, celula: (p) => <strong className="break-words font-semibold">{p.nome}</strong> },
  { chave: "documento", titulo: "Documento", larguraMinima: 150, celula: (p) => <span className="whitespace-nowrap">{formatarDocumento(p.documento) || "—"}</span> },
  { chave: "papel", titulo: "Papéis", larguraMinima: 140, celula: (p) => <span className="break-words">{papeisDoParceiro(p).filter(papel => papel !== "FUNCIONARIO").map((papel) => PAPEIS_PARCEIRO[papel]).join(" · ")}</span> },
  { chave: "contato", titulo: "Contato", larguraMinima: 160, celula: (p) => <span className="break-words text-ink-3">{[p.telefone, p.email].filter(Boolean).join(" · ") || "—"}</span> },
  { chave: "situacao", titulo: "Situação", alinhamento: "direita", larguraMinima: 100, celula: (p) => <Pill tone={p.ativo ? "green" : "neutral"}>{p.ativo ? "Ativo" : "Inativo"}</Pill> },
  { chave: "acoes", titulo: "Ações", alinhamento: "direita", larguraMinima: 110, acoes: true, celula: (p) => <AcoesLinha nome={p.nome} ativo={p.ativo} onEditar={() => editar(p)} onAlternar={() => alternar(p)} /> },
];

const colunasProdutos = (editar: (p: Produto) => void, alternar: (p: Produto) => void, podeEditar: boolean): ColunaTabela<Produto>[] => [
  { chave: "nome", titulo: "Produto", larguraMinima: 200, principal: true, celula: (p) => <strong className="break-words font-semibold">{p.nome}</strong> },
  { chave: "categoria", titulo: "Categoria", larguraMinima: 130, celula: (p) => p.categoriaNome ?? "Sem categoria" },
  { chave: "uso", titulo: "Tipos de uso", larguraMinima: 130, celula: (p) => [p.usoGenetico && "Genético", p.usoSanitario && "Sanitário", p.usoNutricional && "Nutricional"].filter(Boolean).join(" · ") || "Geral" },
  { chave: "unidade", titulo: "Unidade", larguraMinima: 80, celula: (p) => rotuloUnidade(p.unidade) },
  { chave: "situacao", titulo: "Situação", alinhamento: "direita", larguraMinima: 100, celula: (p) => <Pill tone={p.ativo !== false ? "green" : "neutral"}>{p.ativo !== false ? "Ativo" : "Inativo"}</Pill> },
  { chave: "acoes", titulo: "Ações", alinhamento: "direita", larguraMinima: 140, acoes: true, celula: (p) => <div className="acoes-produto"><Dica asChild rotulo="Ver no estoque" conteudo="Ver no estoque"><BotaoUI asChild variant="ghost" className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-ink"><a href={`/estoque/produtos/${p.id}`} onClick={(e) => e.stopPropagation()} aria-label="Ver no estoque"><Package size={16} aria-hidden="true" /></a></BotaoUI></Dica>{podeEditar && <AcoesLinha nome={p.nome} ativo={p.ativo !== false} onEditar={() => editar(p)} onAlternar={() => alternar(p)} />}</div> },
];

const colunasCategorias = (editar: (c: Categoria) => void, alternar: (c: Categoria) => void, verProdutos: (c: Categoria) => void, podeEditar: boolean): ColunaTabela<Categoria>[] => [
  { chave: "categoria", titulo: "Categoria", principal: true, larguraMinima: 210, celula: (c) => <strong>{c.nome}</strong> },
  { chave: "grupo", titulo: "Grupo", larguraMinima: 160, celula: (c) => c.grupo ? <span className="inline-flex max-w-full" title={c.grupo.nome}><Pill tone="blue"><span className="block max-w-[16rem] truncate">{c.grupo.nome}</span></Pill></span> : <Pill tone="amber">Sem grupo</Pill> },
  { chave: "referencias", titulo: "Vínculos", alinhamento: "centro", larguraMinima: 100, celula: (c) => { const operacoes = c._count?.operacoes ?? 0, itens = c._count?.itens ?? 0, produtos = c._count?.produtos ?? 0; return <span title={`${operacoes} ${operacoes === 1 ? "operação" : "operações"} · ${itens} ${itens === 1 ? "item" : "itens"} de operação · ${produtos} ${produtos === 1 ? "produto" : "produtos"}`}>{operacoes + itens + produtos}</span>; } },
  { chave: "situacao", titulo: "Situação", alinhamento: "centro", larguraMinima: 100, celula: (c) => <Pill tone={c.ativo ? "green" : "neutral"}>{c.ativo ? "Ativa" : "Inativa"}</Pill> },
  { chave: "acoes", titulo: "Ações", alinhamento: "direita", larguraMinima: 110, acoes: true, celula: (c) => { const produtos = c._count?.produtos ?? 0, rotulo = `Ver produtos de ${c.nome} (${produtos})`; return <div className="acoes-produto">{produtos > 0 && <Dica asChild rotulo={rotulo} conteudo={`Ver produtos da categoria (${produtos})`}><BotaoUI type="button" variant="ghost" className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label={rotulo} onClick={(e) => { e.stopPropagation(); verProdutos(c); }}><Package size={16} aria-hidden="true" /></BotaoUI></Dica>}{podeEditar && <AcoesLinha nome={c.nome} ativo={c.ativo} onEditar={() => editar(c)} onAlternar={() => alternar(c)} />}</div>; } },
];

const colunasCentros = (editar: (c: CentroCusto) => void, alternar: (c: CentroCusto) => void): ColunaTabela<CentroCusto>[] => [
  { chave: "centro", titulo: "Centro de custo", principal: true, larguraMinima: 230, celula: (c) => <strong>{c.nome}</strong> },
  { chave: "referencias", titulo: "Vínculos", alinhamento: "centro", larguraMinima: 100, celula: (c) => (c._count?.operacoes ?? 0) + (c._count?.produtos ?? 0) },
  { chave: "situacao", titulo: "Situação", alinhamento: "centro", larguraMinima: 100, celula: (c) => <Pill tone={c.ativo ? "green" : "neutral"}>{c.ativo ? "Ativo" : "Inativo"}</Pill> },
  { chave: "acoes", titulo: "Ações", alinhamento: "direita", larguraMinima: 110, acoes: true, celula: (c) => <AcoesLinha nome={c.nome} ativo={c.ativo} onEditar={() => editar(c)} onAlternar={() => alternar(c)} /> },
];

const colunasGrupos = (editar: (g: GrupoCategoria) => void, alternar: (g: GrupoCategoria) => void): ColunaTabela<GrupoCategoria>[] => [
  { chave: "nome", titulo: "Grupo", principal: true, celula: g => <strong>{g.nome}</strong> },
  { chave: "categorias", titulo: "Categorias", celula: g => g._count?.categorias ?? 0 },
  { chave: "situacao", titulo: "Situação", celula: g => <Pill tone={g.ativo ? "green" : "neutral"}>{g.ativo ? "Ativo" : "Inativo"}</Pill> },
  { chave: "acoes", titulo: "Ações", acoes: true, celula: g => <AcoesLinha nome={g.nome} ativo={g.ativo} onEditar={() => editar(g)} onAlternar={() => alternar(g)} /> },
];

function mensagemDesativar(confirmacao: NonNullable<Confirmacao>) {
  if (confirmacao.tipo === "grupo") return "O grupo deixa de aceitar novas associações. As categorias já vinculadas e suas operações permanecem disponíveis.";
  if (confirmacao.tipo === "conta") return "A conta deixa de aparecer em novas operações e transferências. O extrato e todos os movimentos continuam disponíveis. Você pode reativar quando quiser.";
  if (confirmacao.tipo === "categoria") return "A categoria deixa de aparecer em novas operações e produtos. Os registros históricos continuam vinculados.";
  if (confirmacao.tipo === "centro") return "O centro de custo deixa de aparecer em novas operações e produtos. Os registros históricos continuam vinculados.";
  if (confirmacao.tipo === "produto") return "O produto deixa de aparecer em novas operações. Operações, movimentos e saldos históricos continuam vinculados e o produto pode ser reativado.";
  const { nome, referencias } = confirmacao.item;
  return referencias > 0
    ? `${nome} deixa de aparecer em novas operações. ${referencias === 1 ? "O registro já ligado" : `Os ${referencias} registros já ligados`} a este cadastro (operações, compromissos e transações) ${referencias === 1 ? "continua intacto" : "continuam intactos"}.`
    : `${nome} deixa de aparecer em novas operações. Nenhum registro está ligado a este cadastro.`;
}

export function ConfiguracoesFinanceiras({ atalhosFolha, abaInicial = "contas", podeEditar: permiteEditar = true, podeConfigurarModo = false }: { atalhosFolha?: React.ReactNode; abaInicial?: Aba; podeEditar?: boolean; podeConfigurarModo?: boolean }) {
  const privacidade = usePrivacidadeFinanceira();
  const sitio = getPropriedadeAtiva();
  const revisao = revisaoFinanceira(privacidade, sitio);
  const [consulta, setConsulta] = useState<{ dados: Config; revisao: number; comProdutos: boolean } | null>(null);
  const [revisaoEstoque, setRevisaoEstoque] = useState(0);
  const config = consulta && { ...consulta.dados, contas: contasVisiveis(consulta.dados.contas, privacidade, sitio, consulta.revisao) };
  const [erro, setErro] = useState<string | null>(null);
  const [abaPedida, setAba] = useState<Aba>(() => { const alvo = new URLSearchParams(window.location.search).get("aba"); return alvo === "modo" || alvo === "contas" || alvo === "parceiros" || alvo === "produtos" || alvo === "categorias" || alvo === "grupos" || alvo === "centros" ? alvo : abaInicial; });
  useEffect(() => {
    const restaurar = () => { const p = new URLSearchParams(window.location.search); const a = p.get("aba"); if (["modo", "contas", "parceiros", "produtos", "categorias", "grupos", "centros"].includes(a ?? "")) setAba(a as Aba); setParceiroConsultaId(p.get("parceiro")); setFiltroCategoriaProduto(p.get("categoriaProduto") ?? ""); setPainel(null); setReativacao(null); };
    window.addEventListener("popstate", restaurar);
    return () => window.removeEventListener("popstate", restaurar);
  }, []);
  const ids = sitio != null ? [sitio] : Object.keys(privacidade?.modos ?? {}).map(Number);
  const mostraContas = privacidade
    ? ids.some(id => modoFinanceiroVigente(privacidade, id) === "CONTAS")
    : config == null || possuiSitioComContas(config, sitio);
  const destinoContaNova = config?.propriedadeIdDestino ?? sitio;
  const aba = !mostraContas && abaPedida === "contas" ? "modo" : abaPedida;
  const consultaProdutos = aba === "produtos";
  const podeEditar = permiteEditar && (aba !== "contas" || podeVerValoresFinanceiros());
  const [painel, setPainel] = useState<Painel>(null);
  const [parceiroConsultaId, setParceiroConsultaId] = useState(() => new URLSearchParams(window.location.search).get("parceiro"));
  const fecharConsultaParceiro = () => { setParceiroConsultaId(null); const url = new URL(window.location.href); url.searchParams.delete("parceiro"); window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash); };
  const [confirmando, setConfirmando] = useState<Confirmacao>(null);
  const [reativacao, setReativacao] = useState<{ id: string; conflito: ContasSemelhantes } | null>(null);
  const [processando, setProcessando] = useState(false);
  const [filtroFornecedor, setFiltroFornecedor] = useState("");
  const [filtroCentro, setFiltroCentro] = useState("");
  const [filtroUso, setFiltroUso] = useState("");
  // Categoria exata vinda de Categorias › Ver produtos: fica na URL para sobreviver à recarga.
  const [filtroCategoriaProduto, setFiltroCategoriaProduto] = useState(() => new URLSearchParams(window.location.search).get("categoriaProduto") ?? "");
  const limparCategoriaProduto = () => { setFiltroCategoriaProduto(""); const url = new URL(window.location.href); url.searchParams.delete("categoriaProduto"); window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash); };
  const emCurso = useRef(false);
  const executar = async (acao: () => Promise<unknown>) => {
    if (emCurso.current) return;
    emCurso.current = true; setProcessando(true); setErro(null);
    try { await acao(); await carregar(); }
    catch (e) { setConfirmando(null); setErro(e instanceof Error ? e.message : String(e)); }
    finally { emCurso.current = false; setProcessando(false); }
  };
  const pedidos = useRef(0);
  const carregar = useCallback(() => {
    const pedido = ++pedidos.current;
    setErro(null);
    return obterConfiguracoesFinanceiras(undefined, undefined, consultaProdutos ? "cadastro" : "nenhum").then(dados => {
      if (pedido === pedidos.current) setConsulta({ dados, revisao, comProdutos: consultaProdutos });
    }).catch(e => { if (pedido === pedidos.current) setErro(e.message); });
  }, [revisao, consultaProdutos]);
  useEffect(() => { void carregar(); return () => { pedidos.current++; }; }, [carregar]);

  const edicaoProdutos = useRascunhoConsulta({ fornecedor: filtroFornecedor, centro: filtroCentro, uso: filtroUso }, { fornecedor: "", centro: "", uso: "" }, v => { setFiltroFornecedor(v.fornecedor); setFiltroCentro(v.centro); setFiltroUso(v.uso); });
  if (!config) return <PaginaSemDados titulo="Configurações financeiras" descricao="" label="Carregando configurações financeiras" erro={erro} onTentarNovamente={() => { void carregar(); }} />;

  const trocarAba = (nova: Aba) => {
    const url = new URL(window.location.href); url.searchParams.set("aba", nova); url.searchParams.delete("busca"); url.searchParams.delete("parceiro"); url.searchParams.delete("categoriaProduto");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setAba(nova); setParceiroConsultaId(null); setFiltroCategoriaProduto(""); setPainel(null); setConfirmando(null); setReativacao(null);
  };
  const abrirNovo = (entidade: EntidadePainel) => { if (podeEditar && !emCurso.current) setPainel({ entidade, modo: "novo" }); };
  const editar = (entidade: EntidadePainel, item: { id: string }) => { if ((podeEditar || entidade === "produto") && !emCurso.current) setPainel({ entidade, modo: "editar", id: item.id }); };
  // A conta grava no próprio sítio, também quando a tela está em "Todos os sítios".
  const sitioDaConta = (id: string) => consulta?.dados.contas.find((c) => c.id === id)?.propriedadeId;
  const reativarConta = async (id: string, token?: string) => {
    await executar(async () => {
      try {
        await atualizarConta(id, token ? { ativo: true, confirmacaoContaSemelhante: token } : { ativo: true }, sitioDaConta(id));
        setReativacao(null);
      } catch (e) {
        if (e instanceof ApiError && e.code === "CONTA_SEMELHANTE" && e.contasSemelhantes) {
          setReativacao({ id, conflito: e.contasSemelhantes });
        } else {
          setReativacao(null);
          throw e;
        }
      }
    });
  };
  const alternarConta = async (c: Conta) => {
    if (!podeEditar || emCurso.current) return;
    if (c.ativo) { setConfirmando({ tipo: "conta", item: c }); return; }
    await reativarConta(c.id);
  };
  const alternarParceiro = async (p: Parceiro) => {
    if (!podeEditar || emCurso.current) return;
    if (p.ativo) { setConfirmando({ tipo: "parceiro", item: p }); return; }
    await executar(() => atualizarParceiro(p.id, { ativo: true }));
  };
  const alternarCategoria = async (c: Categoria) => {
    if (!podeEditar || emCurso.current) return;
    if (c.ativo) { setConfirmando({ tipo: "categoria", item: c }); return; }
    await executar(() => atualizarCategoria(c.id, { ativo: true }));
  };
  const alternarGrupo = async (g: GrupoCategoria) => {
    if (!podeEditar || emCurso.current) return;
    if (g.ativo) { setConfirmando({ tipo: "grupo", item: g }); return; }
    await executar(() => atualizarGrupoCategoria(g.id, { ativo: true }));
  };
  const alternarCentro = async (c: CentroCusto) => {
    if (!podeEditar || emCurso.current) return;
    if (c.ativo) { setConfirmando({ tipo: "centro", item: c }); return; }
    await executar(() => atualizarCentroCusto(c.id, { ativo: true }));
  };
  const alternarProduto = async (p: Produto) => {
    if (!podeEditar || emCurso.current) return;
    if (p.ativo !== false) { setConfirmando({ tipo: "produto", item: p }); return; }
    await executar(() => atualizarProduto(p.id, { ativo: true }));
  };
  const confirmarDesativacao = async () => {
    if (!confirmando) return;
    await executar(async () => {
      if (confirmando.tipo === "conta") await atualizarConta(confirmando.item.id, { ativo: false }, sitioDaConta(confirmando.item.id));
      else if (confirmando.tipo === "parceiro") await atualizarParceiro(confirmando.item.id, { ativo: false });
      else if (confirmando.tipo === "categoria") await atualizarCategoria(confirmando.item.id, { ativo: false });
      else if (confirmando.tipo === "grupo") await atualizarGrupoCategoria(confirmando.item.id, { ativo: false });
      else if (confirmando.tipo === "centro") await atualizarCentroCusto(confirmando.item.id, { ativo: false });
      else await atualizarProduto(confirmando.item.id, { ativo: false });
      setConfirmando(null);
    });
  };
  const aoSalvar = async () => { setPainel(null); await carregar(); };

  const contaSelecionada = painel?.entidade === "conta" && painel.modo === "editar" ? consulta?.dados.contas.find((c) => c.id === painel.id) ?? null : null;
  const parceiroEmConsulta = parceiroConsultaId ? config.parceiros.find(p => p.id === parceiroConsultaId) : null;
  const parceiroSelecionado = painel?.entidade === "parceiro" && painel.modo === "editar" ? config.parceiros.find((p) => p.id === painel.id) ?? null : null;
  const produtosCadastro = config.produtosCadastro ?? config.produtos;
  const produtoSelecionado = painel?.entidade === "produto" && painel.modo === "editar" ? produtosCadastro.find((p) => p.id === painel.id) ?? null : null;
  const categoriaSelecionada = painel?.entidade === "categoria" && painel.modo === "editar" ? config.categorias.find((c) => c.id === painel.id) ?? null : null;
  const grupos = config.gruposCategorias ?? [];
  const grupoSelecionado = painel?.entidade === "grupo" && painel.modo === "editar" ? grupos.find(g => g.id === painel.id) ?? null : null;
  const centroSelecionado = painel?.entidade === "centro" && painel.modo === "editar" ? config.centrosCusto.find((c) => c.id === painel.id) ?? null : null;
  /* key força remount do formulário a cada abertura, zerando o estado local */
  const chavePainel = painel ? `${painel.entidade}-${painel.modo === "editar" ? painel.id : "novo"}` : "fechado";

  const categorias = config.categorias;
  const produtosFiltrados = produtosCadastro.filter((produto) => {
    const fornecedorOk = filtroFornecedor === "SEM" ? !produto.fornecedores?.length : !filtroFornecedor || produto.fornecedores?.some((f) => f.id === filtroFornecedor);
    const centroOk = filtroCentro === "SEM" ? !produto.centrosCusto?.length : !filtroCentro || produto.centrosCusto?.some((c) => c.id === filtroCentro);
    const usoOk = !filtroUso || (filtroUso === "SEM" ? !produto.usoGenetico && !produto.usoSanitario && !produto.usoNutricional
      : !!produto[filtroUso as "usoGenetico" | "usoSanitario" | "usoNutricional"]);
    const categoriaOk = !filtroCategoriaProduto || (produto.categoriaId ?? produto.categoria?.id) === filtroCategoriaProduto;
    return fornecedorOk && centroOk && usoOk && categoriaOk;
  });
  const acao = aba === "modo" ? undefined : aba === "categorias"
    ? <Button disabled={processando} onClick={() => abrirNovo("categoria")}><Plus size={16} /> Nova categoria</Button>
    : aba === "grupos" ? <Button disabled={processando} onClick={() => abrirNovo("grupo")}><Plus size={16} /> Novo grupo</Button>
    : <Button disabled={processando} onClick={() => abrirNovo(aba === "contas" ? "conta" : aba === "parceiros" ? "parceiro" : aba === "produtos" ? "produto" : "centro")}><Plus size={16} /> {aba === "contas" ? "Nova conta" : aba === "parceiros" ? "Novo parceiro" : aba === "produtos" ? "Novo produto" : "Novo centro de custo"}</Button>;

  const exibirConfirmacao = !!confirmando && (confirmando.tipo !== "conta" || config.contas.some(conta => conta.id === confirmando.item.id));
  return <PaginaFinanceira colorida><div className="financeiro-configuracoes">
    <PageHeader titulo="Configurações financeiras" acao={<div className="flex flex-wrap gap-2">{atalhosFolha}{podeEditar && acao}</div>} />
    <ErrorBox erro={erro} />
    {!(aba === "modo" ? podeConfigurarModo : podeEditar) && <p className="mt-4 rounded-lg border border-border bg-muted px-4 py-3 text-sm text-ink-3">Você tem acesso de consulta a estes cadastros.</p>}
    <Tabs value={aba} onValueChange={v => trocarAba(v as Aba)} className="min-w-0">
      <TabsList aria-label="Cadastros financeiros" className="fin-abas grid h-auto group-data-[orientation=horizontal]/tabs:h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-3 xl:grid-cols-6">{([["modo", "Modo de operação", Settings2], ["contas", "Contas financeiras", Building2], ["parceiros", "Clientes e fornecedores", Users], ["produtos", "Produtos", Package], ["categorias", "Categorias", Tags], ["grupos", "Grupos de categorias", Tags], ["centros", "Centros de custo", Target]] as const).filter(([k]) => k !== "contas" || mostraContas).map(([k, label, Icon]) => <TabsTrigger key={k} value={k} onClick={() => trocarAba(k)} className="min-h-11 whitespace-normal px-3 text-left"><Icon size={16} strokeWidth={1.8} aria-hidden="true" />{label}</TabsTrigger>)}</TabsList>
      <TabsContent value={aba}>
    <fieldset disabled={processando} aria-busy={processando} className="min-w-0">
      {aba === "modo" && <div className="grid gap-4">
        <ConfiguracaoEstoqueFazenda podeEditar={podeConfigurarModo} onSalvo={() => setRevisaoEstoque(r => r + 1)} />
        <ConfiguracaoModoFinanceiro podeEditar={podeConfigurarModo} revisaoEstoque={revisaoEstoque} onSalvo={() => { setAba("modo"); void carregar(); }} />
      </div>}
      {aba === "contas" && <ListaCadastroFinanceiro parametroBusca="busca" key="contas" rotulo="Contas financeiras" icone={ICONES_TABELA.conta} itens={config.contas} colunas={colunasContas((c) => editar("conta", c), alternarConta).filter(coluna => podeEditar || !coluna.acoes)} onAbrir={podeEditar ? item => editar("conta", item) : undefined} />}
      {aba === "parceiros" && <ListaCadastroFinanceiro parametroBusca="busca" key="parceiros" rotulo="Clientes e fornecedores" icone={ICONES_TABELA.parceiro} itens={config.parceiros.filter(p => papeisDoParceiro(p).some(papel => papel !== "FUNCIONARIO"))} camposLocais={[{chave:"papel",rotulo:"Papel do parceiro",tipo:"opcoes",obter:p=>papeisDoParceiro(p),opcoes:Object.entries(PAPEIS_PARCEIRO).filter(([valor]) => valor !== "FUNCIONARIO").map(([valor,texto])=>({valor,texto}))},{chave:"documento",naBarra:true,rotulo:"Documento",tipo:"texto",obter:p=>p.documento},{chave:"contato",naBarra:true,rotulo:"Contato",tipo:"texto",obter:p=>[p.telefone,p.email].filter(Boolean).join(" ")}]} colunas={colunasParceiros((p) => editar("parceiro", p), alternarParceiro).filter(coluna => podeEditar || !coluna.acoes)} onAbrir={podeEditar ? item => editar("parceiro", item) : undefined} termosDe={p => `${p.nome} ${p.documento ?? ""} ${p.email ?? ""} ${p.telefone ?? ""}`} />}
      {consultaProdutos && !consulta?.comProdutos && (erro
        ? <Button secondary onClick={() => { void carregar(); }}>Tentar novamente</Button>
        : <p role="status">Carregando produtos…</p>)}
      {consultaProdutos && consulta?.comProdutos && <ListaCadastroFinanceiro parametroBusca="busca" key="produtos" rotulo="Produtos" icone={ICONES_TABELA.produto} rotuloBusca="Buscar produto" itens={produtosFiltrados} colunas={colunasProdutos((p) => editar("produto", p), alternarProduto, podeEditar)} onAbrir={p => editar("produto", p)} edicaoFiltros={edicaoProdutos} filtrosAdicionais={<><label className="fin-filtro-campo text-sm font-medium">Fornecedor<SelectFiltro rotulo="Filtrar por fornecedor" valor={edicaoProdutos.rascunho.fornecedor} onChange={v => edicaoProdutos.editar("fornecedor", v)} opcoes={[{ valor: "", texto: "Todos os fornecedores" }, { valor: "SEM", texto: "Sem fornecedor" }, ...config.parceiros.filter((p) => papeisDoParceiro(p).includes("FORNECEDOR")).map((p) => ({ valor: String(p.id), texto: p.nome }))]} className="fin-filtro-campo mt-1" /></label>
<label className="fin-filtro-campo text-sm font-medium">Centro de custo<SelectFiltro rotulo="Filtrar por centro de custo" valor={edicaoProdutos.rascunho.centro} onChange={v => edicaoProdutos.editar("centro", v)} opcoes={[{ valor: "", texto: "Todos os centros" }, { valor: "SEM", texto: "Sem centro" }, ...config.centrosCusto.filter((c) => c.ativo).map((c) => ({ valor: String(c.id), texto: c.nome }))]} className="fin-filtro-campo mt-1" /></label>
<label className="fin-filtro-campo text-sm font-medium">Uso<SelectFiltro rotulo="Filtrar por uso" valor={edicaoProdutos.rascunho.uso} onChange={v => edicaoProdutos.editar("uso", v)} opcoes={[{ valor: "", texto: "Todos os usos" }, { valor: "usoGenetico", texto: "Uso genético" }, { valor: "usoSanitario", texto: "Uso sanitário" }, { valor: "usoNutricional", texto: "Uso nutricional" }, { valor: "SEM", texto: "Sem uso específico" }]} className="fin-filtro-campo mt-1" /></label></>} criteriosAdicionais={[...(filtroCategoriaProduto ? [{id:"categoria",rotulo:`Categoria: ${config.categorias.find(c=>c.id===filtroCategoriaProduto)?.nome ?? "não encontrada"}`,limpar:limparCategoriaProduto}] : []),...(filtroFornecedor ? [{id:"fornecedor",rotulo:`Fornecedor: ${config.parceiros.find(p=>String(p.id)===filtroFornecedor)?.nome ?? "Sem fornecedor"}`,limpar:()=>setFiltroFornecedor("")}] : []),...(filtroCentro ? [{id:"centro",rotulo:`Centro: ${config.centrosCusto.find(c=>String(c.id)===filtroCentro)?.nome ?? "Sem centro"}`,limpar:()=>setFiltroCentro("")}] : []),...(filtroUso ? [{id:"uso",rotulo:`Uso: ${{usoGenetico:"Genético",usoSanitario:"Sanitário",usoNutricional:"Nutricional",SEM:"Sem uso específico"}[filtroUso] ?? filtroUso}`,limpar:()=>setFiltroUso("")}] : [])]} onLimparAdicionais={()=>{setFiltroFornecedor("");setFiltroCentro("");setFiltroUso("");limparCategoriaProduto();}} />}
      {aba === "categorias" && <ListaCadastroFinanceiro parametroBusca="busca" key="categorias" rotulo="Categorias financeiras" icone={ICONES_TABELA.categoria} itens={categorias} termosDe={c => `${c.nome} ${c.grupo?.nome ?? "Sem grupo"}`} colunas={colunasCategorias((c) => editar("categoria", c), alternarCategoria, (c) => navegarPara(`/financeiro/configuracoes?aba=produtos&categoriaProduto=${encodeURIComponent(c.id)}`), podeEditar)} onAbrir={podeEditar ? item => editar("categoria", item) : undefined} />}
      {aba === "grupos" && <ListaCadastroFinanceiro parametroBusca="busca" key="grupos" rotulo="Grupos de categorias" icone={ICONES_TABELA.categoria} itens={grupos} colunas={colunasGrupos(g => editar("grupo", g), alternarGrupo).filter(coluna => podeEditar || !coluna.acoes)} onAbrir={podeEditar ? item => editar("grupo", item) : undefined} />}
      {aba === "centros" && <ListaCadastroFinanceiro parametroBusca="busca" key="centros" rotulo="Centros de custo" icone={ICONES_TABELA.valor} itens={config.centrosCusto} colunas={colunasCentros((c) => editar("centro", c), alternarCentro).filter(coluna => podeEditar || !coluna.acoes)} onAbrir={podeEditar ? item => editar("centro", item) : undefined} />}
    </fieldset>
      </TabsContent>
    </Tabs>

    {painel?.entidade === "conta" && <FormConta key={chavePainel} aberto conta={contaSelecionada} destinoNovo={destinoContaNova} ordemInicial={config.contas.reduce((maior, conta) => Math.max(maior, conta.ordem ?? 0), -1) + 1} onSalvo={aoSalvar} onFechar={() => setPainel(null)} />}
    {reativacao && config.contas.some(conta => conta.id === reativacao.id) && <ContaSemelhanteDialog
      key={reativacao.conflito.token}
      conflito={reativacao.conflito}
      acao="Reativar"
      salvando={processando}
      onRevisar={() => setReativacao(null)}
      onConfirmar={(token) => { void reativarConta(reativacao.id, token); }}
    />}
    {parceiroEmConsulta && <DetalheParceiroConsulta parceiro={parceiroEmConsulta} onFechar={fecharConsultaParceiro} />}
    {painel?.entidade === "parceiro" && <FormParceiro key={chavePainel} aberto parceiro={parceiroSelecionado} onSalvo={aoSalvar} onFechar={() => setPainel(null)} />}
    {painel?.entidade === "produto" && <FormProduto key={chavePainel} somenteLeitura={!podeEditar} produto={produtoSelecionado} parceiros={config.parceiros} categorias={categorias} centros={config.centrosCusto} onSalvo={aoSalvar} onFechar={() => setPainel(null)} />}
    {painel?.entidade === "categoria" && <FormCategoria key={chavePainel} categoria={categoriaSelecionada} grupos={grupos} ordemInicial={categorias.reduce((maior, categoria) => Math.max(maior, categoria.ordem), -1) + 1} onSalvo={aoSalvar} onFechar={() => setPainel(null)} />}
    {painel?.entidade === "grupo" && <FormGrupoCategoria key={chavePainel} grupo={grupoSelecionado} ordemInicial={grupos.reduce((maior, g) => Math.max(maior, g.ordem), -1) + 1} onSalvo={aoSalvar} onFechar={() => setPainel(null)} />}
    {painel?.entidade === "centro" && <FormCentroCusto key={chavePainel} centro={centroSelecionado} ordemInicial={config.centrosCusto.reduce((maior, centro) => Math.max(maior, centro.ordem), -1) + 1} onSalvo={aoSalvar} onFechar={() => setPainel(null)} />}

    <ConfirmDialog
      open={exibirConfirmacao}
      title={confirmando ? `Desativar ${confirmando.item.nome}?` : ""}
      message={confirmando ? mensagemDesativar(confirmando) : ""}
      confirmLabel="Desativar"
      cancelLabel={confirmando?.tipo === "conta" || confirmando?.tipo === "categoria" ? "Manter ativa" : "Manter ativo"}
      tone="danger"
      processando={processando}
      onConfirm={() => { void confirmarDesativacao(); }}
      onCancel={() => setConfirmando(null)}
    />
  </div></PaginaFinanceira>;
}
