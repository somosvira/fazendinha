import { SeletorProdutoLocal } from "../estoque/SeletorProdutoLocal";
import { chaveNomeBanco } from "./lib/bancoReferencia";
import { revisaoFinanceira, usePrivacidadeFinanceira } from "./privacidadeFinanceira";
import { CampoBancoReferencia } from "./CampoBancoReferencia";
import { EstadoConsultaContas } from "./EstadoConsultaContas";
import { useConfiguracaoLiquidacao, useContasParaLiquidacao } from "./useConfiguracaoLiquidacao";
import { transacaoImediataDaOperacao, vinculoDaLiquidacao } from "./lib/modo-financeiro";
import { chaveCacheAnimal, contextoCacheAnimal, removerCacheAnimal, removerCachesAnimal, vincularCachesAnimal } from "./cacheCadastroAnimal";
import { animalArremateSimulado } from "./ArremateSimulado";
import { AjudaCampo } from "@/components/Dica";
import { useDescarteTrabalhoAtivo } from "./descarteTrabalhoAtivo";
import { previaDesconto } from "./lib/composicaoCompra";
import { PageHeader, Empty, PaginaFinanceira } from "./financeiro-ui";
import { CAMPO, CampoErro, SELECT } from "./CamposOperacao";
import { SecaoAnimais, animaisDaCompraOriginal, categoriaComumDosAnimais, categoriaEfetivaAnimal, categoriaPadraoAnimais, pendenciaPrecoAnimal, type AnimalCompraForm, type ErroAnimalApi } from "./AnimaisCompra";
import { UNIDADE_ITEM_ANIMAL, valoresDosAnimais, type UnidadePrecoAnimal } from "./lib/compra-animais";
import { bloquearAlteracaoAnimal, podeVerValoresFinanceiros } from "./permissoes";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Button as UiButton } from "@/components/ui/button";
import { SelectCampo } from "./SelectCampo";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/DatePicker";
import { type SyntheticEvent, type KeyboardEvent, type ChangeEvent, type FormEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ConfirmacaoCiencia } from "../components/ConfirmacaoCiencia";
import { SelecaoPartidas, conferirDistribuicaoPartidas, ErroDistribuicaoPartidas, type DistribuicaoPartida } from "../estoque/SelecaoPartidas";
import { ArrowLeft, ArrowUpDown, ChevronDown, ChartPie, CircleAlert, FileText, Info, ListChecks, Loader2, Package, Paperclip, Plus, Trash2, Wand2 } from "lucide-react";
import { registrarGuardaHistorico } from "../navegacaoGuardada";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { getPropriedadeAtiva, pedirTrocaSitio } from "../propriedadeScope";
import { EscolhaSitio } from "@/components/EscolhaSitio";
import { listarPropriedades } from "@/api/propriedades";
import { usePropriedadesConhecidas } from "@/api/propriedadesConhecidas";
import { anexarDocumentoOperacao, anexarDocumentoRascunho, ApiError, atualizarDocumentoRascunho, confirmarRascunhoOperacao, criarOperacao, descartarRascunhoOperacao, registrarAjusteEstoque, removerDocumentoRascunho, salvarRascunhoOperacao, simularParcelasOperacao, type ConfiguracoesFinanceiras, type DocumentoFinanceiro, type Operacao, type RascunhoOperacao, type SimulacaoParcelas, type SaldoNegativo } from "./novo-api";
import { brl, Button, dataBR, emDias, ErrorBox, hoje, TIPO_OPERACAO } from "./financeiro-ui";
import { LinhaPrevia as ReviewLine } from "./LinhaPrevia";
import { FORMAS_PAGAMENTO, parceiroCompativel, parcelasSugeridas } from "./lib/parceiros";
import { deCentavos, paraCentavos, somarParcelas, type FrequenciaParcelas } from "./lib/parcelas";
import { atualizarDocumentosRascunho, concluirEdicaoRascunho, contextoEdicaoRascunho, enfileirarSalvamentoRascunho, estadoRascunhoAtivo, guardarEdicaoRascunho, marcarEdicaoRascunho } from "./rascunhoAtivo";
import { listarSaldos, obterCustoMedio, obterUltimoPreco, previaAjusteEstoque, type PreviaAjusteDTO, type SaldoDTO, type UltimoPrecoDTO } from "../estoque/api";
import { useConfiguracaoEstoque } from "../estoque/useConfiguracaoEstoque";
import { SeletorProdutoCatalogo, type ProdutoEscolhido } from "../estoque/SeletorProdutoCatalogo";
import { UNIDADE_EMBALAGEM, descreverConversaoEmbalagem, embalagemDoItem, embalagemDoSnapshot, mesmaEmbalagem, quantidadeEstoqueEmbalagem, rotuloApresentacaoEmbalagem, rotuloEmbalagem, type EmbalagemItem } from "../estoque/embalagem";
import { nomeEmbalagem, nomeUnidadeBase, quantidadeBaseDeEmbalagens, quantidadeBaseProduto, quantidadePrincipal, fatorEmbalagem, temEmbalagemComConteudo, usaEmbalagemPrincipal } from "../estoque/unidadesProduto";
import { rotuloUnidade } from "../lib/unidades";
import { navegarPara } from "../router";
import { podeAjustarEstoque } from "../estoque/navegacao";
import { CaminhoOperacoes } from "./CaminhoOperacoes";
import { codigoOperacao } from "../estoque/navegacao";
import { RegistrandoEm, rotuloComSitio } from "../components/RegistrandoEm";
import { rascunhoTemConteudo } from "./lib/rascunho";

type Condicao = "A_VISTA" | "A_PRAZO" | "PARCIAL" | "SEM_EFEITO_FINANCEIRO";
type ModoValor = "UNITARIO" | "TOTAL";

const TIPOS_COM_CATALOGO = new Set(["COMPRA_CONSUMO_DIRETO", "COMPRA_ESTOQUE", "INVENTARIO_INICIAL", "BONIFICACAO"]);
const TIPOS_COM_EMBALAGEM = new Set(["COMPRA_ESTOQUE", "INVENTARIO_INICIAL"]);
type ItemForm = { /** Item do catálogo escolhido no seletor: adotado como produto da fazenda ao confirmar (docs/produtos.md, Adoção). */ produtoCatalogoId?: string; servico?: boolean; catalogoNome?: string; elegivelDesconto?: boolean; categoriaId: string; centroCustoId: string; id: number; produtoId: string; descricao: string; quantidade: string; unidade: string; embalagem?: EmbalagemItem; modoValor: ModoValor; valorUnitario: string; valorTotal: string; partidas?: DistribuicaoPartida[] };
type ParcelaForm = { id: number; valor: string; vencimento: string };
type AnexoForm = { id: number; arquivo: File; tipo: string; numero: string };
type AnexoPendente = AnexoForm & { erro: string };
type AnexoEnviando = { id: number; nome: string; tamanho: number };
type EstadoFormulario = {
  tipo: string; condicao: Condicao; descricao: string; valorOperacao: string; itens: ItemForm[];
  centroEscolhidoManualmente?: boolean; parceiroId: string; categoriaId: string; centroCustoId: string; contaId: string; bancoReferencia?: string;
  referenciaValor?: string; evidenciaValor?: string; centroCustoPorItem?: boolean; descontoComercial?: string; logisticaValor?: string; logisticaCategoriaId?: string; logisticaCentroId?: string;
  formaPagamento: string; data: string; valorAgora: string; parcelas: ParcelaForm[];
  geradorParcelas?: { quantidade: string; frequencia: FrequenciaParcelas; primeiroVencimento: string };
  /** Compra de animais: animais já confirmados no modal, unidade de preço e valor do lote. */
  animais?: AnimalCompraForm[]; unidadePrecoAnimal?: UnidadePrecoAnimal; valorLote?: string;
  /** Categoria financeira de todos os animais (#395); rascunhos anteriores derivam dos animais. */
  categoriaAnimais?: string;
};
/** Linha que entra no cálculo de desconto, categorias e centros: um animal ou um item da lista. */
type LinhaCompra = { chave: string; rotulo: string; total: number; elegivelDesconto?: boolean; categoriaId: string; centroCustoId: string; animalId?: number; itemId?: number };

