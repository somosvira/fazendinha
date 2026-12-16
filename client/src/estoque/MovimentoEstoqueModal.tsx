import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, brl, dataBR, ErrorBox, Pill } from "../financeiro/financeiro-ui";
import { DialogFinanceiro } from "../financeiro/DialogFinanceiro";
import { CampoFormulario, classeInput, PainelCadastro } from "../financeiro/PainelCadastro";
import { LinkInterno } from "@/components/LinkInterno";
import { rotuloUnidade } from "@/lib/unidades";
import { EsqueletoFichaCorpo } from "../components/Esqueleto";
import { estornarBaixaEstoque, listarMovimentos, type MovimentoDTO } from "./api";
import { CODIGO_GERADO, custoLancado, formatarQuantidade, quantidadeLancada } from "./historicoProduto";
import { rotuloEmbalagem } from "./embalagem";
import { ROTULO_MOTIVO_PERDA, rotuloOrigemMovimento } from "./rotulos";
import { podeDarBaixaEstoque } from "./navegacao";

import { nomeRotuloEmbalagem } from "./embalagem";
const TIPO = { ENTRADA: "Entrada", SAIDA: "Saída", AJUSTE: "Ajuste" } as const;
const horarioRegistro = (data: string) => new Date(data).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

function DadoMovimento({ rotulo, children, largo = false }: { rotulo: string; children: ReactNode; largo?: boolean }) {
  return <div className={largo ? "sm:col-span-2" : undefined}>
    <dt className="text-ink-3">{rotulo}</dt><dd className="mt-1 break-words font-medium">{children}</dd>
  </div>;
}

