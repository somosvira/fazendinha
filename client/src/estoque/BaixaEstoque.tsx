import { useTelaPequena } from "@/financeiro/useTelaPequena";
import { useEffect, useRef, useState } from "react";
import { CircleAlert, UserRound, PackageMinus } from "lucide-react";
import { listarPropriedades, type PropriedadeDTO } from "@/api/propriedades";
import { ConfirmacaoCiencia } from "@/components/ConfirmacaoCiencia";
import { DatePicker, formatarDataDigitada } from "@/components/DatePicker";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { getUsuario } from "@/lib/auth";
import { exigeContagemInteira, nomeUnidadeBase } from "./unidadesProduto";
import { Button, dataBR, ErrorBox, hoje } from "@/financeiro/financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro, useErrosCadastro } from "@/financeiro/PainelCadastro";
import { SelectCampo } from "@/financeiro/SelectCampo";
import {
  ApiError, listarCentrosCusto, listarPartidasProduto, obterProdutoEstoque, registrarBaixaEstoque,
  type BaixaEstoqueInput, type BaixaEstoqueResult, type LoteProdutoDTO, type ModoEstoque,
  type MotivoPerdaEstoque, type ProdutoEstoqueDTO, type RefDTO, type TipoBaixaEstoque,
} from "./api";
import { descreverConversaoEmbalagem, embalagemDoItem, quantidadeEstoqueEmbalagem, rotuloApresentacaoEmbalagem } from "./embalagem";
import { formatarQuantidade } from "./historicoProduto";
import { ROTULO_MOTIVO_PERDA } from "./rotulos";
import { conferirDistribuicaoPartidas, ErroDistribuicaoPartidas, nomeLoteProduto, type DistribuicaoPartida } from "./SelecaoPartidas";
import { SeletorProdutoCatalogo, type ProdutoEscolhido } from "./SeletorProdutoCatalogo";

export type ProdutoInicialBaixa = Pick<ProdutoEstoqueDTO, "id" | "nome" | "unidade" | "conteudoEmbalagem" | "rotuloEmbalagem" | "embalagem">;
export type BaixaSalva = BaixaEstoqueResult & { origemId: number | null; aviso: string; unidade: string };
type ContextoBaixa = { chave: string; produto: ProdutoEstoqueDTO; lotes: LoteProdutoDTO[] };
const BASE = "BASE";
const EMBALAGEM = "EMBALAGEM";

function lerQuantidade(valor: string): number | null {
  if (!/^\d{1,9}(?:\.\d{1,3})?$/.test(valor)) return null;
  const quantidade = Number(valor);
  return quantidade > 0 ? quantidade : null;
}