// AJUSTE_ESTOQUE fica de fora dos dois conjuntos de propósito: ele não tem itens
// livres — é uma contagem de UM produto (saldo lido × quantidade contada) e vai
// para POST /estoque/ajustes, não para o fluxo de rascunho/itens das demais.
const TIPO_AJUSTE = "AJUSTE_ESTOQUE";
const MSG_CONFLITO_SALDO = "O estoque mudou desde que você abriu esta tela. Atualize o saldo e confira a diferença.";
const MAX_QTD_AJUSTE = 999999999.999; // mesmo limite do servidor (ajusteContagemSchema)
const TIPOS_COM_ITENS = new Set(["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "COMPRA_ANIMAIS", "VENDA", "INVENTARIO_INICIAL", "BONIFICACAO", "DEVOLUCAO", "PRODUCAO"]);
const TIPOS_COM_ESTOQUE = new Set(["COMPRA_ESTOQUE", "VENDA", "INVENTARIO_INICIAL", "BONIFICACAO", "DEVOLUCAO", "PRODUCAO"]);
const TIPOS_FINANCEIROS = new Set(["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "COMPRA_ANIMAIS", "SERVICO", "VENDA", "DEVOLUCAO"]);
const TIPOS_COM_PARCEIRO = new Set(["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "COMPRA_ANIMAIS", "SERVICO", "VENDA", "DEVOLUCAO"]);
const TIPOS_DOCUMENTO = { NOTA_FISCAL: "Nota fiscal", BOLETO: "Boleto", CONTRATO: "Contrato", RECIBO: "Recibo", COMPROVANTE: "Comprovante", JUSTIFICATIVA: "Justificativa", OUTRO: "Outro" };
const centavosSaldo = (valor: string) => valor.startsWith("-") ? -(paraCentavos(valor.slice(1)) ?? 0) : (paraCentavos(valor) ?? 0);
const normalizarMoeda = (valor: string) => valor === "" ? "" : Number(valor).toFixed(2);
// valorUnitario do item é Decimal(14,4) no server — normalizarMoeda (2 casas)
// truncaria insumos fracionários (ex.: R$ 0,1234/un ou R$ 0,00045/g) para
// "0.12"/"0.00", fazendo o usuário confirmar um valor errado (ou, em
// INVENTARIO_INICIAL/BONIFICACAO, criar entrada de valor 0 fora do custo
// médio). Preserva até 4 casas, mas nunca menos que 2.
const normalizarPreco = (valor: string | number) => {
  if (valor === "" || valor === null || valor === undefined) return "";
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return "";
  let texto = numero.toFixed(4).replace(/0+$/, "");
  if (texto.endsWith(".")) texto += "00";
  else {
    const casas = texto.split(".")[1]?.length ?? 0;
    if (casas < 2) texto += "0".repeat(2 - casas);
  }
  return texto;
};
// O cadastro não guarda preço: ao escolher o produto, estas operações sugerem o
// valor unitário da última compra (venda e produção têm outra base de valor).
const SUGERE_ULTIMO_PRECO = new Set(["COMPRA_ESTOQUE", "COMPRA_CONSUMO_DIRETO", "INVENTARIO_INICIAL", "BONIFICACAO", "DEVOLUCAO"]);
const fmtQuantidade = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
// brl() (financeiro-ui.tsx) sempre arredonda para 2 casas — insuficiente para
// insumos valorizados por unidade fracionária (ex.: R$ 0,0045/mL). Mostra 2
// casas quando o valor "fecha" nelas e até 4 quando não fecha.
const brlPreciso = (valor: string | number) => {
  const numero = Number(valor);
  const fechaEmDuasCasas = Math.abs(numero - Math.round(numero * 100) / 100) < 1e-9;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: fechaEmDuasCasas ? 2 : 4 }).format(numero);
};

let proximoId = 1;
const novoItem = (): ItemForm => ({ id: proximoId++, categoriaId: "", centroCustoId: "", produtoId: "", descricao: "", quantidade: "1", unidade: "un", modoValor: "UNITARIO", valorUnitario: "", valorTotal: "" });
const novaParcela = (indice = 0): ParcelaForm => ({ id: proximoId++, valor: "", vencimento: emDias(30 * (indice + 1)) });
const totalItem = (item: ItemForm) => item.modoValor === "TOTAL" ? Number(item.valorTotal || 0) : Number(item.quantidade || 0) * Number(item.valorUnitario || 0);
const parceiroLabel = (tipo: string) => tipo === "VENDA" ? "Cliente" : tipo === "SERVICO" ? "Prestador de serviço" : tipo === "DEVOLUCAO" ? "Fornecedor da devolução" : "Fornecedor ou parceiro";

function conversaoDoItem(item: ItemForm) {
  if (item.unidade !== UNIDADE_EMBALAGEM || !item.embalagem) return null;
  return descreverConversaoEmbalagem(item.quantidade, item.embalagem, quantidadeEstoqueEmbalagem(item.quantidade, item.embalagem));
}

function erroQuantidadeEmbalagem(item: ItemForm) {
  if (item.unidade !== UNIDADE_EMBALAGEM) return null;
  if (!item.embalagem) return "Selecione uma apresentação com conteúdo para registrar em embalagens.";
  if (!Number.isInteger(Number(item.quantidade)) || Number(item.quantidade) < 1) return "Informe uma quantidade inteira e positiva de embalagens.";
  return quantidadeEstoqueEmbalagem(item.quantidade, item.embalagem) === null ? "O conteúdo total excede o limite de quantidade do estoque." : null;
}

function erroQuantidadeContagem(item: ItemForm, produto: ConfiguracoesFinanceiras["produtos"][number] | undefined) {
  if (item.unidade !== UNIDADE_EMBALAGEM && (!/^\d+(?:\.\d{1,3})?$/.test(item.quantidade) || Number(item.quantidade) > 999999999.999)) return "Informe uma quantidade na unidade de estoque com até 3 casas decimais e dentro do limite.";
  if (produto?.unidadeContagem && !temEmbalagemComConteudo(produto) && !Number.isInteger(Number(item.quantidade))) return "Informe uma quantidade inteira para esta unidade de contagem.";
  return null;
}

function trocarMedidaItem(item: ItemForm, emEmbalagem: boolean): ItemForm {
  if (!item.embalagem || emEmbalagem === (item.unidade === UNIDADE_EMBALAGEM)) return item;
  const fator = Number(item.embalagem.conteudoEstoque);
  const converter = (valor: string) => {
    if (!valor) return "";
    const convertido = emEmbalagem ? Math.round(Number(valor) * 1000) / Math.round(fator * 1000) : Number(valor) * fator;
    if (emEmbalagem && !Number.isInteger(convertido)) return "";
    return String(Number(convertido.toFixed(3)));
  };
  const quantidade = converter(item.quantidade);
  const valorUnitario = item.valorUnitario ? normalizarPreco(Number(item.valorUnitario) * (emEmbalagem ? fator : 1 / fator)) : "";
  // Conserva o total monetário se o preço convertido não couber em quatro casas decimais.
  const preservarTotal = item.modoValor === "UNITARIO" && !!item.valorUnitario
    && Math.round(totalItem(item) * 100) !== Math.round(Number(quantidade) * Number(valorUnitario) * 100);
  return {
    ...item,
    unidade: emEmbalagem ? UNIDADE_EMBALAGEM : rotuloUnidade(item.embalagem.unidadeEstoque),
    quantidade,
    valorUnitario,
    ...(preservarTotal ? { modoValor: "TOTAL", valorTotal: normalizarMoeda(String(totalItem(item))) } : {}),
    partidas: item.partidas?.map((partida) => ({ ...partida, quantidade: converter(partida.quantidade) })),
  };
}

/** Entradas sem compra: o servidor exige a referência e a evidência do valor informado. */
const TIPOS_COM_EVIDENCIA = new Set(["INVENTARIO_INICIAL", "BONIFICACAO", "PRODUCAO"]);

export function FormOperacao({ config: configOriginal, rascunho: rascunhoRecebido = null, condicaoInicial, tipoInicial, produtoInicial, quantidadeInicial, sitioEsperado, retornoEstoque, arremateSimulado = false, operacaoBase = null, onCorrecaoConfirmada, onSalvo }: { config: ConfiguracoesFinanceiras; rascunho?: RascunhoOperacao | null; condicaoInicial?: Condicao; tipoInicial?: string; produtoInicial?: string; quantidadeInicial?: string; sitioEsperado?: number; retornoEstoque?: string; arremateSimulado?: boolean; operacaoBase?: Operacao | null; onCorrecaoConfirmada?: (operacao: Pick<Operacao, "id">) => void; onSalvo: (operacao: Pick<Operacao, "id">) => void }) {
  const [escolhasItens, setEscolhasItens] = useState<Record<number, ProdutoEscolhido>>({});
  const [produtosSelecionados, setProdutosSelecionados] = useState<ConfiguracoesFinanceiras["produtos"]>([]);
  // Aberto pelo atalho do Estoque (tipoInicial = ajuste): ignora o conteúdo do
  // rascunho — o ajuste não usa rascunho e não deve herdar/atropelar o dele.
  const atalhoAjuste = !operacaoBase && tipoInicial === TIPO_AJUSTE;
  // Inventário aberto pela ficha começa com o produto escolhido e usa a operação direta.
  const atalhoInventario = !operacaoBase && tipoInicial === "INVENTARIO_INICIAL" && !!produtoInicial;
  const atalhoProduto = !operacaoBase && ["INVENTARIO_INICIAL", "COMPRA_ESTOQUE"].includes(tipoInicial ?? "") && !!produtoInicial;
  const podeAlterarAnimal = !bloquearAlteracaoAnimal();
  const podeVerValores = podeVerValoresFinanceiros();
  const podeRascunho = podeVerValores && !atalhoProduto;
  const estadoAntesDaEdicao = useRef<string | null>(null);
  const [acaoSaida, setAcaoSaida] = useState<(() => void) | null>(null);
  const [recuperacaoInicial] = useState(() => podeRascunho && !operacaoBase && !atalhoAjuste ? estadoRascunhoAtivo().recuperacao : null);
  const rascunho = atalhoProduto || (recuperacaoInicial?.propriedadeId != null && recuperacaoInicial.propriedadeId !== rascunhoRecebido?.propriedadeId) ? null : rascunhoRecebido;
  const [rascunhoCacheId, setRascunhoCacheId] = useState<string | null>(() => rascunho?.id ?? null);
  const rascunhoCacheIdRef = useRef(rascunhoCacheId);
  const inicial = (podeRascunho && !operacaoBase && !atalhoAjuste ? recuperacaoInicial?.dados.formulario ?? rascunho?.dados.formulario : null) as Partial<EstadoFormulario> | null;
  // Correção de uma compra de animais: os animais são os da original (itens com `animalId`), sem cadastro novo.
  const [animaisOriginais] = useState(() => operacaoBase?.tipo === "COMPRA_ANIMAIS" ? animaisDaCompraOriginal(operacaoBase) : null);
  const modoCorrecao = !!animaisOriginais?.animais.length;
  const transacaoBase = operacaoBase ? transacaoImediataDaOperacao(operacaoBase) : undefined;
  const parcelasFuturasBase = operacaoBase?.compromissos.filter(parcela => !parcela.parcelaImediata);
  const temCompromissos = !!parcelasFuturasBase?.length;
  const condicaoBase: Condicao = inicial?.condicao ?? (!operacaoBase ? condicaoInicial ?? (tipoInicial && !TIPOS_FINANCEIROS.has(tipoInicial) ? "SEM_EFEITO_FINANCEIRO" : "A_VISTA") : transacaoBase && temCompromissos ? "PARCIAL" : temCompromissos ? "A_PRAZO" : transacaoBase ? "A_VISTA" : "SEM_EFEITO_FINANCEIRO");
  const [resumoAberto, setResumoAberto] = useState(false);
  const [tipo, setTipo] = useState(inicial?.tipo ?? operacaoBase?.tipo ?? tipoInicial ?? "COMPRA_ESTOQUE");
  const [condicao, setCondicao] = useState<Condicao>(condicaoBase);
  const [descricao, setDescricao] = useState(inicial?.descricao ?? (operacaoBase ? `Correção da ${codigoOperacao(operacaoBase.numero)} — ${operacaoBase.descricao ?? TIPO_OPERACAO[operacaoBase.tipo]}` : arremateSimulado ? "Simulação eRural · Univida, lote 40" : ""));
  const [valorOperacao, setValorOperacao] = useState(inicial?.valorOperacao ?? operacaoBase?.valorTotal ?? "");
  // Rascunhos salvos antes do centro de custo por item existir podem trazer
  // `itens` sem `centroCustoId` (campo ausente, não ""): normaliza na
  // hidratação pra manter os <SelectCampo> controlados e a validação de "item não
  // estocável sem centro efetivo" consistente com o fluxo de edição manual.
  const [itens, setItens] = useState<ItemForm[]>(() => {
    if (inicial?.itens) {
      proximoId = Math.max(proximoId, ...inicial.itens.map((item) => item.id + 1));
      return inicial.itens.map((item) => ({ ...item, centroCustoId: item.centroCustoId ?? "" }));
    }
    if (!operacaoBase?.itens.length) {
      if (tipoInicial === "COMPRA_ANIMAIS") return [];
      const primeiro = novoItem();
      const produto = atalhoProduto ? configOriginal.produtos.find(p => p.id === produtoInicial && !p.servico && p.ativo !== false) : null;
      if (!produto) return [primeiro];
      const embalagem = embalagemDoItem(produto, produto.unidade);
      return [{ ...primeiro, produtoId: produto.id, descricao: produto.nome, categoriaId: produto.categoriaId ?? "", embalagem, quantidade: quantidadeInicial ?? primeiro.quantidade, unidade: !quantidadeInicial && embalagem && (produto.unidadePrincipal == null || usaEmbalagemPrincipal(produto)) ? UNIDADE_EMBALAGEM : rotuloUnidade(produto.unidade) }];
    }
    const composicao = operacaoBase.composicaoComercial;
    return operacaoBase.itens.filter((item) => !item.animalId && (!composicao?.logistica || item.ordem <= composicao.itens.length)).map((item) => {
      const comercial = composicao?.itens.find((linha) => linha.ordem === item.ordem);
      const valorTotal = comercial?.bruto ?? item.valorTotal;
      // O preço unitário das embalagens pode ter sido derivado do total e arredondado.
      const preservarTotal = item.unidade === UNIDADE_EMBALAGEM && valorTotal != null;
      return {
        elegivelDesconto: comercial?.elegivel, id: proximoId++, categoriaId: item.categoriaId ?? "", centroCustoId: item.centroCustoId ?? "",
        produtoId: item.produtoId ?? "", descricao: item.descricao, quantidade: item.quantidade, unidade: item.unidade,
        embalagem: item.embalagemSnapshot ? embalagemDoSnapshot(item.embalagemSnapshot) : undefined,
        partidas: Array.isArray(item.partidasSnapshot) ? item.partidasSnapshot.map(({ quantidadeEstoque: _quantidadeEstoque, ...partida }) => partida) : undefined,
        modoValor: composicao || preservarTotal ? "TOTAL" : "UNITARIO", valorUnitario: item.valorUnitario ?? "", valorTotal: valorTotal ?? "",
      };
    });
  });
  const [animais, setAnimais] = useState<AnimalCompraForm[]>(() => inicial?.animais ?? animaisOriginais?.animais ?? (arremateSimulado ? [animalArremateSimulado()] : []));
  const [unidadePrecoAnimal, setUnidadePrecoAnimal] = useState<UnidadePrecoAnimal>(inicial?.unidadePrecoAnimal ?? animaisOriginais?.unidade ?? "CABECA");
  const [valorLote, setValorLote] = useState(inicial?.valorLote ?? animaisOriginais?.valorLote ?? "");
  // Categoria única dos animais: a da compra original quando todos tinham a mesma (a correção com categorias diferentes começa sem, mantendo as de cada um).
  const [categoriaAnimais, setCategoriaAnimais] = useState(() => inicial?.categoriaAnimais ?? categoriaComumDosAnimais(inicial?.animais ?? animaisOriginais?.animais ?? []));
  // Recusas da API por animal, pelo índice do animal na lista (que é o índice do item no envio).
  const [errosAnimais, setErrosAnimais] = useState<Record<number, ErroAnimalApi>>({});
  const [referenciaValor, setReferenciaValor] = useState(inicial?.referenciaValor ?? "");
  const [evidenciaValor, setEvidenciaValor] = useState(inicial?.evidenciaValor ?? "");
  const [descontoComercial, setDescontoComercial] = useState(inicial?.descontoComercial ?? operacaoBase?.composicaoComercial?.descontoComercial ?? "");
  const [logisticaValor, setLogisticaValor] = useState(inicial?.logisticaValor ?? operacaoBase?.composicaoComercial?.logistica?.valor ?? "");
  const [temDesconto, setTemDesconto] = useState(() => Number(descontoComercial) > 0);
  const [temFrete, setTemFrete] = useState(() => Number(logisticaValor) > 0);
  const [logisticaCategoriaId, setLogisticaCategoriaId] = useState(inicial?.logisticaCategoriaId ?? operacaoBase?.composicaoComercial?.logistica?.categoriaId ?? "");
  const [logisticaCentroId, setLogisticaCentroId] = useState(inicial?.logisticaCentroId ?? operacaoBase?.composicaoComercial?.logistica?.centroCustoId ?? "");
  const [conflitosCatalogo, setConflitosCatalogo] = useState<Record<number, { mensagem: string; produtoExistente: { id: string; nome: string } }>>({});
  const [ultimosPrecos, setUltimosPrecos] = useState<Record<number, UltimoPrecoDTO & { produtoId: string }>>({});
  // Marca, por item, para qual (produto, fornecedor) o valor unitário atual foi
  // sugerido — usado para saber se ainda é seguro sobrescrevê-lo quando o
  // fornecedor da operação muda (ver efeito abaixo). Só o parceiroId muda entre
  // buscas repetidas; o produto já dispara uma sugestão nova em `alterarProduto`.
  const [sugestaoValor, setSugestaoValor] = useState<Record<number, { parceiroId: string; produtoId: string; valor: string }>>({});
  // Custo médio atual do produto — apoio exibido só quando não há última compra
  // (sem preencher o campo). Guardado por item porque cada item pode ter um
  // produto diferente.
  const [custosMedios, setCustosMedios] = useState<Record<number, number | null>>({});
  const [parceiroId, setParceiroId] = useState(inicial?.parceiroId ?? (operacaoBase?.parceiro?.id ? String(operacaoBase.parceiro.id) : ""));
  const [centroEscolhidoManualmente, setCentroEscolhidoManualmente] = useState(inicial?.centroEscolhidoManualmente ?? (!!inicial?.centroCustoId || !!operacaoBase?.centroCustoId));
  const [categoriaId, setCategoriaId] = useState(inicial?.categoriaId ?? (operacaoBase?.categoriaId ? String(operacaoBase.categoriaId) : ""));
  const [centroCustoId, setCentroCustoId] = useState(inicial?.centroCustoId ?? (operacaoBase?.centroCustoId ? String(operacaoBase.centroCustoId) : ""));
  const [porItem, setPorItem] = useState(inicial?.centroCustoPorItem ?? (itens.some((item) => item.centroCustoId) || (inicial?.animais ?? animaisOriginais?.animais ?? []).some((animal) => animal.centroCustoId)));
  const [contaId, setContaId] = useState(inicial?.contaId ?? (transacaoBase?.movimentos?.[0]?.contaId ? String(transacaoBase.movimentos[0].contaId) : ""));
  const [bancoReferencia, setBancoReferencia] = useState(inicial?.bancoReferencia ?? transacaoBase?.bancoReferencia ?? "");
  const [formaPagamento, setFormaPagamento] = useState(inicial?.formaPagamento ?? transacaoBase?.formaPagamento ?? "PIX");
  const [data, setData] = useState(inicial?.data ?? hoje());
  const [valorAgora, setValorAgora] = useState(inicial?.valorAgora ?? (condicaoBase === "PARCIAL" ? transacaoBase?.valorTotal ?? "" : ""));
  const [parcelas, setParcelas] = useState<ParcelaForm[]>(() => inicial?.parcelas ?? (parcelasFuturasBase?.length ? parcelasFuturasBase.map((item) => ({ id: proximoId++, valor: item.valorOriginal ?? "", vencimento: item.dataVencimento.slice(0, 10) })) : [novaParcela()]));
  const [geradorParcelas, setGeradorParcelas] = useState(() => {
    const salvo = inicial?.geradorParcelas;
    return {
      quantidade: salvo?.quantidade ?? String(Math.max(1, inicial?.parcelas?.length ?? parcelasFuturasBase?.length ?? 1)),
      // Rascunhos salvos antes da remoção da frequência "Personalizada" podem
      // trazer esse valor do banco — o <SelectCampo> só oferece SEMANAL/MENSAL, e
      // mandar o valor antigo pra API quebra com 422. Valida aqui na volta.
      frequencia: salvo?.frequencia === "SEMANAL" ? "SEMANAL" as const : "MENSAL" as const,
      primeiroVencimento: salvo?.primeiroVencimento ?? inicial?.parcelas?.[0]?.vencimento ?? parcelasFuturasBase?.[0]?.dataVencimento.slice(0, 10) ?? emDias(30),
    };
  });
  const [anexos, setAnexos] = useState<AnexoForm[]>([]);
  const [envioPendente, setEnvioPendente] = useState<{ operacao: Operacao; anexos: AnexoPendente[] } | null>(null);
  const montado = useRef(false);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);
  const [documentosSalvos, setDocumentosSalvos] = useState<DocumentoFinanceiro[]>(rascunho?.documentos ?? []);
  const [anexosEnviando, setAnexosEnviando] = useState<AnexoEnviando[]>([]);
  const [recusasAnexos, setRecusasAnexos] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [saldoConfirmacao, setSaldoConfirmacao] = useState<SaldoNegativo | null>(null);
  const [saldoMudou, setSaldoMudou] = useState(false);
  const [erroSaldo, setErroSaldo] = useState<string | null>(null);
  const [saldosConfirmados, setSaldosConfirmados] = useState<Record<string, string>>({});
  const envioEmCurso = useRef(false);
  const [confirmarLimpeza, setConfirmarLimpeza] = useState(false);
  const [confirmarSugestao, setConfirmarSugestao] = useState(false);
  const [estadoSalvamento, setEstadoSalvamento] = useState<"ALTERADO" | "SALVANDO" | "SALVO" | "ERRO">(recuperacaoInicial ? recuperacaoInicial.erro ? "ERRO" : "ALTERADO" : rascunho ? "SALVO" : "ALTERADO");
  const versaoRef = useRef(rascunho?.versao);
  const salvamentoEmCursoRef = useRef<Promise<RascunhoOperacao> | null>(null);
  const identidadeAjuste = useRef<{ assinatura: string; chave: string } | null>(null);
  const identidadeOperacao = useRef({ assinatura: "", chave: typeof recuperacaoInicial?.dados.operacao?.chave === "string" ? recuperacaoInicial.dados.operacao.chave : typeof rascunho?.dados.operacao?.chave === "string" ? rascunho.dados.operacao.chave : crypto.randomUUID() });
  const confirmacaoPendenteRef = useRef<{ chave: string; versao: number; propriedadeId?: number } | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const iniciouRef = useRef(false);
  const [erro, setErro] = useState<string | null>(recuperacaoInicial?.erro ?? null);
  const erroConfirmacaoRef = useRef<HTMLDivElement>(null);
  const [erroConfirmacao, setErroConfirmacao] = useState<string | null>(null);
  const [campoInvalido, setCampoInvalido] = useState<string | null>(null);
  const [erroPartidas, setErroPartidas] = useState<{ campo: string; mensagem: string } | null>(null);
  const [focoPendente, setFocoPendente] = useState<{ elementId: string; campo: string } | null>(null);
  const paginaRef = useRef<HTMLDivElement>(null);
  const formularioRef = useRef<HTMLFormElement>(null);
  const [alturaFormulario, setAlturaFormulario] = useState<number>();
  useEffect(() => {
    // Descendentes de grids roláveis podem ampliar o overflow do documento.
    const anteriores = [document.documentElement, document.body].map((elemento) => ({
      elemento, estilos: Array.from(elemento.style).filter((propriedade) => /^overflow(?:-[xy])?$/.test(propriedade)).map((propriedade) => ({
        propriedade, valor: elemento.style.getPropertyValue(propriedade), prioridade: elemento.style.getPropertyPriority(propriedade),
      })),
    }));
    for (const { elemento } of anteriores) elemento.style.setProperty("overflow", "hidden");
    return () => {
      for (const { elemento, estilos } of anteriores) {
        for (const propriedade of ["overflow", "overflow-x", "overflow-y"]) elemento.style.removeProperty(propriedade);
        for (const { propriedade, valor, prioridade } of estilos) elemento.style.setProperty(propriedade, valor, prioridade);
      }
    };
  }, []);
  useEffect(() => {
    const medir = () => {
      const pagina = paginaRef.current;
      // Desconta o respiro inferior do <main> (reservado ao botão do assistente), senão o rodapé de confirmação fica abaixo da dobra.
      const main = pagina?.closest("main");
      const respiro = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      if (pagina) setAlturaFormulario(Math.max(0, (window.visualViewport?.height ?? window.innerHeight) - pagina.getBoundingClientRect().top - window.scrollY - respiro));
    };
    medir();
    const observador = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    // Avisos do shell podem mudar de altura sem alterar a largura da página.
    const observarShell = () => {
      for (let ancestral = paginaRef.current?.parentElement; ancestral; ancestral = ancestral.parentElement) {
        for (const irmao of ancestral.children) if (!irmao.contains(paginaRef.current)) observador?.observe(irmao);
      }
    };
    observarShell();
    const mudancasShell = new MutationObserver(() => { observarShell(); medir(); });
    if (paginaRef.current?.closest("main")?.parentElement) mudancasShell.observe(paginaRef.current.closest("main")!.parentElement!, { childList: true, subtree: true });
    window.addEventListener("resize", medir);
    window.visualViewport?.addEventListener("resize", medir);
    return () => { observador?.disconnect(); mudancasShell.disconnect(); window.removeEventListener("resize", medir); window.visualViewport?.removeEventListener("resize", medir); };
  }, []);
  const [simulacao, setSimulacao] = useState<{ assinatura: string; resultado: SimulacaoParcelas } | null>(null);
  // Ajuste de estoque: o saldo lido (`saldos`) é o `saldoEsperado` enviado; se ele
  // mudar no servidor antes da confirmação, o POST responde CONFLITO.
  const [partidasAjuste, setPartidasAjuste] = useState<DistribuicaoPartida[]>([]);
  const [ajusteProdutoId, setAjusteProdutoId] = useState(produtoInicial ?? "");
  const [quantidadeContada, setQuantidadeContada] = useState("");
  const [medidaAjuste, setMedidaAjuste] = useState<"BASE" | "EMBALAGEM" | null>(null);
  const [saldos, setSaldos] = useState<SaldoDTO[] | null>(null);
  const [saldosCarregando, setSaldosCarregando] = useState(false);
  const [saldosErro, setSaldosErro] = useState<string | null>(null);
  const saldosPedidoRef = useRef(0);
  const ehAjuste = tipo === TIPO_AJUSTE;
  const ehCompraAnimais = tipo === "COMPRA_ANIMAIS";
  // Compra nova já vem com a categoria padrão dos animais; a escolha do usuário (estado) prevalece. Correção não ganha padrão.
  const categoriaAnimaisEfetiva = categoriaAnimais || (modoCorrecao ? "" : categoriaPadraoAnimais(configOriginal.categorias));
  // O animal é cadastrado no sítio da operação: o ativo, ou o único da fazenda. Com vários sítios e
  // nenhum ativo não há como saber onde cadastrar.
  const [sitiosAtivos, setSitiosAtivos] = useState<{ id: number; nome: string }[] | null>(null);
  useEffect(() => {
    if (!ehCompraAnimais || modoCorrecao || sitiosAtivos !== null) return;
    let ativo = true;
    listarPropriedades().then((lista) => { if (ativo) setSitiosAtivos(Array.isArray(lista) ? lista.filter((p) => p.ativo).map(({ id, nome }) => ({ id, nome })) : []); }).catch(() => { if (ativo) setSitiosAtivos([]); });
    return () => { ativo = false; };
  }, [ehCompraAnimais, modoCorrecao, sitiosAtivos]);
  const sitioAtivoId = getPropriedadeAtiva();
  const [destinoInicial] = useState(() => operacaoBase?.propriedadeId ?? recuperacaoInicial?.propriedadeId ?? rascunho?.propriedadeId ?? configOriginal.propriedadeIdDestino);
  // Sítio onde a operação será registrada: aparece no formulário e, com vários sítios em
  // Todos os sítios, é escolhido antes de preencher (nunca cai no principal sem a pessoa ver).
  const sitiosDaFazenda = usePropriedadesConhecidas().filter((p) => p.ativo);
  const sitioDaOperacaoId = destinoInicial ?? sitioAtivoId;
  const sitioDoAtalhoDivergente = sitioEsperado != null && (sitioDaOperacaoId !== sitioEsperado || (sitioAtivoId != null && sitioAtivoId !== sitioEsperado));
  const nomeSitioDaOperacao = sitiosDaFazenda.length >= 2 ? sitiosDaFazenda.find((p) => p.id === sitioDaOperacaoId)?.nome ?? null : null;
  // Só pede o sítio quando o formulário abriu sem nenhum: trocar para "Todos os sítios"
  // no meio do preenchimento não troca o formulário pela escolha.
  const [abriuSemSitio] = useState(() => getPropriedadeAtiva() == null);
  // Em "Todos os sítios" o rascunho vem do sítio padrão: só um rascunho com conteúdo (trabalho a
  // retomar, com o sítio na faixa) dispensa a escolha. Vazio, abriria nesse sítio sem a pessoa ver.
  const escolherSitioOperacao = abriuSemSitio && sitiosDaFazenda.length >= 2 && sitioAtivoId == null
    && !operacaoBase && !rascunhoTemConteudo(rascunho) && !recuperacaoInicial && !atalhoAjuste && !modoCorrecao;
  const semDestinoAtivo = !operacaoBase && (configOriginal.propriedadeIdDestino === null
    || (destinoInicial != null && configOriginal.modosPorPropriedade != null && !(destinoInicial in configOriginal.modosPorPropriedade)));
  useEffect(() => {
    if (!operacaoBase && !atalhoAjuste && rascunho?.id === rascunhoCacheIdRef.current) setDocumentosSalvos(rascunho?.documentos ?? []);
  }, [rascunho, operacaoBase, atalhoAjuste]);
  const sitioEscolhidoParaAnimais = sitioAtivoId ?? (sitiosAtivos?.length === 1 ? sitiosAtivos[0].id : null);
  const sitioCompra = sitioEscolhidoParaAnimais == null ? null : sitiosAtivos?.find(sitio => sitio.id === (destinoInicial ?? sitioEscolhidoParaAnimais)) ?? null;
  const configuracaoLiquidacao = useConfiguracaoLiquidacao(configOriginal, destinoInicial ?? sitioAtivoId ?? sitioCompra?.id ?? null, !semDestinoAtivo);
  const modoFinanceiro = configuracaoLiquidacao.modo;
  const modoGastos = modoFinanceiro === "GASTOS";
  const modoValidado = useRef(modoFinanceiro);
  if (modoFinanceiro) modoValidado.current = modoFinanceiro;
  const modoRascunho = modoFinanceiro ?? modoValidado.current;
  const sitioLiquidacao = configuracaoLiquidacao.sitio;
  const sitioFinanceiroId = sitioLiquidacao ?? undefined;
  const sitioDoRascunho = destinoInicial ?? sitioFinanceiroId;
  const consultaContas = useContasParaLiquidacao(configOriginal.contas, sitioLiquidacao, modoFinanceiro);
  const contas = consultaContas.contas;
  const produtos = useMemo(() => [
    ...configOriginal.produtos,
    ...produtosSelecionados.filter(p => !configOriginal.produtos.some(existente => existente.id === p.id)),
  ], [configOriginal.produtos, produtosSelecionados]);
  const config = { ...configOriginal, contas, produtos };
  const privacidade = usePrivacidadeFinanceira();
  const revisaoModo = revisaoFinanceira(privacidade, sitioLiquidacao);
  const [revisaoModoInicial] = useState(revisaoModo);
  const modoAtual = useRef({ modo: modoFinanceiro, revisao: revisaoModo });
  modoAtual.current = { modo: modoFinanceiro, revisao: revisaoModo };
  useEffect(() => {
    setSaldoConfirmacao(null); setSaldosConfirmados({}); setErroSaldo(null);
  }, [revisaoModo]);
  const { bancos, catalogoCarregado, erro: erroBancos, recarregar: recarregarBancos } = configuracaoLiquidacao;
  const bancoDoCatalogo = bancos.find(nome => chaveNomeBanco(nome) === chaveNomeBanco(bancoReferencia));
  const bancoRemovido = !!bancoReferencia && catalogoCarregado && !bancoDoCatalogo;
  const bancoPendente = !!bancoReferencia && !catalogoCarregado;
  const exigeRevisaoBanco = modoGastos && (condicao === "A_VISTA" || condicao === "PARCIAL") && (bancoRemovido || bancoPendente);
  const contextoCache = contextoCacheAnimal(sitioAtivoId ?? sitioCompra?.id ?? null, podeRascunho && !operacaoBase && !atalhoAjuste);
  const contextoCacheRef = useRef(contextoCache);
  contextoCacheRef.current = contextoCache;
  const motivoSemSitio = sitiosAtivos === null ? "Carregando o sítio da compra…" : sitioAtivoId == null && sitiosAtivos.length >= 2 ? "Escolha um sítio no seletor de sítio para cadastrar os animais — a compra é feita em um sítio por vez." : "Não foi possível identificar o sítio da compra. Atualize a página ou escolha o sítio no seletor de sítio.";
  const valoresAnimais = useMemo(() => ehCompraAnimais ? valoresDosAnimais(unidadePrecoAnimal, valorLote, animais) : [], [ehCompraAnimais, unidadePrecoAnimal, valorLote, animais]);
  // Sem sítio ativo e com mais de um sítio, o saldo lido soma todos os sítios mas o
  // ajuste é gravado em um só: o `saldoEsperado` nunca bateria (loop de CONFLITO).
  const [totalSitios, setTotalSitios] = useState<number | null>(null);
  useEffect(() => {
    if (!ehAjuste || getPropriedadeAtiva() != null || totalSitios !== null) return;
    let ativo = true;
    listarPropriedades().then((lista) => { if (ativo) setTotalSitios(Array.isArray(lista) ? lista.filter((p) => p.ativo).length : 0); }).catch(() => undefined);
    return () => { ativo = false; };
  }, [ehAjuste, totalSitios]);
  const { dados: configuracaoEstoque, erro: erroModoEstoque, carregando: carregandoModoEstoque, recarregar: recarregarModoEstoque } = useConfiguracaoEstoque(ehAjuste);
  const estoqueUnico = configuracaoEstoque?.modo === "UNICO";
  // Ajuste em estoque único é da fazenda: não há sítio a confirmar.
  const sitioVisivel = ehAjuste && estoqueUnico ? null : nomeSitioDaOperacao;
  // No estoque unificado o saldo é da fazenda: o ajuste não depende de escolher um sítio.
  const ajusteConsolidado = ehAjuste && !estoqueUnico && getPropriedadeAtiva() == null && (totalSitios ?? 0) >= 2;
  const modoEstoqueConfirmado = !carregandoModoEstoque && !erroModoEstoque
    && (estoqueUnico || configuracaoEstoque?.modo === "POR_SITIO");
  const ajusteBloqueado = ehAjuste && (ajusteConsolidado || !modoEstoqueConfirmado);

  const carregarSaldos = async () => {
    const pedido = ++saldosPedidoRef.current;
    setSaldosCarregando(true); setSaldosErro(null);
    try {
      const lista = await listarSaldos();
      if (pedido === saldosPedidoRef.current) setSaldos(lista);
    } catch (falha) {
      if (pedido === saldosPedidoRef.current) setSaldosErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      if (pedido === saldosPedidoRef.current) setSaldosCarregando(false);
    }
  };
  useEffect(() => {
    if (ehAjuste && saldos === null) void carregarSaldos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ehAjuste]);
  // Voltou à aba (ex.: depois de registrar uma compra em outra aba): o saldo se atualiza sozinho.
  useEffect(() => {
    if (!ehAjuste) return;
    const aoVoltar = () => { if (document.visibilityState === "visible") void carregarSaldos(); };
    window.addEventListener("focus", aoVoltar);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { window.removeEventListener("focus", aoVoltar); document.removeEventListener("visibilitychange", aoVoltar); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ehAjuste]);
  const saldoProduto = saldos?.find((saldo) => String(saldo.produtoId) === ajusteProdutoId) ?? null;
  const saldoParaContagem = saldoProduto?.saldoParaContagem ?? saldoProduto?.saldo;
  const ajustePermiteEmbalagem = saldoProduto && temEmbalagemComConteudo(saldoProduto);
  const ajusteEmEmbalagens = saldoProduto && ajustePermiteEmbalagem && (medidaAjuste === null ? usaEmbalagemPrincipal(saldoProduto) : medidaAjuste === "EMBALAGEM");
  const contadaNumero = ajusteEmEmbalagens ? quantidadeBaseDeEmbalagens(saldoProduto, quantidadeContada) ?? NaN
    : quantidadeContada.trim() === "" ? NaN : Number(quantidadeContada);
  const contadaMilesimos = Math.round(contadaNumero * 1000);
  // Até 3 casas (o servidor exige múltiplo de 0,001) e dentro do limite.
  const contadaInteiraObrigatoria = !!saldoProduto && !temEmbalagemComConteudo(saldoProduto) && !!saldoProduto.unidadeContagem;
  const contadaValida = (!contadaInteiraObrigatoria || Number.isInteger(contadaNumero)) && Number.isFinite(contadaNumero) && contadaNumero >= 0 && contadaNumero <= MAX_QTD_AJUSTE && Math.abs(contadaNumero * 1000 - contadaMilesimos) < 1e-6;
  const diferencaMilesimos = saldoProduto && contadaValida ? contadaMilesimos - Math.round(saldoParaContagem! * 1000) : null;
  const ajusteSemDiferenca = diferencaMilesimos === 0;
  // Valor do ajuste pela mesma regra que grava (prévia somente leitura no servidor).
  const [valorAjuste, setValorAjuste] = useState<PreviaAjusteDTO | null>(null);
  const saldoEsperadoAjuste = saldoParaContagem == null ? null : Math.round(saldoParaContagem * 1000) / 1000;
  useEffect(() => {
    setValorAjuste(null);
    if (!ehAjuste || !podeVerValores || !saldoProduto || !diferencaMilesimos || saldoEsperadoAjuste == null) return;
    const controle = new AbortController();
    const temporizador = window.setTimeout(() => {
      previaAjusteEstoque({ produtoId: saldoProduto.produtoId, saldoEsperado: saldoEsperadoAjuste, diferenca: diferencaMilesimos / 1000 }, controle.signal)
        .then(previa => { if (!controle.signal.aborted) setValorAjuste(previa); })
        .catch(() => { /* sem prévia, o formulário segue igual */ });
    }, 300);
    return () => { controle.abort(); window.clearTimeout(temporizador); };
  }, [ehAjuste, podeVerValores, saldoProduto?.produtoId, saldoEsperadoAjuste, diferencaMilesimos]);
  const textoValorAjuste = !valorAjuste || valorAjuste.impedimento ? null
    : valorAjuste.valorTotal != null ? `${valorAjuste.estimado ? "≈ " : ""}${valorAjuste.valorTotal < 0 ? "−" : "+"}${brl(Math.abs(valorAjuste.valorTotal))}`
    : valorAjuste.semBase ? "sem valor registrado" : null;
  const diferencaApresentada = diferencaMilesimos === null || !saldoProduto ? "—"
    : `${diferencaMilesimos > 0 ? "+" : ""}${quantidadePrincipal(saldoProduto, diferencaMilesimos / 1000)}`;
  const unidadeAjuste = saldoProduto ? nomeUnidadeBase(saldoProduto) : "";
  const unidadeContada = ajusteEmEmbalagens ? nomeEmbalagem(saldoProduto, 2) : unidadeAjuste;
  const rastreiaAjuste = !!config.produtos.find(p => p.id === ajusteProdutoId)?.rastrearPartidas;
  const validadesComLastro = saldoProduto?.validadesComLastroParaAjuste;
  const ajusteSemLastro = !!saldoProduto && diferencaMilesimos != null && diferencaMilesimos > 0 && (rastreiaAjuste
    ? validadesComLastro != null && partidasAjuste.some(p => p.validade !== undefined && p.validade !== "" && !validadesComLastro.includes(p.validade))
    : saldoProduto.ajustePositivoTemLastro === false);
  const ajustePronto = !ajusteSemLastro && !ajusteBloqueado && !!saldoProduto && contadaValida && !ajusteSemDiferenca && descricao.trim().length >= 5;

  const comItens = TIPOS_COM_ITENS.has(tipo);
  const movimentaEstoque = TIPOS_COM_ESTOQUE.has(tipo);
  const permiteFinanceiro = TIPOS_FINANCEIROS.has(tipo);
  const exigeParceiro = TIPOS_COM_PARCEIRO.has(tipo);
  const entradaFinanceira = tipo === "VENDA" || tipo === "DEVOLUCAO";
  // O backend arredonda cada item antes de somá-los; repetir a mesma ordem
  // evita validar na tela uma distribuição de parcelas que o servidor rejeita.
  const compraComComposicao = tipo === "COMPRA_ESTOQUE" || tipo === "COMPRA_CONSUMO_DIRETO" || ehCompraAnimais;
  // Animais primeiro, depois os demais itens: a mesma ordem do envio, que é a do `itens.N` dos erros da API.
  const linhasCompra: LinhaCompra[] = [
    ...(ehCompraAnimais ? animais.map((animal, indice) => ({ chave: `animal-${animal.id}`, rotulo: `Animal ${animal.resumo.brinco}`, total: (valoresAnimais[indice]?.centavos ?? 0) / 100, elegivelDesconto: animal.elegivelDesconto, categoriaId: categoriaEfetivaAnimal(categoriaAnimaisEfetiva, animal), centroCustoId: animal.centroCustoId, animalId: animal.id })) : []),
    ...itens.map((item) => ({ chave: `item-${item.id}`, rotulo: item.descricao, total: totalItem(item), elegivelDesconto: item.elegivelDesconto, categoriaId: item.categoriaId, centroCustoId: item.centroCustoId, itemId: item.id })),
  ];
  const composicaoCompra = previaDesconto(linhasCompra.map((linha) => linha.total), linhasCompra.map((linha) => linha.elegivelDesconto !== false), compraComComposicao ? Number(descontoComercial || 0) : 0);
  const logisticaPayload = compraComComposicao && Number(logisticaValor) > 0 ? { valor: logisticaValor, descricao: "Logística da aquisição", categoriaId: logisticaCategoriaId, centroCustoId: logisticaCentroId || centroCustoId || undefined } : undefined;
  const centavosTotal = comItens
    ? composicaoCompra.liquidos.reduce((soma, valor) => soma + Math.round(valor * 100), 0) + (compraComComposicao ? Math.round(Number(logisticaValor || 0)*100) : 0)
    : Math.round(Number(valorOperacao || 0) * 100);
  const total = centavosTotal / 100;
  const realizadoAgora = condicao === "A_VISTA" ? total : Number(valorAgora || 0);
  const centavosParcelas = parcelas.reduce((soma, parcela) => soma + Math.round(Number(parcela.valor || 0) * 100), 0);
  const totalParcelas = centavosParcelas / 100;
  // Quem decide se o item mexe no estoque é o tipo da operação: em tipo com
  // estoque, todo item com produto gera movimento físico.
  const movimentosEstoque = movimentaEstoque ? itens.filter((item) => !!item.produtoId || !!item.produtoCatalogoId).length : 0;
  const saldoFuturo = Math.max(0, total - realizadoAgora);
  const entradaSimulacao = useMemo(() => ({
    itens: comItens ? [
      ...(ehCompraAnimais ? animais.map((animal, indice) => ({ quantidade: valoresAnimais[indice]?.quantidade ?? "1", valorTotal: valoresAnimais[indice]?.valorTotal ?? "0", elegivelDesconto: animal.elegivelDesconto })) : []),
      ...itens.map((item) => item.modoValor === "TOTAL"
        ? { quantidade: item.quantidade, valorTotal: item.valorTotal, elegivelDesconto: item.elegivelDesconto }
        : { quantidade: item.quantidade, valorUnitario: item.valorUnitario, elegivelDesconto: item.elegivelDesconto }),
    ] : [],
    valorTotal: comItens ? undefined : valorOperacao,
    descontoComercial: compraComComposicao ? descontoComercial || undefined : undefined, logistica: logisticaPayload,
    valorPagoAgora: condicao === "PARCIAL" ? valorAgora : undefined,
  }), [comItens, itens, animais, valoresAnimais, ehCompraAnimais, valorAgora, valorOperacao, condicao, compraComComposicao, descontoComercial, logisticaValor, logisticaCategoriaId, logisticaCentroId, centroCustoId]);
  const assinaturaSimulacao = JSON.stringify(entradaSimulacao);
  const simulacaoAtual = simulacao?.assinatura === assinaturaSimulacao ? simulacao.resultado : null;
  const totalFinanceiro = simulacaoAtual ? Number(simulacaoAtual.totalOperacao) : total;
  const contaSelecionada = config.contas.find(conta => conta.id === contaId);
  const saldoConta = saldosConfirmados[`${sitioFinanceiroId}:${contaId}`] ?? contaSelecionada?.saldoAtual;
  const mostraSaldo = modoFinanceiro === "CONTAS" && podeVerValores && permiteFinanceiro && !entradaFinanceira && (condicao === "A_VISTA" || condicao === "PARCIAL") && sitioFinanceiroId != null && contaSelecionada?.ativo === true && contaSelecionada.propriedadeId === sitioFinanceiroId && saldoConta != null && Number.isFinite(Number(saldoConta));
  const pagamentoAgora = condicao === "A_VISTA" ? totalFinanceiro : realizadoAgora;
  const saldoProjetado = mostraSaldo ? (centavosSaldo(String(saldoConta)) - (paraCentavos(pagamentoAgora.toFixed(2)) ?? 0)) / 100 : null;
  const saldoFuturoFinanceiro = simulacaoAtual ? Number(simulacaoAtual.saldoAPrazo) : saldoFuturo;
  const categorias = config.categorias.filter((categoria) => categoria.ativo);
  const apenasServicos = itens.length > 0 && itens.every(item => item.servico ?? config.produtos.find(p => p.id === item.produtoId)?.servico);
  const tipoParaParceiro = tipo === "COMPRA_CONSUMO_DIRETO" && apenasServicos ? "SERVICO" : tipo;
  const parceiros = useMemo(() => config.parceiros.filter(parceiro => parceiroCompativel(parceiro, tipoParaParceiro)), [config.parceiros, tipoParaParceiro]);
  const parceiroSelecionado = parceiros.find((parceiro) => String(parceiro.id) === parceiroId);
  const parceiroInvalido = exigeParceiro && !!parceiroId && !parceiroSelecionado;
  const sugestaoParcelas = parcelasSugeridas(total, data, parceiroSelecionado?.prazosPagamento ?? []);
  const aplicarSugestao = () => {
    if (!parceiroSelecionado) return;
    if (parceiroSelecionado.formaPagamentoPreferida) setFormaPagamento(parceiroSelecionado.formaPagamentoPreferida);
    if (parceiroSelecionado.condicaoPagamentoPreferida === "A_VISTA") setCondicao("A_VISTA");
    if (parceiroSelecionado.condicaoPagamentoPreferida === "A_PRAZO") setCondicao("A_PRAZO");
    if (parceiroSelecionado.condicaoPagamentoPreferida === "A_PRAZO" && sugestaoParcelas.length) {
      setParcelas(sugestaoParcelas.map((parcela) => ({ ...parcela, id: proximoId++ })));
      // Mantém a grade (quantidade/vencimento) em sincronia, caso o usuário
      // abra o popover "Gerar parcelas" depois de aplicar a sugestão.
      setGeradorParcelas((atual) => ({ ...atual, quantidade: String(sugestaoParcelas.length), primeiroVencimento: sugestaoParcelas[0]?.vencimento ?? atual.primeiroVencimento }));
    }
    setConfirmarSugestao(false);
  };

  const estadoFormulario = useMemo<EstadoFormulario>(() => ({
    tipo, condicao, descricao, valorOperacao, itens, parceiroId, categoriaId, centroEscolhidoManualmente, centroCustoId, referenciaValor, evidenciaValor, descontoComercial, logisticaValor, logisticaCategoriaId, logisticaCentroId,
    centroCustoPorItem: porItem, animais, unidadePrecoAnimal, valorLote, categoriaAnimais,
    contaId, bancoReferencia, formaPagamento, data, valorAgora, parcelas, geradorParcelas,
  }), [animais, unidadePrecoAnimal, valorLote, categoriaAnimais, tipo, condicao, descricao, valorOperacao, itens, parceiroId, categoriaId, centroEscolhidoManualmente, centroCustoId, porItem, contaId, bancoReferencia, formaPagamento, data, valorAgora, parcelas, geradorParcelas, referenciaValor, evidenciaValor, descontoComercial, logisticaValor, logisticaCategoriaId, logisticaCentroId]);
  const estadoEditavel = () => JSON.stringify({
    estadoFormulario, temDesconto, temFrete, ajusteProdutoId, quantidadeContada, partidasAjuste,
  });
  // A permissão de ver valores não garante recuperação: ajustes e correções
  // não gravam o estado editado em rascunho.
  const salvaRascunho = podeRascunho && !operacaoBase && !ehAjuste && !atalhoAjuste && !semDestinoAtivo;
  const registrarInteracao = (evento: SyntheticEvent) => {
    // O select oculto do Radix também emite mudanças ao sincronizar opções.
    if (salvaRascunho || estadoAntesDaEdicao.current !== null || evento.target instanceof HTMLSelectElement) return;
    estadoAntesDaEdicao.current = estadoEditavel();
  };
  const alteradoPeloUsuario = estadoAntesDaEdicao.current !== null && estadoAntesDaEdicao.current !== estadoEditavel();
  const operacaoSemChave = useMemo(() => {
    const vinculo = modoRascunho ? vinculoDaLiquidacao(modoRascunho, contaId, bancoReferencia) : {};
    const financeiro = condicao === "A_VISTA" ? { condicao, ...vinculo, formaPagamento }
      : condicao === "A_PRAZO" ? { condicao, parcelas: parcelas.map((parcela) => ({ valor: parcela.valor, dataVencimento: parcela.vencimento })) }
        : condicao === "PARCIAL" ? { condicao, ...vinculo, valorPago: valorAgora, formaPagamento, parcelas: parcelas.map((parcela) => ({ valor: parcela.valor, dataVencimento: parcela.vencimento })) }
          : { condicao: "SEM_EFEITO_FINANCEIRO" };
    // Animal novo: o cadastro vai dentro do item; origem e sítio vêm da operação (o servidor os define).
    const itensAnimais = ehCompraAnimais ? animais.map((animal, indice) => {
      const valor = valoresAnimais[indice];
      return {
        elegivelDesconto: animal.elegivelDesconto, categoriaId: categoriaEfetivaAnimal(categoriaAnimaisEfetiva, animal) || null, centroCustoId: (porItem ? animal.centroCustoId : "") || null,
        descricao: `Animal ${animal.resumo.brinco}`, quantidade: valor?.quantidade ?? "1", unidade: valor?.unidade ?? UNIDADE_ITEM_ANIMAL[unidadePrecoAnimal], valorTotal: valor?.valorTotal ?? "0.00",
        estocavel: false,
        ...(animal.animalId ? { animalId: animal.animalId } : { animal: { ...animal.payload!, dataEntrada: animal.entradaSegueOperacao ? data : animal.payload!.dataEntrada } }),
      };
    }) : [];
    return {
      tipo, data, descricao: descricao.trim(), valorTotal: comItens ? undefined : valorOperacao,
      ...(TIPOS_COM_EVIDENCIA.has(tipo) ? { documentacaoValor: { referencia: referenciaValor, evidencia: evidenciaValor } } : {}),
      descontoComercial: compraComComposicao ? descontoComercial || undefined : undefined, logistica: logisticaPayload,
      parceiroId: parceiroId || undefined, categoriaId: !comItens && categoriaId ? categoriaId : undefined,
      centroCustoId: centroCustoId || undefined, corrigeOperacaoId: operacaoBase?.id, precoAnimais: ehCompraAnimais ? unidadePrecoAnimal : undefined,
      itens: comItens ? [...itensAnimais, ...itens.map((item) => {
        const produto = config.produtos.find((produtoAtual) => produtoAtual.id === item.produtoId);
        const centroEfetivo = porItem ? item.centroCustoId : "";
        const embalagemConferida = item.unidade === UNIDADE_EMBALAGEM && item.embalagem && {
          conteudoEstoque: item.embalagem.conteudoEstoque, unidadeEstoque: item.embalagem.unidadeEstoque,
        };
        return { elegivelDesconto: item.elegivelDesconto, categoriaId: item.categoriaId || null, centroCustoId: centroEfetivo || null, produtoId: ehCompraAnimais ? undefined : item.produtoId || undefined, produtoCatalogoId: ehCompraAnimais ? undefined : item.produtoCatalogoId || undefined, descricao: item.descricao.trim(), quantidade: item.quantidade, unidade: item.unidade || (produto ? rotuloUnidade(produto.unidade) : "un"), ...(embalagemConferida ? { embalagemConferida } : {}), ...(item.modoValor === "TOTAL" ? { valorTotal: item.valorTotal } : { valorUnitario: item.valorUnitario }), partidas: ehCompraAnimais ? undefined : item.partidas, estocavel: movimentaEstoque && (!!item.produtoId || !!item.produtoCatalogoId) };
      })] : [], financeiro,
    };
  }, [animais, valoresAnimais, unidadePrecoAnimal, categoriaAnimaisEfetiva, ehCompraAnimais, categoriaId, centroCustoId, porItem, comItens, condicao, config.produtos, contaId, bancoReferencia, modoRascunho, data, descricao, formaPagamento, itens, movimentaEstoque, operacaoBase?.id, parceiroId, parcelas, tipo, valorAgora, valorOperacao, referenciaValor, evidenciaValor, compraComComposicao, descontoComercial, logisticaValor, logisticaCategoriaId, logisticaCentroId]);
  const operacaoRascunho = useMemo(() => {
    const assinatura = JSON.stringify(operacaoSemChave);
    if (identidadeOperacao.current.assinatura && identidadeOperacao.current.assinatura !== assinatura) identidadeOperacao.current.chave = crypto.randomUUID();
    identidadeOperacao.current.assinatura = assinatura;
    return { ...operacaoSemChave, chave: identidadeOperacao.current.chave };
  }, [operacaoSemChave]);
  const dadosRascunho = useMemo(() => ({ formulario: estadoFormulario, operacao: operacaoRascunho }), [estadoFormulario, operacaoRascunho]);
  const temConteudoRascunho = useMemo(() => !!(
    documentosSalvos.length || descricao.trim() || valorOperacao || parceiroId || categoriaId || centroCustoId || contaId || bancoReferencia || valorAgora
    || itens.some((item) => item.produtoId || item.produtoCatalogoId || item.descricao.trim() || item.valorUnitario || item.valorTotal || item.quantidade !== "1")
    || parcelas.some((parcela) => parcela.valor)
    || (ehCompraAnimais && (animais.length > 0 || !!valorLote || !!categoriaAnimais))
  ), [animais, ehCompraAnimais, valorLote, categoriaAnimais, categoriaId, centroCustoId, contaId, bancoReferencia, descricao, documentosSalvos.length, itens, parceiroId, parcelas, valorAgora, valorOperacao]);

  const contextoRascunho = useRef(contextoEdicaoRascunho()).current;
  const concluidaRef = useRef(false);
  useLayoutEffect(() => {
    if (salvaRascunho || !alteradoPeloUsuario) return;
    const origem = window.location.href;
    const estadoOrigem = window.history.state;
    const indiceAtual = () => (window as Window & { navigation?: { currentEntry?: { index: number } } }).navigation?.currentEntry?.index ?? -1;
    const indiceOrigem = indiceAtual();
    let restaurando = false;
    let aoRestaurar: (() => void) | null = null;
    let destinoLiberado: string | null = null;
    const proteger = (evento: BeforeUnloadEvent) => {
      if (concluidaRef.current) return;
      evento.preventDefault();
      evento.returnValue = "";
    };
    const protegerHistorico = (evento: PopStateEvent) => {
      const destino = window.location.href;
      if (!evento.isTrusted || concluidaRef.current) return;
      if (destino === origem) {
        if (restaurando) {
          restaurando = false;
          evento.stopImmediatePropagation();
          aoRestaurar?.();
          aoRestaurar = null;
        }
        return;
      }
      if (destino === destinoLiberado) {
        destinoLiberado = null;
        return;
      }
      // A URL já mudou quando popstate dispara. Mantém o formulário montado
      // e volta à entrada original antes de aceitar outra navegação.
      evento.stopImmediatePropagation();
      const indiceDestino = indiceAtual();
      const deslocamento = indiceOrigem >= 0 && indiceDestino >= 0 ? indiceDestino - indiceOrigem : 0;
      const pedirConfirmacao = () => {
        if (envioEmCurso.current) return;
        setAcaoSaida(() => () => {
          destinoLiberado = destino;
          window.history.go(deslocamento || -1);
        });
      };
      if (deslocamento) {
        restaurando = true;
        aoRestaurar = pedirConfirmacao;
        window.history.go(-deslocamento);
      } else {
        // Fallback para navegadores sem índice. A entrada visitada fica atrás.
        window.history.pushState(estadoOrigem, "", origem);
        pedirConfirmacao();
      }
    };
    window.addEventListener("beforeunload", proteger);
    const removerGuarda = registrarGuardaHistorico(protegerHistorico);
    return () => {
      window.removeEventListener("beforeunload", proteger);
      removerGuarda();
    };
  }, [salvaRascunho, alteradoPeloUsuario]);
  const ultimaEdicaoRef = useRef({ dados: dadosRascunho, salvar: false, propriedadeId: sitioFinanceiroId });
  const persistirRascunho = async () => {
    setEstadoSalvamento("SALVANDO");
    const requisicao = enfileirarSalvamentoRascunho(() => {
      if (!contextoRascunho()) throw new Error("O sítio ou a sessão mudou. Reabra a operação no contexto original.");
      const atual = estadoRascunhoAtivo().rascunho;
      const versao = atual?.propriedadeId === sitioFinanceiroId ? atual?.versao : undefined;
      return salvarRascunhoOperacao(dadosRascunho, versao ?? versaoRef.current, sitioFinanceiroId);
    });
    salvamentoEmCursoRef.current = requisicao;
    try {
      const salvo = await requisicao;
      versaoRef.current = salvo.versao;
      if (contextoRascunho() && !rascunhoCacheIdRef.current && salvo.id) { vincularCachesAnimal(contextoCacheRef.current, salvo.id); rascunhoCacheIdRef.current = salvo.id; setRascunhoCacheId(salvo.id); }
      if (contextoRascunho()) concluirEdicaoRascunho(dadosRascunho);
      if (ultimaEdicaoRef.current.dados === dadosRascunho) { setEstadoSalvamento("SALVO"); setErro(null); }
      return salvo;
    } catch (falha) {
      if (contextoRascunho()) concluirEdicaoRascunho(dadosRascunho, falha instanceof Error ? falha.message : String(falha));
      if (ultimaEdicaoRef.current.dados === dadosRascunho) setEstadoSalvamento("ERRO");
      throw falha;
    } finally {
      if (salvamentoEmCursoRef.current === requisicao) salvamentoEmCursoRef.current = null;
    }
  };

  const persistirAtualRef = useRef(persistirRascunho);
  persistirAtualRef.current = persistirRascunho;
  ultimaEdicaoRef.current = { dados: dadosRascunho, salvar: salvaRascunho, propriedadeId: sitioFinanceiroId };
  useEffect(() => () => {
    if (concluidaRef.current || !contextoRascunho() || !ultimaEdicaoRef.current.salvar || estadoRascunhoAtivo().recuperacao?.dados !== ultimaEdicaoRef.current.dados) return;
    if (autosaveTimerRef.current != null) window.clearTimeout(autosaveTimerRef.current);
    guardarEdicaoRascunho(ultimaEdicaoRef.current.dados, ultimaEdicaoRef.current.propriedadeId);
    void persistirAtualRef.current().catch(() => undefined);
  }, [contextoRascunho]);

  useEffect(() => {
    if (concluidaRef.current || operacaoBase || !podeRascunho || semDestinoAtivo) return;
    if (!iniciouRef.current) { iniciouRef.current = true; if (!recuperacaoInicial) return; }
    // Ajuste de estoque não usa rascunho: o estado dele (produto, contagem, saldo
    // lido) é efêmero — o saldo lido envelhece e restaurá-lo geraria um
    // `saldoEsperado` velho. Sem autosave, o rascunho existente fica intocado.
    // Instância aberta pelo atalho do Estoque também nunca salva: `versaoRef` vem do
    // rascunho real e um autosave com o form quase vazio o sobrescreveria.
    if (!salvaRascunho) return;
    if (contextoRascunho()) guardarEdicaoRascunho(dadosRascunho, sitioFinanceiroId);
    setEstadoSalvamento("ALTERADO");
    const timer = window.setTimeout(() => { void persistirRascunho().catch((falha) => setErro(falha instanceof Error ? falha.message : String(falha))); }, 800);
    autosaveTimerRef.current = timer;
    return () => { window.clearTimeout(timer); autosaveTimerRef.current = null; };
    // O payload memorizado representa integralmente o estado editavel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dadosRascunho, operacaoBase, salvaRascunho, podeRascunho, semDestinoAtivo]);
  // Acende o atalho "Trabalho ativo" da sidebar enquanto o rascunho está na tela.
  useEffect(() => (operacaoBase || ehAjuste || atalhoAjuste || !podeRascunho ? undefined : marcarEdicaoRascunho()), [operacaoBase, ehAjuste, atalhoAjuste, podeRascunho]);

  const atualizarItem = (id: number, patch: Partial<ItemForm>) => {
    setItens((atuais) => atuais.map((item) => item.id === id ? { ...item, ...patch } : item));
    limparCampoInvalido(`item-${id}`);
    const indice = itens.findIndex((item) => item.id === id);
    const prefixo = `itens.${indice + (ehCompraAnimais ? animais.length : 0)}.`;
    if (("quantidade" in patch || "embalagem" in patch || "unidade" in patch) && campoInvalido?.startsWith(prefixo)
      && /\.(quantidade|unidade|embalagemConferida)(\.|$)/.test(campoInvalido)) {
      setCampoInvalido(null); setErroConfirmacao(null); setErro(null);
    }
    if (erroPartidas?.campo.startsWith(`${prefixo}partidas`) && ("partidas" in patch || "quantidade" in patch || "produtoId" in patch)) {
      setErroPartidas(null); setErroConfirmacao(null); setErro(null); setCampoInvalido(null);
    }
  };
  const alterarListaItens: React.Dispatch<React.SetStateAction<ItemForm[]>> = (alteracao) => {
    setItens(alteracao);
    if (erroPartidas) {
      setErroPartidas(null); setErroConfirmacao(null); setErro(null); setCampoInvalido(null);
    }
  };
  // Centro único sugerido a partir do produto de cada item (quando o produto
  // aponta para exatamente um centro ativo). Usado para pré-preencher tanto o
  // centro da operação (modo Único) quanto o centro de cada item (modo Por item).
  const centroUnicoDoProduto = (produtoId: string, selecionado?: ConfiguracoesFinanceiras["produtos"][number]) => {
    const centros = ((config.produtos.find((p) => p.id === produtoId) ?? selecionado)?.centroCustoIds ?? [])
      .filter((centro) => config.centrosCusto.some((c) => c.id === centro && c.ativo));
    return centros.length === 1 ? centros[0] : "";
  };
  const centrosSugeridos = [...new Set(itens.map((item) => centroUnicoDoProduto(item.produtoId)).filter(Boolean))];
  const sugestaoCentro = centrosSugeridos.length === 1 ? centrosSugeridos[0] : "";
  const produtosDivergentes = centrosSugeridos.length > 1;
  useEffect(() => { if (!centroEscolhidoManualmente && comItens) setCentroCustoId(sugestaoCentro); }, [sugestaoCentro, centroEscolhidoManualmente, comItens]);
  // No ajuste, o produto escolhido sugere seu centro único (mesma regra dos itens).
  useEffect(() => {
    if (ehAjuste && !centroEscolhidoManualmente) setCentroCustoId(ajusteProdutoId ? centroUnicoDoProduto(ajusteProdutoId) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ehAjuste, ajusteProdutoId, centroEscolhidoManualmente]);
  // No modo Único, o centro de cada item é sempre ignorado (a operação inteira usa
  // um único centro); mantemos o valor limpo para não vazar no payload enviado.
  const centroEfetivoItem = (item: ItemForm) => porItem ? item.centroCustoId : "";
  const centroEfetivoAnimal = (animal: AnimalCompraForm) => porItem ? animal.centroCustoId : "";
  const alterarModoCentro = (novoPorItem: boolean) => {
    setPorItem(novoPorItem);
    if (!novoPorItem) {
      setItens((atuais) => atuais.map((item) => ({ ...item, centroCustoId: "" })));
      setAnimais((atuais) => atuais.map((animal) => ({ ...animal, centroCustoId: "" })));
    } else {
      // Deixa "" (não o centro da operação) quando o produto não tem centro
      // único: o item continua herdando do padrão da operação (null no payload),
      // sem transformar essa herança em uma escolha explícita e "congelada".
      setItens((atuais) => atuais.map((item) => ({ ...item, centroCustoId: centroUnicoDoProduto(item.produtoId) })));
    }
  };
  // Busca a sugestão de preço (última compra do produto, preferindo o
  // fornecedor informado); sem histórico, busca o custo médio atual só como
  // apoio informativo. `valorAntesDaBusca`/`sugestaoAnterior` são capturados no
  // momento da chamada: o campo só é sobrescrito se, quando a resposta chegar,
  // ele ainda estiver vazio ou com o valor da última sugestão aplicada — nunca
  // um valor que o usuário tenha digitado nesse meio-tempo.
  const buscarSugestaoPreco = (itemId: number, produtoId: string, parceiroBusca: string, valorAntesDaBusca: string, embalagem?: EmbalagemItem, sugestaoAnterior?: { produtoId: string; valor: string }) => {
    if (!podeVerValores || !SUGERE_ULTIMO_PRECO.has(tipo)) return;
    obterUltimoPreco(produtoId, parceiroBusca || undefined).then((ultimo) => {
      if (!ultimo?.valorUnitario) {
        // Sem compra anterior: sem sugestão pra preencher — mostra o custo médio
        // atual como texto de apoio (não altera o campo).
        setUltimosPrecos(({ [itemId]: _descartado, ...resto }) => resto);
        obterCustoMedio(produtoId).then((resultado) => {
          setCustosMedios((atuais) => ({ ...atuais, [itemId]: resultado?.custoMedio ?? null }));
        }).catch(() => { /* apoio opcional: falha de rede não bloqueia o formulário */ });
        return;
      }
      const preco = embalagem
        ? ultimo.embalagemConferida && mesmaEmbalagem(embalagem, ultimo.embalagemConferida) ? ultimo.valorUnitarioEmbalagem : undefined
        : ultimo.valorUnitario;
      const valorFormatado = normalizarPreco(preco ?? "");
      const podeSobrescrever = valorAntesDaBusca === "" || (sugestaoAnterior?.produtoId === produtoId && valorAntesDaBusca === sugestaoAnterior.valor);
      if (podeSobrescrever && valorFormatado) {
        // Segunda checagem (contra o valor atual, não o capturado) cobre o caso
        // raro de o usuário digitar algo entre o início e o fim desta busca.
        setItens((atuais) => atuais.map((item) => {
          const pacoteAtual = item.unidade === UNIDADE_EMBALAGEM ? item.embalagem : undefined;
          const mesmaMedida = embalagem ? pacoteAtual && mesmaEmbalagem(pacoteAtual, embalagem) : !pacoteAtual;
          return item.id === itemId && item.produtoId === produtoId && item.valorUnitario === valorAntesDaBusca && mesmaMedida ? { ...item, valorUnitario: valorFormatado } : item;
        }));
      }
      setUltimosPrecos((atuais) => ({ ...atuais, [itemId]: { ...ultimo, produtoId } }));
      setCustosMedios(({ [itemId]: _descartado, ...resto }) => resto);
      setSugestaoValor((atuais) => ({ ...atuais, [itemId]: { parceiroId: parceiroBusca, produtoId, valor: valorFormatado } }));
    }).catch(() => { /* sugestão é opcional: falha de rede não bloqueia o preenchimento */ });
  };
  const alterarProduto = (id: number, produtoId: string, selecionado?: ConfiguracoesFinanceiras["produtos"][number]) => {
    const anterior = itens.find((item) => item.id === id);
    const produto = selecionado ?? config.produtos.find((item) => item.id === produtoId);
    const categoria = categorias.find((c) => c.id === produto?.categoriaId);
    const embalagem = produto ? embalagemDoItem(produto, produto.unidade) : undefined;
    const usarEmbalagem = Boolean(embalagem && TIPOS_COM_EMBALAGEM.has(tipo) &&
      (tipo !== "INVENTARIO_INICIAL" || produto?.unidadePrincipal == null || usaEmbalagemPrincipal(produto)));
    if (anterior?.produtoId === produtoId && produto && (embalagem || anterior.embalagem)) {
      atualizarItem(id, embalagem ? { embalagem } : { ...trocarMedidaItem(anterior, false), embalagem: undefined, unidade: rotuloUnidade(produto.unidade) });
      return;
    }
    atualizarItem(id, produto ? { servico: produto.servico, partidas: undefined, produtoCatalogoId: undefined, catalogoNome: undefined, produtoId, descricao: produto.nome, embalagem, unidade: usarEmbalagem ? UNIDADE_EMBALAGEM : rotuloUnidade(produto.unidade), valorUnitario: "", categoriaId: String(categoria?.id ?? ""), centroCustoId: centroUnicoDoProduto(produtoId, produto) } : { servico: undefined, partidas: undefined, produtoCatalogoId: undefined, catalogoNome: undefined, produtoId, embalagem: undefined, unidade: "un", categoriaId: "", centroCustoId: "" });
    setConflitosCatalogo(({ [id]: _conflito, ...resto }) => resto);
    setUltimosPrecos(({ [id]: _descartado, ...resto }) => resto);
    setCustosMedios(({ [id]: _descartado, ...resto }) => resto);
    setSugestaoValor(({ [id]: _descartado, ...resto }) => resto);
    if (!produto) return;
    buscarSugestaoPreco(id, produtoId, parceiroId, "", usarEmbalagem ? embalagem : undefined);
  };
  /** Seletor unificado: produto da fazenda segue o fluxo de sempre; item do catálogo preenche a linha como um produto, sem diálogo. */
  const escolherProdutoItem = (id: number, escolha: ProdutoEscolhido | null) => {
    setEscolhasItens(atuais => { const copia = { ...atuais }; if (escolha) copia[id] = escolha; else delete copia[id]; return copia; });
    if (!escolha) return alterarProduto(id, "");
    if (escolha.tipo === "produto") {
      if (escolha.produto) setProdutosSelecionados(atuais => [...atuais.filter(p => p.id !== escolha.produtoId), escolha.produto!]);
      return alterarProduto(id, escolha.produtoId, escolha.produto);
    }
    const categoria = categorias.find((c) => c.id === escolha.categoriaSugeridaId);
    const aceitaEmbalagem = TIPOS_COM_EMBALAGEM.has(tipo);
    const embalagem = (aceitaEmbalagem ? escolha.item?.embalagemParaEntrada : null) ?? embalagemDoItem(escolha.item ?? escolha, escolha.unidadeSugerida);
    const usarEmbalagem = embalagem && aceitaEmbalagem;
    const anterior = itens.find((item) => item.id === id);
    if (anterior?.produtoCatalogoId === escolha.produtoCatalogoId) {
      atualizarItem(id, embalagem ? { embalagem } : { ...trocarMedidaItem(anterior, false), embalagem: undefined, unidade: rotuloUnidade(escolha.unidadeSugerida) });
      return;
    }
    atualizarItem(id, { servico: escolha.item?.servico, partidas: undefined, produtoId: "", produtoCatalogoId: escolha.produtoCatalogoId, catalogoNome: escolha.nomeCompleto, descricao: escolha.nomeCompleto, embalagem, unidade: usarEmbalagem ? UNIDADE_EMBALAGEM : rotuloUnidade(escolha.unidadeSugerida), valorUnitario: "", categoriaId: categoria ? String(categoria.id) : "", centroCustoId: "" });
    setUltimosPrecos(({ [id]: _descartado, ...resto }) => resto);
    setCustosMedios(({ [id]: _descartado, ...resto }) => resto);
    setSugestaoValor(({ [id]: _descartado, ...resto }) => resto);
    setConflitosCatalogo(({ [id]: _conflito, ...resto }) => resto);
  };
  /** Conflito de nome na adoção: troca a linha pelo produto da fazenda que já usa o nome. */
  const usarProdutoExistente = (id: number, existente: { id: string; nome: string }) => {
    setConflitosCatalogo(({ [id]: _conflito, ...resto }) => resto);
    setErro(null); setErroConfirmacao(null); setCampoInvalido(null);
    const conhecido = config.produtos.some((p) => p.id === existente.id);
    if (conhecido) alterarProduto(id, existente.id);
    else {
      const anterior = itens.find((item) => item.id === id);
      atualizarItem(id, { ...(anterior ? trocarMedidaItem(anterior, false) : {}), servico: undefined, partidas: undefined, produtoCatalogoId: undefined, catalogoNome: undefined, produtoId: existente.id, embalagem: undefined, descricao: existente.nome });
    }
  };
  // O fornecedor da operação mudou depois que algum item já tinha uma sugestão
  // de preço: refaz a busca para o novo fornecedor. Só reage à troca do
  // parceiro — itens/sugestaoValor mudam como efeito colateral desta mesma
  // busca (buscarSugestaoPreco), então incluí-los nas deps criaria um loop.
  useEffect(() => {
    itens.forEach((item) => {
      if (!item.produtoId) return;
      const sugestao = sugestaoValor[item.id];
      if (!sugestao || sugestao.produtoId !== item.produtoId || sugestao.parceiroId === parceiroId) return;
      buscarSugestaoPreco(item.id, item.produtoId, parceiroId, item.valorUnitario, item.unidade === UNIDADE_EMBALAGEM ? item.embalagem : undefined, sugestao);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parceiroId]);
  const alterarTipo = (novoTipo: string) => {
    if (atalhoAjuste || atalhoInventario || modoCorrecao) return;
    setTipo(novoTipo);
    if (!TIPOS_COM_EMBALAGEM.has(novoTipo)) setItens((atuais) => atuais.map((item) => trocarMedidaItem(item, false)));
    // O catálogo depende do tipo de operação (docs/produtos.md, Adoção): ao sair desses tipos o item volta a ser escolhido.
    if (!TIPOS_COM_CATALOGO.has(novoTipo) && itens.some((item) => item.produtoCatalogoId)) {
      setItens((atuais) => atuais.map((item) => item.produtoCatalogoId ? { ...item, servico: undefined, partidas: undefined, produtoCatalogoId: undefined, catalogoNome: undefined, produtoId: "", embalagem: undefined, unidade: "un", descricao: "", valorUnitario: "", categoriaId: "", centroCustoId: "" } : item));
      setConflitosCatalogo({});
    }
    // A compra de animais não começa com um item em branco (os animais vêm do modal); as demais precisam de ao menos um.
    if (novoTipo === "COMPRA_ANIMAIS") setItens((atuais) => atuais.filter((item) => item.descricao.trim() || item.valorUnitario || item.valorTotal).map((item) => ({ ...item, produtoId: "", produtoCatalogoId: undefined, catalogoNome: undefined, embalagem: undefined, partidas: undefined })));
    else setItens((atuais) => atuais.length ? atuais : [novoItem()]);
    setErrosAnimais({});
    if (parceiroSelecionado && !parceiroCompativel(parceiroSelecionado, novoTipo)) {
      setParceiroId("");
      if (TIPOS_COM_PARCEIRO.has(novoTipo)) setErro("Selecione um parceiro com papel compatível com o novo tipo de operação.");
    }
    if (!TIPOS_FINANCEIROS.has(novoTipo)) setCondicao("SEM_EFEITO_FINANCEIRO");
    else if (condicao === "SEM_EFEITO_FINANCEIRO") setCondicao("A_VISTA");
  };
  // A grade de parcelas só muda quando o usuário pede — clicando em "Gerar
  // parcelas" ou editando uma linha — nunca como efeito colateral de trocar a
  // condição, então não há risco de perder dados já preenchidos aqui.
  const alterarCondicao = (novaCondicao: Condicao) => {
    setCondicao(novaCondicao);
    if (novaCondicao === "PARCIAL") {
      const totalCentavos = paraCentavos(total.toFixed(2)) ?? Math.round(total * 100);
      const metadeCentavos = Math.floor(totalCentavos / 2);
      setValorAgora(metadeCentavos ? deCentavos(metadeCentavos) : "");
    }
  };
  const selecionarAnexos = async (evento: ChangeEvent<HTMLInputElement>) => {
    const arquivos = Array.from(evento.target.files ?? []);
    const permitidas = new Set(["pdf", "xml", "jpg", "jpeg", "png", "webp"]);
    const validos: File[] = [];
    const recusas: string[] = [];
    for (const arquivo of arquivos) {
      const motivos: string[] = [];
      if (!permitidas.has(arquivo.name.split(".").pop()?.toLowerCase() ?? "")) {
        motivos.push("formato incompatível (use PDF, XML, JPG, PNG ou WEBP)");
      }
      if (arquivo.size > 10 * 1024 * 1024) motivos.push("arquivo acima de 10 MB");
      if (motivos.length) recusas.push(`${arquivo.name}: ${motivos.join(" e ")}.`);
      else validos.push(arquivo);
    }
    setRecusasAnexos(recusas);
    if (operacaoBase || atalhoProduto) setAnexos((atuais) => [...atuais, ...validos.map((arquivo) => ({ id: proximoId++, arquivo, tipo: "NOTA_FISCAL", numero: "" }))]);
    else if (validos.length && !semDestinoAtivo) {
      // Linhas provisórias: o envio (rascunho + upload direto + confirmação) demora,
      // e sem elas o usuário acha que o clique em "Anexar" não fez nada.
      const pendentes = validos.map((arquivo) => ({ id: proximoId++, nome: arquivo.name, tamanho: arquivo.size }));
      setAnexosEnviando((atuais) => [...atuais, ...pendentes]);
      try {
        const salvo = await persistirRascunho();
        for (const [indice, arquivo] of validos.entries()) {
          try {
            const documento = await anexarDocumentoRascunho({ arquivo, tipo: "NOTA_FISCAL" }, salvo.propriedadeId ?? sitioFinanceiroId);
            setDocumentosSalvos((atuais) => [...atuais, documento]);
            if (contextoRascunho()) atualizarDocumentosRascunho(salvo.id, (atuais) => [...atuais.filter((atual) => atual.id !== documento.id), documento]);
          } finally {
            setAnexosEnviando((atuais) => atuais.filter((atual) => atual.id !== pendentes[indice].id));
          }
        }
      } catch (falha) { setErro(falha instanceof Error ? falha.message : String(falha)); }
      finally { setAnexosEnviando((atuais) => atuais.filter((atual) => !pendentes.some((pendente) => pendente.id === atual.id))); }
    }
    evento.target.value = "";
  };

  const categoriasResumo = linhasCompra.reduce<Record<string,number>>((acc,item,i) => {
    const nome = categorias.find(c=>c.id===item.categoriaId)?.nome ?? "Sem categoria";
    acc[nome]=(acc[nome]??0)+Math.round(composicaoCompra.liquidos[i]*100); return acc;
  },{});
  if (logisticaPayload) { const nome=categorias.find(c=>c.id===logisticaCategoriaId)?.nome ?? "Sem categoria"; categoriasResumo[nome]=(categoriasResumo[nome]??0)+Math.round(Number(logisticaValor)*100); }
  const resumoCategorias = comItens ? Object.entries(categoriasResumo) : [[categorias.find(c=>c.id===categoriaId)?.nome ?? "Sem categoria",Math.round(total*100)]] as [string,number][];
  const centrosResumo = linhasCompra.reduce<Record<string,number>>((acc,item,i) => {
    const id=(porItem ? item.centroCustoId : "")||centroCustoId, nome=config.centrosCusto.find(c=>String(c.id)===id)?.nome ?? "Sem centro";
    acc[nome]=(acc[nome]??0)+Math.round(composicaoCompra.liquidos[i]*100); return acc;
  },{});
  if (logisticaPayload) { const nome=config.centrosCusto.find(c=>c.id===(logisticaCentroId||centroCustoId))?.nome ?? "Sem centro"; centrosResumo[nome]=(centrosResumo[nome]??0)+Math.round(Number(logisticaValor)*100); }
  const resumoCentros = comItens && porItem ? Object.entries(centrosResumo) : [];
  const itensValidos = !comItens || itens.every((item) => item.descricao.trim() && Number(item.quantidade) > 0 && !erroQuantidadeEmbalagem(item) && (!movimentaEstoque || !erroQuantidadeContagem(item, config.produtos.find(p => p.id === item.produtoId))) && (!movimentaEstoque || item.produtoId || item.produtoCatalogoId) && (!item.produtoCatalogoId || item.categoriaId));
  const totalParcelasEmCentavos = somarParcelas(parcelas);
  const somaParcelasConfere = condicao === "A_PRAZO" ? parcelas.length > 0 && totalParcelasEmCentavos === paraCentavos(totalFinanceiro.toFixed(2))
    : condicao === "PARCIAL" ? realizadoAgora > 0 && saldoFuturoFinanceiro > 0 && parcelas.length > 0 && totalParcelasEmCentavos === paraCentavos(saldoFuturoFinanceiro.toFixed(2)) : true;
  // A soma fechar não basta: uma parcela em branco (valor 0) passa na soma mas a
  // API a rejeita. Cada parcela precisa de valor > 0 e de vencimento.
  const parcelaIncompleta = condicao === "A_PRAZO" || condicao === "PARCIAL"
    ? parcelas.find((parcela) => !((paraCentavos(parcela.valor) ?? 0) > 0) || !parcela.vencimento)
    : undefined;
  const parcelasValidas = somaParcelasConfere && !parcelaIncompleta;
  const contaValida = !["A_VISTA", "PARCIAL"].includes(condicao) || modoGastos || (modoFinanceiro === "CONTAS" && !!contaId && (!privacidade || contas.some(conta => conta.id === contaId)));
  // Marca o campo apontado pela API (`ApiError.campo`) ou pela validação local
  // ao tentar confirmar, sem depender só do alerta geral.
  const classeCampoErro = (campo: string) => campoInvalido === campo ? " border-destructive ring-2 ring-destructive/20" : "";
  const limparCampoInvalido = (campo: string) => { if (campoInvalido === campo) setCampoInvalido(null); };
  const itemInvalidoId = campoInvalido?.startsWith("item-") ? Number(campoInvalido.slice(5)) : null;
  // Item não estocável precisa de um centro de custo efetivo: o próprio (modo Por
  // item) ou o da operação (fallback em ambos os modos, já que no modo Único o
  // centro do item é sempre "").
  const itemCentroInvalido = (index: number, item: ItemForm) => {
    if (!comItens) return false;
    const estocavel = movimentaEstoque && (!!item.produtoId || !!item.produtoCatalogoId);
    if (estocavel) return false;
    return !(centroEfetivoItem(item) || centroCustoId);
  };
  // A entrada que acompanha a data da operação precisa continuar entre o nascimento e hoje.
  const entradaAnimalValida = (animal: AnimalCompraForm) =>
    !animal.entradaSegueOperacao || (data >= animal.payload!.dataNascimento && data <= hoje());
  const animaisValidos = !ehCompraAnimais || ((modoCorrecao || !!sitioCompra) && animais.length > 0 && animais.every((animal, i) => !pendenciaPrecoAnimal(unidadePrecoAnimal, animal, valoresAnimais[i] ?? null) && entradaAnimalValida(animal) && !!(centroEfetivoAnimal(animal) || centroCustoId)));
  const centrosValidos = !comItens || itens.every((item, i) => !itemCentroInvalido(i, item));
  const dataObjeto = /^\d{4}-\d{2}-\d{2}$/.test(data) ? new Date(`${data}T00:00:00Z`) : null;
  const dataFisicaValida = !movimentaEstoque || (!!dataObjeto && !Number.isNaN(dataObjeto.getTime()) && dataObjeto.toISOString().slice(0, 10) === data && data <= hoje());
  const descricaoValida = descricao.trim().length >= (ehAjuste ? 5 : 2);
  const parceiroValido = !exigeParceiro || !!parceiroSelecionado;
  const composicaoValida = !compraComComposicao || composicaoCompra.valido;
  const freteValido = !logisticaPayload || !!logisticaCategoriaId;
  const exigeEvidenciaValor = TIPOS_COM_EVIDENCIA.has(tipo);
  const referenciaValorValida = !exigeEvidenciaValor || referenciaValor.trim().length >= 2;
  const evidenciaValorValida = !exigeEvidenciaValor || evidenciaValor.trim().length >= 5;
  const totalValido = total > 0 || (!permiteFinanceiro && total >= 0);
  const pendenciasPrevia = ehAjuste ? [
    !saldoProduto && "Produto",
    !contadaValida && "Quantidade contada",
    !descricaoValida && "Motivo do ajuste",
  ] : [
    !parceiroValido && "Fornecedor ou parceiro",
    !descricaoValida && "Descrição",
    !dataFisicaValida && "Data da movimentação",
    ehCompraAnimais && !modoCorrecao && !categoriaAnimaisEfetiva && "Categoria financeira dos animais",
    !animaisValidos && "Cadastro, preço ou centro de custo dos animais",
    !itensValidos && "Dados dos itens",
    !centrosValidos && "Centro de custo dos itens",
    !composicaoValida && "Desconto comercial",
    !freteValido && "Categoria do frete",
    !referenciaValorValida && "Referência do inventário ou origem",
    !evidenciaValorValida && "Evidência do valor do inventário",
    !totalValido && "Valor da operação",
    !contaValida && (modoFinanceiro ? "Conta financeira" : "Modo de operação do sítio"),
    exigeRevisaoBanco && "Banco de referência",
    !parcelasValidas && "Parcelas",
  ];
  const pendencias = pendenciasPrevia.filter((item): item is string => typeof item === "string");
  const podeConfirmar = ehAjuste ? ajustePronto : pendencias.length === 0;
  // Prévia progressiva: assim que houver algo determinável, mostra o que já se sabe junto das pendências.
  const temPreviaParcial = !ehAjuste && (total > 0 || animais.length > 0 || (comItens && itens.some(item => !!item.descricao.trim() || !!item.produtoId)));

  // No modo Único não existe select por item — o único jeito de resolver uma
  // pendência de centro de custo (local ou vinda do servidor) é preencher o
  // centro padrão da operação, então é ele que recebe o foco; no modo Por item
  // o próprio select do item é destacado. Também usado para mapear o `campo`
  // de erro que a API devolve (`itens.<i>.centroCustoId`), já que nesse caso o
  // servidor não sabe em qual modo o formulário está.
  const mapearCampoCentro = (campo: string): { campo: string; elementId: string } => {
    const indiceItem = campo.match(/^itens\.(\d+)\.centroCustoId$/)?.[1];
    if (indiceItem !== undefined && !porItem) return { campo: "centroCustoId", elementId: "campo-centroCustoId" };
    if (indiceItem !== undefined) return { campo, elementId: `campo-itens-${indiceItem}-centroCustoId` };
    return { campo, elementId: `campo-${campo}` };
  };
  const mapearCampo = (campo: string) => {
    const partida = campo.match(/^(itens\.\d+\.partidas|partidas)(?:\.(\d+))?/);
    const embalagem = campo.match(/^itens\.(\d+)\.(?:embalagemConferida|unidade)(?:\.|$)/);
    if (embalagem) return { campo, elementId: `campo-itens-${embalagem[1]}-unidade` };
    const quantidade = campo.match(/^itens\.(\d+)\.quantidade$/);
    if (quantidade) return { campo, elementId: `campo-itens-${quantidade[1]}-quantidade` };
    return partida ? { campo, elementId: `campo-${partida[1]}${partida[2] === undefined ? "" : `.${partida[2]}`}` } : mapearCampoCentro(campo);
  };
  useEffect(() => {
    if (!focoPendente) return;
    const elemento = document.getElementById(focoPendente.elementId);
    const sufixo = focoPendente.campo.split(".").at(-1);
    const seletor = sufixo === "quantidade" ? 'input[type="number"]' : sufixo === "cienciaValidadeDesconhecida" ? 'input[type="checkbox"]' : sufixo === "nome" ? 'input[maxlength]' : sufixo === "validade" ? 'input[aria-label^="Validade"], select' : "select";
    const alvo = elemento?.tagName === "FIELDSET"
      ? document.getElementById(`erro-${focoPendente.campo}`) ?? elemento
      : elemento?.tagName === "DIV" && /partidas\.\d+/.test(focoPendente.campo)
      ? (sufixo === "validade" ? elemento.querySelector<HTMLElement>('input[aria-label^="Validade"]') : null) ?? elemento.querySelector<HTMLElement>(seletor) ?? elemento
      : elemento;
    if (alvo) rolarAteCampo(alvo);
    alvo?.focus({ preventScroll: true });
    // Campo apontado pela API sem controle correspondente na tela: solta a marcação para
    // a mensagem de confirmação receber o foco, em vez de o erro ficar fora de vista.
    if (!alvo) setCampoInvalido(null);
    setFocoPendente(null);
  }, [focoPendente]);

  // Em vez de manter o botão desabilitado até tudo estar certo, deixamos o
  // usuário clicar e, se faltar algo, achamos o primeiro campo com problema
  // (na ordem em que aparecem na tela) pra rolar e focar nele — em vez de
  // deixar o usuário procurando o que falta preencher.
  const encontrarPrimeiroCampoInvalido = (): { campo: string; elementId: string } | null => {
    if (ehAjuste) {
      if (!saldoProduto) return { campo: "ajusteProduto", elementId: "campo-ajusteProduto" };
      if (!contadaValida) return { campo: "quantidadeContada", elementId: "campo-quantidadeContada" };
      if (descricao.trim().length < 5) return { campo: "descricao", elementId: "campo-descricao" };
      return null;
    }
    if (!dataFisicaValida) return { campo: "data", elementId: "campo-data" };
    if (exigeParceiro && !parceiroSelecionado) return { campo: "parceiroId", elementId: "campo-parceiroId" };
    if (descricao.trim().length < 2) return { campo: "descricao", elementId: "campo-descricao" };
    if (comItens) {
      if (ehCompraAnimais) {
        if ((!modoCorrecao && !sitioCompra) || !animais.length) return { campo: "animais", elementId: "secao-animais" };
        if (!modoCorrecao && !categoriaAnimaisEfetiva) return { campo: "categoriaAnimais", elementId: "campo-categoriaAnimais" };
        if (unidadePrecoAnimal === "LOTE" && !(Number(valorLote) > 0)) return { campo: "valorLote", elementId: "campo-valorLote" };
        const animalPendente = animais.find((animal, i) => pendenciaPrecoAnimal(unidadePrecoAnimal, animal, valoresAnimais[i] ?? null));
        if (animalPendente) return { campo: `animal-${animalPendente.id}`, elementId: `animal-${animalPendente.id}` };
        const animalEntradaInvalida = animais.find((animal) => !entradaAnimalValida(animal));
        if (animalEntradaInvalida) return { campo: `animal-${animalEntradaInvalida.id}`, elementId: `animal-${animalEntradaInvalida.id}` };
        const indiceAnimalSemCentro = animais.findIndex((animal) => !(centroEfetivoAnimal(animal) || centroCustoId));
        if (indiceAnimalSemCentro !== -1) return mapearCampoCentro(`itens.${indiceAnimalSemCentro}.centroCustoId`);
      }
      for (const [indice, item] of itens.entries()) {
        if (!item.descricao.trim() || (item.unidade !== UNIDADE_EMBALAGEM && !(Number(item.quantidade) > 0)) || (movimentaEstoque && !item.produtoId && !item.produtoCatalogoId) || (!!item.produtoCatalogoId && !item.categoriaId))
          return { campo: `item-${item.id}`, elementId: `item-${item.id}` };
        if (erroQuantidadeEmbalagem(item) || (movimentaEstoque && erroQuantidadeContagem(item, config.produtos.find(p => p.id === item.produtoId)))) return mapearCampo(`itens.${indice + (ehCompraAnimais ? animais.length : 0)}.quantidade`);
      }
      const indiceCentroInvalido = itens.findIndex((item, i) => itemCentroInvalido(i, item));
      if (indiceCentroInvalido !== -1) return mapearCampoCentro(`itens.${indiceCentroInvalido + (ehCompraAnimais ? animais.length : 0)}.centroCustoId`);
    } else if (permiteFinanceiro && !(total > 0)) {
      return { campo: "valorOperacao", elementId: "campo-valorOperacao" };
    }
    if (!referenciaValorValida) return { campo: "documentacaoValor.referencia", elementId: "campo-documentacaoValor.referencia" };
    if (!evidenciaValorValida) return { campo: "documentacaoValor.evidencia", elementId: "campo-documentacaoValor.evidencia" };
    if (!freteValido) return { campo: "logistica.categoriaId", elementId: "campo-logistica.categoriaId" };
    if (!contaValida) return { campo: "contaId", elementId: "campo-contaId" };
    if (exigeRevisaoBanco) return { campo: "bancoReferencia", elementId: bancoPendente ? "secao-bancoReferencia" : "campo-bancoReferencia" };
    if (condicao === "PARCIAL" && !(realizadoAgora > 0)) return { campo: "valorAgora", elementId: "campo-valorAgora" };
    if (parcelaIncompleta) {
      const chave = `${(paraCentavos(parcelaIncompleta.valor) ?? 0) > 0 ? "parcela-vencimento" : "parcela-valor"}-${parcelaIncompleta.id}`;
      return { campo: chave, elementId: chave };
    }
    if (!parcelasValidas) return { campo: "parcelas", elementId: "secao-parcelas" };
    return null;
  };

  const enviarAnexosOperacao = async (operacao: Operacao, arquivos: AnexoForm[]) => {
    const pendentes: AnexoPendente[] = [];
    for (const anexo of arquivos) {
      if (!contextoRascunho()) return;
      try { await anexarDocumentoOperacao(operacao.id, anexo, operacao.propriedadeId ?? sitioFinanceiroId); }
      catch (falha) { pendentes.push({ ...anexo, erro: falha instanceof Error ? falha.message : String(falha) }); }
    }
    if (!montado.current || !contextoRascunho()) return;
    if (pendentes.length) setEnvioPendente({ operacao, anexos: pendentes });
    else onSalvo(operacao);
  };

  const reenviarAnexos = async () => {
    if (!envioPendente || envioEmCurso.current) return;
    envioEmCurso.current = true;
    setSalvando(true);
    try { await enviarAnexosOperacao(envioPendente.operacao, envioPendente.anexos); }
    finally { envioEmCurso.current = false; setSalvando(false); }
  };

  const submit = async (evento?: FormEvent, cienciaSaldoNegativo?: string) => {
    evento?.preventDefault();
    if (envioEmCurso.current || concluidaRef.current || anexosEnviando.length || ajusteBloqueado || (!ehAjuste && semDestinoAtivo)) return;
    if (!podeConfirmar) {
      const invalido = encontrarPrimeiroCampoInvalido();
      if (invalido) {
        setCampoInvalido(invalido.campo);
        setFocoPendente(invalido);
      }
      return;
    }
    envioEmCurso.current = true;
    setErroConfirmacao(null);
    setErroSaldo(null);
    if (autosaveTimerRef.current != null) { window.clearTimeout(autosaveTimerRef.current); autosaveTimerRef.current = null; }
    setCampoInvalido(null);
    setErroPartidas(null);
    setErrosAnimais({});
    setSalvando(true);
    try {
      const conferir = (partidas: DistribuicaoPartida[], quantidade: number, saida: boolean, campo: string, emEmbalagens = false) => {
        try { conferirDistribuicaoPartidas(partidas, quantidade, saida, emEmbalagens); }
        catch (falha) { if (falha instanceof ErroDistribuicaoPartidas) falha.campo = `${campo}${falha.campo ? `.${falha.campo}` : ""}`; throw falha; }
      };
      if (ehAjuste && saldoProduto && config.produtos.find((p) => p.id === ajusteProdutoId)?.rastrearPartidas && diferencaMilesimos) conferir(partidasAjuste, diferencaMilesimos / 1000, diferencaMilesimos < 0, "partidas");
      if (movimentaEstoque && !ehAjuste) for (const [indice, item] of itens.entries()) {
        if (config.produtos.find((p) => p.id === item.produtoId)?.rastrearPartidas) conferir(item.partidas ?? [], Number(item.quantidade), tipo === "VENDA" || tipo === "DEVOLUCAO", `itens.${indice}.partidas`, item.unidade === UNIDADE_EMBALAGEM);
      }
      if (ehAjuste && saldoProduto) {
        const dados = {
          produtoId: saldoProduto.produtoId, quantidadeContada: contadaMilesimos / 1000,
          ...(ajusteEmEmbalagens ? { contagemEmbalagem: { quantidade: Number(quantidadeContada), unidade: saldoProduto.unidade, fator: String(fatorEmbalagem(saldoProduto)) } } : {}),
          saldoEsperado: Math.round(saldoParaContagem! * 1000) / 1000, observacao: descricao.trim(), centroCustoId: centroCustoId || undefined,
          ...(partidasAjuste.length ? { partidas: partidasAjuste.map(p => ({ ...p, quantidade: Number(p.quantidade) * (diferencaMilesimos! < 0 ? -1 : 1) })) } : {}),
        };
        const assinatura = JSON.stringify(dados);
        if (identidadeAjuste.current?.assinatura !== assinatura) identidadeAjuste.current = { assinatura, chave: crypto.randomUUID() };
        const resultado = await registrarAjusteEstoque({ ...dados, chave: identidadeAjuste.current.chave });
        concluidaRef.current = true;
        onSalvo({ id: resultado.operacaoId });
        return;
      }
      let operacao: Operacao;
      if (operacaoBase || !podeRascunho) operacao = await criarOperacao({ ...operacaoRascunho, ...(cienciaSaldoNegativo ? { cienciaSaldoNegativo } : {}) }, sitioFinanceiroId);
      else {
        let pendente = confirmacaoPendenteRef.current;
        if (pendente?.chave !== operacaoRascunho.chave) {
          const salvo = await persistirRascunho();
          pendente = { chave: operacaoRascunho.chave, versao: salvo.versao, propriedadeId: salvo.propriedadeId ?? sitioFinanceiroId };
          confirmacaoPendenteRef.current = pendente;
        }
        if (permiteFinanceiro && ["A_VISTA", "PARCIAL"].includes(condicao)
          && (modoAtual.current.revisao !== revisaoModo || modoAtual.current.modo !== modoFinanceiro)) {
          setErroConfirmacao("Confira o modo financeiro do sítio antes de confirmar. Seus dados foram preservados.");
          return;
        }
        operacao = await confirmarRascunhoOperacao(pendente.versao, pendente.chave, cienciaSaldoNegativo, pendente.propriedadeId);
        confirmacaoPendenteRef.current = null;
      }
      concluidaRef.current = true;
      removerCachesAnimal(contextoCacheRef.current, rascunhoCacheIdRef.current);
      if (operacaoBase && montado.current && contextoRascunho()) onCorrecaoConfirmada?.(operacao);
      await enviarAnexosOperacao(operacao, anexos);
    } catch (falha) {
      if (falha instanceof ApiError && falha.code === "SALDO_NEGATIVO" && privacidade && (modoAtual.current.modo !== "CONTAS" || modoAtual.current.revisao !== revisaoModo)) {
        setErroConfirmacao("Confira o modo financeiro do sítio antes de confirmar. Seus dados foram preservados.");
        return;
      }
      if (modoAtual.current.modo === "CONTAS" && modoAtual.current.revisao === revisaoModo && podeVerValores && falha instanceof ApiError && falha.status === 409 && falha.code === "SALDO_NEGATIVO" && falha.saldoNegativo && falha.saldoNegativo.contaId === contaId) {
        const snapshot = falha.saldoNegativo;
        const anterior = saldoConfirmacao;
        setSaldoMudou(anterior ? anterior.saldoAtual !== snapshot.saldoAtual || anterior.valorPagamento !== snapshot.valorPagamento || anterior.saldoProjetado !== snapshot.saldoProjetado : mostraSaldo && (centavosSaldo(String(saldoConta)) !== centavosSaldo(snapshot.saldoAtual) || paraCentavos(pagamentoAgora.toFixed(2)) !== paraCentavos(snapshot.valorPagamento)));
        setSaldosConfirmados(atuais => ({ ...atuais, [`${snapshot.propriedadeId}:${snapshot.contaId}`]: snapshot.saldoAtual }));
        setSaldoConfirmacao(snapshot);
        return;
      }
      if (ehAjuste && falha instanceof ApiError && falha.code === "SEM_LASTRO") {
        setErroConfirmacao("Este ajuste precisa de uma entrada documentada ou de regularização do custo antes de continuar. A contagem foi preservada.");
        void carregarSaldos();
        return;
      }
      if (ehAjuste && falha instanceof ApiError && falha.code === "CONFLITO") {
        // Saldo mudou: recarrega para o usuário reconferir a nova diferença antes de reconfirmar.
        setErroConfirmacao(falha.campo === "contagemEmbalagem" ? "A embalagem cadastrada mudou. Confira a nova medida e a contagem antes de confirmar novamente." : MSG_CONFLITO_SALDO);
        void carregarSaldos();
        return;
      }
      const mensagem = falha instanceof Error ? falha.message : String(falha);
      if (cienciaSaldoNegativo && falha instanceof ApiError && falha.status === 0) { setErroSaldo(mensagem); return; }
      if (cienciaSaldoNegativo) setSaldoConfirmacao(null);
      const linhaConflito = falha instanceof ApiError && falha.produtoExistente ? /^itens\.(\d+)\./.exec(falha.campo ?? "")?.[1] : undefined;
      if (falha instanceof ApiError && falha.produtoExistente && linhaConflito !== undefined && itens[Number(linhaConflito)]) {
        // Nome já usado por um produto da fazenda: a linha oferece trocar pelo produto existente em vez de um erro genérico.
        const alvo = itens[Number(linhaConflito)];
        setConflitosCatalogo((atuais) => ({ ...atuais, [alvo.id]: { mensagem, produtoExistente: falha.produtoExistente! } }));
        setErroConfirmacao(mensagem);
        setErro(mensagem);
        return;
      }
      setErroConfirmacao(mensagem);
      setErro(mensagem);
      if (modoGastos && falha instanceof ApiError && falha.campo?.split(".").at(-1) === "bancoReferencia") {
        recarregarBancos();
        setCampoInvalido("bancoReferencia");
        setFocoPendente({ campo: "bancoReferencia", elementId: "secao-bancoReferencia" });
        return;
      }
      if ((falha instanceof ApiError || falha instanceof ErroDistribuicaoPartidas) && falha.campo) {
        // Erros de centro de custo por item (`itens.<i>.centroCustoId`) recebem o
        // mesmo tratamento da validação local: no modo Único esse select nem
        // existe na tela, então o campo e o foco vão para o centro da operação.
        // Recusa de um animal (`itens.N.animal.<campo>` e demais campos do item): marca a linha dele.
        // `itens` (sem índice) é o conjunto de animais da correção: fica só na mensagem de confirmação.
        const doAnimal = ehCompraAnimais ? falha.campo.match(/^itens\.(\d+)\.(?!centroCustoId$)(.+)$/) : null;
        const animalRecusado = doAnimal ? animais[Number(doAnimal[1])] : undefined;
        if (doAnimal && animalRecusado) {
          setErrosAnimais({ [Number(doAnimal[1])]: { campo: doAnimal[2], mensagem } });
          setCampoInvalido(`animal-${animalRecusado.id}`);
          setFocoPendente({ campo: falha.campo, elementId: `animal-${animalRecusado.id}` });
        } else if (ehCompraAnimais && falha.campo === "itens") {
          setErrosAnimais({});
          setCampoInvalido(null);
        } else {
          const mapeado = mapearCampo(falha.campo);
          if (/^(itens\.\d+\.partidas|partidas)(\.|$)/.test(falha.campo)) setErroPartidas({ campo: falha.campo, mensagem });
          setCampoInvalido(mapeado.campo);
          setFocoPendente(mapeado);
        }
      }
    } finally { envioEmCurso.current = false; setSalvando(false); }
  };

  const rolarAteCampo = (alvo: HTMLElement) => {
    const painel = alvo.closest<HTMLElement>('[data-testid="campos-operacao"], [data-testid="conteudo-resumo-operacao"]') ?? formularioRef.current;
    if (painel) painel.scrollTo?.({ top: painel.scrollTop + alvo.getBoundingClientRect().top - painel.getBoundingClientRect().top - painel.clientHeight / 2 + alvo.offsetHeight / 2, behavior: "smooth" });
  };
  useEffect(() => {
    const alvo = erroConfirmacaoRef.current;
    if (erroConfirmacao && !campoInvalido && alvo) { rolarAteCampo(alvo); alvo.focus({ preventScroll: true }); }
  }, [erroConfirmacao, campoInvalido]);

  const limparRascunho = async () => {
    setConfirmarLimpeza(false);
    setSalvando(true); setErro(null);
    try {
      if (autosaveTimerRef.current != null) window.clearTimeout(autosaveTimerRef.current);
      if (salvamentoEmCursoRef.current) await salvamentoEmCursoRef.current.catch(() => undefined);
      await enfileirarSalvamentoRascunho(() => descartarRascunhoOperacao(sitioDoRascunho)); removerCachesAnimal(contextoCacheRef.current, rascunhoCacheIdRef.current); concluidaRef.current = true; window.location.reload();
    }
    catch (falha) { setErro(falha instanceof Error ? falha.message : String(falha)); setSalvando(false); }
  };

  useDescarteTrabalhoAtivo("operacao", async () => {
    if (!contextoRascunho()) throw new Error("O sítio ou a sessão mudou. Reabra a operação no contexto original.");
    if (envioEmCurso.current || salvando || anexosEnviando.length) throw new Error("Aguarde a operação em andamento antes de excluir este rascunho.");
    concluidaRef.current = true;
    setSalvando(true);
    if (autosaveTimerRef.current != null) { window.clearTimeout(autosaveTimerRef.current); autosaveTimerRef.current = null; }
    try {
      await enfileirarSalvamentoRascunho(() => {
        if (!contextoRascunho()) throw new Error("O sítio ou a sessão mudou. Reabra a operação no contexto original.");
        return descartarRascunhoOperacao(sitioDoRascunho);
      });
      removerCachesAnimal(contextoCacheRef.current, rascunhoCacheIdRef.current);
    } catch (falha) {
      concluidaRef.current = false; setSalvando(false);
      if (contextoRascunho()) guardarEdicaoRascunho(ultimaEdicaoRef.current.dados, sitioDoRascunho);
      throw falha;
    }
  }, !operacaoBase && !ehAjuste && !atalhoAjuste && podeRascunho);

  const removerDocumentoSalvo = async (id: string) => {
    try { await removerDocumentoRascunho(id, sitioFinanceiroId); if (contextoRascunho()) atualizarDocumentosRascunho(rascunhoCacheIdRef.current, (atuais) => atuais.filter((documento) => documento.id !== id)); setDocumentosSalvos((atuais) => atuais.filter((documento) => documento.id !== id)); }
    catch (falha) { setErro(falha instanceof Error ? falha.message : String(falha)); }
  };
  const atualizarDocumentoSalvo = async (id: string, patch: { tipo?: string; numero?: string | null }) => {
    setDocumentosSalvos((atuais) => atuais.map((documento) => documento.id === id ? { ...documento, ...patch } : documento));
    try { const atualizado = await atualizarDocumentoRascunho(id, patch, sitioFinanceiroId); if (contextoRascunho()) atualizarDocumentosRascunho(rascunhoCacheIdRef.current, (atuais) => atuais.map((documento) => documento.id === id ? atualizado : documento)); setDocumentosSalvos((atuais) => atuais.map((documento) => documento.id === id ? atualizado : documento)); }
    catch (falha) { setErro(falha instanceof Error ? falha.message : String(falha)); }
  };

  // Enter na descrição tenta confirmar, como nos campos de uma linha; Shift+Enter quebra a linha.
  const confirmarComEnter = (evento: KeyboardEvent<HTMLTextAreaElement>) => {
    if (evento.key !== "Enter" || evento.shiftKey || evento.nativeEvent.isComposing) return;
    evento.preventDefault();
    formularioRef.current?.requestSubmit();
  };
  const campoDescricao = <label className="text-sm font-medium md:col-span-2 xl:col-span-3">{ehAjuste ? "Justificativa do ajuste *" : "Descrição *"}<Textarea id="campo-descricao" enterKeyHint="go" onKeyDown={confirmarComEnter} aria-label={ehAjuste ? "Justificativa do ajuste" : "Descrição"} aria-invalid={campoInvalido === "descricao" || undefined} aria-describedby={campoInvalido === "descricao" ? "erro-descricao" : undefined} required maxLength={ehAjuste ? 200 : 240} className={`${CAMPO} min-h-20${classeCampoErro("descricao")}`} placeholder={ehAjuste ? "Ex.: contagem física do inventário de setembro" : tipo === "SERVICO" ? "Ex.: manutenção preventiva do trator" : "Descreva o objetivo da operação"} value={descricao} onChange={(e) => { setDescricao(e.target.value); limparCampoInvalido("descricao"); }} />{campoInvalido === "descricao" && <CampoErro id="erro-descricao">{ehAjuste ? "Informe a justificativa do ajuste (pelo menos 5 caracteres)." : "Descreva a operação (pelo menos 2 caracteres)."}</CampoErro>}</label>;
  const secaoAjuste = <section>
    <h3 className="mb-3 flex items-center gap-3 text-sm font-semibold text-ink"><span className="fin-section-icon fin-form-icon"><Package aria-hidden /></span>{estoqueUnico ? "Contagem do estoque da fazenda" : "Contagem de estoque"}</h3>
    {carregandoModoEstoque && <p role="status" className="mb-3 text-sm text-ink-3">Consultando o controle de estoque…</p>}
    {!carregandoModoEstoque && !modoEstoqueConfirmado && <div className="mb-3"><ErrorBox erro={erroModoEstoque ?? "Não foi possível identificar o controle de estoque."} /><UiButton type="button" variant="outline" onClick={recarregarModoEstoque}>Atualizar controle de estoque</UiButton></div>}
    {ajusteConsolidado ? <p role="alert" className="rounded-lg border border-border bg-muted p-4 text-sm leading-5 text-[var(--warn)]">{estoqueUnico ? "Escolha no seletor de sítio o sítio responsável pelo ajuste." : "Escolha um sítio no seletor de sítio para ajustar o estoque — o ajuste é feito em um sítio por vez."}</p> : <>
    <div className="fin-ajuste-contagem grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <label className="text-sm font-medium">Produto *<SeletorProdutoLocal id="campo-ajusteProduto" rotulo="Produto" invalido={campoInvalido === "ajusteProduto"} descricaoId={campoInvalido === "ajusteProduto" ? "erro-ajusteProduto" : undefined} obrigatorio disabled={saldosCarregando && saldos === null} valor={ajusteProdutoId} opcoes={(saldos ?? []).map(s => ({ id: s.produtoId, nome: s.nome }))} onChange={valor => { setAjusteProdutoId(valor); setMedidaAjuste(null); setQuantidadeContada(""); setPartidasAjuste([]); limparCampoInvalido("ajusteProduto"); }} />{campoInvalido === "ajusteProduto" && <CampoErro id="erro-ajusteProduto">Selecione o produto que será contado.</CampoErro>}</label>
      <div className="text-sm font-medium">{estoqueUnico ? "Saldo da fazenda" : "Saldo atual"}<output aria-label="Saldo atual" className="mt-1.5 flex min-h-[42px] items-center rounded-lg border border-border bg-muted px-3 py-2.5 font-normal tabular-nums text-ink">{saldoProduto ? quantidadePrincipal(saldoProduto, saldoParaContagem!) : "—"}</output></div>
      {saldoProduto && ajustePermiteEmbalagem && <label className="text-sm font-medium">Registrar contagem em<SelectCampo aria-label="Registrar contagem em" className={SELECT} value={ajusteEmEmbalagens ? "EMBALAGEM" : "BASE"} pesquisavel={false} onValueChange={(valor) => { setMedidaAjuste(valor === "EMBALAGEM" ? "EMBALAGEM" : "BASE"); setQuantidadeContada(""); setPartidasAjuste([]); limparCampoInvalido("quantidadeContada"); }}><option value="EMBALAGEM">{nomeEmbalagem(saldoProduto, 2)}</option><option value="BASE">{unidadeAjuste}</option></SelectCampo></label>}
      <label className="text-sm font-medium">Quantidade<span className="max-sm:hidden"> contada</span> *<div className={`mt-1.5 flex min-h-[42px] items-center rounded-lg border bg-card transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 ${campoInvalido === "quantidadeContada" ? "border-destructive" : "border-input"}`}><Input id="campo-quantidadeContada" inputMode="decimal" enterKeyHint="go" aria-label="Quantidade contada" aria-invalid={campoInvalido === "quantidadeContada" || undefined} aria-describedby={campoInvalido === "quantidadeContada" ? "erro-quantidadeContada" : ajusteEmEmbalagens && contadaValida ? "conversao-quantidadeContada" : undefined} required min="0" max={MAX_QTD_AJUSTE} step={ajusteEmEmbalagens || contadaInteiraObrigatoria ? "1" : "0.001"} type="number" className="h-auto min-w-0 flex-1 border-0 bg-transparent px-3 py-2.5 font-normal tabular-nums shadow-none outline-none focus-visible:ring-0 focus-visible:ring-offset-0" value={quantidadeContada} onChange={(e) => { setQuantidadeContada(e.target.value); limparCampoInvalido("quantidadeContada"); }} /><span aria-hidden className="pr-3 text-sm text-ink-3">{unidadeContada || "un"}</span></div>{ajusteEmEmbalagens && contadaValida && <output id="conversao-quantidadeContada" className="mt-1 block text-xs font-normal text-ink-3">{quantidadeBaseProduto(saldoProduto, contadaNumero)}</output>}{campoInvalido === "quantidadeContada" && <CampoErro id="erro-quantidadeContada">{quantidadeContada.trim() === "" ? "Informe a quantidade contada." : ajusteEmEmbalagens || contadaInteiraObrigatoria ? "Informe uma quantidade inteira que caiba no limite do ajuste." : "Informe um número entre 0 e 999.999.999,999, com até 3 casas decimais."}</CampoErro>}</label>
    </div>
    {saldoProduto && diferencaMilesimos !== null && <div role="status" aria-label="Diferença do ajuste" className={`mt-4 rounded-lg border px-4 py-3 text-sm ${ajusteSemDiferenca ? "border-border bg-muted text-[var(--warn)]" : "border-border bg-muted"}`}>{ajusteSemDiferenca ? <strong>Nenhum ajuste necessário: a quantidade contada é igual ao saldo atual.</strong> : <>Diferença: <strong>{diferencaApresentada}</strong> <span className="text-ink-3">({diferencaMilesimos > 0 ? "entrada" : "saída"} de ajuste)</span>{textoValorAjuste && <> · Valor: <strong className={valorAjuste?.valorTotal != null ? (valorAjuste.valorTotal < 0 ? "text-[var(--fin-saida)]" : "text-[var(--fin-entrada)]") : "text-ink-3"}>{textoValorAjuste}</strong></>}</>}</div>}
    {ajusteSemLastro && <div role="alert" className="mt-3 rounded-lg border border-border bg-muted p-3 text-sm"><p>Esta contagem precisa de uma entrada documentada ou de regularização do custo antes do ajuste. Registre a compra somente se ela ocorreu. Se o produto nunca teve entrada, registre o inventário inicial. Confira a quantidade e os demais dados da entrada.</p>{podeAjustarEstoque() && sitioDaOperacaoId != null && <div className="mt-2 flex flex-wrap gap-4">{([ ["COMPRA_ESTOQUE", "Registrar compra em outra aba"], ["INVENTARIO_INICIAL", "Registrar inventário inicial em outra aba"] ] as const).filter(([tipoEntrada]) => tipoEntrada !== "INVENTARIO_INICIAL" || saldoProduto?.temMovimentacao !== true).map(([tipoEntrada, rotulo]) => <a key={tipoEntrada} className="font-medium text-primary underline" href={`/financeiro/operacoes/nova?${new URLSearchParams({ tipo: tipoEntrada, produto: ajusteProdutoId, sitio: String(sitioDaOperacaoId), quantidadeBase: String(diferencaMilesimos! / 1000), returnTo: `/estoque/produtos/${ajusteProdutoId}` })}`} target="_blank" rel="noopener noreferrer">{rotulo}</a>)}</div>}<p className="mt-2">Ao voltar, atualize o saldo e confira a diferença; sua contagem será mantida.</p></div>}
    {config.produtos.find((p) => p.id === ajusteProdutoId)?.rastrearPartidas && diferencaMilesimos != null && diferencaMilesimos !== 0 && <><p className="mt-3 text-sm">Diferença: {Math.abs(diferencaMilesimos) / 1000} {unidadeAjuste}</p><SelecaoPartidas produtoId={ajusteProdutoId} dataFato={data} quantidade={String(Math.abs(diferencaMilesimos) / 1000)} unidade={unidadeAjuste} saida={diferencaMilesimos < 0} valor={partidasAjuste} campo="partidas" erroValidacao={erroPartidas?.campo.startsWith("partidas") ? erroPartidas : undefined} onChange={(partidas) => { setPartidasAjuste(partidas); setErroPartidas(null); setCampoInvalido(null); setErroConfirmacao(null); }} /></>}
    {saldosErro && <><CampoErro className="mt-3">{saldosErro}</CampoErro><UiButton type="button" variant="outline" size="sm" className="mt-2" disabled={saldosCarregando} onClick={() => { setErroConfirmacao(null); void carregarSaldos(); }}>Tentar de novo</UiButton></>}
    <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{campoDescricao}</div>
    </>}
  </section>;
  const resumoGastos = <>
    {(condicao === "A_VISTA" || condicao === "PARCIAL") && <dl className="space-y-1 text-xs">
      <div className="flex justify-between gap-3"><dt>{entradaFinanceira ? "Recebido agora" : "Pago agora"}</dt><dd className="font-semibold tabular-nums">{brl(pagamentoAgora)}</dd></div>
      {condicao === "PARCIAL" && <div className="flex justify-between gap-3"><dt>{entradaFinanceira ? "A receber" : "A pagar"}</dt><dd className="font-semibold tabular-nums">{brl(saldoFuturoFinanceiro)}</dd></div>}
    </dl>}
    {condicao === "PARCIAL" && <ReviewLine tone="amber">Parcela 1/{parcelas.length + 1} {entradaFinanceira ? "recebida" : "paga"} na operação e {parcelas.length} {parcelas.length === 1 ? "parcela futura" : "parcelas futuras"}.</ReviewLine>}
    {condicao === "A_PRAZO" && <ReviewLine tone="amber">{parcelas.length} {parcelas.length === 1 ? "parcela" : "parcelas"} {entradaFinanceira ? "a receber" : "a pagar"} no total de {brl(totalParcelas)}.</ReviewLine>}
    {condicao === "SEM_EFEITO_FINANCEIRO" && <ReviewLine tone="neutral">Sem pagamento, recebimento ou compromisso vinculado.</ReviewLine>}
  </>;
  const temAvisoBanco = bancoRemovido || !catalogoCarregado;
  const campoBanco = <div id="secao-bancoReferencia" tabIndex={-1} className="min-w-0">
    <CampoBancoReferencia id="campo-bancoReferencia" bancos={bancos} valor={bancoDoCatalogo ?? bancoReferencia}
      rotuloValorIndisponivel={bancoRemovido ? `${bancoReferencia} (indisponível)` : bancoPendente ? bancoReferencia : undefined}
      idAviso={temAvisoBanco ? "aviso-bancoReferencia" : undefined}
      invalido={bancoRemovido || campoInvalido === "bancoReferencia"}
      disabled={salvando || !catalogoCarregado}
      onChange={valor => {
        setBancoReferencia(valor);
        if (campoInvalido === "bancoReferencia") { setErro(null); setErroConfirmacao(null); }
        limparCampoInvalido("bancoReferencia");
      }} />
    {bancoRemovido && <CampoErro id="aviso-bancoReferencia">O banco {bancoReferencia} foi removido do cadastro deste sítio. Escolha outro banco ou selecione Nenhum informado.</CampoErro>}
    {!catalogoCarregado && (erroBancos ? <div className="mt-2 space-y-2">
      <CampoErro id="aviso-bancoReferencia">Não foi possível carregar os bancos de referência.{bancoPendente ? " A referência atual foi preservada." : ""}</CampoErro>
      <UiButton type="button" variant="outline" size="sm" onClick={recarregarBancos}>Recarregar bancos de referência</UiButton>
    </div> : <p id="aviso-bancoReferencia" role="status" className="mt-1.5 text-xs text-ink-3">Carregando bancos de referência…</p>)}
  </div>;
  const sugestaoPagamento = permiteFinanceiro && parceiroSelecionado && (parceiroSelecionado.formaPagamentoPreferida || parceiroSelecionado.condicaoPagamentoPreferida)
    ? <Button type="button" secondary disabled={salvando || (parceiroSelecionado.condicaoPagamentoPreferida === "A_PRAZO" && !!parceiroSelecionado.prazosPagamento?.length && !sugestaoParcelas.length)} onClick={() => setConfirmarSugestao(true)}>Usar sugestão de pagamento</Button>
    : null;
  if (envioPendente) return <PaginaFinanceira colorida>
    <PageHeader titulo={`${codigoOperacao(envioPendente.operacao.numero)} confirmada`} descricao="Alguns documentos ficaram pendentes. Você pode reenviá-los agora ou anexar a nota fiscal pela ficha da operação." />
    <section className="space-y-3 rounded-lg border border-border bg-card p-4" aria-label="Documentos pendentes">
      <ul aria-live="polite" className="space-y-2 text-sm">
        {envioPendente.anexos.map(anexo => <li className="break-words" key={anexo.id}><strong>{anexo.arquivo.name}</strong><p className="text-destructive">{anexo.erro}</p></li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => { void reenviarAnexos(); }} disabled={salvando} carregando={salvando}>{salvando ? "Reenviando…" : "Reenviar documentos pendentes"}</Button>
        <Button type="button" secondary disabled={salvando} onClick={() => onSalvo(envioPendente.operacao)}>Abrir ficha da operação</Button>
      </div>
    </section>
  </PaginaFinanceira>;

  const rotuloRetornoEstoque = retornoEstoque?.startsWith("/estoque/produtos/") ? "Voltar ao produto" : "Voltar ao Estoque";
  // Aberto a partir do Estoque: o caminho mostra a tela de origem, não Financeiro › Operações.
  const produtoDoRetorno = retornoEstoque?.match(/^\/estoque\/produtos\/([^/?#]+)/)?.[1];
  const caminhoOrigem = retornoEstoque ? [
    { rotulo: "Estoque", href: produtoDoRetorno ? "/estoque" : retornoEstoque },
    ...(produtoDoRetorno ? [{ rotulo: config.produtos.find(p => p.id === decodeURIComponent(produtoDoRetorno))?.nome ?? saldos?.find(s => String(s.produtoId) === decodeURIComponent(produtoDoRetorno))?.nome ?? "Produto", href: retornoEstoque }] : []),
  ] : undefined;
  const tituloPagina = operacaoBase ? "Criar operação de correção" : atalhoInventario ? "Inventário inicial" : atalhoAjuste ? "Ajustar quantidade" : "Nova operação";
  const solicitarSaida = (destino: string) => {
    if (salvando) return;
    if (!salvaRascunho && alteradoPeloUsuario) {
      setAcaoSaida(() => () => navegarPara(destino));
      return;
    }
    navegarPara(destino);
  };

  if (sitioDoAtalhoDivergente) return <div className="shell-wide pagina-financeira financeiro-colorido"><div className="rounded-2xl border border-border bg-card p-4"><CaminhoOperacoes pagina="Nova operação" /><ErrorBox erro="O sítio deste atalho é diferente do sítio selecionado. Escolha o sítio de origem no seletor antes de continuar." /></div></div>;

  if (escolherSitioOperacao) return <div className="shell-wide pagina-financeira financeiro-colorido">
    <div className="space-y-6 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <CaminhoOperacoes pagina={tituloPagina} aoSair={solicitarSaida} origem={caminhoOrigem} />
      <PageHeader titulo={tituloPagina} acao={retornoEstoque && <Button secondary onClick={() => solicitarSaida(retornoEstoque)}>{rotuloRetornoEstoque}</Button>} />
      <div className="max-w-3xl"><EscolhaSitio pergunta="Em qual sítio registrar esta operação?" sitios={sitiosDaFazenda} onEscolher={(id) => pedirTrocaSitio(id)} /></div>
    </div>
  </div>;

  return <div ref={paginaRef} className="shell-wide pagina-operacao financeiro-colorido" style={{ height: alturaFormulario == null ? "100dvh" : `${alturaFormulario}px` }}>
    {/* noValidate: a validação é 100% nossa (encontrarPrimeiroCampoInvalido) —
     * sem isso, a validação nativa do navegador bloqueia o evento de submit
     * antes do nosso onSubmit rodar sempre que um campo `required` estiver
     * vazio (ou, pior, quando um <SelectCampo required> perde a opção selecionada
     * — o valor no DOM cai para "" e o navegador trata como vazio), o que
     * impediria exatamente o comportamento de rolar+focar que construímos. */}
    <form ref={formularioRef} onSubmit={submit} onPointerDownCapture={registrarInteracao} onClickCapture={registrarInteracao} onKeyDownCapture={registrarInteracao} onChangeCapture={registrarInteracao} noValidate className="form-operacao fin-criacao-layout grid h-full min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)_auto] gap-4 overflow-hidden overscroll-contain">
      <div data-testid="campos-operacao" className="fin-criacao-form relative min-h-0 min-w-0 space-y-6 overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-4 sm:p-6">
        <CaminhoOperacoes pagina={tituloPagina} aoSair={solicitarSaida} origem={caminhoOrigem} />
        <PageHeader titulo={tituloPagina} acao={retornoEstoque && <Button secondary className="fin-voltar-estoque" onClick={() => solicitarSaida(retornoEstoque)}><ArrowLeft aria-hidden className="sm:hidden" /><span className="max-sm:sr-only">{rotuloRetornoEstoque}</span></Button>}>{!operacaoBase && !ehAjuste && !atalhoAjuste && temConteudoRascunho && (!atalhoInventario || alteradoPeloUsuario) && <div className="flex flex-wrap items-center gap-3"><span aria-live="polite" className={`text-xs font-medium ${estadoSalvamento === "ERRO" ? "text-destructive" : "text-ink-3"}`}>{estadoSalvamento === "SALVANDO" ? "Salvando…" : estadoSalvamento === "SALVO" ? "Rascunho salvo" : estadoSalvamento === "ERRO" ? "Falha ao salvar" : "Alterações não salvas"}</span>{podeRascunho && <Button type="button" secondary disabled={salvando} onClick={() => setConfirmarLimpeza(true)}>Limpar rascunho</Button>}</div>}</PageHeader>
        <ErrorBox erro={erro} />
        {!ehAjuste && revisaoModo !== revisaoModoInicial && <p role="status" className="text-sm text-ink-3">O modo financeiro do sítio mudou. Revise o pagamento ou recebimento antes de confirmar. Os dados preenchidos foram preservados.</p>}
        {!ehAjuste && semDestinoAtivo && <ErrorBox erro="Selecione um sítio ativo para registrar a operação." />}
        {operacaoBase && <div className="rounded-lg border border-border bg-muted p-4 text-sm leading-5 text-[var(--warn)]"><strong>Nova operação baseada na {codigoOperacao(operacaoBase.numero)}</strong></div>}
        <section data-ajuste-direto={atalhoAjuste ? "" : undefined}>
          <h3 className="mb-3 flex items-center gap-3 text-sm font-semibold text-ink"><span className="fin-section-icon fin-form-icon"><Info aria-hidden /></span>Identificação</h3>
          {sitioVisivel && <RegistrandoEm nome={sitioVisivel} testId="sitio-operacao" className="mb-3" />}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <label className="text-sm font-medium">Tipo de operação<SelectCampo aria-label="Tipo de operação" disabled={atalhoAjuste || atalhoInventario || modoCorrecao} className={SELECT} value={tipo} onValueChange={alterarTipo}>{Object.entries(TIPO_OPERACAO).filter(([chave]) => (podeAlterarAnimal || chave !== "COMPRA_ANIMAIS") && !["TRANSFERENCIA_FINANCEIRA", "TRANSFERENCIA_ESTOQUE", "APORTE", "RETIRADA", "FOLHA_SALARIAL", "PAGAMENTO_FOLHA_SALARIAL"].includes(chave)).map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}</SelectCampo></label>
            {!ehAjuste && <label className="text-sm font-medium">Data<DatePicker id="campo-data" aria-label="Data" required className="mt-1.5" value={data} onChange={(valor) => { setData(valor); limparCampoInvalido("data"); }} />{campoInvalido === "data" && <CampoErro>Informe uma data válida até hoje para a movimentação de estoque.</CampoErro>}</label>}
            {exigeParceiro && <label className="text-sm font-medium">{parceiroLabel(tipo)} *<SelectCampo id="campo-parceiroId" aria-label={parceiroLabel(tipo)} aria-invalid={campoInvalido === "parceiroId" || undefined} aria-describedby={campoInvalido === "parceiroId" ? "erro-parceiroId" : undefined} required className={SELECT + classeCampoErro("parceiroId")} value={parceiroId} onValueChange={(valor) => { setParceiroId(valor); limparCampoInvalido("parceiroId"); }}><option value="">Selecione</option>{parceiros.map((parceiro) => <option key={parceiro.id} value={parceiro.id}>{parceiro.nome}</option>)}</SelectCampo>{campoInvalido === "parceiroId" && <CampoErro id="erro-parceiroId">Selecione um parceiro válido.</CampoErro>}</label>}
            {!ehAjuste && campoDescricao}
          </div>
        </section>
        {ehAjuste ? secaoAjuste : comItens ? <>{ehCompraAnimais && <SecaoAnimais
          categoriaAnimais={categoriaAnimaisEfetiva} onCategoriaAnimais={setCategoriaAnimais}
          animais={animais} valores={valoresAnimais} unidade={unidadePrecoAnimal} valorLote={valorLote} sitio={sitioCompra} motivoSemSitio={motivoSemSitio} dataOperacao={data}
          config={config} porItem={porItem} centroCustoOperacao={centroCustoId} campoInvalido={campoInvalido} limparCampoInvalido={limparCampoInvalido} erros={errosAnimais} correcao={modoCorrecao} contextoCache={contextoCache} rascunhoCacheId={rascunhoCacheId}
          onUnidade={(unidade) => { if (unidade === unidadePrecoAnimal) return; if (unidade === "LOTE" && !valorLote && modoCorrecao) setValorLote(String(valoresAnimais.reduce((soma, valor) => soma + (valor?.centavos ?? 0), 0) / 100)); setUnidadePrecoAnimal(unidade); setAnimais((atuais) => atuais.map((animal) => { const original = modoCorrecao && unidade === animaisOriginais?.unidade ? animaisOriginais.animais.find((item) => item.animalId === animal.animalId) : undefined; return original ? { ...animal, preco: original.preco, pesoPago: original.pesoPago } : { ...animal, preco: "" }; })); setErrosAnimais({}); limparCampoInvalido("valorLote"); }}
          onValorLote={setValorLote}
          onAdicionar={(novo) => { setAnimais((atuais) => [...atuais, { ...novo, id: Math.max(0, ...atuais.map((animal) => animal.id)) + 1 }]); setErrosAnimais({}); limparCampoInvalido("animais"); }}
          onSalvar={(id, dados) => { setAnimais((atuais) => atuais.map((animal) => animal.id === id ? { ...animal, ...dados } : animal)); setErrosAnimais({}); limparCampoInvalido(`animal-${id}`); }}
          onAtualizar={(id, patch) => { setAnimais((atuais) => atuais.map((animal) => animal.id === id ? { ...animal, ...patch } : animal)); setErrosAnimais(({ [animais.findIndex((animal) => animal.id === id)]: _descartado, ...resto }) => resto); }}
          onRemover={(id) => { if (contextoCache) removerCacheAnimal(chaveCacheAnimal(contextoCache, rascunhoCacheId, `edicao:${id}`)); setAnimais((atuais) => atuais.filter((animal) => animal.id !== id)); setErrosAnimais({}); limparCampoInvalido(`animal-${id}`); }}
        />}<ItensOperacao escolhasItens={escolhasItens} propriedadeId={sitioAtivoId ?? undefined} contextoTipo={({ COMPRA_ESTOQUE: "Compra para estoque", INVENTARIO_INICIAL: "Inventário inicial", BONIFICACAO: "Bonificação", VENDA: "Venda" } as Record<string, string>)[tipo] ?? "Operação"} compraAnimais={ehCompraAnimais} deslocamento={ehCompraAnimais ? animais.length : 0} dataFato={data} itens={itens} setItens={alterarListaItens} config={config} ultimosPrecos={ultimosPrecos} custosMedios={custosMedios} movimentaEstoque={movimentaEstoque} saidaEstoque={tipo === "VENDA" || tipo === "DEVOLUCAO"} atualizarItem={atualizarItem} permiteEmbalagem={TIPOS_COM_EMBALAGEM.has(tipo)} escolherProdutoItem={escolherProdutoItem} usarProdutoExistente={usarProdutoExistente} conflitosCatalogo={conflitosCatalogo} aceitaCatalogo={TIPOS_COM_CATALOGO.has(tipo)} itemInvalidoId={itemInvalidoId} porItem={porItem} centroCustoOperacao={centroCustoId} campoInvalido={campoInvalido} limparCampoInvalido={limparCampoInvalido} erroPartidas={erroPartidas} /></> :<section><h3 className="mb-3 flex items-center gap-3 text-sm font-semibold text-ink"><span className="fin-section-icon fin-form-icon"><ArrowUpDown aria-hidden /></span>Valor do serviço</h3><label className="block w-full sm:max-w-xs text-sm font-medium">Valor total *<Input id="campo-valorOperacao" aria-label="Valor total da operação" aria-invalid={campoInvalido === "valorOperacao" || undefined} aria-describedby={campoInvalido === "valorOperacao" ? "erro-valorOperacao" : undefined} required min="0.01" step="0.01" type="number" className={CAMPO + classeCampoErro("valorOperacao")} value={valorOperacao} onChange={(e) => { setValorOperacao(e.target.value); limparCampoInvalido("valorOperacao"); }} onBlur={(e) => setValorOperacao(normalizarMoeda(e.target.value))} />{campoInvalido === "valorOperacao" && <CampoErro id="erro-valorOperacao">Informe um valor total maior que zero.</CampoErro>}</label></section>}
        {exigeEvidenciaValor && <section className="grid gap-3 rounded-lg border border-border p-4"><h3 className="font-semibold">Evidência do valor disponibilizado</h3><label className="text-sm">Referência do inventário ou origem *<Input id="campo-documentacaoValor.referencia" aria-label="Referência do inventário ou origem" aria-invalid={campoInvalido === "documentacaoValor.referencia" || undefined} aria-describedby={campoInvalido === "documentacaoValor.referencia" ? "erro-documentacaoValor.referencia" : undefined} required minLength={2} maxLength={200} className={classeCampoErro("documentacaoValor.referencia")} value={referenciaValor} onChange={e => { setReferenciaValor(e.target.value); limparCampoInvalido("documentacaoValor.referencia"); }} />{campoInvalido === "documentacaoValor.referencia" && <CampoErro id="erro-documentacaoValor.referencia">Informe a referência do inventário ou origem (pelo menos 2 caracteres).</CampoErro>}</label><label className="text-sm">Evidência do valor do inventário *<Textarea id="campo-documentacaoValor.evidencia" aria-label="Evidência do valor do inventário" aria-invalid={campoInvalido === "documentacaoValor.evidencia" || undefined} aria-describedby={campoInvalido === "documentacaoValor.evidencia" ? "erro-documentacaoValor.evidencia" : undefined} required minLength={5} maxLength={2000} className={classeCampoErro("documentacaoValor.evidencia")} value={evidenciaValor} onChange={e => { setEvidenciaValor(e.target.value); limparCampoInvalido("documentacaoValor.evidencia"); }} />{campoInvalido === "documentacaoValor.evidencia" && <CampoErro id="erro-documentacaoValor.evidencia">Informe a evidência do valor do inventário (pelo menos 5 caracteres).</CampoErro>}</label></section>}
        {compraComComposicao && <section aria-label="Desconto e frete da nota" className="fin-criacao-extras grid items-start gap-4">
          <div className="grid min-w-0 gap-3 rounded-lg border border-border p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <ConfirmacaoCiencia id="operacao-desconto-nota" className="min-h-9 min-w-0 grow basis-36 content-center" checked={temDesconto} onChange={(ligado) => { setTemDesconto(ligado); if (!ligado) setDescontoComercial(""); }}><span className="font-semibold">Desconto na nota <AjudaCampo rotulo="Sobre o desconto na nota" texto={<>{ehCompraAnimais ? "Abatimento que o fornecedor deu sobre os animais e demais itens. Ele reduz o custo de cada item." : "Abatimento que o fornecedor deu sobre os produtos. Ele reduz o custo dos itens no estoque."} Desconto por pagar à vista não entra aqui: ele é registrado no pagamento.</>} /></span></ConfirmacaoCiencia>
              {temDesconto && <label className="flex min-w-0 grow basis-36 items-center gap-2 text-sm font-medium sm:flex-none">R$<Input aria-label="Desconto comercial global" className="min-w-0 w-full sm:w-28" type="number" min="0" step="0.01" value={descontoComercial} onChange={e => setDescontoComercial(e.target.value)} /></label>}
            </div>
            {temDesconto && Number(descontoComercial)>0 && <fieldset><legend className="flex items-center gap-1 text-sm">Quais itens recebem o desconto<AjudaCampo rotulo="Sobre a divisão do desconto" texto="O desconto é dividido entre os itens marcados, proporcionalmente ao valor de cada um." /></legend>{linhasCompra.map(linha => <label key={linha.chave} className="mr-3 inline-flex gap-2 text-sm"><input type="checkbox" checked={linha.elegivelDesconto !== false} onChange={e => linha.animalId !== undefined ? setAnimais(atuais => atuais.map(animal => animal.id === linha.animalId ? { ...animal, elegivelDesconto: e.target.checked } : animal)) : atualizarItem(linha.itemId!,{elegivelDesconto:e.target.checked})} />{linha.rotulo || "Item sem descrição"}</label>)}</fieldset>}
            {!composicaoCompra.valido && <p role="alert" className="text-sm text-destructive">O desconto supera o valor dos itens elegíveis. Nenhum item pode ficar negativo.</p>}
            {temDesconto && Number(descontoComercial)>0 && <ul className="text-xs">{linhasCompra.map((linha,i) => <li key={linha.chave}>{linha.rotulo || "Item"}: desconto {brl(composicaoCompra.descontos[i])}; material líquido {brl(composicaoCompra.liquidos[i])}</li>)}</ul>}
          </div>
          <div className="grid min-w-0 gap-3 rounded-lg border border-border p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <ConfirmacaoCiencia id="operacao-frete-nota" className="min-h-9 min-w-0 grow basis-36 content-center" checked={temFrete} onChange={(ligado) => { setTemFrete(ligado); if (!ligado) setLogisticaValor(""); }}><span className="font-semibold">Frete na mesma nota <AjudaCampo rotulo="Sobre o frete na mesma nota" texto="Frete ou entrega cobrados por este fornecedor. Vira uma despesa separada e não entra no custo dos produtos. Se outra transportadora cobrou o frete, registre em outra operação." /></span></ConfirmacaoCiencia>
              {temFrete && <label className="flex min-w-0 grow basis-36 items-center gap-2 text-sm font-medium sm:flex-none">R$<Input aria-label="Logística do mesmo fornecedor" className="min-w-0 w-full sm:w-28" type="number" min="0" step="0.01" value={logisticaValor} onChange={e => setLogisticaValor(e.target.value)} /></label>}
            </div>
            {temFrete && Number(logisticaValor)>0 && <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3"><label className="text-sm">Categoria do frete *<SelectCampo id="campo-logistica.categoriaId" aria-label="Categoria da logística" aria-invalid={campoInvalido === "logistica.categoriaId" || undefined} aria-describedby={campoInvalido === "logistica.categoriaId" ? "erro-logistica.categoriaId" : undefined} className={SELECT + classeCampoErro("logistica.categoriaId")} value={logisticaCategoriaId} onValueChange={(valor) => { setLogisticaCategoriaId(valor); limparCampoInvalido("logistica.categoriaId"); }}><option value="">Selecione</option>{categorias.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</SelectCampo>{campoInvalido === "logistica.categoriaId" && <CampoErro id="erro-logistica.categoriaId">Selecione a categoria do frete.</CampoErro>}</label><label className="text-sm">Centro de custo do frete<SelectCampo aria-label="Centro de custo da logística" value={logisticaCentroId} onValueChange={setLogisticaCentroId}><option value="">Usar centro da operação</option>{config.centrosCusto.filter(c => c.ativo).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</SelectCampo></label></div>}
          </div>
        </section>}
        <section><h3 className="mb-3 flex items-center gap-3 text-sm font-semibold text-ink"><span className="fin-section-icon fin-form-icon"><ChartPie aria-hidden /></span>{comItens && !ehAjuste ? "Centro de custo" : "Categoria e centro"}</h3>
          <div className={"grid items-end gap-4 " + (comItens ? "md:grid-cols-[auto_minmax(0,1fr)]" : "md:grid-cols-2")}>
          {comItens && <RadioGroup value={porItem ? "POR_ITEM" : "UNICO"} onValueChange={valor => alterarModoCentro(valor === "POR_ITEM")} aria-label="Modo do centro de custo" className="fin-modo-centro flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium md:pb-2.5">
            <span className="text-ink-3">Centro de custo:</span>
            <div className="flex items-center gap-1.5"><RadioGroupItem id="centro-operacao-unico" value="UNICO" /><label htmlFor="centro-operacao-unico" className="cursor-pointer">Único para a operação</label></div>
            <div className="flex items-center gap-1.5"><RadioGroupItem id="centro-operacao-por-item" value="POR_ITEM" /><label htmlFor="centro-operacao-por-item" className="cursor-pointer">Por item</label></div>
          </RadioGroup>}
          {!comItens && !ehAjuste && <label className="text-sm font-medium">Categoria<SelectCampo aria-label="Categoria" aria-invalid={campoInvalido === "categoriaId" || undefined} aria-describedby={campoInvalido === "categoriaId" ? "erro-categoriaId" : undefined} className={SELECT + classeCampoErro("categoriaId")} value={categoriaId} onValueChange={(valor) => { setCategoriaId(valor); limparCampoInvalido("categoriaId"); }}><option value="">Sem categoria</option>{categorias.map((categoria) => <option key={categoria.id} value={categoria.id}>{categoria.nome}</option>)}</SelectCampo>{campoInvalido === "categoriaId" && <CampoErro id="erro-categoriaId">Selecione uma categoria ativa.</CampoErro>}</label>}<label className="text-sm font-medium">{comItens && porItem ? "Centro padrão (itens sem centro)" : "Centro de custo"}<SelectCampo id="campo-centroCustoId" aria-label="Centro de custo" aria-invalid={campoInvalido === "centroCustoId" || undefined} aria-describedby={campoInvalido === "centroCustoId" ? "erro-centroCustoId" : undefined} className={SELECT + classeCampoErro("centroCustoId")} value={centroCustoId} onValueChange={(valor) => { setCentroEscolhidoManualmente(true); setCentroCustoId(valor); limparCampoInvalido("centroCustoId"); }}><option value="">Sem centro de custo</option>{config.centrosCusto.filter((centro) => centro.ativo).map((centro) => <option key={centro.id} value={centro.id}>{centro.nome}</option>)}</SelectCampo>{campoInvalido === "centroCustoId" && <CampoErro id="erro-centroCustoId">Selecione um centro de custo ativo.</CampoErro>}</label></div>
        </section>
        {comItens && !porItem && produtosDivergentes && <p className="flex flex-wrap items-center gap-3 text-sm text-[var(--warn)]">Os produtos pertencem a centros de custo diferentes.<Button type="button" secondary onClick={() => alterarModoCentro(true)}>Separar por item</Button></p>}
        {parceiroInvalido && <p role="alert" className="text-sm text-destructive">O parceiro deste rascunho está inativo ou não tem um papel compatível. Selecione outro parceiro antes de confirmar.</p>}
        {!ehAjuste && <EfeitoFinanceiro consultaContas={consultaContas} sitio={configuracaoLiquidacao.sitio} modo={modoFinanceiro} banco={campoBanco} erroConfiguracao={modoGastos ? null : configuracaoLiquidacao.erro} recarregarConfiguracao={recarregarBancos} acaoCabecalho={sugestaoPagamento} saldoConta={mostraSaldo ? Number(saldoConta) : null} saldoProjetado={saldoProjetado} permite={permiteFinanceiro} condicao={condicao} alterarCondicao={alterarCondicao} contaId={contaId} setContaId={setContaId} formaPagamento={formaPagamento} setFormaPagamento={setFormaPagamento} config={config} valorAgora={valorAgora} setValorAgora={setValorAgora} total={totalFinanceiro} parcelas={parcelas} setParcelas={setParcelas} somaParcelasConfere={somaParcelasConfere} saldoFuturo={saldoFuturoFinanceiro} entradaSimulacao={entradaSimulacao} assinaturaSimulacao={assinaturaSimulacao} onSimulacao={(resultado) => setSimulacao({ assinatura: assinaturaSimulacao, resultado })} geradorParcelas={geradorParcelas} setGeradorParcelas={setGeradorParcelas} campoInvalido={campoInvalido} limparCampoInvalido={limparCampoInvalido} />}
        {podeVerValores && !ehAjuste && !atalhoAjuste && !semDestinoAtivo && <Documentos bloqueado={salvando} anexos={anexos} setAnexos={setAnexos} anexosEnviando={anexosEnviando} recusasAnexos={recusasAnexos} documentosSalvos={documentosSalvos}atualizarDocumentoSalvo={atualizarDocumentoSalvo} removerDocumentoSalvo={removerDocumentoSalvo} selecionarAnexos={selecionarAnexos} />}
        {!podeVerValores && <p role="status" className="rounded-lg bg-muted p-3 text-sm">Este formulário não é salvo ao sair.</p>}
      </div>
      <aside data-testid="resumo-operacao" className="fin-criacao-resumo flex min-h-0 min-w-0 flex-col rounded-2xl border border-border bg-card text-ink">
        <Collapsible open={resumoAberto} onOpenChange={setResumoAberto} className="fin-criacao-previa flex max-h-[40dvh] min-h-0 flex-col overflow-hidden">
          <CollapsibleTrigger asChild>
            <UiButton type="button" variant="ghost" className="fin-criacao-previa-gatilho w-full shrink-0 justify-between">
              <span>{podeConfirmar ? `Revisar efeitos${ehAjuste ? "" : ` · ${brl(total)}`}`
                : ehAjuste && ajusteSemDiferenca ? "Nenhum ajuste necessário"
                : pendencias.length ? `${pendencias.length} ${pendencias.length === 1 ? "pendência" : "pendências"}` : "Conferir campos"}</span>
              <ChevronDown aria-hidden size={18} className={resumoAberto ? "rotate-180" : ""} />
            </UiButton>
          </CollapsibleTrigger>
          <CollapsibleContent forceMount className="fin-criacao-previa-conteudo flex min-h-0 flex-1 flex-col data-[state=closed]:hidden"><div data-testid="conteudo-resumo-operacao" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"><div className="flex items-center gap-2 text-xs font-semibold text-primary"><span className="fin-section-icon fin-form-icon"><ListChecks aria-hidden /></span>Prévia dos efeitos</div>{!podeConfirmar && <div id="motivo-pendencia" role="status" className="mt-3 rounded-lg border border-border bg-secondary p-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><CircleAlert size={16} className="shrink-0 text-[var(--warn)]" aria-hidden />{ehAjuste && ajusteSemDiferenca ? "Nenhum ajuste necessário" : "Campos pendentes"}</p>
          {ehAjuste && ajusteSemDiferenca ? <p className="mt-1 text-xs text-ink-3">A quantidade contada é igual ao saldo atual.</p> :
            <ul aria-label="Campos pendentes" className="mt-2 list-disc space-y-1 pl-5 text-xs text-ink-3">{pendencias.map(item => <li key={item}>{item}</li>)}</ul>}
        </div>}{(podeConfirmar || temPreviaParcial) && <div data-previa={podeConfirmar ? "pronta" : "estimativa"}>{!podeConfirmar && <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-ink-3">Estimativa · pode mudar até completar os campos pendentes</p>}<><div className="mt-3 text-3xl font-semibold tabular-nums text-primary">{ehAjuste ? diferencaApresentada : !podeConfirmar && !(total > 0) ? <span className="text-ink-3">—</span> : brl(total)}</div>{ehAjuste && <div className="mt-1 text-xs text-ink-3">Diferença de estoque</div>}{comItens && <div className="mt-3 border-y border-border py-3"><div className="mb-3 flex items-center gap-2 text-xs font-semibold text-primary"><span className="fin-section-icon fin-form-icon"><Package aria-hidden /></span>Itens da operação</div><div className="space-y-2">{ehCompraAnimais && animais.map((animal, indice) => { const valor = valoresAnimais[indice]; return <div key={`animal-${animal.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-xs leading-4"><div className="min-w-0"><div className="truncate font-medium text-ink">Animal {animal.resumo.brinco}</div><div className="text-ink-3">{valor ? `${Number(valor.quantidade).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${valor.unidade}` : "Preço pendente"}</div></div><strong className="self-center whitespace-nowrap text-ink">{brl((valor?.centavos ?? 0) / 100)}</strong></div>; })}{itens.map((item) => { const produto = config.produtos.find((produtoAtual) => produtoAtual.id === item.produtoId); return <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-xs leading-4"><div className="min-w-0"><div className="truncate font-medium text-ink">{produto?.nome || item.descricao || "Produto não selecionado"}</div><div className="text-ink-3">{conversaoDoItem(item) ?? `${fmtQuantidade(Number(item.quantidade || 0))} ${item.unidade === UNIDADE_EMBALAGEM ? rotuloEmbalagem(item.embalagem, Number(item.quantidade)) : produto ? nomeUnidadeBase(produto, Number(item.quantidade)) : item.unidade || "un"}`}</div></div><strong className="self-center whitespace-nowrap text-ink">{brl(totalItem(item))}</strong></div>; })}</div></div>}<div className={ehAjuste ? "hidden" : "mt-4 flex flex-wrap gap-3 text-xs"}><div className="space-y-2"><p className="flex items-center gap-2 font-semibold text-ink-3"><span className="fin-section-icon fin-form-icon"><ChartPie aria-hidden /></span>Valores por categoria</p>{resumoCategorias.map(([nome, centavos]) => <div key={nome} className="flex justify-between gap-3"><span>{nome}</span><strong>{brl(centavos / 100)}</strong></div>)}</div>{porItem && resumoCentros.length > 0 && <div className="space-y-2"><p className="font-semibold text-ink-3">Valores por centro de custo</p>{resumoCentros.map(([nome, centavos]) => <div key={nome} className="flex justify-between gap-3"><span>{nome}</span><strong>{brl(centavos / 100)}</strong></div>)}</div>}</div>{(podeConfirmar || total > 0) && <section aria-label="Efeitos ao confirmar" className="mt-4 space-y-2 border-t border-border pt-3"><h3 className="text-xs font-semibold text-primary">{podeConfirmar ? "Efeitos ao confirmar" : "Efeitos previstos"}</h3>{mostraSaldo && saldoProjetado !== null && <div className="space-y-1 text-xs"><p className="font-semibold text-ink">{contaSelecionada?.nome}</p><p className="flex justify-between gap-3"><span>Saldo atual</span><strong>{brl(Number(saldoConta))}</strong></p><p className="flex justify-between gap-3"><span>Pagamento agora</span><strong>{brl(pagamentoAgora)}</strong></p><p className={`flex justify-between gap-3 ${saldoProjetado < 0 ? "text-[var(--warn)]" : ""}`}><span>Saldo após pagamento</span><strong>{brl(saldoProjetado)}</strong></p></div>}{compraComComposicao && (Number(logisticaValor) > 0 || Number(descontoComercial) > 0) && <ReviewLine>{ehCompraAnimais ? "Animais e itens" : "Produtos"} {brl(composicaoCompra.liquidos.reduce((s,v)=>s+v,0))}{Number(descontoComercial) > 0 && <> já com desconto de {brl(Number(descontoComercial))}</>}{Number(logisticaValor) > 0 && <>; frete {brl(Number(logisticaValor))} como despesa separada</>}.</ReviewLine>}{ehCompraAnimais && <><ReviewLine tone="brown"><strong>Rebanho</strong> · {modoCorrecao ? <>Manter {animais.length} {animais.length === 1 ? "animal" : "animais"} da compra original (reativa os que estavam baixados pelo estorno).</> : animais.length > 0 ? <>Cadastrar {animais.length} {animais.length === 1 ? "animal" : "animais"} no Rebanho{sitioCompra ? ` do sítio ${sitioCompra.nome}` : ""}, com origem comprado.</> : "Adicione os animais para ver o cadastro no Rebanho."}</ReviewLine><ReviewLine tone="brown">Nenhum movimento de estoque será gerado.</ReviewLine></>}{ehAjuste && <ReviewLine tone="brown"><strong>Estoque</strong> · {saldoProduto && diferencaMilesimos !== null && !ajusteSemDiferenca ? <>Gerar 1 movimento físico de ajuste em {saldoProduto.nome}: saldo de {quantidadePrincipal(saldoProduto, saldoParaContagem!)} para {quantidadePrincipal(saldoProduto, contadaMilesimos / 1000)}.</> : diferencaMilesimos === null ? "Informe a quantidade contada para ver o efeito no estoque." : "Nenhum movimento físico de estoque será gerado: a quantidade contada é igual ao saldo."}</ReviewLine>}{movimentaEstoque && <ReviewLine tone="brown"><strong>Estoque</strong> · {tipo === "VENDA" || tipo === "DEVOLUCAO" ? "Movimenta o estoque dos produtos que já tiveram entrada nesta fazenda." : movimentosEstoque > 0 ? <>Gerar {movimentosEstoque} movimento{movimentosEstoque === 1 ? "" : "s"} físico{movimentosEstoque === 1 ? "" : "s"} de estoque.</> : "Nenhum movimento físico de estoque será gerado."}</ReviewLine>}{modoGastos ? resumoGastos : modoFinanceiro === "CONTAS" ? <>{condicao === "A_VISTA" && !mostraSaldo && <ReviewLine><strong>Conta financeira</strong> · Registrar {entradaFinanceira ? "recebimento" : "pagamento"} integral de {brl(total)}.</ReviewLine>}{condicao === "A_PRAZO" && <ReviewLine tone="amber"><strong>Compromissos</strong> · Criar {parcelas.length} compromisso{parcelas.length === 1 ? "" : "s"} {entradaFinanceira ? "a receber" : "a pagar"}, totalizando {brl(totalParcelas)}. O saldo não muda agora.</ReviewLine>}{condicao === "PARCIAL" && <>{!mostraSaldo && <ReviewLine><strong>Conta financeira</strong> · Registrar {entradaFinanceira ? "recebimento" : "pagamento"} de {brl(realizadoAgora)} agora.</ReviewLine>}<ReviewLine tone="amber"><strong>Compromissos</strong> · Criar {parcelas.length} compromisso{parcelas.length === 1 ? "" : "s"} para o saldo de {brl(totalParcelas)}.</ReviewLine></>}{condicao === "SEM_EFEITO_FINANCEIRO" && <ReviewLine tone="neutral">Nenhuma conta financeira ou compromisso será movimentado.</ReviewLine>}</> : null}{!ehAjuste && (anexos.length + documentosSalvos.length) > 0 && <ReviewLine tone="neutral">Anexar {anexos.length + documentosSalvos.length} documento{anexos.length + documentosSalvos.length === 1 ? "" : "s"} à operação.</ReviewLine>}</section>}</></div>}</div></CollapsibleContent></Collapsible><div data-testid="confirmacao-operacao" className="fin-criacao-confirmacao shrink-0 border-t border-border p-4">{erroConfirmacao && <div id="erro-confirmacao" ref={erroConfirmacaoRef} role="alert" tabIndex={-1} className="mb-3 rounded-lg border border-destructive/30 bg-[var(--fin-danger-bg)] p-3 text-sm text-destructive">{erroConfirmacao}</div>}<Button type="submit" carregando={salvando || anexosEnviando.length > 0} disabled={salvando || anexosEnviando.length > 0 || (ehAjuste ? ajusteSemDiferenca || ajusteBloqueado : semDestinoAtivo)} ariaDescribedby={[erroConfirmacao ? "erro-confirmacao" : null, !podeConfirmar ? "motivo-pendencia" : null].filter(Boolean).join(" ") || undefined} className="w-full ">{salvando ? "Confirmando…" : anexosEnviando.length ? "Anexando documento…" : rotuloComSitio(ehAjuste ? "Confirmar ajuste" : "Confirmar operação", sitioVisivel)}</Button></div></aside>
    </form>
    <ConfirmDialog open={!!saldoConfirmacao && modoFinanceiro === "CONTAS"} focoInicial="cancelar" title="Saldo negativo na conta" cancelLabel="Revisar conta" confirmLabel="Confirmar com saldo negativo" processando={salvando} onCancel={() => { setSaldoConfirmacao(null); window.setTimeout(() => setFocoPendente({ campo: "contaId", elementId: "campo-contaId" }), 0); }} onConfirm={() => { if (saldoConfirmacao) void submit(undefined, saldoConfirmacao.token); }} message={saldoConfirmacao && <div className="space-y-2">{erroSaldo && <p role="alert" className="text-destructive">{erroSaldo}</p>}{saldoMudou && <p role="status">O saldo mudou. Confira os valores atualizados e confirme novamente.</p>}<p>{Number(saldoConfirmacao.saldoAtual) < 0 ? "Esta conta já está negativa. O pagamento reduzirá ainda mais o saldo." : "O pagamento deixará esta conta com saldo negativo."}</p><p><strong>Conta:</strong> {config.contas.find(c => c.id === saldoConfirmacao.contaId)?.nome}</p><p>Saldo atual: {brl(Number(saldoConfirmacao.saldoAtual))}</p><p>Pagamento agora: {brl(Number(saldoConfirmacao.valorPagamento))}</p><p>Saldo após pagamento: {brl(Number(saldoConfirmacao.saldoProjetado))}</p><p>Total da operação: {brl(totalFinanceiro)}</p></div>} />
    <ConfirmDialog open={acaoSaida != null} title="Sair sem registrar?" tone="danger" message="Este formulário não salva rascunho. Os dados preenchidos serão perdidos ao sair." focoInicial="cancelar" confirmLabel="Sair sem registrar" cancelLabel="Continuar preenchendo" onConfirm={() => { setAcaoSaida(null); acaoSaida?.(); }} onCancel={() => setAcaoSaida(null)} />
    <ConfirmDialog open={confirmarSugestao} title="Usar sugestão de pagamento?" message={parceiroSelecionado && <div className="space-y-3 text-sm">
      <p>Condições sugeridas por <strong>{parceiroSelecionado.nome}</strong>:</p>
      <dl aria-label="Sugestão de pagamento" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
        <dt className="text-ink-3">Condição</dt><dd>{parceiroSelecionado.condicaoPagamentoPreferida === "A_VISTA" ? "À vista" : parceiroSelecionado.condicaoPagamentoPreferida === "A_PRAZO" ? "A prazo" : "Mantém a condição atual"}</dd>
        <dt className="text-ink-3">Forma</dt><dd>{parceiroSelecionado.formaPagamentoPreferida ? FORMAS_PAGAMENTO[parceiroSelecionado.formaPagamentoPreferida] : "Mantém a forma atual"}</dd>
        {parceiroSelecionado.condicaoPagamentoPreferida === "A_PRAZO" && !parceiroSelecionado.prazosPagamento?.length && <><dt className="text-ink-3">Parcelas</dt><dd>Sem prazos no cadastro do parceiro. Informe as parcelas depois de aplicar.</dd></>}
      </dl>
      {parceiroSelecionado.condicaoPagamentoPreferida === "A_PRAZO" && sugestaoParcelas.length > 0 && <ul aria-label="Parcelas sugeridas" className="space-y-1 rounded-lg border border-border p-3">{sugestaoParcelas.map((parcela, indice) => <li key={parcela.vencimento + indice} className="flex justify-between gap-3"><span>{indice + 1}/{sugestaoParcelas.length} · vence em {dataBR(parcela.vencimento)}</span><strong>{brl(Number(parcela.valor))}</strong></li>)}</ul>}
    </div>} confirmLabel="Aplicar sugestão" cancelLabel="Manter como está" onConfirm={aplicarSugestao} onCancel={() => setConfirmarSugestao(false)} />
    <ConfirmDialog
      open={confirmarLimpeza}
      title="Limpar rascunho?"
      message="Todos os dados preenchidos e documentos anexados a este rascunho serão apagados. Esta ação não poderá ser desfeita."
      confirmLabel="Limpar rascunho"
      cancelLabel="Manter rascunho"
      tone="danger"
      onCancel={() => setConfirmarLimpeza(false)}
      onConfirm={() => { void limparRascunho(); }}
    />
  </div>;
}

function ItensOperacao({ escolhasItens, propriedadeId, contextoTipo, compraAnimais, deslocamento, dataFato, itens, setItens, config, ultimosPrecos, custosMedios, movimentaEstoque, saidaEstoque, atualizarItem, permiteEmbalagem, escolherProdutoItem, usarProdutoExistente, conflitosCatalogo, aceitaCatalogo, itemInvalidoId, porItem, centroCustoOperacao, campoInvalido, limparCampoInvalido, erroPartidas }: { escolhasItens: Record<number, ProdutoEscolhido>; propriedadeId?: number; contextoTipo: string; /** compra de animais: só despesas sem produto (frete, comissão, GTA); os animais ficam na seção própria */ compraAnimais: boolean; /** quantos animais vêm antes dos itens no envio (para o `itens.N` dos erros) */ deslocamento: number; escolherProdutoItem: (id: number, escolha: ProdutoEscolhido | null) => void; usarProdutoExistente: (id: number, existente: { id: string; nome: string }) => void; conflitosCatalogo: Record<number, { mensagem: string; produtoExistente: { id: string; nome: string } }>; aceitaCatalogo: boolean; erroPartidas: { campo: string; mensagem: string } | null; dataFato: string; itens: ItemForm[]; setItens: React.Dispatch<React.SetStateAction<ItemForm[]>>; config: ConfiguracoesFinanceiras; ultimosPrecos: Record<number, UltimoPrecoDTO & { produtoId: string }>; custosMedios: Record<number, number | null>; movimentaEstoque: boolean; saidaEstoque: boolean; atualizarItem: (id: number, patch: Partial<ItemForm>) => void; permiteEmbalagem: boolean; itemInvalidoId: number | null; porItem: boolean; centroCustoOperacao: string; campoInvalido: string | null; limparCampoInvalido: (campo: string) => void }) {
  return <section>
    <div className="mb-4 flex items-center justify-between gap-3"><div><h3 className="sm:mb-3 flex items-center gap-3 text-sm font-semibold text-ink"><span className="fin-section-icon fin-form-icon"><Package aria-hidden /></span>{compraAnimais ? "Outros itens da compra" : "Itens da operação"}{compraAnimais && <AjudaCampo rotulo="Sobre os outros itens da compra" texto="Frete, comissão, GTA e outras despesas da compra, sem produto e sem estoque. Os animais ficam na seção acima." />}</h3></div><Button type="button" secondary className="max-[355px]:size-11 max-[355px]:shrink-0 max-[355px]:px-0" aria-label="Adicionar item" onClick={() => setItens((atuais) => [...atuais, novoItem()])}><Plus size={15} /> <span className="max-[355px]:sr-only">Adicionar<span className="max-sm:hidden"> item</span></span></Button></div>
    <div className="space-y-3">{itens.map((item, indice) => {
      const produto = config.produtos.find((produtoAtual) => produtoAtual.id === item.produtoId);
      const escolhaGuardada = escolhasItens[item.id];
      const dadosProduto = escolhaGuardada?.tipo === "produto" && escolhaGuardada.produtoId === item.produtoId ? escolhaGuardada.produto ?? produto : produto;
      const embalagemAtual = dadosProduto && embalagemDoItem(dadosProduto, dadosProduto.unidade);
      const embalagem = permiteEmbalagem ? item.embalagem ?? embalagemAtual : undefined;
      const emEmbalagem = item.unidade === UNIDADE_EMBALAGEM;
      const unidadeBase = embalagem ? rotuloUnidade(embalagem.unidadeEstoque) : dadosProduto ? nomeUnidadeBase(dadosProduto, Number(item.quantidade)) : item.unidade;
      const unidade = emEmbalagem ? rotuloEmbalagem(embalagem, Number(item.quantidade)) : unidadeBase;
      const nomeEmbalagem = rotuloEmbalagem(embalagem, 1);
      const campoLargo = embalagem ? "text-sm font-medium min-[380px]:max-md:col-span-2" : "text-sm font-medium";
      const valorUnitario = emEmbalagem ? `Valor por ${nomeEmbalagem}` : "Valor unitário";
      const quantidade = emEmbalagem ? `Quantidade em ${rotuloEmbalagem(embalagem, 2)}` : "Quantidade";
      const conversao = conversaoDoItem(item);
      const indiceApi = indice + deslocamento;
      const campoUnidade = `itens.${indiceApi}.unidade`;
      const campoQuantidade = `itens.${indiceApi}.quantidade`;
      const erroMedida = campoInvalido && (campoInvalido === campoUnidade || campoInvalido.startsWith(`itens.${indiceApi}.embalagemConferida`));
      const erroQuantidade = campoInvalido === campoQuantidade;
      const fatorAlterado = emEmbalagem && embalagemAtual && item.embalagem && !mesmaEmbalagem(item.embalagem, embalagemAtual);
      const invalido = item.id === itemInvalidoId;
      const ultimo = ultimosPrecos[item.id]?.produtoId === item.produtoId ? ultimosPrecos[item.id] : null;
      const conflito = conflitosCatalogo[item.id];
      const valorProduto: ProdutoEscolhido | null = escolhaGuardada && (escolhaGuardada.tipo === "produto" ? escolhaGuardada.produtoId === item.produtoId : escolhaGuardada.produtoCatalogoId === item.produtoCatalogoId) ? escolhaGuardada : item.produtoCatalogoId ? { tipo: "catalogo", produtoCatalogoId: item.produtoCatalogoId, nomeCompleto: item.catalogoNome ?? item.descricao, unidadeSugerida: "UN", categoriaSugeridaId: null } : item.produtoId ? { tipo: "produto", produtoId: item.produtoId, nome: produto?.nome ?? item.descricao, produto } : null;
      const custoMedio = !ultimo && item.produtoId ? custosMedios[item.id] : undefined;
      const campoCentro = `itens.${indice + deslocamento}.centroCustoId`;
      const centroInvalido = campoInvalido === campoCentro;
      return <div key={item.id} id={`item-${item.id}`} tabIndex={-1} aria-invalid={invalido || undefined} className={`rounded-xl border p-4 outline-none ${invalido ? "border-destructive bg-[var(--fin-danger-bg)] ring-2 ring-destructive/20" : "border-border bg-muted"}`}>
        <div className="mb-3 flex items-center justify-between"><strong className="text-sm">Item {indice + 1}</strong>{(compraAnimais || itens.length > 1) && <UiButton type="button" variant="ghost" aria-label={`Remover item ${indice + 1}`} onClick={() => setItens((atuais) => atuais.filter((atual) => atual.id !== item.id))} className="rounded-lg p-1.5 text-destructive hover:bg-[var(--fin-danger-bg)]"><Trash2 size={16} /></UiButton>}</div>
        {invalido && <CampoErro className="mb-3">Preencha a descrição, a quantidade{movimentaEstoque ? " e o produto" : ""}{item.produtoCatalogoId && !item.categoriaId ? " e a categoria" : ""} deste item.</CampoErro>}
        {conflito && <div role="alert" className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-[var(--fin-danger-bg)] p-3 text-sm text-destructive"><span className="min-w-0 flex-1 break-words">{conflito.mensagem}</span><Button type="button" secondary onClick={() => usarProdutoExistente(item.id, conflito.produtoExistente)}>Usar produto existente</Button></div>}
        <div className={`grid gap-4 ${compraAnimais ? "" : "md:grid-cols-[minmax(0,0.8fr)_minmax(0,2fr)]"}`}>
          {!compraAnimais && <div className="text-sm font-medium"><label htmlFor={`item-${item.id}-produto`}>Produto{movimentaEstoque && " *"}</label><SeletorProdutoCatalogo id={`item-${item.id}-produto`} rotulo={`Produto do item ${indice + 1}`} contexto={`${contextoTipo} · Item ${indice + 1}`} propriedadeId={propriedadeId} permitirCadastro permitirReselecao={emEmbalagem} value={valorProduto} onChange={(escolha) => escolherProdutoItem(item.id, escolha)} somenteMeus={!aceitaCatalogo} destino={movimentaEstoque ? "estoque" : "consumo_direto"} produtosPermitidos={!aceitaCatalogo ? config.produtos : undefined} obrigatorio={movimentaEstoque} /></div>}
          <label className="text-sm font-medium">Descrição do item *<Input aria-label={`Descrição do item ${indice + 1}`} required className={CAMPO} value={item.descricao} onChange={(e) => atualizarItem(item.id, { descricao: e.target.value })} /></label>
        </div>
        <div className={`mt-4 grid gap-4 ${porItem ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
          <label className="text-sm font-medium">Categoria{item.produtoCatalogoId && " *"}<SelectCampo aria-label={`Categoria do item ${indice + 1}`} className={SELECT} value={item.categoriaId ?? ""} onValueChange={(valor) => atualizarItem(item.id, { categoriaId: valor })}><option value="">Sem categoria</option>{config.categorias.filter((c) => c.ativo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</SelectCampo></label>
          {porItem && <label className="text-sm font-medium">Centro de custo<SelectCampo id={`campo-itens-${indice + deslocamento}-centroCustoId`} aria-label={`Centro de custo do item ${indice + 1}`} aria-invalid={centroInvalido || undefined} aria-describedby={centroInvalido ? `erro-${campoCentro}` : undefined} className={SELECT + (centroInvalido ? " border-destructive ring-2 ring-destructive/20" : "")} value={item.centroCustoId} onValueChange={(valor) => { atualizarItem(item.id, { centroCustoId: valor }); limparCampoInvalido(campoCentro); }}><option value="">Padrão da operação{centroCustoOperacao ? ` (${config.centrosCusto.find((c) => String(c.id) === centroCustoOperacao)?.nome ?? ""})` : ""}</option>{config.centrosCusto.filter((centro) => centro.ativo).map((centro) => <option key={centro.id} value={centro.id}>{centro.nome}</option>)}</SelectCampo>{centroInvalido && <CampoErro id={`erro-${campoCentro}`}>Informe o centro de custo deste item ou um centro padrão para a operação.</CampoErro>}</label>}
          {embalagem && <label className="text-sm font-medium">Registrar quantidade em
            <SelectCampo id={`campo-itens-${indiceApi}-unidade`} aria-label={`Registrar quantidade do item ${indice + 1} em`} aria-invalid={!!erroMedida || undefined}
              aria-describedby={erroMedida ? `erro-${campoUnidade}` : undefined} className={SELECT} value={emEmbalagem ? UNIDADE_EMBALAGEM : "base"} pesquisavel={false}
              onValueChange={(medida) => atualizarItem(item.id, trocarMedidaItem({ ...item, embalagem }, medida === UNIDADE_EMBALAGEM))}>
              <option value={UNIDADE_EMBALAGEM}>{rotuloApresentacaoEmbalagem(embalagem)}</option>
              <option value="base">Medida de estoque ({unidadeBase})</option>
            </SelectCampo>
            {erroMedida && <CampoErro id={`erro-${campoUnidade}`}>Confira a apresentação do produto ou registre na medida de estoque.</CampoErro>}
          </label>}
        </div>
        {fatorAlterado && <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-ink-3">
          A apresentação cadastrada mudou. <UiButton type="button" variant="link" className="px-0" onClick={() => atualizarItem(item.id, { embalagem: embalagemAtual })}>Usar apresentação atual</UiButton>
        </p>}
        <div className={`mt-4 grid md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1.1fr] ${embalagem ? "gap-3 min-[380px]:grid-cols-2 md:gap-4" : "gap-4"}`}>
          <label className={campoLargo}>{quantidade} *<div className="mt-1.5 flex"><Input id={`campo-itens-${indiceApi}-quantidade`} aria-label={`${quantidade} do item ${indice + 1}`} aria-invalid={erroQuantidade || undefined} aria-describedby={erroQuantidade ? `erro-${campoQuantidade}` : conversao ? `conversao-${item.id}` : undefined} required min={emEmbalagem ? "1" : "0.001"} step={emEmbalagem || !!dadosProduto?.unidadeContagem && !temEmbalagemComConteudo(dadosProduto) ? "1" : "0.001"} type="number" className="min-w-0 flex-1 rounded-l-lg border border-input bg-card px-3 py-2.5 font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" value={item.quantidade} onChange={(e) => atualizarItem(item.id, { quantidade: e.target.value })} /><span aria-label={`Unidade do item ${indice + 1}`} className="inline-flex min-w-14 items-center justify-center rounded-r-lg border border-l-0 border-input bg-muted px-3 text-sm text-ink-3">{unidade || "un"}</span></div>
            {erroQuantidade && <CampoErro id={`erro-${campoQuantidade}`}>{erroQuantidadeEmbalagem(item) ?? erroQuantidadeContagem(item, dadosProduto) ?? "Confira a quantidade do item."}</CampoErro>}
          </label>
          <label className={campoLargo}>Base do valor<SelectCampo aria-label={`Base do valor do item ${indice + 1}`} className={SELECT} value={item.modoValor} onValueChange={(valor) => atualizarItem(item.id, { modoValor: valor as ModoValor })}><option value="UNITARIO">{valorUnitario}</option><option value="TOTAL">Valor total do item</option></SelectCampo></label>
          {item.modoValor === "UNITARIO" ? <label className="text-sm font-medium">{valorUnitario} *<Input aria-label={`${valorUnitario} do item ${indice + 1}`} required min="0" step="0.0001" type="number" className={CAMPO} value={item.valorUnitario} onChange={(e) => atualizarItem(item.id, { valorUnitario: e.target.value })} onBlur={(e) => atualizarItem(item.id, { valorUnitario: normalizarPreco(e.target.value) })} />{!ultimo && custoMedio != null && <span className="mt-1 block text-xs font-normal text-ink-3">Custo médio atual: {brlPreciso(custoMedio)}{emEmbalagem && `/${unidadeBase}`}</span>}</label> : <label className="text-sm font-medium">Valor total do item *<Input aria-label={`Valor total do item ${indice + 1}`} required min="0" step="0.01" type="number" className={CAMPO} value={item.valorTotal} onChange={(e) => atualizarItem(item.id, { valorTotal: e.target.value })} onBlur={(e) => atualizarItem(item.id, { valorTotal: normalizarMoeda(e.target.value) })} /></label>}
          <div className="self-end rounded-lg border border-border bg-card px-3 py-2.5 text-sm"><span className="text-ink-3">Total do item</span><strong className="float-right">{brl(totalItem(item))}</strong></div>
        </div>
        {emEmbalagem && <output id={`conversao-${item.id}`} className="mt-2 block text-sm font-medium tabular-nums text-ink">{conversao && <>Entrada no estoque · {conversao}</>}</output>}
        {movimentaEstoque && produto?.rastrearPartidas && <SelecaoPartidas produtoId={produto.id} dataFato={dataFato} quantidade={item.quantidade} unidade={emEmbalagem ? rotuloEmbalagem(embalagem, 2) : unidadeBase} quantidadeInteira={emEmbalagem || !!dadosProduto?.unidadeContagem && !temEmbalagemComConteudo(dadosProduto)} saida={saidaEstoque} valor={item.partidas ?? []} campo={`itens.${indice}.partidas`} erroValidacao={erroPartidas?.campo === `itens.${indice}.partidas` || erroPartidas?.campo.startsWith(`itens.${indice}.partidas.`) ? erroPartidas : undefined} onChange={(partidas) => atualizarItem(item.id, { partidas })} />}
      </div>;
    })}</div>
  </section>;
}

type GeradorParcelas = NonNullable<EstadoFormulario["geradorParcelas"]>;
type PropsEfeitoFinanceiro = {
  consultaContas: ReturnType<typeof useContasParaLiquidacao>;
  sitio: number | null; modo: import("./novo-api").ModoFinanceiro | undefined; banco: React.ReactNode; erroConfiguracao: string | null; recarregarConfiguracao: () => void;
  /** Ação ao lado do título da seção (sugestão de pagamento do parceiro). */
  acaoCabecalho?: React.ReactNode;
  permite: boolean; condicao: Condicao; alterarCondicao: (condicao: Condicao) => void;
  contaId: string; setContaId: (id: string) => void; formaPagamento: string; setFormaPagamento: (forma: string) => void;
  saldoConta: number | null; saldoProjetado: number | null; config: ConfiguracoesFinanceiras; valorAgora: string; setValorAgora: (valor: string) => void;
  total: number; parcelas: ParcelaForm[]; setParcelas: React.Dispatch<React.SetStateAction<ParcelaForm[]>>;
  somaParcelasConfere: boolean; saldoFuturo: number;
  entradaSimulacao: { itens: ({ quantidade: string; valorTotal: string } | { quantidade: string; valorUnitario: string })[]; valorTotal?: string; valorPagoAgora?: string };
  assinaturaSimulacao: string; onSimulacao: (resultado: SimulacaoParcelas) => void;
  geradorParcelas: GeradorParcelas; setGeradorParcelas: React.Dispatch<React.SetStateAction<GeradorParcelas>>;
  campoInvalido: string | null; limparCampoInvalido: (campo: string) => void;
};

function EfeitoFinanceiro({ sitio, modo, banco, erroConfiguracao, recarregarConfiguracao, consultaContas, acaoCabecalho, saldoConta, saldoProjetado, permite, condicao, alterarCondicao, contaId, setContaId, formaPagamento, setFormaPagamento, config, valorAgora, setValorAgora, total, parcelas, setParcelas, somaParcelasConfere, saldoFuturo, entradaSimulacao, onSimulacao, geradorParcelas, setGeradorParcelas, campoInvalido, limparCampoInvalido }: PropsEfeitoFinanceiro) {
  const [gerando, setGerando] = useState(false);
  const [erroGeracao, setErroGeracao] = useState<string | null>(null);
  const [campoInvalidoGeracao, setCampoInvalidoGeracao] = useState<string | null>(null);
  const [popoverAberto, setPopoverAberto] = useState(false);
  const [confirmarSubstituicao, setConfirmarSubstituicao] = useState(false);
  const totalAnotado = somarParcelas(parcelas);
  const esperado = Math.round((condicao === "PARCIAL" ? saldoFuturo : total) * 100);
  const diferenca = esperado - totalAnotado;
  const gerar = async () => {
    setGerando(true);
    setErroGeracao(null);
    setCampoInvalidoGeracao(null);
    try {
      const resultado = await simularParcelasOperacao({
        ...entradaSimulacao,
        quantidadeParcelas: Number(geradorParcelas.quantidade),
        frequencia: geradorParcelas.frequencia,
        primeiroVencimento: geradorParcelas.primeiroVencimento,
      });
      onSimulacao(resultado);
      setParcelas(resultado.parcelas.map((parcela) => ({ id: proximoId++, valor: parcela.valor, vencimento: parcela.dataVencimento })));
      setConfirmarSubstituicao(false);
      setPopoverAberto(false);
      limparCampoInvalido("parcelas");
    } catch (falha) {
      setErroGeracao(falha instanceof Error ? falha.message : "Não foi possível gerar as parcelas.");
      if (falha instanceof ApiError && falha.campo) setCampoInvalidoGeracao(falha.campo);
    } finally {
      setGerando(false);
    }
  };
  // Gerar sempre substitui a lista inteira — se já houver alguma parcela
  // preenchida à mão, confirma antes de descartar. Só o valor conta aqui: o
  // vencimento vem preenchido por padrão em toda parcela nova (novaParcela),
  // então usá-lo pediria confirmação mesmo num formulário ainda em branco.
  const solicitarGeracao = () => {
    if (parcelas.some((parcela) => parcela.valor)) {
      setConfirmarSubstituicao(true);
      return;
    }
    void gerar();
  };
  const aPrazo = condicao === "A_PRAZO" || condicao === "PARCIAL";
  const comEntrada = modo === "GASTOS" && condicao === "PARCIAL";
  const totalComEntrada = parcelas.length + Number(comEntrada);

  return <section>
    <div className="mb-3 flex flex-wrap items-center gap-3"><h3 className="flex items-center gap-3 text-sm font-semibold text-ink"><span className="fin-section-icon fin-form-icon"><ArrowUpDown aria-hidden /></span>Efeito financeiro</h3>{acaoCabecalho && <div className="ml-auto">{acaoCabecalho}</div>}</div>
    {!permite ? <div className="rounded-lg bg-muted p-4 text-sm text-primary"><strong>Sem movimentação financeira</strong></div> : <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-3">
        <label className="text-sm font-medium">Condição<SelectCampo aria-label="Condição financeira" className={SELECT} value={condicao} onValueChange={(valor) => alterarCondicao(valor as Condicao)}><option value="A_VISTA">{modo === "GASTOS" ? "À vista" : "Liquidação integral na operação"}</option><option value="A_PRAZO">{modo === "GASTOS" ? "A prazo" : "Liquidação integral a prazo"}</option><option value="PARCIAL">{modo === "GASTOS" ? "Parcial" : "Liquidação parcial com saldo a prazo"}</option><option value="SEM_EFEITO_FINANCEIRO">Sem movimentação financeira</option></SelectCampo></label>
        {(condicao === "A_VISTA" || condicao === "PARCIAL") && <>{modo === "GASTOS" ? banco : modo === "CONTAS" ? <label className="text-sm font-medium">Conta financeira *<SelectCampo id="campo-contaId" aria-label="Conta financeira" disabled={consultaContas.carregando || !!consultaContas.erro} aria-invalid={campoInvalido === "contaId" || undefined} aria-describedby={campoInvalido === "contaId" ? "erro-contaId" : undefined} required className={SELECT + (campoInvalido === "contaId" ? " border-destructive ring-2 ring-destructive/20" : "")} value={contaId} onValueChange={(valor) => { setContaId(valor); limparCampoInvalido("contaId"); }}><option value="">Selecione</option>{config.contas.filter((conta) => conta.ativo && (conta.propriedadeId == null || sitio == null || conta.propriedadeId === sitio)).map((conta) => <option key={conta.id} value={conta.id}>{conta.nome}</option>)}</SelectCampo>{campoInvalido === "contaId" && <CampoErro id="erro-contaId">Selecione a conta financeira.</CampoErro>}{saldoConta !== null && <span className="mt-2 block text-xs font-normal text-ink-3">Saldo atual: <strong>{brl(saldoConta)}</strong>{saldoProjetado !== null && saldoProjetado < 0 && <span role="status" className="mt-1 block text-[var(--warn)]">{saldoConta < 0 ? "Esta conta já está negativa. O pagamento reduzirá ainda mais o saldo." : "O pagamento deixará esta conta com saldo negativo."}</span>}</span>}</label> : <p role="status">Carregando modo de operação…</p>}<label className="text-sm font-medium">{modo === "GASTOS" ? "Forma de pagamento" : "Forma de liquidação"}<SelectCampo aria-label="Forma de liquidação" className={SELECT} value={formaPagamento} onValueChange={(valor) => setFormaPagamento(valor)}>{Object.entries(FORMAS_PAGAMENTO).map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}</SelectCampo></label></>}
      </div>
      {modo === "CONTAS" && (condicao === "A_VISTA" || condicao === "PARCIAL") && <EstadoConsultaContas consulta={consultaContas} />}
      {erroConfiguracao && <div><ErrorBox erro={erroConfiguracao} /><UiButton type="button" variant="outline" size="sm" onClick={recarregarConfiguracao}>Recarregar modo de operação</UiButton></div>}
      {condicao === "PARCIAL" && <label className="block w-full sm:max-w-xs text-sm font-medium">{comEntrada ? `Valor da parcela 1/${totalComEntrada} liquidada na operação *` : "Valor liquidado na operação *"}<Input id="campo-valorAgora" aria-label="Valor liquidado na operação" aria-invalid={campoInvalido === "valorAgora" || undefined} aria-describedby={campoInvalido === "valorAgora" ? "erro-valorAgora" : undefined} required min="0.01" max={Math.max(total - 0.01, 0)} step="0.01" type="number" className={CAMPO + (campoInvalido === "valorAgora" ? " border-destructive ring-2 ring-destructive/20" : "")} value={valorAgora} onChange={(e) => { setValorAgora(e.target.value); limparCampoInvalido("valorAgora"); }} />{campoInvalido === "valorAgora" && <CampoErro id="erro-valorAgora">Informe o valor liquidado agora.</CampoErro>}</label>}
      {aPrazo && <div id="secao-parcelas" tabIndex={-1} className={`rounded-xl border border-border bg-muted p-4 outline-none${campoInvalido === "parcelas" ? " ring-2 ring-destructive/30" : ""}`}>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div><strong className="text-sm">{comEntrada ? "Parcelas futuras" : "Parcelas do compromisso"}</strong></div>
          <Popover open={popoverAberto} onOpenChange={setPopoverAberto}>
            <PopoverTrigger asChild><Button type="button" secondary><Wand2 size={15} /> Gerar parcelas</Button></PopoverTrigger>
            <PopoverContent align="end" sideOffset={6} className="w-[min(300px,calc(100vw-24px))] rounded-xl border border-border bg-card p-4 shadow-xl">
              <div className="space-y-3">
                <label className="block text-sm font-medium">Quantidade<Input aria-label="Quantidade de parcelas" aria-invalid={campoInvalidoGeracao === "quantidadeParcelas" || undefined} min="1" max="360" step="1" type="number" className={CAMPO + (campoInvalidoGeracao === "quantidadeParcelas" ? " border-destructive ring-2 ring-destructive/20" : "")} value={geradorParcelas.quantidade} onChange={(e) => { setGeradorParcelas((atual) => ({ ...atual, quantidade: e.target.value })); setCampoInvalidoGeracao(null); }} /></label>
                <label className="block text-sm font-medium">Intervalo<SelectCampo aria-label="Intervalo das parcelas" className={SELECT} value={geradorParcelas.frequencia} onValueChange={(valor) => setGeradorParcelas((atual) => ({ ...atual, frequencia: valor as FrequenciaParcelas }))}><option value="MENSAL">Mensal</option><option value="SEMANAL">Semanal</option></SelectCampo></label>
                <label className="block text-sm font-medium">Primeiro vencimento<DatePicker aria-label="Primeiro vencimento" aria-invalid={campoInvalidoGeracao === "primeiroVencimento" || undefined} className="mt-1.5" value={geradorParcelas.primeiroVencimento} onChange={(valor) => { setGeradorParcelas((atual) => ({ ...atual, primeiroVencimento: valor })); setCampoInvalidoGeracao(null); }} /></label>
                {erroGeracao && <CampoErro className="mt-0">{erroGeracao}</CampoErro>}
                <Button type="button" className="w-full" disabled={gerando} onClick={solicitarGeracao} carregando={gerando}>{gerando ? "Gerando…" : "Gerar"}</Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
        <div className="space-y-3">{parcelas.map((parcela, indice) => {
          const numero = indice + 1 + Number(comEntrada);
          const idValor = `parcela-valor-${parcela.id}`;
          const idVencimento = `parcela-vencimento-${parcela.id}`;
          const erroValor = campoInvalido === idValor;
          const erroVencimento = campoInvalido === idVencimento;
          return <div key={parcela.id}>
            <div className="grid items-end gap-3 sm:grid-cols-[80px_1fr_1fr_40px]"><strong className="pb-2.5 text-sm">{numero}/{totalComEntrada}</strong><label className="text-sm font-medium">Valor<Input id={idValor} aria-label={`Valor da parcela ${numero}`} aria-invalid={erroValor || undefined} aria-describedby={erroValor ? `erro-${idValor}` : undefined} required min="0.01" step="0.01" type="number" className={CAMPO + (erroValor ? " border-destructive ring-2 ring-destructive/20" : "")} value={parcela.valor} onChange={(e) => { setParcelas((atuais) => atuais.map((atual) => atual.id === parcela.id ? { ...atual, valor: e.target.value } : atual)); limparCampoInvalido(idValor); limparCampoInvalido("parcelas"); }} /></label><label className="text-sm font-medium">Vencimento<DatePicker id={idVencimento} aria-label={`Vencimento da parcela ${numero}`} aria-invalid={erroVencimento || undefined} aria-describedby={erroVencimento ? `erro-${idVencimento}` : undefined} required className="mt-1.5" value={parcela.vencimento} onChange={(valor) => { setParcelas((atuais) => atuais.map((atual) => atual.id === parcela.id ? { ...atual, vencimento: valor } : atual)); limparCampoInvalido(idVencimento); limparCampoInvalido("parcelas"); }} /></label><UiButton type="button" disabled={parcelas.length === 1} aria-label={`Remover parcela ${numero}`} onClick={() => setParcelas((atuais) => atuais.filter((atual) => atual.id !== parcela.id))} className="mb-1 rounded-lg p-2 text-destructive hover:bg-[var(--fin-danger-bg)] disabled:opacity-30"><Trash2 size={16} /></UiButton></div>
            {erroValor && <CampoErro id={`erro-${idValor}`} className="mt-1.5 sm:pl-[92px]">{parcela.valor === "" ? `A parcela ${numero} está sem valor. Informe um valor maior que zero ou remova a parcela.` : `Informe um valor válido para a parcela ${numero}: maior que zero, com até duas casas decimais.`}</CampoErro>}
            {erroVencimento && <CampoErro id={`erro-${idVencimento}`} className="mt-1.5 sm:pl-[92px]">{`A parcela ${numero} está sem data de vencimento. Informe a data para continuar.`}</CampoErro>}
          </div>;
        })}</div>
        {/* Sempre ao fim da lista: cada clique acrescenta uma linha nova. */}
        <Button type="button" secondary className="mt-3 w-full" onClick={() => setParcelas((atuais) => [...atuais, novaParcela(atuais.length)])}><Plus size={15} /> Parcela</Button>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs"><span>Total das parcelas anotadas: <strong>{brl(deCentavos(totalAnotado))}</strong></span><span className={diferenca < 0 ? "text-destructive" : "text-ink-3"}>{diferenca < 0 ? "Excedente" : "Restante para distribuir"}: <strong>{brl(deCentavos(Math.abs(diferenca)))}</strong></span></div>
        {!somaParcelasConfere && <CampoErro className="mt-3">A soma das parcelas deve corresponder a {brl(condicao === "PARCIAL" ? saldoFuturo : total)}.</CampoErro>}
      </div>}
    </div>}
    <ConfirmDialog open={confirmarSubstituicao} title="Substituir as parcelas atuais?" message="A nova grade substituirá todas as parcelas já preenchidas nesta lista." confirmLabel="Substituir parcelas" processando={gerando} onCancel={() => setConfirmarSubstituicao(false)} onConfirm={() => void gerar()} />
  </section>;
}

function Documentos({ bloqueado, anexos, setAnexos, anexosEnviando, recusasAnexos, documentosSalvos, atualizarDocumentoSalvo, removerDocumentoSalvo, selecionarAnexos }: { bloqueado: boolean; anexos: AnexoForm[]; setAnexos: React.Dispatch<React.SetStateAction<AnexoForm[]>>; anexosEnviando: AnexoEnviando[]; recusasAnexos: string[]; documentosSalvos: DocumentoFinanceiro[]; atualizarDocumentoSalvo: (id: string, patch: { tipo?: string; numero?: string | null }) => void; removerDocumentoSalvo: (id: string) => void; selecionarAnexos: (evento: ChangeEvent<HTMLInputElement>) => void }) {
  const vazio = !anexos.length && !documentosSalvos.length && !anexosEnviando.length;
  const enviando = anexosEnviando.length > 0;
  return <section>
    <div className="mb-4 flex items-center justify-between gap-3">
      <h3 className="flex items-center gap-3 text-sm font-semibold text-ink">
        <span className="fin-section-icon fin-form-icon"><Paperclip aria-hidden /></span>Documentos
      </h3>
      <label aria-disabled={enviando || bloqueado} className={`relative inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${enviando || bloqueado ? "cursor-wait opacity-60" : "cursor-pointer hover:bg-muted"}`}>
        {enviando ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Paperclip size={15} />}
        {enviando ? "Anexando…" : "Anexar"}
        <Input
          aria-label="Anexar documentos"
          aria-describedby={recusasAnexos.length ? "recusas-documentos" : undefined}
          type="file"
          multiple
          disabled={enviando || bloqueado}
          accept=".pdf,.xml,.jpg,.jpeg,.png,.webp,application/pdf,application/xml,text/xml,image/jpeg,image/png,image/webp"
          className="sr-only h-px w-px"
          onChange={selecionarAnexos}
        />
      </label>
    </div>
    {recusasAnexos.length > 0 && <CampoErro id="recusas-documentos" className="mb-3 wrap-anywhere">
      {recusasAnexos.map((recusa, indice) => <span key={indice} className="block">{recusa}</span>)}
    </CampoErro>}
    {!vazio ? <div className="space-y-2">{documentosSalvos.map((documento) => <div key={`salvo-${documento.id}`} className="grid items-center gap-3 rounded-lg border border-border p-3 md:grid-cols-[minmax(0,1fr)_180px_160px_36px]"><div className="flex min-w-0 items-center gap-3"><FileText size={18} className="shrink-0 text-ink-3" /><div className="min-w-0"><div className="truncate text-sm font-medium">{documento.nome}</div><div className="text-xs text-ink-3">Salvo no rascunho</div></div></div><SelectCampo aria-label={`Tipo do documento ${documento.nome}`} className={`${SELECT} mt-0 p-2 text-sm`} value={documento.tipo} onValueChange={(valor) => atualizarDocumentoSalvo(documento.id, { tipo: valor })}>{Object.entries(TIPOS_DOCUMENTO).map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}</SelectCampo><Input aria-label={`Número do documento ${documento.nome}`} placeholder="Número (opcional)" className="rounded-lg border border-input bg-card p-2 text-sm" value={documento.numero ?? ""} onChange={(e) => atualizarDocumentoSalvo(documento.id, { numero: e.target.value })} /><UiButton type="button" variant="ghost" aria-label={`Remover documento ${documento.nome}`} onClick={() => removerDocumentoSalvo(documento.id)} className="rounded-lg p-2 text-destructive hover:bg-[var(--fin-danger-bg)]"><Trash2 size={16} /></UiButton></div>)}{anexos.map((anexo) => <div key={anexo.id} className="grid items-center gap-3 rounded-lg border border-border p-3 md:grid-cols-[minmax(0,1fr)_180px_160px_36px]"><div className="flex min-w-0 items-center gap-3"><FileText size={18} className="shrink-0 text-ink-3" /><div className="min-w-0"><div className="truncate text-sm font-medium">{anexo.arquivo.name}</div><div className="text-xs text-ink-3">{(anexo.arquivo.size / 1024 / 1024).toFixed(2)} MB</div></div></div><SelectCampo aria-label={`Tipo do documento ${anexo.arquivo.name}`} className={`${SELECT} mt-0 p-2 text-sm`} value={anexo.tipo} onValueChange={(valor) => setAnexos((atuais) => atuais.map((atual) => atual.id === anexo.id ? { ...atual, tipo: valor } : atual))}>{Object.entries(TIPOS_DOCUMENTO).map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}</SelectCampo><Input aria-label={`Número do documento ${anexo.arquivo.name}`} placeholder="Número (opcional)" className="rounded-lg border border-input bg-card p-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" value={anexo.numero} onChange={(e) => setAnexos((atuais) => atuais.map((atual) => atual.id === anexo.id ? { ...atual, numero: e.target.value } : atual))} /><UiButton type="button" variant="ghost" aria-label={`Remover documento ${anexo.arquivo.name}`} onClick={() => setAnexos((atuais) => atuais.filter((atual) => atual.id !== anexo.id))} className="rounded-lg p-2 text-destructive hover:bg-[var(--fin-danger-bg)]"><Trash2 size={16} /></UiButton></div>)}{anexosEnviando.map((pendente) => <div key={`enviando-${pendente.id}`} role="status" aria-busy="true" aria-label={`Anexando documento ${pendente.nome}`} className="flex items-center gap-3 rounded-lg border border-dashed border-input bg-muted p-3"><Loader2 size={18} className="shrink-0 animate-spin text-muted-foreground" aria-hidden /><div className="min-w-0"><div className="truncate text-sm font-medium">{pendente.nome}</div><div className="text-xs text-ink-3">Anexando… {(pendente.tamanho / 1024 / 1024).toFixed(2)} MB</div></div></div>)}</div> : <Empty>Nenhum documento anexado.</Empty>}</section>;
}
