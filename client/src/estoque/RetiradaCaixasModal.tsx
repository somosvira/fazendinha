import { Minus, Plus } from "lucide-react";
import { type FormEvent, type MutableRefObject, useId, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button, ErrorBox } from "../financeiro/financeiro-ui";
import { rotuloUnidade } from "../lib/unidades";
import { ApiError, registrarRetiradaCaixas, type ProdutoEstoqueDTO, type RetiradaCaixasDTO, type RetiradaCaixasInput } from "./api";
import { formatarQuantidade } from "./historicoProduto";
import { apresentacaoProduto, quantidadeEstoqueEmbalagem } from "./embalagem";
import { caixasDisponiveis, rotuloCaixas } from "./retiradaCaixas";
import { conferirDistribuicaoPartidas, ErroDistribuicaoPartidas, SelecaoPartidas, type DistribuicaoPartida } from "./SelecaoPartidas";
import "./retirada-caixas.css";

type TentativaRetirada = { assinatura: string; chave: string };

export function RetiradaCaixasModal({ produto, sitioId, estoqueUnico, escopo, atualizando, tentativa, onFechar, onSalvo, onAtualizar }: {
  produto: ProdutoEstoqueDTO;
  sitioId?: number;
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
  const fator = produto.fatorCaixa;
  const quantidade = Number(texto);
  const inteiro = /^\d+$/.test(texto) && Number.isSafeInteger(quantidade);
  const disponiveis = fator ? caixasDisponiveis(produto.saldo, fator) : 0;
  const total = inteiro && fator ? quantidadeEstoqueEmbalagem(texto, { conteudoEstoque: fator, unidadeEstoque: produto.unidade }) : null;
  const podeConfirmar = !!total && quantidade <= disponiveis && produto.temMovimentacao === true && produto.controlePorCaixa === true;
  const erroQuantidade = texto && (!inteiro || quantidade === 0 || (quantidade <= disponiveis && total == null))
    ? "Informe uma quantidade inteira e positiva de caixas."
    : inteiro && quantidade > disponiveis ? `Disponível para retirada: ${rotuloCaixas(disponiveis)}.` : null;
  const unidade = rotuloUnidade(produto.unidade);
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
        conferirDistribuicaoPartidas(partidas, quantidade, true, true);
        partidasConvertidas = partidas.map((partida, i) => {
          const valor = quantidadeEstoqueEmbalagem(partida.quantidade, { conteudoEstoque: fator, unidadeEstoque: produto.unidade });
          if (valor == null || !partida.partidaId) throw new ErroDistribuicaoPartidas("Informe uma quantidade inteira de caixas e selecione o lote.", `${i}.quantidade`);
          return { partidaId: partida.partidaId, quantidade: valor, cienciaValidadeDesconhecida: partida.cienciaValidadeDesconhecida };
        });
      } catch (e) {
        setErroPartidas({ campo: e instanceof ErroDistribuicaoPartidas && e.campo ? `partidas.${e.campo}` : "partidas", mensagem: e instanceof Error ? e.message : String(e) });
        return;
      }
    }

    const dados = { produtoId: produto.id, quantidadeCaixas: quantidade, fatorCaixaConferido: fator, propriedadeId: sitioId, partidas: partidasConvertidas };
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
      if (e instanceof ApiError && e.code === "CONFLITO" && (e.campo === "fatorCaixaConferido" || e.campo === "quantidadeCaixas")) onAtualizar();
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
          <div className="grid gap-2">
            <label htmlFor={`${id}-quantidade`} className="font-semibold">Quantas caixas você retirou?</label>
            <div className="estoque-retirada-contador">
              <Button secondary aria-label="Diminuir uma caixa" disabled={!inteiro || quantidade <= 1} onClick={() => escrever(String(quantidade - 1))}><Minus size={16} aria-hidden /></Button>
              <Input id={`${id}-quantidade`} inputMode="numeric" autoComplete="off" value={texto} onChange={e => escrever(e.target.value)} aria-invalid={!!erroQuantidade || undefined} aria-describedby={`${id}-previa${erroQuantidade ? ` ${id}-erro` : ""}`} />
              <Button secondary aria-label="Adicionar uma caixa" disabled={disponiveis === 0 || quantidade >= Math.min(disponiveis, 999_999_999)} onClick={() => escrever(String(inteiro ? quantidade + 1 : 1))}><Plus size={16} aria-hidden /></Button>
            </div>
            {erroQuantidade && <p className="text-sm text-destructive" id={`${id}-erro`} role="alert">{erroQuantidade}</p>}
          </div>
          <div id={`${id}-previa`} aria-live="polite" className="rounded-md bg-muted px-3.5 py-3">
            <dl className="estoque-retirada-saldos [&_dt]:text-sm [&_dt]:text-muted-foreground [&_dd]:font-semibold [&_dd]:tabular-nums">
              <div><dt>Disponível agora</dt><dd>{rotuloCaixas(disponiveis)}</dd></div>
              <div><dt>Saldo após a retirada</dt><dd>{podeConfirmar ? rotuloCaixas(disponiveis - quantidade) : "—"}</dd></div>
            </dl>
            {podeConfirmar && total != null && produto.unidade !== "CX" && <p className="mt-2 text-sm text-muted-foreground">Baixa de {formatarQuantidade(total)} {unidade} do estoque.</p>}
          </div>
          {produto.rastrearPartidas && fator && podeConfirmar && <SelecaoPartidas produtoId={produto.id} propriedadeId={estoqueUnico ? null : sitioId} quantidade={String(quantidade)} unidade="caixas" fatorCaixa={fator} quantidadeInteira saida compacto deEstoque valor={partidas} onChange={setPartidas} erroValidacao={erroPartidas} />}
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
