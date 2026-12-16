import { SelectCampo } from "@/financeiro/SelectCampo";
import { classeInput } from "@/financeiro/PainelCadastro";
import { Minus, Plus } from "lucide-react";
import { type FormEvent, type MutableRefObject, useId, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button, ErrorBox } from "../financeiro/financeiro-ui";
import { rotuloUnidade } from "../lib/unidades";
import { ApiError, registrarRetiradaCaixas, type ProdutoEstoqueDTO, type RetiradaCaixasDTO, type RetiradaCaixasInput } from "./api";
import { formatarQuantidade } from "./historicoProduto";
import { apresentacaoProduto, quantidadeEstoqueEmbalagem } from "./embalagem";
import { nomeEmbalagem, quantidadePrincipal, usaEmbalagemPrincipal } from "./unidadesProduto";
import { caixasDisponiveis } from "./retiradaCaixas";
import { conferirDistribuicaoPartidas, ErroDistribuicaoPartidas, SelecaoPartidas, type DistribuicaoPartida } from "./SelecaoPartidas";
import "./retirada-caixas.css";

type TentativaRetirada = { assinatura: string; chave: string };

export function RetiradaCaixasModal({ produto, sitioId: sitioInicial, origens, estoqueUnico, escopo, atualizando, tentativa, onFechar, onSalvo, onAtualizar }: {
  produto: ProdutoEstoqueDTO;
  sitioId?: number;
  origens?: (NonNullable<ProdutoEstoqueDTO["porSitioReposicao"]>[number] & { nome: string })[];
  estoqueUnico: boolean;
  escopo: string;
  atualizando: boolean;
  tentativa: MutableRefObject<TentativaRetirada | null>;
  onFechar: () => void;
  onSalvo: (retirada: RetiradaCaixasDTO) => void;
  onAtualizar: () => void;
}) {
  const id = useId();
  const [texto, setTexto] = useState("1");
  const [erro, setErro] = useState<string | null>(null);
  const [erroPartidas, setErroPartidas] = useState<{ campo: string; mensagem: string }>();
  const [ocupado, setOcupado] = useState(false);
  const [partidas, setPartidas] = useState<DistribuicaoPartida[]>([]);
  const enviando = useRef(false);
  // Com um único sítio com saldo, já começa nele: não há outra escolha possível.
  const [selecao, setSelecao] = useState(() => origens?.length === 1 ? String(origens[0].propriedadeId) : "");
  const origem = origens?.find(s => String(s.propriedadeId) === selecao);
  const sitioId = origem?.propriedadeId ?? sitioInicial;
  const saldo = origem?.saldoParaContagem ?? origem?.saldo ?? produto.saldoParaContagem ?? Number(produto.saldo);
  const limite = origens ? origem?.saldoComCiencia ?? origem?.saldo ?? 0 : produto.saldoComCiencia ?? saldo;
  const fator = produto.fatorCaixa;
  const embalagens = (origem ?? produto).embalagensComCiencia ?? (fator ? caixasDisponiveis(limite, fator) : 0);
  const [emBase, setEmBase] = useState(() => !!produto.permiteFracionamento &&
    (!usaEmbalagemPrincipal(produto) || embalagens === 0));
  const unidade = rotuloUnidade(produto.unidade);
  const plural = nomeEmbalagem(produto, 2);
  const inteiro = !emBase || produto.unidade === "UN";
  const quantidade = Number(texto.replace(",", "."));
  const valido = (inteiro ? /^\d+$/ : /^\d+([.,]\d{1,3})?$/).test(texto) && quantidade > 0 && quantidade <= 999_999_999;
  const disponiveis = emBase ? limite : embalagens;
  const disponivelFormatado = emBase ? quantidadePrincipal(produto, limite) : `${formatarQuantidade(embalagens)} ${nomeEmbalagem(produto, embalagens)}`;
  const total = !valido || !fator ? null : emBase ? quantidade : quantidadeEstoqueEmbalagem(texto, { conteudoEstoque: fator, unidadeEstoque: produto.unidade });
  const podeConfirmar = (!origens || !!origem) && !!total && quantidade <= disponiveis && produto.temMovimentacao === true && produto.controlePorCaixa === true;
  const erroQuantidade = texto && !total
    ? emBase ? `Informe uma quantidade positiva em ${unidade}${inteiro ? " sem frações" : " com até três casas decimais"}.` : `Informe uma quantidade inteira e positiva de ${plural}.`
    : quantidade > disponiveis ? `Disponível para retirada: ${disponivelFormatado}.` : null;
  const descricao = [produto.nome, apresentacaoProduto(produto), escopo].filter(Boolean).join(" · ");
  const fechar = () => { if (!enviando.current) onFechar(); };

  function escrever(valor: string) {
    setTexto(valor);
    setErro(null);
    setErroPartidas(undefined);
  }

  async function confirmar(evento: FormEvent) {
    evento.preventDefault();
    if (!podeConfirmar || !fator || enviando.current || atualizando) return;
    setErro(null);
    setErroPartidas(undefined);
    let partidasConvertidas: RetiradaCaixasInput["partidas"];
    if (produto.rastrearPartidas) {
      try {
        conferirDistribuicaoPartidas(partidas, quantidade, true, inteiro);
        partidasConvertidas = partidas.map((partida, i) => {
          const valor = emBase ? Number(partida.quantidade) : quantidadeEstoqueEmbalagem(partida.quantidade, { conteudoEstoque: fator, unidadeEstoque: produto.unidade });
          if (valor == null || !partida.partidaId) throw new ErroDistribuicaoPartidas("Informe uma quantidade válida e selecione o lote.", `${i}.quantidade`);
          return { partidaId: partida.partidaId, quantidade: valor, cienciaValidadeDesconhecida: partida.cienciaValidadeDesconhecida };
        });
      } catch (e) {
        setErroPartidas({ campo: e instanceof ErroDistribuicaoPartidas && e.campo ? `partidas.${e.campo}` : "partidas", mensagem: e instanceof Error ? e.message : String(e) });
        return;
      }
    }

    const dados = { produtoId: produto.id, ...(emBase ? { quantidadeBase: String(quantidade) } : { quantidadeCaixas: quantidade }), fatorCaixaConferido: fator, propriedadeId: sitioId, partidas: partidasConvertidas };
    const assinatura = JSON.stringify(dados);
    if (tentativa.current?.assinatura !== assinatura) tentativa.current = { assinatura, chave: crypto.randomUUID() };
    enviando.current = true;
    setOcupado(true);
    try {
      const retirada = await registrarRetiradaCaixas({ ...dados, chaveIdempotencia: tentativa.current.chave });
      tentativa.current = null;
      onSalvo(retirada);
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : String(e);
      if (e instanceof ApiError && (e.campo === "partidas" || e.campo?.startsWith("partidas."))) setErroPartidas({ campo: e.campo, mensagem });
      else setErro(mensagem);
      if (e instanceof ApiError && e.status < 500) tentativa.current = null;
      if (e instanceof ApiError && e.code === "CONFLITO" && (e.campo === "fatorCaixaConferido" || e.campo === "quantidadeCaixas" || e.campo === "quantidadeBase")) onAtualizar();
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }

  return <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}>
    <DialogContent className="estoque-dialogo-retirada z-[1200] max-h-[90dvh] overflow-y-auto rounded-[10px] p-5" overlayClassName="z-[1190]" showCloseButton={!ocupado}>
      <DialogHeader className="pr-8"><DialogTitle>Registrar retirada</DialogTitle><DialogDescription>{descricao}</DialogDescription></DialogHeader>
      <form className="grid gap-4 pt-4" onSubmit={evento => { void confirmar(evento); }} noValidate>
        <fieldset className="contents" disabled={ocupado}>
          {origens && <div className="grid gap-2">
            <label htmlFor={`${id}-origem`}>Sítio de origem</label>
            <SelectCampo id={`${id}-origem`} required className={classeInput} value={selecao} onValueChange={valor => {
              const selecionado = origens.find(s => String(s.propriedadeId) === valor);
              setSelecao(valor);
              setPartidas([]);
              escrever("1");
              setEmBase(!!produto.permiteFracionamento && (!usaEmbalagemPrincipal(produto)
                || selecionado?.embalagensComCiencia === 0 || (selecionado?.saldoComCiencia ?? selecionado?.saldo ?? 0) < Number(fator)));
            }}>
              <option value="">Selecione o sítio</option>
              {origens.map(s => <option key={s.propriedadeId} value={s.propriedadeId}>{s.nome} · {quantidadePrincipal(produto, s.saldoComCiencia ?? s.saldo)}</option>)}
            </SelectCampo>
          </div>}
          {(!origens || origem) && <>
          <div className="grid gap-2">
            {produto.permiteFracionamento && <div role="group" aria-label="Unidade da retirada" className="flex gap-2">
              {[true, false].map(base => <Button key={String(base)} secondary={base !== emBase} aria-pressed={base === emBase}
                onClick={() => { if (emBase !== base) { setEmBase(base); setPartidas([]); escrever("1"); } }}>{base ? unidade : nomeEmbalagem(produto)}</Button>)}
            </div>}
            <label htmlFor={`${id}-quantidade`} className="font-semibold">{emBase ? `Quantidade retirada (${unidade})` : plural === "caixas" ? "Quantas caixas você retirou?" : `Quantidade retirada (${plural})`}</label>
            <div className="estoque-retirada-contador">
              <Button secondary aria-label={emBase ? "Diminuir quantidade" : "Diminuir uma embalagem"} disabled={!valido || quantidade <= 1} onClick={() => escrever(String(Math.round((quantidade - 1) * 1000) / 1000))}><Minus size={16} aria-hidden /></Button>
              <Input id={`${id}-quantidade`} inputMode={inteiro ? "numeric" : "decimal"} autoComplete="off" value={texto} onChange={e => escrever(e.target.value)} aria-invalid={!!erroQuantidade || undefined} aria-describedby={`${id}-previa${erroQuantidade ? ` ${id}-erro` : ""}`} />
              <Button secondary aria-label={emBase ? "Adicionar quantidade" : "Adicionar uma embalagem"} disabled={disponiveis === 0 || quantidade >= Math.min(disponiveis, 999_999_999)} onClick={() => escrever(String(valido ? Math.round((quantidade + 1) * 1000) / 1000 : 1))}><Plus size={16} aria-hidden /></Button>
            </div>
            {erroQuantidade && <p className="text-sm text-destructive" id={`${id}-erro`} role="alert">{erroQuantidade}</p>}
          </div>
          <div id={`${id}-previa`} aria-live="polite" className="rounded-md bg-muted px-3.5 py-3">
            <dl className="estoque-retirada-saldos [&_dt]:text-sm [&_dt]:text-muted-foreground [&_dd]:font-semibold [&_dd]:tabular-nums">
              <div><dt>{(origem ?? produto).saldoValidadeDesconhecida ? "Disponível com ciência" : "Disponível agora"}</dt><dd>{disponivelFormatado}</dd></div>
              <div><dt>{limite === saldo ? "Saldo após a retirada" : "Saldo físico após a retirada"}</dt><dd>{podeConfirmar ? quantidadePrincipal(produto, saldo - Number(total)) : "—"}</dd></div>
            </dl>
            {podeConfirmar && total != null && !emBase && Number(fator) !== 1 && <p className="mt-2 text-sm text-muted-foreground">Baixa de {formatarQuantidade(total)} {unidade} do estoque.</p>}
          </div>
          {produto.rastrearPartidas && fator && podeConfirmar && <SelecaoPartidas produtoId={produto.id} propriedadeId={estoqueUnico ? null : sitioId} quantidade={String(quantidade)} key={`${sitioId}-${emBase}`} unidade={emBase ? unidade : plural} fatorCaixa={emBase ? undefined : fator} sugerirDistribuicao rotuloEmbalagem={n => nomeEmbalagem(produto, n)} quantidadeInteira={inteiro} saida compacto deEstoque valor={partidas} onChange={setPartidas} erroValidacao={erroPartidas} />}
          </>}
          <ErrorBox erro={erro} />
          <div className="estoque-retirada-acoes">
            <Button secondary disabled={ocupado} onClick={fechar}>Cancelar</Button>
            <Button type="submit" carregando={ocupado} disabled={!podeConfirmar || atualizando}>{ocupado ? "Registrando…" : "Confirmar retirada"}</Button>
          </div>
        </fieldset>
      </form>
    </DialogContent>
  </Dialog>;
}
