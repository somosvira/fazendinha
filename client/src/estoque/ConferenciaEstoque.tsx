import { ConfirmDialog } from "@/components/ConfirmDialog";
import { protegerEdicaoNaPagina } from "@/navegacaoGuardada";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ClipboardCheck, Minus, Plus, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ModalTerrano } from "@/components/ModalTerrano";
import { useTelaPequena } from "@/financeiro/useTelaPequena";
import { podeVerValoresFinanceiros } from "@/financeiro/permissoes";
import { brl, Button, ErrorBox, Paginacao } from "../financeiro/financeiro-ui";
import { getUsuario } from "../lib/auth";
import { getPropriedadeAtiva } from "../propriedadeScope";
import { ApiError, type AjusteConferenciaInput, confirmarAjusteConferencia, listarPartidasProduto, previaAjusteEstoque, type LoteProdutoDTO, type PreviaAjusteDTO, type SaldoDTO } from "./api";
import { nomeLoteProduto } from "./SelecaoPartidas";
import { custoMedioPrincipal, exigeContagemInteira, fatorEmbalagem, nomeEmbalagem, nomeUnidadeBase, quantidadePrincipal, usaEmbalagemPrincipal } from "./unidadesProduto";
import "./conferencia-estoque.css";

export type ModoConferencia = "DIFERENCA" | "CONTAGEM";
/** lote: id do lote, NOVO_LOTE para uma entrada em lote novo, vazio = ainda não escolhido. */
type Tentativa = { dados: AjusteConferenciaInput; produto: SaldoDTO; previa: PreviaAjusteDTO; lote: string };
type Entrada = { valor: string; custo: string; origem: string; lote: string; validade: string; saldoEmRevisao?: number; reenvio?: Tentativa };
type LotesProduto = LoteProdutoDTO[] | "carregando" | { erro: string };
type Resultado = { ok: true; operacaoNumero?: number; saldoNovo: number } | { ok: false; erro: string };

const MILESIMOS = 1000;
const ENTRADA_VAZIA: Entrada = { valor: "", custo: "", origem: "", lote: "", validade: "" };
const NOVO_LOTE = "novo";
const formato = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

/** "1,5" ou "1.5" → 1.5; vazio ou inválido → null. */
export function lerNumero(texto: string): number | null {
  const limpo = texto.trim().replace(/\s/g, "");
  if (!limpo || limpo === "-" || limpo === "+") return null;
  const normalizado = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  const numero = Number(normalizado);
  return Number.isFinite(numero) ? numero : null;
}

/** Quanto vale 1 no controle da linha, na unidade de estoque: a embalagem quando ela é a principal. */
function passoBase(produto: SaldoDTO) {
  return usaEmbalagemPrincipal(produto) ? fatorEmbalagem(produto) : 1;
}
function nomePasso(produto: SaldoDTO, quantidade = 2) {
  return usaEmbalagemPrincipal(produto) ? nomeEmbalagem(produto, quantidade) : nomeUnidadeBase(produto, quantidade);
}
const saldoConferido = (produto: SaldoDTO) => produto.saldoParaContagem ?? produto.saldo;

/** Diferença na unidade de estoque (3 casas), ou null quando a linha não muda nada. */
export function diferencaDaLinha(produto: SaldoDTO, modo: ModoConferencia, valor: string): number | null {
  const numero = lerNumero(valor);
  if (numero == null) return null;
  const base = Math.round(numero * passoBase(produto) * MILESIMOS);
  const delta = modo === "DIFERENCA" ? base : base - Math.round(saldoConferido(produto) * MILESIMOS);
  return delta === 0 ? null : delta / MILESIMOS;
}

function medidaDaConferencia(produto: SaldoDTO) {
  return usaEmbalagemPrincipal(produto) ? { unidade: produto.unidade, fator: String(fatorEmbalagem(produto)) } : null;
}

function custoInformado(produto: SaldoDTO, custoTexto: string) {
  const custo = lerNumero(custoTexto);
  if (custo == null || custo < 0) return null;
  const medida = medidaDaConferencia(produto);
  if (medida) return { custoEmbalagem: { valor: custo, ...medida } };
  return { custoUnitario: Math.round(custo * 10000) / 10000 };
}

function sinal(numero: number) { return numero > 0 ? `+${formato.format(numero)}` : formato.format(numero); }
function valorComSinal(valor: number) { return valor > 0 ? `+${brl(valor)}` : valor < 0 ? `−${brl(-valor)}` : brl(0); }
const ITENS_POR_PAGINA = 15;
const hojeCurto = () => new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

/**
 * Conferência rápida do estoque: somar/retirar ou informar a contagem de vários produtos,
 * com o novo saldo e o valor de cada ajuste à vista, e confirmar tudo de uma vez.
 * Cada produto vira um POST /estoque/ajustes próprio: um conflito não desfaz os demais.
 */