export function BaixaEstoque({ modo, produtoInicial, tipoInicial = "CONSUMO_INTERNO", sitioInicial, onFechar, onSalvo }: {
  modo: ModoEstoque;
  produtoInicial?: ProdutoInicialBaixa;
  tipoInicial?: TipoBaixaEstoque;
  sitioInicial?: number;
  onFechar: () => void;
  onSalvo: (baixa: BaixaSalva) => void;
}) {
  const celular = useTelaPequena(639);
  const porSitio = modo === "POR_SITIO";
  const [tipo, setTipo] = useState(tipoInicial);
  const [escolha, setEscolha] = useState<ProdutoEscolhido | null>(null);
  const produtoId = produtoInicial?.id ?? (escolha?.tipo === "produto" ? escolha.produtoId : "");
  const [origem, setOrigem] = useState(porSitio ? String(sitioInicial ?? "") : "");
  const origemId = porSitio && origem ? Number(origem) : undefined;
  const [sitios, setSitios] = useState<PropriedadeDTO[]>([]);
  const [centros, setCentros] = useState<RefDTO[]>([]);
  const [centroEscolhido, setCentroEscolhido] = useState<string>();
  const [motivo, setMotivo] = useState<MotivoPerdaEstoque | "">("");
  const [data, setData] = useState(hoje);
  const [dataDigitada, setDataDigitada] = useState<string>();
  const [quantidade, setQuantidade] = useState("1");
  const [unidadeEscolhida, setUnidadeEscolhida] = useState<typeof BASE | typeof EMBALAGEM>();
  const [revisarUnidade, setRevisarUnidade] = useState(false);
  const [lotesEscolhidos, setLotesEscolhidos] = useState<DistribuicaoPartida[]>([]);
  const [cienciaUnicoLote, setCienciaUnicoLote] = useState(false);
  const [justificativa, setJustificativa] = useState("");
  const [vincularPessoa, setVincularPessoa] = useState(false);
  const [pessoa, setPessoa] = useState("");
  const [contexto, setContexto] = useState<ContextoBaixa | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [revisao, setRevisao] = useState(0);
  const [erroContexto, setErroContexto] = useState<string | null>(null);
  const [erroCentros, setErroCentros] = useState<string | null>(null);
  const [erroSitios, setErroSitios] = useState<string | null>(null);
  const [erroGravacao, setErroGravacao] = useState<string | null>(null);
  const [avisoAtualizacao, setAvisoAtualizacao] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const enviando = useRef(false);
  const tentativa = useRef<{ corpo: string; chave: string } | null>(null);
  const pessoaRef = useRef<HTMLInputElement>(null);
  const foco = useErrosCadastro(erros, erroGravacao);
  const chaveContexto = produtoId && (!porSitio || origemId != null) ? `${produtoId}:${origemId ?? "unico"}` : "";
  const contextoAtual = contexto?.chave === chaveContexto ? contexto : null;

  useEffect(() => {
    if (!porSitio) return;
    let vivo = true;
    listarPropriedades().then(dados => {
      if (!vivo) return;
      setSitios(dados);
      setErroSitios(null);
      setOrigem(atual => dados.some(s => String(s.id) === atual) ? atual : "");
    }).catch((erro: unknown) => { if (vivo) setErroSitios(erro instanceof Error ? erro.message : String(erro)); });
    return () => { vivo = false; };
  }, [porSitio, revisao]);

  useEffect(() => {
    if (tipo !== "CONSUMO_INTERNO") return;
    let vivo = true;
    listarCentrosCusto().then(dados => {
      if (vivo) { setCentros(dados); setErroCentros(null); }
    }).catch((erro: unknown) => { if (vivo) setErroCentros(erro instanceof Error ? erro.message : String(erro)); });
    return () => { vivo = false; };
  }, [tipo, revisao]);

  useEffect(() => {
    if (!chaveContexto) return;
    let vivo = true;
    setCarregando(true);
    setErroContexto(null);
    setContexto(null);
    async function carregar() {
      const produto = await obterProdutoEstoque(produtoId, origemId);
      const lotes = produto.rastrearPartidas ? await listarPartidasProduto(produtoId, origemId ?? null) : [];
      if (vivo) setContexto({ chave: chaveContexto, produto, lotes });
    }
    carregar().catch((erro: unknown) => { if (vivo) setErroContexto(erro instanceof Error ? erro.message : String(erro)); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [chaveContexto, produtoId, origemId, revisao]);

  useEffect(() => { if (vincularPessoa) pessoaRef.current?.focus(); }, [vincularPessoa]);

  const produto = contextoAtual?.produto ?? (escolha?.tipo === "produto" ? escolha.produto : undefined);
  const apresentacao = produto ?? produtoInicial;
  const embalagem = apresentacao && embalagemDoItem(apresentacao, apresentacao.unidade);
  const unidade = apresentacao ? nomeUnidadeBase(apresentacao) : "";
  const escolherUnidade = !!embalagem || revisarUnidade;
  const unidadeInformada = embalagem ? unidadeEscolhida ?? EMBALAGEM : BASE;
  const inteira = unidadeInformada === EMBALAGEM || !!apresentacao && exigeContagemInteira(apresentacao);
  const quantidadeDigitada = lerQuantidade(quantidade);
  const quantidadeBase = revisarUnidade || quantidadeDigitada == null ? null
    : unidadeInformada === EMBALAGEM && embalagem ? quantidadeEstoqueEmbalagem(quantidade, embalagem) : quantidadeDigitada;
  const conversao = unidadeInformada === EMBALAGEM && embalagem ? descreverConversaoEmbalagem(quantidade, embalagem, quantidadeBase) : null;
  const disponivel = contextoAtual ? contextoAtual.produto.saldoParaContagem ?? Number(contextoAtual.produto.saldo) : null;
  const limite = tipo === "CONSUMO_INTERNO" && data === hoje() ? contextoAtual?.produto.saldoComCiencia ?? disponivel : disponivel;
  const consumoPorCaixa = contextoAtual?.produto.controlePorCaixa && tipo === "CONSUMO_INTERNO";
  const produtoBloqueado = consumoPorCaixa || !!contextoAtual?.produto && (contextoAtual.produto.ativo === false || contextoAtual.produto.servico || !!contextoAtual.produto.sucessorEmbalagem);
  const saldoInsuficiente = quantidadeBase != null && limite != null && quantidadeBase > limite;
  const formatarSaldo = (valor: number | string) => `${formatarQuantidade(valor)} ${unidade}`;
  const perda = tipo === "PERDA";
  const lotes = (contextoAtual?.lotes ?? []).filter(lote => Number(lote.saldo) > 0
    && (perda || !lote.validade || lote.validade.slice(0, 10) >= data));
  const loteUnico = lotes.length === 1 ? lotes[0] : null;
  const loteInicial = { quantidade: "" };
  const quantidadeDosLotes = String(quantidadeBase ?? "");
  const linhas = loteUnico ? [{ partidaId: loteUnico.id, quantidade: quantidadeDosLotes, cienciaValidadeDesconhecida: cienciaUnicoLote }]
    : lotesEscolhidos.length > 1 ? lotesEscolhidos : [{ ...(lotesEscolhidos[0] ?? loteInicial), quantidade: quantidadeDosLotes }];
  const idsCentrosProduto = produto?.centroCustoIds ?? produto?.centrosCusto?.map(centro => centro.id) ?? [];
  const centrosProduto = centros.filter(centro => idsCentrosProduto.includes(centro.id));
  const centro = centroEscolhido ?? (centrosProduto.length === 1 ? centrosProduto[0].id : "");
  const nomeProduto = produtoInicial?.nome ?? (escolha?.tipo === "produto" ? escolha.nome : "");
  const usuario = getUsuario();
  const erroConsulta = erroSitios ?? erroContexto ?? (!perda ? erroCentros : null);
  const origemPadrao = porSitio && sitios.some(sitio => sitio.id === sitioInicial) ? String(sitioInicial) : "";
  const alterado = quantidade !== "1" || tipo !== tipoInicial || (!!sitios.length && origem !== origemPadrao)
    || !!escolha || data !== hoje() || (dataDigitada != null && dataDigitada !== formatarDataDigitada(hoje()))
    || unidadeEscolhida != null || motivo !== "" || centroEscolhido != null
    || !!lotesEscolhidos.length || cienciaUnicoLote || !!justificativa || !!pessoa;

  function limparErro(campo: string) {
    setErros(atuais => {
      if (!Object.keys(atuais).some(chave => chave === campo || chave.startsWith(`${campo}.`))) return atuais;
      return Object.fromEntries(Object.entries(atuais).filter(([chave]) => chave !== campo && !chave.startsWith(`${campo}.`)));
    });
    setErroGravacao(null);
  }

  function limparLotes() {
    setLotesEscolhidos([]);
    setCienciaUnicoLote(false);
    limparErro("partidas");
  }

  function campoLote(indice: number) {
    const linha = linhas[indice];
    return <CampoFormulario id={`baixa-lote-${indice}`} rotulo={linhas.length === 1 ? "Lote do produto" : `Lote ${indice + 1}`} obrigatorio
      erro={erros[`partidas.${indice}.partidaId`]}>{props =>
      <SelectCampo {...props} required className={classeInput} value={linha.partidaId ?? ""} onValueChange={id => {
        setLotesEscolhidos(linhas.map((atual, posicao) => posicao === indice ? { quantidade: atual.quantidade, partidaId: id } : atual));
        limparErro("partidas");
      }}>
        <option value="">Selecione o lote</option>
        {lotes.map(lote => <option key={lote.id} value={lote.id}
          disabled={linhas.some((outra, posicao) => posicao !== indice && outra.partidaId === lote.id)}>
          {nomeLoteProduto(lote)} · {lote.validade ? dataBR(lote.validade) : "Sem validade"} · {formatarSaldo(lote.saldo)}
        </option>)}
      </SelectCampo>
    }</CampoFormulario>;
  }

  function validarLotes(quantidadeTotal: number): DistribuicaoPartida[] {
    const selecoes = linhas.map(linha => ({
      ...linha,
      validade: perda ? undefined : lotes.find(lote => lote.id === linha.partidaId)?.validade,
    }));
    if (!lotes.length) throw new ErroDistribuicaoPartidas("Nenhum lote disponível para esta baixa.");
    conferirDistribuicaoPartidas(selecoes, quantidadeTotal, true);
    const ids = new Set<string>();
    for (const [indice, linha] of selecoes.entries()) {
      const lote = lotes.find(candidato => candidato.id === linha.partidaId);
      if (!lote) throw new ErroDistribuicaoPartidas("Selecione um lote disponível.", `${indice}.partidaId`);
      if (ids.has(lote.id)) throw new ErroDistribuicaoPartidas("Selecione um lote diferente em cada linha.", `${indice}.partidaId`);
      if (lerQuantidade(linha.quantidade) == null || Number(linha.quantidade) > Number(lote.saldo)) {
        throw new ErroDistribuicaoPartidas("Informe uma quantidade válida dentro do saldo do lote.", `${indice}.quantidade`);
      }
      ids.add(lote.id);
    }
    return selecoes;
  }

  async function confirmar() {
    if (enviando.current || erroConsulta || produtoBloqueado) return;
    const falhas: Record<string, string> = {};
    if (!produtoId) falhas.produto = "Selecione o produto.";
    if (revisarUnidade) falhas.unidadeInformada = "Selecione a unidade para conferir a nova apresentação.";
    else if (inteira && quantidadeDigitada != null && !Number.isInteger(quantidadeDigitada)) falhas.quantidade = "Informe uma quantidade inteira de embalagens.";
    else if (quantidadeBase == null) falhas.quantidade = unidadeInformada === EMBALAGEM ? "Informe uma quantidade inteira de embalagens." : "Informe uma quantidade positiva com até três casas decimais.";
    else if (saldoInsuficiente) falhas.quantidade = "A quantidade ultrapassa o saldo disponível.";
    if (!data) falhas.data = "Informe a data da baixa.";
    else if (data > hoje()) falhas.data = "A data da baixa não pode estar no futuro.";
    if (porSitio && origemId == null) falhas.origemId = "Selecione o sítio de origem.";
    if (perda && !motivo) falhas.motivoPerda = "Selecione o motivo da perda.";
    if (!perda && (!centro || !centros.some(c => c.id === centro))) falhas.centroCustoId = "Selecione um centro de custo ativo.";
    if (justificativa.trim().length < 5) falhas.justificativa = "Escreva uma justificativa com pelo menos 5 caracteres.";

    let partidas: BaixaEstoqueInput["partidas"];
    if (contextoAtual?.produto.rastrearPartidas && data && quantidadeBase != null && !saldoInsuficiente) {
      try {
        partidas = validarLotes(quantidadeBase).map(linha => ({
          partidaId: linha.partidaId!,
          quantidade: linha.quantidade,
          ...(!perda && linha.cienciaValidadeDesconhecida ? { cienciaValidadeDesconhecida: true } : {}),
        }));
      } catch (erro) {
        if (!(erro instanceof ErroDistribuicaoPartidas)) throw erro;
        falhas[erro.campo ? `partidas.${erro.campo}` : "partidas"] = erro.message;
      }
    }
    setErros(falhas);
    setErroGravacao(null);
    if (Object.keys(falhas).length || !contextoAtual || (tipo === "PERDA" && !motivo)) return;

    const unidadeLancada = unidadeInformada === EMBALAGEM && embalagem
      ? { unidadeInformada: EMBALAGEM, embalagemConferida: { conteudoEstoque: embalagem.conteudoEstoque, unidadeEstoque: embalagem.unidadeEstoque } } as const
      : { unidadeInformada: BASE } as const;
    const classificacao = tipo === "PERDA" && motivo ? { tipo, motivoPerda: motivo } : { tipo: "CONSUMO_INTERNO", centroCustoId: centro } as const;
    const corpo = {
      produtoId, modo, ...(origemId != null ? { origemId } : {}), data, quantidade,
      ...unidadeLancada, ...classificacao,
      justificativa: justificativa.trim(),
      ...(vincularPessoa && pessoa.trim() ? { pessoaVinculada: pessoa.trim() } : {}),
      ...(partidas ? { partidas } : {}),
    };
    const assinatura = JSON.stringify(corpo);
    if (tentativa.current?.corpo !== assinatura) tentativa.current = { corpo: assinatura, chave: crypto.randomUUID() };
    setAvisoAtualizacao(null);
    setSalvando(true);
    enviando.current = true;
    try {
      const baixa = await registrarBaixaEstoque({ ...corpo, chave: tentativa.current.chave });
      const local = porSitio ? `Saldo em ${sitios.find(sitio => sitio.id === origemId)?.nome ?? "sítio de origem"}` : "Saldo da fazenda";
      onSalvo({ ...baixa, origemId: origemId ?? null, unidade, aviso: `Baixa registrada. ${local}: ${formatarSaldo(baixa.saldoApos)}.` });
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : String(erro);
      if (erro instanceof ApiError && ((erro.status === 409 && (erro.campo === "quantidade" || erro.campo === "embalagemConferida")) || erro.campo === "partidas")) {
        if (erro.campo === "embalagemConferida") setRevisarUnidade(true);
        limparLotes();
        setContexto(null);
        setRevisao(atual => atual + 1);
        setAvisoAtualizacao(`${mensagem} Confira os dados atualizados antes de confirmar novamente.`);
      } else if (erro instanceof ApiError && erro.campo && /^((origemId|data|quantidade|motivoPerda|centroCustoId|justificativa|pessoaVinculada)$|partidas(\.|$))/.test(erro.campo)) {
        setErros({ [erro.campo]: mensagem });
      } else {
        setErroGravacao(mensagem);
      }
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  }

  let previsao = "—";
  if (!produtoId) previsao = "Selecione o produto";
  else if (porSitio && !origemId) previsao = "Selecione o sítio";
  else if (carregando) previsao = "Consultando estoque…";
  else if (saldoInsuficiente) previsao = "Saldo insuficiente";
  else if (disponivel != null) previsao = quantidadeBase == null ? formatarSaldo(disponivel)
    : `${formatarSaldo(disponivel)} → ${formatarSaldo(Math.round((disponivel - quantidadeBase) * 1000) / 1000)}`;

  return <PainelCadastro icon={PackageMinus} aberto titulo="Dar baixa" subtitulo={[nomeProduto, porSitio ? "Estoque por sítio" : "Estoque único"].filter(Boolean).join(" · ")}
    onFechar={onFechar} bloqueado={salvando} detectarAlteracoes={false} alteracoesExternas={alterado}
    rodape={<div className="grid w-full gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-muted px-3 py-2.5">
        <span id="baixa-saldo-rotulo">{porSitio ? "Saldo após a baixa" : "Saldo da fazenda após a baixa"}</span>
        <output aria-labelledby="baixa-saldo-rotulo" className={`font-semibold tabular-nums ${saldoInsuficiente ? "text-destructive" : ""}`}>{previsao}</output>
      </div>
      {foco.mensagem && <p aria-hidden="true" className="flex min-w-0 items-start gap-1.5 justify-self-end text-right text-xs leading-5 text-destructive">
        <CircleAlert size={14} className="mt-[3px] shrink-0" aria-hidden />
        <span className="min-w-0 break-words">{foco.mensagem}</span>
      </p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="submit" form="form-baixa-estoque" carregando={salvando} disabled={!!erroConsulta || produtoBloqueado || (!!chaveContexto && !contextoAtual)}>Confirmar baixa</Button>
      </div>
    </div>}>
    <form ref={foco.formulario} id="form-baixa-estoque" noValidate onSubmit={evento => { evento.preventDefault(); void confirmar(); }}
      onChange={evento => {
        if (evento.target instanceof HTMLInputElement && evento.target.id === "baixa-data") setDataDigitada(evento.target.value);
      }}>
      <fieldset disabled={salvando} className="grid gap-4">
        <ErrorBox erro={erroGravacao ?? erroConsulta ?? (consumoPorCaixa ? "Use Registrar retirada na ficha do produto para registrar o consumo." : produtoBloqueado ? "Este produto não está disponível para baixa." : null)} />
        {avisoAtualizacao && <p role="status" className="rounded-lg bg-muted p-3 text-sm">{avisoAtualizacao}</p>}
        {erroConsulta && <Button secondary className="justify-self-start" onClick={() => setRevisao(atual => atual + 1)}>Tentar novamente</Button>}
        {!produtoInicial && <CampoFormulario id="baixa-produto" rotulo="Produto" obrigatorio erro={erros.produto}>{props =>
          <SeletorProdutoCatalogo id={props.id} rotulo={props["aria-label"]} descricaoId={props["aria-describedby"]} invalido={props["aria-invalid"]} somenteMeus destino="estoque" obrigatorio
            value={escolha} onChange={nova => {
              setEscolha(nova); setUnidadeEscolhida(undefined); setRevisarUnidade(false); setCentroEscolhido(undefined);
              limparLotes(); limparErro("produto");
            }} />
        }</CampoFormulario>}
        <div>
          <p id="baixa-tipo" className="mb-1.5 font-medium">Tipo de baixa</p>
          <ToggleGroup type="single" value={tipo} aria-labelledby="baixa-tipo" variant="outline" size="lg" className="w-full [&>button]:flex-1 [&>button]:whitespace-normal [&>button[data-state=on]]:bg-primary [&>button[data-state=on]]:text-primary-foreground"
            onValueChange={valor => {
              if (valor !== "CONSUMO_INTERNO" && valor !== "PERDA") return;
              setTipo(valor); limparLotes(); limparErro("motivoPerda"); limparErro("centroCustoId");
            }}>
            <ToggleGroupItem disabled={!!contextoAtual?.produto.controlePorCaixa} value="CONSUMO_INTERNO">Consumo interno</ToggleGroupItem>
            <ToggleGroupItem value="PERDA">Perda</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="estoque-baixa-campos">
          <CampoFormulario id="baixa-quantidade" rotulo={!escolherUnidade && unidade ? `Quantidade (${unidade})` : "Quantidade"}
            obrigatorio erro={erros.quantidade}>{props =>
            <input {...props} required type="number" min={inteira ? "1" : "0.001"} step={inteira ? "1" : "0.001"}
              className={classeInput} value={quantidade} onChange={evento => { setQuantidade(evento.target.value); limparErro("quantidade"); limparErro("partidas"); }} />
          }</CampoFormulario>
          {escolherUnidade && <CampoFormulario id="baixa-unidade" rotulo="Unidade" obrigatorio={revisarUnidade} erro={erros.unidadeInformada}>{props =>
            <SelectCampo {...props} className={classeInput} value={revisarUnidade ? "" : unidadeInformada} pesquisavel={false} onValueChange={valor => {
              if (valor !== EMBALAGEM && valor !== BASE) return;
              setUnidadeEscolhida(valor); setRevisarUnidade(false);
              limparErro("unidadeInformada"); limparErro("quantidade"); limparErro("partidas");
            }}>
              {revisarUnidade && <option value="">Selecione a unidade</option>}
              {embalagem && <option value={EMBALAGEM}>{rotuloApresentacaoEmbalagem(embalagem)}</option>}
              <option value={BASE}>{unidade}</option>
            </SelectCampo>
          }</CampoFormulario>}
          {conversao && <p className="col-span-full text-sm text-ink-3">{conversao}</p>}
          <div className={escolherUnidade && !contextoAtual?.produto.rastrearPartidas ? "col-span-full" : undefined}>
            <CampoFormulario id="baixa-data" rotulo="Data da baixa" obrigatorio erro={erros.data}>{props =>
              <DatePicker {...props} required max={hoje()} value={data} className="mt-1.5" onChange={valor => { setDataDigitada(undefined); setData(valor); limparLotes(); limparErro("data"); }} />
            }</CampoFormulario>
          </div>
          {contextoAtual?.produto.rastrearPartidas && <div className={escolherUnidade ? "min-w-0" : "col-span-full min-w-0"}>
            {loteUnico ? <div className="grid gap-1">
              <p className="font-medium">Lote do produto</p>
              <p className="break-words">{nomeLoteProduto(loteUnico)} <span className="text-sm text-ink-3">· {loteUnico.validade ? `Val. ${dataBR(loteUnico.validade)}` : "Validade não informada"}</span></p>
              <p className="text-sm text-ink-3">Único lote disponível</p>
            </div> : lotes.length > 0 ? campoLote(0) : <p className="self-end text-sm text-destructive">Nenhum lote disponível para esta baixa.</p>}
          </div>}
        </div>
        {lotes.length > 0 && <div className="grid gap-3">
          {!perda && loteUnico?.validade === null && <ConfirmacaoCiencia id="baixa-ciencia-lote-unico" checked={cienciaUnicoLote} obrigatorio erro={erros["partidas.0.cienciaValidadeDesconhecida"]}
            onChange={valor => { setCienciaUnicoLote(valor); limparErro("partidas"); }}>Estou ciente de que a validade deste lote não foi informada.</ConfirmacaoCiencia>}
          {lotes.length > 1 && linhas.map((linha, indice) => {
            const lote = lotes.find(candidato => candidato.id === linha.partidaId);
            function alterar(nova: DistribuicaoPartida) {
              setLotesEscolhidos(linhas.map((atual, posicao) => posicao === indice ? nova : atual)); limparErro("partidas");
            }
            return <div key={indice} className="estoque-baixa-campos">
              {indice > 0 && campoLote(indice)}
              {linhas.length > 1 && <CampoFormulario id={`baixa-lote-quantidade-${indice}`} rotulo={`Quantidade do lote ${indice + 1} (${unidade})`} obrigatorio erro={erros[`partidas.${indice}.quantidade`]}>{props =>
                <input {...props} className={classeInput} type="number" min="0.001" step="0.001" required value={linha.quantidade} onChange={evento => alterar({ ...linha, quantidade: evento.target.value })} />
              }</CampoFormulario>}
              {!perda && lote?.validade === null && <ConfirmacaoCiencia id={`baixa-ciencia-lote-${indice}`} className="col-span-full"
                erro={erros[`partidas.${indice}.cienciaValidadeDesconhecida`]} checked={linha.cienciaValidadeDesconhecida ?? false} obrigatorio
                onChange={ciencia => alterar({ ...linha, cienciaValidadeDesconhecida: ciencia })}>Estou ciente de que a validade do lote {indice + 1} não foi informada.</ConfirmacaoCiencia>}
              {linhas.length > 1 && <Button secondary className="col-span-full justify-self-start" onClick={() => {
                setLotesEscolhidos(linhas.filter((_, posicao) => posicao !== indice)); limparErro("partidas");
              }}>Remover lote {indice + 1}</Button>}
            </div>;
          })}
          {Math.min(lotes.length, 100) > linhas.length && <Button secondary className="justify-self-start" onClick={() => {
            setLotesEscolhidos([...linhas, loteInicial]); limparErro("partidas");
          }}>{linhas.length === 1 ? "Dividir entre lotes" : "Adicionar outro lote"}</Button>}
          {linhas.length > 1 && <p className="text-sm text-ink-3">A soma dos lotes deve conferir com {quantidadeBase == null ? "a quantidade da baixa" : formatarSaldo(quantidadeBase)}.</p>}
        </div>}
        <ErrorBox erro={erros.partidas ?? (loteUnico ? erros["partidas.0.quantidade"] : linhas.length === 1 ? erros["partidas.0.quantidade"] : undefined)} />
        <div className={porSitio ? "estoque-baixa-campos" : "grid gap-3"}>
          {porSitio && <CampoFormulario id="baixa-origem" rotulo="Sítio de origem" obrigatorio erro={erros.origemId}>{props =>
            <SelectCampo {...props} required className={classeInput} value={origem} onValueChange={valor => { setOrigem(valor); limparLotes(); limparErro("origemId"); }}>
              <option value="">{celular ? "Selecione" : "Selecione o sítio"}</option>{sitios.map(sitio => <option key={sitio.id} value={sitio.id}>{sitio.nome}</option>)}
            </SelectCampo>
          }</CampoFormulario>}
          {perda ? <CampoFormulario id="baixa-motivo" rotulo="Motivo da perda" obrigatorio erro={erros.motivoPerda}>{props =>
            <SelectCampo {...props} required className={classeInput} value={motivo} pesquisavel={false}
              onValueChange={valor => { setMotivo(valor as MotivoPerdaEstoque | ""); limparErro("motivoPerda"); }}>
              <option value="">{celular ? "Selecione" : "Selecione o motivo"}</option>{Object.entries(ROTULO_MOTIVO_PERDA).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
            </SelectCampo>
          }</CampoFormulario> : <CampoFormulario id="baixa-centro" rotulo="Centro de custo" obrigatorio erro={erros.centroCustoId}>{props =>
            <SelectCampo {...props} required className={classeInput} value={centro} onValueChange={valor => { setCentroEscolhido(valor); limparErro("centroCustoId"); }}>
              <option value="">{celular ? "Selecione" : "Selecione o centro de custo"}</option>{centros.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </SelectCampo>
          }</CampoFormulario>}
        </div>
        <CampoFormulario id="baixa-justificativa" rotulo="Justificativa" obrigatorio erro={erros.justificativa}>{props =>
          <textarea {...props} required maxLength={500} rows={2} className={`${classeInput} min-h-16 resize-y`} value={justificativa}
            placeholder={perda ? "Descreva o que aconteceu com o produto." : "Descreva onde e para que o material foi usado."}
            onChange={evento => { setJustificativa(evento.target.value); limparErro("justificativa"); }} />
        }</CampoFormulario>
        <div className="grid gap-2">
          <ConfirmacaoCiencia id="baixa-vincular-pessoa" centralizado checked={vincularPessoa} onChange={ativo => {
            setVincularPessoa(ativo);
            if (!ativo) { setPessoa(""); limparErro("pessoaVinculada"); }
          }}>Vincular pessoa (opcional)</ConfirmacaoCiencia>
          <div id="baixa-pessoa-campo" hidden={!vincularPessoa}>
            {vincularPessoa && <CampoFormulario id="baixa-pessoa" rotulo="Pessoa vinculada" erro={erros.pessoaVinculada}>{props =>
              <input {...props} ref={pessoaRef} className={classeInput} maxLength={160} placeholder="Nome da pessoa" value={pessoa}
                onChange={evento => { setPessoa(evento.target.value); limparErro("pessoaVinculada"); }} />
            }</CampoFormulario>}
          </div>
        </div>
        {usuario?.nome && <p className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm text-ink-3">
          <UserRound size={16} aria-hidden="true" /> Registrado por <strong className="text-foreground">{usuario.nome}</strong>
        </p>}
      </fieldset>
    </form>
  </PainelCadastro>;
}