/** Detalhe de um movimento de estoque sem sair da tela de origem. */
export function MovimentoEstoqueModal({ movimentoId, propriedadeId, unidade, nomeSitio, onEstornado, onFechar }: {
  movimentoId: string;
  propriedadeId?: number | null;
  unidade?: string;
  nomeSitio?: (id: number) => string | undefined;
  onEstornado?: () => void;
  onFechar: () => void;
}) {
  const [movimento, setMovimento] = useState<MovimentoDTO | null>(null);
  const [relacionado, setRelacionado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [revisao, setRevisao] = useState(0);
  const [estornando, setEstornando] = useState(false);
  useEffect(() => {
    let vivo = true;
    setErro(null);
    listarMovimentos({ movimentoId: relacionado ?? movimentoId, propriedadeId }).then(pagina => {
      if (!pagina.itens[0]) throw new Error("Movimento não encontrado neste sítio.");
      if (vivo) setMovimento(pagina.itens[0]);
    }).catch((falha: unknown) => { if (vivo) setErro(falha instanceof Error ? falha.message : String(falha)); });
    return () => { vivo = false; };
  }, [movimentoId, propriedadeId, relacionado, revisao]);

  const m = movimento?.id === (relacionado ?? movimentoId) ? movimento : null;
  const baixa = m?.baixaManual;
  const estorno = m?.estornoBaixaManual;
  const autoria = baixa ?? estorno;
  const un = baixa ? rotuloUnidade(baixa.unidadeEstoque) : unidade;
  const quantidadeInformada = baixa && (baixa.unidadeInformada === "EMBALAGEM" && baixa.embalagem
    ? `${formatarQuantidade(baixa.quantidadeInformada)} ${rotuloEmbalagem({ ...baixa.embalagem, conteudo: baixa.embalagem.conteudoEstoque, unidadeConteudo: baixa.unidadeEstoque }, Number(baixa.quantidadeInformada))} de ${formatarQuantidade(baixa.embalagem.conteudoEstoque)} ${un}`
    : `${formatarQuantidade(baixa.quantidadeInformada)} ${un}`);
  function saldoRetirada(valor: string) {
    const r = m?.retiradaCaixa;
    if (!r) return "";
    const n = Math.round(Number(valor) * 1000) / Math.round(Number(r.fatorCaixa) * 1000);
    return r.quantidadeCaixas != null && Number.isInteger(n)
      ? `${formatarQuantidade(n)} ${nomeRotuloEmbalagem(r.rotuloEmbalagem ?? "caixa", n, true)}`
      : `${formatarQuantidade(valor)} ${un ?? ""}`;
  }
  const podeEstornar = !!m && (!!baixa || !!m.retiradaCaixa) && m.status === "CONFIRMADO" && !m.estorno && !!onEstornado && podeDarBaixaEstoque();

  return <>
    <DialogFinanceiro titulo={m ? `${TIPO[m.tipo]} #${m.seq} · ${m.produto}` : "Movimento de estoque"}
      eyebrow={m ? `${dataBR(m.data)} · ${rotuloOrigemMovimento(m)}` : ""}
      onClose={onFechar} className="sm:max-w-2xl"
      rodape={<div className="flex flex-wrap justify-end gap-3">
        {podeEstornar && <Button secondary onClick={() => setEstornando(true)}>{m?.retiradaCaixa ? "Estornar retirada" : "Estornar baixa"}</Button>}
        {m && <LinkInterno area="estoque" aparencia="botao-secundario" href={`/estoque/produtos/${m.produtoId}`}>Ver produto no estoque</LinkInterno>}
      </div>}>
      <div className="grid gap-5 p-5">
        <ErrorBox erro={erro} />
        {erro && <Button secondary className="justify-self-start" onClick={() => setRevisao(atual => atual + 1)}>Tentar novamente</Button>}
        {!m && !erro && <EsqueletoFichaCorpo />}
        {m && <>
          <dl className="grid gap-4 sm:grid-cols-3">
            <div><dt className="text-xs text-ink-3">Quantidade</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{quantidadeLancada(m, un)}</dd></div>
            {(!autoria || m.custoUnitario != null) && <div><dt className="text-xs text-ink-3">Custo unitário</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{custoLancado(m, un)}</dd></div>}
            {(!autoria || m.valorTotal != null) && <div><dt className="text-xs text-ink-3">Valor total</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{brl(m.valorTotal)}</dd></div>}
          </dl>
        {m.retiradaCaixa && <dl className="grid grid-cols-2 gap-4 rounded-lg bg-muted p-3 text-sm">
          <div><dt>Saldo antes da retirada</dt><dd className="font-semibold">{saldoRetirada(m.retiradaCaixa.saldoAnterior)}</dd></div>
          <div><dt>Saldo após a retirada</dt><dd className="font-semibold">{saldoRetirada(m.retiradaCaixa.saldo)}</dd></div>
        </dl>}
          <dl className="grid gap-x-6 gap-y-3 border-t border-border pt-4 text-sm sm:grid-cols-2">
            <DadoMovimento rotulo="Situação"><Pill tone={m.status === "CONFIRMADO" && !m.estorno ? "green" : "neutral"}>{m.estorno ? "Estornado" : m.status === "CONFIRMADO" ? "Confirmado" : "Revertido"}</Pill></DadoMovimento>
            <DadoMovimento rotulo="Origem">{rotuloOrigemMovimento(m)}{m.operacaoNumero != null && ` · operação #${m.operacaoNumero}`}</DadoMovimento>
            {baixa && <>
              <DadoMovimento rotulo="Data da baixa">{dataBR(m.data)}</DadoMovimento>
              <DadoMovimento rotulo="Informado como">{quantidadeInformada}</DadoMovimento>
              <DadoMovimento rotulo="Saldo após o movimento">{formatarQuantidade(baixa.saldoApos)} {un}</DadoMovimento>
              {baixa.modo === "POR_SITIO" && m.propriedadeId != null && <DadoMovimento rotulo="Sítio de origem">{nomeSitio?.(m.propriedadeId) ?? "Sítio indisponível"}</DadoMovimento>}
              {baixa.centroCusto && <DadoMovimento rotulo="Centro de custo">{baixa.centroCusto.nome}</DadoMovimento>}
              {baixa.motivoPerda && <DadoMovimento rotulo="Motivo da perda">{ROTULO_MOTIVO_PERDA[baixa.motivoPerda]}</DadoMovimento>}
              <DadoMovimento rotulo="Justificativa" largo>{baixa.justificativa}</DadoMovimento>
              {baixa.pessoaVinculada && <DadoMovimento rotulo="Pessoa vinculada">{baixa.pessoaVinculada}</DadoMovimento>}
            </>}
            {!baixa && m.fornecedor && <DadoMovimento rotulo="Fornecedor">{m.fornecedor}</DadoMovimento>}
            {!baixa && m.centrosCusto.length > 0 && <DadoMovimento rotulo="Centro de custo">{m.centrosCusto.map(c => c.nome).join(", ")}</DadoMovimento>}
            {!baixa && m.observacao && <DadoMovimento rotulo={estorno ? "Motivo do estorno" : "Observação"} largo>{m.observacao.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$3/$2/$1")}</DadoMovimento>}
            {autoria && <>
              <DadoMovimento rotulo="Registrado por">{autoria.registradoPor?.nome ?? "Indisponível"}</DadoMovimento>
              <DadoMovimento rotulo="Horário do registro">{horarioRegistro(autoria.registradoEm)}</DadoMovimento>
            </>}
          </dl>
          {!!m.partidas?.length && <section className="border-t border-border pt-4">
            <h3 className="text-sm font-semibold">Lotes de estoque</h3>
            <ul className="mt-2 divide-y divide-border rounded-lg border border-border text-sm">{m.partidas.map(p => <li key={p.partidaId} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 break-words">
                <strong className="font-medium">{p.nome || (!CODIGO_GERADO.test(p.codigo) ? p.codigo : "Lote do produto")}</strong>
                <span className="block text-xs text-ink-3">{p.validade ? `Validade ${dataBR(p.validade)}` : "Validade não informada"}</span>
              </span>
              <span className="tabular-nums">{formatarQuantidade(p.quantidade)}{un && ` ${un}`}</span>
            </li>)}</ul>
          </section>}
          {(baixa || m.retiradaCaixa) && m.estorno && <Button secondary className="justify-self-start" onClick={() => setRelacionado(m.estorno!.id)}>Ver estorno</Button>}
          {estorno && m.reversaoDeId && <Button secondary className="justify-self-start" onClick={() => setRelacionado(m.reversaoDeId)}>Ver baixa original</Button>}
          {m.status === "REVERTIDO" && !baixa && <p className="rounded-lg bg-muted p-3 text-sm">Este movimento foi revertido e não conta mais no saldo.</p>}
        </>}
      </div>
    </DialogFinanceiro>
    {estornando && m && (baixa || m.retiradaCaixa) && <EstornoBaixa movimento={m} onFechar={() => setEstornando(false)} onSalvo={() => {
      setEstornando(false); setRevisao(atual => atual + 1); onEstornado?.();
    }} />}
  </>;
}

function EstornoBaixa({ movimento, onFechar, onSalvo }: { movimento: MovimentoDTO; onFechar: () => void; onSalvo: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string>();
  const [salvando, setSalvando] = useState(false);
  const enviando = useRef(false);
  const motivoRef = useRef<HTMLTextAreaElement>(null);

  async function confirmar() {
    if (enviando.current) return;
    if (motivo.trim().length < 5) {
      setErro("Escreva um motivo com pelo menos 5 caracteres.");
      motivoRef.current?.focus();
      return;
    }
    enviando.current = true;
    setSalvando(true);
    setErro(undefined);
    try {
      await estornarBaixaEstoque(movimento.id, motivo.trim(), movimento.propriedadeId ?? null);
      onSalvo();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  }

  return <PainelCadastro aberto camada="sobreDetalhe" compacto titulo={movimento.retiradaCaixa ? "Estornar retirada" : "Estornar baixa"} subtitulo={movimento.produto} bloqueado={salvando} onFechar={onFechar}
    rodape={fechar => <><Button secondary onClick={fechar} disabled={salvando}>Cancelar</Button><Button danger type="submit" form="estornar-baixa" carregando={salvando}>Confirmar estorno</Button></>}>
    <form id="estornar-baixa" noValidate className="grid gap-3" onSubmit={evento => { evento.preventDefault(); void confirmar(); }}>
      <p className="text-sm">O estorno devolve a quantidade ao estoque e mantém a baixa original no histórico.</p>
      <CampoFormulario id="estorno-motivo" rotulo="Motivo do estorno" obrigatorio erro={erro}>{props =>
        <textarea {...props} ref={motivoRef} required disabled={salvando} maxLength={500} rows={3} className={classeInput} value={motivo}
          onChange={evento => { setMotivo(evento.target.value); setErro(undefined); }} />
      }</CampoFormulario>
    </form>
  </PainelCadastro>;
}