export function ConferenciaEstoque({ saldos, carregando, erro, onTentarNovamente, sitioNome, onConfirmado: recarregarSaldos, produtoIds, autoFoco = true }: {
  saldos: SaldoDTO[];
  carregando?: boolean;
  erro?: string | null;
  onTentarNovamente?: () => void;
  sitioNome?: string | null;
  /** Recarrega saldos depois do envio ou da correção de uma linha com saldo divergente. */
  onConfirmado: () => void;
  /** Restringe a conferência a estes produtos (ficha do produto). */
  produtoIds?: string[];
  autoFoco?: boolean;
}) {
  const celular = useTelaPequena(767);
  const verValores = podeVerValoresFinanceiros();
  const [modo, setModo] = useState<ModoConferencia>("DIFERENCA");
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(1);
  const ferramentas = useRef<HTMLDivElement>(null);
  const focoAoAvancar = useRef<string | null>(null);
  const [entradas, setEntradas] = useState<Record<string, Entrada>>({});
  const [previas, setPrevias] = useState<Record<string, { chave: string | null; previa: PreviaAjusteDTO }>>({});
  const [resultados, setResultados] = useState<Record<string, Resultado>>({});
  const [revisando, setRevisando] = useState(false);
  const aguardandoSaldo = !!erro || !!carregando;
  useEffect(() => { if (aguardandoSaldo) setRevisando(false); }, [aguardandoSaldo]);
  const [justificativa, setJustificativa] = useState(() => `Conferência ${hojeCurto()}${getUsuario()?.nome ? ` · ${getUsuario()!.nome}` : ""}`);
  const [lotes, setLotes] = useState<Record<string, LotesProduto>>({});
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const emCurso = useRef(false);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const saida = useRef<((descartar: boolean) => void) | null>(null);
  const semRecibo = Object.values(entradas).some(e => e.reenvio);
  // Uma contagem de zero e um número ainda incompleto também são edições.
  const proteger = enviando || semRecibo || Object.values(entradas).some(e =>
    e.valor.trim() !== "" && (modo === "CONTAGEM" || lerNumero(e.valor) !== 0));
  useEffect(() => {
    if (!proteger) return;
    const liberar = protegerEdicaoNaPagina(() => {
      if (emCurso.current || saida.current) return Promise.resolve(false);
      return new Promise<boolean>(resolver => {
        saida.current = resolver;
        setConfirmarSaida(true);
      });
    });
    return () => {
      liberar();
      saida.current?.(false);
      saida.current = null;
    };
  }, [proteger]);
  function responderSaida(descartar: boolean) {
    saida.current?.(descartar);
    saida.current = null;
    setConfirmarSaida(false);
  }

  const [escopo] = useState(() => ({ usuario: getUsuario()?.id, sitio: getPropriedadeAtiva() }));
  const mesmoEscopo = () => getUsuario()?.id === escopo.usuario && getPropriedadeAtiva() === escopo.sitio;
  const campos = useRef(new Map<string, HTMLInputElement>());
  // Um produto só (vindo da ficha): o campo já abre pronto para digitar.
  const unico = produtoIds?.length === 1 ? produtoIds[0] : null;
  const temSaldos = saldos.length > 0;
  useEffect(() => { if (autoFoco && unico && temSaldos) campos.current.get(unico)?.focus(); }, [autoFoco, unico, temSaldos]);

  const produtos = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return saldos
      .filter(s => !produtoIds || produtoIds.includes(s.produtoId))
      .filter(s => !termo || s.nome.toLocaleLowerCase("pt-BR").includes(termo))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [saldos, busca, produtoIds]);
  // Só a lista visível é paginada. As quantidades, prévias e a revisão
  // continuam vinculadas aos produtos de todas as páginas, mesmo após filtrar.
  const totalPaginas = Math.max(1, Math.ceil(produtos.length / ITENS_POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const inicio = (paginaAtual - 1) * ITENS_POR_PAGINA;
  const visiveis = produtos.slice(inicio, inicio + ITENS_POR_PAGINA);
  useEffect(() => {
    if (focoAoAvancar.current) {
      campos.current.get(focoAoAvancar.current)?.focus();
      focoAoAvancar.current = null;
    }
  }, [paginaAtual]);
  const porId = useMemo(() => new Map(saldos.map(s => [s.produtoId, s])), [saldos]);

  // Linhas com diferença, na ordem da lista (a revisão e o envio seguem a mesma ordem).
  const alteradas = useMemo(() => Object.entries(entradas)
    .map(([id, entrada]) => { const produto = entrada.reenvio?.produto ?? porId.get(id); const diferenca = produto ? diferencaDaLinha(produto, modo, entrada.valor) : null; return produto && diferenca != null ? { produto, entrada, diferenca } : null; })
    .filter((linha): linha is NonNullable<typeof linha> => !!linha)
    .sort((a, b) => a.produto.nome.localeCompare(b.produto.nome, "pt-BR")), [entradas, porId, modo]);

  // Produto com lotes: carrega os lotes do sítio quando a linha muda pela primeira vez.
  const comLotes = alteradas.filter(l => l.produto.rastrearPartidas && !l.entrada.reenvio).map(l => l.produto.produtoId).join(",");
  function carregarLotes(id: string) {
    setLotes(atual => ({ ...atual, [id]: "carregando" }));
    listarPartidasProduto(id)
      .then(lista => setLotes(atual => ({ ...atual, [id]: lista })))
      .catch(falha => setLotes(atual => ({ ...atual, [id]: { erro: falha instanceof Error ? falha.message : String(falha) } })));
  }
  useEffect(() => {
    for (const id of comLotes ? comLotes.split(",") : []) {
      if (lotes[id] && !(typeof lotes[id] === "object" && "erro" in (lotes[id] as object))) continue;
      carregarLotes(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comLotes]);
  const lotesDe = (id: string) => { const l = lotes[id]; return Array.isArray(l) ? l : null; };
  /** Lotes que servem para o sentido do ajuste: retirada só de lote com saldo. */
  const lotesPossiveis = (id: string, diferenca: number) => (lotesDe(id) ?? []).filter(l => diferenca > 0 || Number(l.saldo) > 0);
  /** Lote escolhido, ou o único possível. */
  const loteDaLinha = (produto: SaldoDTO, entrada: Entrada, diferenca: number) => {
    if (!produto.rastrearPartidas) return "";
    const possiveis = lotesPossiveis(produto.produtoId, diferenca);
    if (entrada.lote === NOVO_LOTE) return diferenca > 0 ? NOVO_LOTE : "";
    if (entrada.lote && possiveis.some(l => l.id === entrada.lote)) return entrada.lote;
    if (possiveis.length === 1) return possiveis[0].id;
    return diferenca > 0 && lotesDe(produto.produtoId)?.length === 0 ? NOVO_LOTE : "";
  };
  const partidasDaLinha = (produto: SaldoDTO, entrada: Entrada, diferenca: number) => {
    const lote = loteDaLinha(produto, entrada, diferenca);
    if (!lote) return undefined;
    return lote === NOVO_LOTE ? [{ validade: entrada.validade || null, quantidade: diferenca }] : [{ partidaId: lote, quantidade: diferenca }];
  };

  // Prévia no servidor com atraso curto: o valor sai da mesma regra que grava o ajuste.
  // A recuperação precisa de uma nova prévia, mesmo se a quantidade voltou
  // igual. Tentativas sem recibo preservam a prévia e a chave originais.
  const consultas = aguardandoSaldo ? [] : alteradas.flatMap(({ produto, entrada, diferenca }) => {
    if (entrada.reenvio || saldoConferido(produto) + diferenca < 0) return [];
    const partidas = partidasDaLinha(produto, entrada, diferenca);
    if (produto.rastrearPartidas && !partidas) return [];
    const custo = custoInformado(produto, entrada.custo);
    const medidaEmbalagem = custo == null ? medidaDaConferencia(produto) : null;
    const dados = { produtoId: produto.produtoId, saldoEsperado: saldoConferido(produto), diferenca,
      ...(partidas ? { partidas } : {}), ...(medidaEmbalagem ? { medidaEmbalagem } : {}), ...custo };
    return [{ dados, comCusto: custo !== null, chave: JSON.stringify([dados, entrada.lote]) }];
  });
  const chaves = new Map(consultas.map(c => [c.dados.produtoId, c.chave]));
  // Uma edição afeta apenas a prévia daquele produto. Linhas ocultas pela
  // busca continuam na conferência e conservam sua própria consulta.
  const agendadas = useRef(new Map<string, { chave: string; cancelar: () => void }>());
  useEffect(() => {
    const ativas = agendadas.current;
    return () => {
      for (const pedido of ativas.values()) pedido.cancelar();
      ativas.clear();
    };
  }, []);
  useEffect(() => {
    const ativas = agendadas.current;
    const invalidadas = new Set<string>();
    for (const [id, pedido] of ativas) {
      if (chaves.get(id) === pedido.chave) continue;
      pedido.cancelar();
      ativas.delete(id);
      if (previas[id]) invalidadas.add(id);
    }
    if (invalidadas.size) setPrevias(atual => {
      const novas = { ...atual };
      for (const id of invalidadas) {
        // Mantém os campos de custo montados durante a edição. Voltar ao
        // valor anterior ainda exige a nova resposta antes da confirmação.
        if (chaves.has(id) && novas[id]?.previa.semBase) novas[id] = { ...novas[id], chave: null };
        else delete novas[id];
      }
      return novas;
    });
    for (const { dados, comCusto, chave } of consultas) {
      const id = dados.produtoId;
      if (ativas.has(id)) continue;
      const controle = new AbortController();
      const receber = (previa: PreviaAjusteDTO) => {
        if (controle.signal.aborted || !mesmoEscopo()) return;
        // Um erro ao validar o preço precisa deixar esse mesmo campo editável.
        if (previa.impedimento && comCusto) {
          previa = { ...previa, semBase: true };
        }
        setPrevias(atual => ({ ...atual, [id]: { chave, previa } }));
        // Uma recarga disparada por outra linha não substitui a revisão desta quantidade.
        if (previa.saldoMudou) setEntradas(atual => !atual[id] || atual[id].saldoEmRevisao === previa.saldoAnterior ? atual
          : { ...atual, [id]: { ...atual[id], saldoEmRevisao: previa.saldoAnterior } });
      };
      const temporizador = window.setTimeout(() => {
        if (!mesmoEscopo()) return;
        previaAjusteEstoque(dados, controle.signal)
          .then(receber)
          .catch(falha => receber({ saldoAnterior: dados.saldoEsperado, saldoNovo: dados.saldoEsperado + dados.diferenca, diferenca: dados.diferenca,
            saldoMudou: false, semBase: false, estimado: false, valorTotal: null, custoUnitario: null, impedimento: falha instanceof Error ? falha.message : String(falha) }));
      }, 300);
      ativas.set(id, { chave, cancelar() { window.clearTimeout(temporizador); controle.abort(); } });
    }
  }, [chaves, consultas, mesmoEscopo, previas]);

  // Não liberar uma linha com a prévia de outro lote ou quantidade durante a espera.
  const previaPronta = (id: string) => entradas[id]?.reenvio?.previa
    ?? (previas[id]?.chave === chaves.get(id) ? previas[id]?.previa : null);
  const retiradaDemais = (produto: SaldoDTO) => `A retirada passa do saldo: há ${quantidadePrincipal(produto, saldoConferido(produto))} no estoque.`;
  const pendenciaDaLinha = (linha: (typeof alteradas)[number]): string | null => {
    if (linha.entrada.reenvio) return null;
    const previa = previaPronta(linha.produto.produtoId);
    if (saldoConferido(linha.produto) + linha.diferenca < 0) return retiradaDemais(linha.produto);
    if (linha.produto.rastrearPartidas) {
      const id = linha.produto.produtoId;
      if (!lotesDe(id)) return "Carregando lotes…";
      const lote = loteDaLinha(linha.produto, linha.entrada, linha.diferenca);
      if (!lote) return "Escolha o lote.";
      const escolhido = lotesDe(id)!.find(l => l.id === lote);
      if (escolhido && linha.diferenca < 0 && Number(escolhido.saldo) + linha.diferenca < -1e-9) return `O lote ${nomeLoteProduto(escolhido)} tem só ${quantidadePrincipal(linha.produto, Number(escolhido.saldo))}.`;
    }
    if (previa?.impedimento) return previa.impedimento;
    if (previa?.saldoMudou || linha.entrada.saldoEmRevisao != null) return "O saldo mudou.";
    if (previa?.semBase && (custoInformado(linha.produto, linha.entrada.custo) == null || linha.entrada.origem.trim().length < 5)) return "Informe o valor e de onde ele vem.";
    if (!previa) return "Calculando…";
    return null;
  };
  const prontas = alteradas.filter(l => !pendenciaDaLinha(l));
  const totalValor = prontas.reduce((soma, l) => soma + (previaPronta(l.produto.produtoId)?.valorTotal ?? 0), 0);
  const semValor = alteradas.length - prontas.length;

  const editar = (id: string, patch: Partial<Entrada>) => {
    const anterior = entradas[id] ?? ENTRADA_VAZIA;
    const mudaLote = (patch.lote != null && patch.lote !== anterior.lote)
      || (patch.validade != null && patch.validade !== anterior.validade);
    if (patch.valor != null && entradas[id]?.saldoEmRevisao != null && mesmoEscopo()) {
      recarregarSaldos();
      if (porId.get(id)?.rastrearPartidas) carregarLotes(id);
    }
    if (mudaLote) setPrevias(atual => { const { [id]: _, ...resto } = atual; return resto; });
    setEntradas(atual => ({ ...atual, [id]: { ...(atual[id] ?? ENTRADA_VAZIA),
      ...(mudaLote ? { custo: "", origem: "" } : {}), ...(patch.valor != null ? { saldoEmRevisao: undefined } : {}),
      reenvio: undefined, ...patch } }));
    setResultados(atual => { if (!atual[id] || atual[id].ok) return atual; const { [id]: _, ...resto } = atual; return resto; });
  };
  const passo = (produto: SaldoDTO, direcao: 1 | -1) => {
    const atual = lerNumero(entradas[produto.produtoId]?.valor ?? "");
    const inicial = modo === "CONTAGEM" ? saldoConferido(produto) / passoBase(produto) : 0;
    const proximo = Math.round(((atual ?? inicial) + direcao) * MILESIMOS) / MILESIMOS;
    editar(produto.produtoId, { valor: modo === "CONTAGEM" && proximo < 0 ? "0" : formato.format(proximo).replace(/\./g, "") });
  };
  const bloquearModo = aguardandoSaldo || enviando || Object.entries(entradas).some(([id, entrada]) =>
    !entrada.reenvio && !porId.has(id) && entrada.valor.trim() !== "");
  // Não acrescentar um produto ao diálogo depois de a pessoa iniciar a
  // revisão. Impedimentos já calculados continuam permitindo o envio parcial.
  const calculando = consultas.some(({ dados }) => !previaPronta(dados.produtoId))
    || alteradas.some(({ produto, entrada }) => produto.rastrearPartidas && !entrada.reenvio
      && (!lotes[produto.produtoId] || lotes[produto.produtoId] === "carregando"));
  const podeRevisar = !aguardandoSaldo && !enviando && !calculando && prontas.length > 0;
  const trocarModo = (novo: string) => {
    if (bloquearModo || novo === modo) return;
    if (novo !== "DIFERENCA" && novo !== "CONTAGEM") return;
    // Converte o que já foi digitado para não perder a conferência ao trocar o modo.
    setEntradas(atual => Object.fromEntries(Object.entries(atual).map(([id, entrada]) => {
      const produto = entrada.reenvio?.produto ?? porId.get(id); const numero = lerNumero(entrada.valor);
      if (!produto || numero == null) return [id, entrada];
      const saldo = saldoConferido(produto) / passoBase(produto);
      const convertido = novo === "CONTAGEM" ? saldo + numero : numero - saldo;
      return [id, { ...entrada, valor: formato.format(Math.round(convertido * MILESIMOS) / MILESIMOS).replace(/\./g, "") }];
    })));
    setModo(novo);
  };
  const avancar = (evento: KeyboardEvent<HTMLInputElement>, indice: number) => {
    if (evento.key !== "Enter" || evento.nativeEvent.isComposing) return;
    evento.preventDefault();
    const proximo = produtos[inicio + indice + 1];
    if (!proximo) {
      if (podeRevisar) setRevisando(true);
    } else if (indice + 1 === ITENS_POR_PAGINA) {
      focoAoAvancar.current = proximo.produtoId;
      setPagina(paginaAtual + 1);
    } else {
      campos.current.get(proximo.produtoId)?.focus();
    }
  };

  async function confirmar() {
    if (!podeRevisar || emCurso.current) return;
    if (justificativa.trim().length < 5) { setErroEnvio("Escreva uma justificativa com pelo menos 5 caracteres."); return; }
    emCurso.current = true;
    setEnviando(true); setErroEnvio(null);
    const novos: Record<string, Resultado> = {};
    const pendentes: Record<string, Tentativa> = {};
    // Um de cada vez: os ajustes do mesmo sítio disputam o mesmo controle de valorização.
    for (const { produto, entrada, diferenca } of prontas) {
      const id = produto.produtoId;
      if (!mesmoEscopo()) {
        novos[id] = { ok: false, erro: "A sessão ou o sítio mudou. Confira o estoque antes de continuar." };
        if (entrada.reenvio) pendentes[id] = entrada.reenvio;
        continue;
      }
      const previa = previaPronta(id)!;
      const custo = previa.semBase ? custoInformado(produto, entrada.custo) : null;
      const medidaEmbalagem = custo == null ? medidaDaConferencia(produto) : null;
      const partidas = partidasDaLinha(produto, entrada, diferenca);
      const tentativa = entrada.reenvio ?? {
        produto, previa, lote: rotuloLote(produto, entrada, diferenca),
        dados: { chave: crypto.randomUUID(), produtoId: id, saldoEsperado: saldoConferido(produto), diferenca, observacao: justificativa.trim(),
          ...(partidas ? { partidas } : {}),
          ...(medidaEmbalagem ? { medidaEmbalagem } : {}),
          ...(custo != null ? { ...custo, referenciaValor: entrada.origem.trim().slice(0, 200), evidenciaValor: entrada.origem.trim() } : {}) },
      };
      try {
        const r = await confirmarAjusteConferencia(tentativa.dados);
        novos[id] = { ok: true, saldoNovo: r.quantidadeContada };
      } catch (falha) {
        // Uma falha de transporte pode ocorrer depois do commit. A releitura de saldo
        // não pode transformar o reenvio em um segundo ajuste.
        if (!(falha instanceof ApiError && falha.status >= 400 && falha.status < 500)) pendentes[id] = tentativa;
        novos[id] = { ok: false, erro: falha instanceof Error ? falha.message : String(falha) };
      }
    }
    setResultados(atual => ({ ...atual, ...novos }));
    setPrevias(atual => Object.fromEntries(Object.entries(atual).filter(([id]) => !novos[id]?.ok && !pendentes[id])));
    setEntradas(atual => Object.fromEntries(Object.entries(atual).filter(([id]) => !novos[id]?.ok)
      .map(([id, entrada]) => [id, { ...entrada, reenvio: pendentes[id] }])));
    setLotes(atual => Object.fromEntries(Object.entries(atual).filter(([id]) => !novos[id]?.ok)));
    emCurso.current = false;
    setEnviando(false); setRevisando(false);
    if (mesmoEscopo()) recarregarSaldos();
  }

  const registrados = Object.entries(resultados).filter(([, r]) => r.ok).length;
  const falhas = Object.entries(resultados).filter(([, r]) => !r.ok).length;

  const controleQuantidade = (produto: SaldoDTO, indice: number) => {
    const entrada = entradas[produto.produtoId] ?? ENTRADA_VAZIA;
    const rotulo = modo === "DIFERENCA" ? `Somar ou retirar de ${produto.nome}` : `Quantidade contada de ${produto.nome}`;
    return <div className="conferencia-stepper">
      <button type="button" aria-label={`Diminuir ${produto.nome}`} onClick={() => passo(produto, -1)}><Minus size={18} aria-hidden="true" /></button>
      <Input ref={el => { if (el) campos.current.set(produto.produtoId, el); else campos.current.delete(produto.produtoId); }} aria-label={rotulo}
        inputMode={exigeContagemInteira(produto) ? "numeric" : "decimal"} enterKeyHint="next" autoComplete="off"
        placeholder={modo === "DIFERENCA" ? "0" : formato.format(saldoConferido(produto) / passoBase(produto))}
        value={entrada.valor} onChange={e => editar(produto.produtoId, { valor: e.target.value })} onKeyDown={e => avancar(e, indice)} />
      <button type="button" aria-label={`Aumentar ${produto.nome}`} onClick={() => passo(produto, 1)}><Plus size={18} aria-hidden="true" /></button>
    </div>;
  };

  const previaLinha = (produto: SaldoDTO) => {
    const entrada = entradas[produto.produtoId] ?? ENTRADA_VAZIA;
    produto = entrada.reenvio?.produto ?? produto;
    const diferenca = diferencaDaLinha(produto, modo, entrada.valor);
    if (diferenca == null) return <span className="conferencia-sem-alteracao">sem alteração</span>;
    const previa = previaPronta(produto.produtoId);
    const novo = saldoConferido(produto) + diferenca;
    return <div className="conferencia-previa" aria-live="polite">
      <span>{quantidadePrincipal(produto, saldoConferido(produto))} → <strong>{quantidadePrincipal(produto, novo)}</strong></span>
      {verValores && (previa?.valorTotal != null
        ? <strong className={previa.valorTotal >= 0 ? "conferencia-mais" : "conferencia-menos"}>{previa.estimado ? "≈ " : ""}{valorComSinal(previa.valorTotal)}</strong>
        : previa?.semBase ? <span className="conferencia-sem-alteracao">valor a informar</span>
          : !previa && chaves.has(produto.produtoId) ? <span className="conferencia-sem-alteracao">calculando…</span> : null)}
    </div>;
  };

  const seletorLote = (produto: SaldoDTO, entrada: Entrada, diferenca: number) => {
    const estado = lotes[produto.produtoId];
    if (!estado || estado === "carregando") return <p className="conferencia-sem-alteracao">Carregando lotes…</p>;
    if (!Array.isArray(estado)) return <p role="alert" className="conferencia-erro">{estado.erro}</p>;
    const possiveis = lotesPossiveis(produto.produtoId, diferenca);
    const escolhido = loteDaLinha(produto, entrada, diferenca);
    if (diferenca < 0 && !possiveis.length) return <p role="alert" className="conferencia-erro">Nenhum lote com saldo neste sítio.</p>;
    return <div className="conferencia-lote">
      <label>{diferenca > 0 ? "Somar no lote" : "Retirar do lote"}
        <SelectCampo aria-label={`Lote de ${produto.nome}`} value={escolhido} onValueChange={lote => editar(produto.produtoId, { lote })}>
          {!escolhido && <option value="">Escolha o lote</option>}
          {possiveis.map(l => <option key={l.id} value={l.id}>{nomeLoteProduto(l)} · {quantidadePrincipal(produto, Number(l.saldo))}</option>)}
          {diferenca > 0 && <option value={NOVO_LOTE}>Lote novo</option>}
        </SelectCampo>
      </label>
      {escolhido === NOVO_LOTE && <label>Validade
        <Input type="date" aria-label={`Validade do lote novo de ${produto.nome}`} value={entrada.validade} onChange={e => editar(produto.produtoId, { validade: e.target.value })} />
        <span className="conferencia-meta">Deixe em branco se não souber.</span>
      </label>}
    </div>;
  };

  const detalhesLinha = (produto: SaldoDTO) => {
    const entrada = entradas[produto.produtoId] ?? ENTRADA_VAZIA;
    const previa = previaPronta(produto.produtoId);
    const resultado = resultados[produto.produtoId];
    if (entrada.reenvio) return <p role="alert" className="conferencia-erro">
      {resultado && !resultado.ok && resultado.erro} Reenvie para conferir o ajuste original. Editar a quantidade inicia outro ajuste.
    </p>;
    const alterada = diferencaDaLinha(produto, modo, entrada.valor) != null;
    // Preserva o foco do campo enquanto a mudança de custo recalcula o valor.
    const semBase = (previa ?? previas[produto.produtoId]?.previa)?.semBase;
    return <>
      {produto.rastrearPartidas && alterada && seletorLote(produto, entrada, diferencaDaLinha(produto, modo, entrada.valor)!)}
      {alterada && semBase && verValores && <div className="conferencia-primeira-entrada">
        <label>Valor por {nomePasso(produto, 1)} *<Input aria-label={`Valor por ${nomePasso(produto, 1)} de ${produto.nome}`} inputMode="decimal" placeholder="R$ 0,00" value={entrada.custo} onChange={e => editar(produto.produtoId, { custo: e.target.value })} /></label>
        <label>De onde vem o valor *<Input aria-label={`Origem do valor de ${produto.nome}`} placeholder="Ex.: NF 4512 de 10/12" value={entrada.origem} onChange={e => editar(produto.produtoId, { origem: e.target.value })} /></label>
        <p className="conferencia-aviso">Primeira entrada com valor {produto.rastrearPartidas ? "deste lote" : "deste produto"}: informe o valor pago e de onde ele vem.</p>
      </div>}
      {alterada && semBase && !verValores && <p className="conferencia-aviso">{produto.rastrearPartidas ? "Este lote" : "Este produto"} ainda não tem valor registrado. Peça a quem vê valores para fazer a primeira entrada.</p>}
      {alterada && saldoConferido(produto) + diferencaDaLinha(produto, modo, entrada.valor)! < 0
        ? <p role="alert" className="conferencia-erro">{retiradaDemais(produto)}</p>
        : alterada && previa?.impedimento && <p role="alert" className="conferencia-erro">{previa.impedimento}</p>}
      {alterada && entrada.saldoEmRevisao != null && <p role="alert" className="conferencia-erro">O saldo mudou para {quantidadePrincipal(produto, previa?.saldoAnterior ?? entrada.saldoEmRevisao)} enquanto você conferia. Informe a quantidade novamente antes de confirmar.</p>}
      {resultado && !resultado.ok && <p role="alert" className="conferencia-erro">{resultado.erro}</p>}
      {resultado?.ok && !alterada && <p className="conferencia-ok">Registrado · {quantidadePrincipal(produto, resultado.saldoNovo)}</p>}
    </>;
  };

  const rotuloLote = (produto: SaldoDTO, entrada: Entrada, diferenca: number) => {
    const lote = loteDaLinha(produto, entrada, diferenca);
    if (lote === NOVO_LOTE) return entrada.validade ? `Lote novo · validade ${entrada.validade.split("-").reverse().join("/")}` : "Lote novo · validade não informada";
    const escolhido = lotesDe(produto.produtoId)?.find(l => l.id === lote);
    const nome = escolhido ? nomeLoteProduto(escolhido) : "";
    return !nome || /^lote\b/i.test(nome) ? nome : `Lote ${nome}`;
  };

  const alteradasPorId = new Map(alteradas.map(linha => [linha.produto.produtoId, linha]));
  const classeLinha = (produto: SaldoDTO) => {
    const id = produto.produtoId;
    const linha = alteradasPorId.get(id);
    if (resultados[id] && !resultados[id].ok) return "conferencia-linha erro";
    if (linha && pendenciaDaLinha(linha) && previaPronta(id)) return "conferencia-linha pendente";
    return linha ? "conferencia-linha alterada" : "conferencia-linha";
  };
  const custoTexto = (produto: SaldoDTO) => produto.custoMedio == null ? "sem valor registrado" : `${brl(custoMedioPrincipal(produto))} por ${nomePasso(produto, 1)}`;

  const lista = celular
    ? <ul className="conferencia-cartoes" aria-label="Produtos para conferir">{visiveis.map((produto, i) => <li key={produto.produtoId} className={classeLinha(produto)}>
        <div className="conferencia-nome">{produto.nome}</div>
        <div className="conferencia-meta">Saldo {quantidadePrincipal(produto, saldoConferido(produto))}{verValores && <> · {custoTexto(produto)}</>}</div>
        <div className="conferencia-controles">{controleQuantidade(produto, i)}{previaLinha(produto)}</div>
        {detalhesLinha(produto)}
      </li>)}</ul>
    : <div className="conferencia-tabela-moldura"><table className="conferencia-tabela" aria-label="Produtos para conferir">
        <thead><tr><th>Produto</th><th className="num">Saldo atual</th>{verValores && <th className="num">Custo médio</th>}<th>{modo === "DIFERENCA" ? "Somar ou retirar" : "Quantidade contada"}</th><th className="num">Novo saldo{verValores ? " e efeito" : ""}</th></tr></thead>
        <tbody>{visiveis.map((produto, i) => <tr key={produto.produtoId} className={classeLinha(produto)}>
          <td><strong>{produto.nome}</strong>{detalhesLinha(produto)}</td>
          <td className="num">{quantidadePrincipal(produto, saldoConferido(produto))}</td>
          {verValores && <td className="num">{produto.custoMedio == null ? <span className="conferencia-sem-alteracao">sem valor</span> : brl(custoMedioPrincipal(produto))}</td>}
          <td>{controleQuantidade(produto, i)}</td>
          <td className="num">{previaLinha(produto)}</td>
        </tr>)}</tbody>
      </table></div>;

  return <div className="conferencia-estoque">
    <div ref={ferramentas} className="conferencia-ferramentas">
      {!produtoIds && <label className="conferencia-busca"><Search size={16} aria-hidden="true" /><Input aria-label="Buscar produto" placeholder="Buscar produto" value={busca} onChange={e => { setBusca(e.target.value); setPagina(1); }} autoFocus={autoFoco && !celular} /></label>}
      <ToggleGroup type="single" variant="outline" aria-label="Como informar" disabled={bloquearModo} value={modo} onValueChange={trocarModo} className="conferencia-modo">
        <ToggleGroupItem value="DIFERENCA">Somar ou retirar</ToggleGroupItem>
        <ToggleGroupItem value="CONTAGEM" aria-label="Quantidade contada">{celular ? "Contagem" : "Quantidade contada"}</ToggleGroupItem>
      </ToggleGroup>
      {sitioNome && <span className="conferencia-sitio">{sitioNome}</span>}
    </div>
    {(registrados > 0 || falhas > 0) && <p role="status" className={falhas ? "conferencia-resumo-envio com-falha" : "conferencia-resumo-envio"}>
      {registrados > 0 && `${registrados} ${registrados === 1 ? "ajuste registrado" : "ajustes registrados"}.`}{falhas > 0 && ` ${falhas} ${falhas === 1 ? "precisa" : "precisam"} de nova conferência.`}</p>}
    <ErrorBox erro={erro ?? null} />
    {erro ? onTentarNovamente && <Button secondary onClick={onTentarNovamente}>Tentar novamente</Button>
      : carregando && !saldos.length ? <p role="status" className="conferencia-sem-alteracao">Carregando saldos…</p>
      : !produtos.length ? <p className="conferencia-sem-alteracao">{busca ? "Nenhum produto com esse nome." : "Nenhum produto no estoque deste sítio."}</p> : lista}

    {!erro && totalPaginas > 1 && <Paginacao pagina={paginaAtual} totalPaginas={totalPaginas}
      total={produtos.length} porPagina={ITENS_POR_PAGINA} rotulo="Paginação da conferência" substantivo="produtos"
      onPagina={numero => {
        setPagina(numero);
        ferramentas.current?.scrollIntoView?.({ block: "start" });
      }} />}

    {!erro && <div className="conferencia-rodape" role="region" aria-label="Resumo da conferência">
      <div>
        <span className="conferencia-contagem">{alteradas.length === 0 ? "Nenhum produto alterado" : `${alteradas.length} ${alteradas.length === 1 ? "produto alterado" : "produtos alterados"}`}{semValor > 0 && ` · ${semValor} com pendência`}</span>
        {verValores && prontas.length > 0 && <strong className={totalValor >= 0 ? "conferencia-total conferencia-mais" : "conferencia-total conferencia-menos"}>{valorComSinal(totalValor)}</strong>}
      </div>
      <Button disabled={!podeRevisar} aria-label="Revisar e confirmar" onClick={() => setRevisando(true)}>{celular ? "Revisar" : "Revisar e confirmar"}</Button>
    </div>}

    <ModalTerrano aberto={revisando} titulo={`Revisar ${prontas.length} ${prontas.length === 1 ? "ajuste" : "ajustes"}`} contexto={sitioNome ? `${sitioNome} · data de hoje` : "Data de hoje"} icone={ClipboardCheck} largura="padrao"
      onFechar={() => setRevisando(false)} bloqueado={enviando}
      rodape={<><Button secondary disabled={enviando} onClick={() => setRevisando(false)}>Voltar e corrigir</Button><Button carregando={enviando} disabled={!podeRevisar} onClick={() => void confirmar()}>{`Confirmar ${prontas.length} ${prontas.length === 1 ? "ajuste" : "ajustes"}`}</Button></>}>
      <table className="conferencia-revisao" aria-label="Ajustes a confirmar">
        <thead><tr><th>Produto</th><th className="num col-saldo">Saldo</th><th className="num">Ajuste</th>{verValores && <th className="num">Efeito</th>}</tr></thead>
        <tbody>{prontas.map(({ produto, diferenca, entrada }) => { const previa = previaPronta(produto.produtoId); return <tr key={produto.produtoId}>
          <td>{produto.nome}{entrada.reenvio && <div className="conferencia-meta">Reenvio do ajuste original · {entrada.reenvio.dados.observacao}</div>}{produto.rastrearPartidas && <div className="conferencia-meta">{entrada.reenvio?.lote ?? rotuloLote(produto, entrada, diferenca)}</div>}{previa?.semBase && <div className="conferencia-meta">{brl(lerNumero(entrada.custo))} por {nomePasso(produto, 1)} · {entrada.origem}</div>}</td>
          <td className="num col-saldo">{quantidadePrincipal(produto, saldoConferido(produto))} → {quantidadePrincipal(produto, saldoConferido(produto) + diferenca)}</td>
          <td className="num">{sinal(Math.round((diferenca / passoBase(produto)) * MILESIMOS) / MILESIMOS)} {nomePasso(produto, Math.abs(diferenca / passoBase(produto)))}</td>
          {verValores && <td className={`num ${(previa?.valorTotal ?? 0) >= 0 ? "conferencia-mais" : "conferencia-menos"}`}>{previa?.valorTotal == null ? "—" : `${previa.estimado ? "≈ " : ""}${valorComSinal(previa.valorTotal)}`}</td>}
        </tr>; })}</tbody>
        {verValores && <tfoot><tr><td>Efeito no estoque</td><td className="col-saldo" /><td /><td className={`num ${totalValor >= 0 ? "conferencia-mais" : "conferencia-menos"}`}>{valorComSinal(totalValor)}</td></tr></tfoot>}
      </table>
      <label className="conferencia-justificativa">Justificativa *
        <Textarea aria-label="Justificativa" disabled={enviando} readOnly={prontas.every(l => l.entrada.reenvio)} maxLength={200} enterKeyHint="go" value={justificativa} onChange={e => setJustificativa(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void confirmar(); } }} />
      </label>
      {erroEnvio && <p role="alert" className="conferencia-erro">{erroEnvio}</p>}
      <p className="conferencia-meta">Cada produto é salvo separado: se um falhar, os outros continuam.</p>
    </ModalTerrano>
    <ConfirmDialog open={confirmarSaida} title={semRecibo ? "Sair com envio sem confirmação?" : "Descartar alterações?"}
      message={semRecibo
        ? "O servidor pode ter registrado os ajustes. Se sair, confira o histórico antes de lançar novamente."
        : "Ao sair, você perderá as quantidades e a justificativa que ainda não salvou."}
      confirmLabel={semRecibo ? "Sair da conferência" : "Descartar alterações"} cancelLabel="Continuar editando"
      tone="danger" focoInicial="cancelar" onConfirm={() => responderSaida(true)} onCancel={() => responderSaida(false)} />
  </div>;
}

