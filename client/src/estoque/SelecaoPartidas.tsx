import { AjudaCampo } from "@/components/Dica";
import { SelectCampo } from "@/financeiro/SelectCampo";
import { useEffect, useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { ConfirmacaoCiencia } from "../components/ConfirmacaoCiencia";
import { Button, ErrorBox, hoje, dataBR } from "../financeiro/financeiro-ui";
import { classeInput } from "../financeiro/PainelCadastro";
import { listarPartidasNutricionais, type PartidaNutricional } from "../pecuaria/rebanho/nutricao/api";
import { previaLoteProduto } from "./api";
import { EsqueletoLinhas } from "../components/Esqueleto";
import { DatePicker } from "../components/DatePicker";
import { caixasDisponiveis, rotuloCaixas } from "./retiradaCaixas";
export type DistribuicaoPartida = { partidaId?: string; codigo?: string; nome?: string; validade?: string | null; cienciaValidadeDesconhecida?: boolean; quantidade: string };
export const nomeLoteProduto = (p: Pick<PartidaNutricional, "nome" | "codigo" | "origemRastreio">) => p.nome || (p.origemRastreio === "LEGADO_NAO_IDENTIFICADO" ? "Estoque sem validade informada" : p.codigo);
export class ErroDistribuicaoPartidas extends Error {
  constructor(mensagem: string, public campo = "") { super(mensagem); }
}
export function conferirDistribuicaoPartidas(valor: DistribuicaoPartida[], quantidade: number, saida: boolean, quantidadeInteira = false) {
  const invalida = valor.findIndex((p) => !Number.isFinite(Number(p.quantidade)) || !(Number(p.quantidade) > 0));
  if (!valor.length || invalida >= 0) throw new ErroDistribuicaoPartidas("Informe a quantidade de cada lote.", `${Math.max(0, invalida)}.quantidade`);
  const fracionada = quantidadeInteira ? valor.findIndex((p) => !Number.isInteger(Number(p.quantidade))) : -1;
  if (fracionada >= 0) throw new ErroDistribuicaoPartidas("Informe uma quantidade inteira de embalagens para cada lote.", `${fracionada}.quantidade`);
  const soma = valor.reduce((s, p) => s + Number(p.quantidade), 0);
  if (Math.round(soma * 1000) !== Math.round(Math.abs(quantidade) * 1000)) throw new ErroDistribuicaoPartidas(`A soma dos lotes deve conferir com a quantidade do movimento: esperado ${Math.abs(quantidade).toLocaleString("pt-BR")}; soma informada ${soma.toLocaleString("pt-BR")}.`);
  const semLote = valor.findIndex((p) => !p.partidaId);
  if (saida && semLote >= 0) throw new ErroDistribuicaoPartidas("Selecione o lote de cada quantidade.", `${semLote}.partidaId`);
  const semValidade = valor.findIndex((p) => !p.partidaId && (p.validade === undefined || p.validade === ""));
  if (!saida && semValidade >= 0) throw new ErroDistribuicaoPartidas("Informe a data de validade ou desligue Informar validade.", `${semValidade}.validade`);
  const semCiencia = valor.findIndex((p) => p.validade === null && !p.cienciaValidadeDesconhecida);
  if (saida && semCiencia >= 0) throw new ErroDistribuicaoPartidas("Confirme a ciência da validade não informada antes de continuar.", `${semCiencia}.cienciaValidadeDesconhecida`);
}
export function sugerirPorValidade(lotes: Pick<PartidaNutricional, "id" | "validade" | "saldo">[], total: number, data: string, fator?: string): DistribuicaoPartida[] {
  let restante = Math.round(total * 1000);
  const linhas: DistribuicaoPartida[] = [];
  const elegiveis = lotes.filter(p => p.validade && p.validade.slice(0, 10) >= data)
    .sort((a, b) => a.validade!.localeCompare(b.validade!));
  for (const lote of elegiveis) {
    const saldo = fator ? caixasDisponiveis(lote.saldo, fator) : Number(lote.saldo);
    const quantidade = Math.min(restante, Math.round(saldo * 1000));
    if (quantidade <= 0) continue;
    linhas.push({ partidaId: lote.id, validade: lote.validade!.slice(0, 10), quantidade: String(quantidade / 1000), cienciaValidadeDesconhecida: false });
    restante -= quantidade;
    if (!restante) break;
  }
  if (restante > 0) linhas.push({ quantidade: String(restante / 1000) });
  return linhas;
}

export function SelecaoPartidas({ somenteLotesElegiveis, sugerirDistribuicao, rotuloEmbalagem, produtoId, propriedadeId, dataFato, quantidade, unidade, fatorCaixa, quantidadeInteira = false, saida, valor, onChange, campo = "partidas", erroValidacao, compacto = false, deEstoque = false }: { somenteLotesElegiveis?: boolean; sugerirDistribuicao?: boolean; rotuloEmbalagem?: (n: number) => string; produtoId: string; propriedadeId?: number | null; dataFato?: string; quantidade?: string; unidade?: string; fatorCaixa?: string; quantidadeInteira?: boolean; saida: boolean; valor: DistribuicaoPartida[]; onChange: (p: DistribuicaoPartida[]) => void; campo?: string; erroValidacao?: { campo: string; mensagem: string }; compacto?: boolean; /** Nas telas do rebanho, "lote" também é o grupo de animais: qualifica como lote de estoque. */ deEstoque?: boolean }) {
  const lote = deEstoque ? "lote de estoque" : "lote", lotes = deEstoque ? "lotes de estoque" : "lotes";
  const Lote = lote[0].toUpperCase() + lote.slice(1), Lotes = lotes[0].toUpperCase() + lotes.slice(1);
  const [partidas, setPartidas] = useState<PartidaNutricional[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [revisao, setRevisao] = useState(0);
  const [previas, setPrevias] = useState<Record<string, PartidaNutricional | null>>({});
  const contextoCiencia = `${produtoId}:${propriedadeId ?? "todos"}:${dataFato ?? "hoje"}`;
  const contextoAnterior = useRef(contextoCiencia);
  useEffect(() => {
    if (contextoAnterior.current === contextoCiencia) return;
    contextoAnterior.current = contextoCiencia;
    if (valor.some((v) => v.cienciaValidadeDesconhecida)) onChange(valor.map((v) => ({ ...v, cienciaValidadeDesconhecida: false })));
  }, [contextoCiencia, valor, onChange]);
  const validades = [...new Set(valor.filter((v) => v.validade === null || !!v.validade).map((v) => v.validade ?? "nao-informada"))].sort().join(",");
  useEffect(() => {
    let vivo = true; setPrevias({});
    if (saida || !validades) return;
    Promise.all(validades.split(",").map(async (v) => [v, (await previaLoteProduto(produtoId, v === "nao-informada" ? null : v)).existente] as const))
      .then((r) => { if (vivo) setPrevias(Object.fromEntries(r)); })
      .catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [produtoId, saida, validades, revisao]);
  useEffect(() => { let vivo = true; setPartidas([]); setCarregando(true); listarPartidasNutricionais(produtoId, saida ? propriedadeId : null).then((p) => { if (vivo) { setPartidas(p); setErro(null); } }).catch((e: unknown) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); }).finally(() => { if (vivo) setCarregando(false); }); return () => { vivo = false; }; }, [produtoId, propriedadeId, saida, revisao]);
  useEffect(() => {
    if (!valor.length) onChange([saida ? { quantidade: quantidade ?? "" } : { quantidade: quantidade ?? "", validade: null }]);
    else if (valor.length === 1 && quantidade != null && valor[0].quantidade !== quantidade) onChange([{ ...valor[0], quantidade }]);
  }, [valor, quantidade, onChange]);
  const [editandoDistribuicao, setEditandoDistribuicao] = useState(false);
  const ultimaSugestao = useRef("");
  useEffect(() => {
    if (!sugerirDistribuicao || !saida || !partidas.length || carregando || !quantidade) return;
    const chave = JSON.stringify([contextoCiencia, quantidade, fatorCaixa, revisao]);
    if (ultimaSugestao.current === chave) return;
    ultimaSugestao.current = chave;
    setEditandoDistribuicao(false);
    onChange(sugerirPorValidade(partidas, Number(quantidade), dataFato || hoje(), fatorCaixa));
  }, [sugerirDistribuicao, saida, partidas, carregando, quantidade, contextoCiencia, fatorCaixa, revisao, dataFato, onChange]);
  const elegiveis = sugerirDistribuicao || somenteLotesElegiveis ? partidas.filter(p => Number(p.saldo) > 0 && (!p.validade || p.validade.slice(0, 10) >= (dataFato || hoje()))) : partidas;
  const lotesComSaldo = fatorCaixa ? elegiveis.filter(p => caixasDisponiveis(p.saldo, fatorCaixa) > 0) : elegiveis;
  const exibirEmbalagens = (n: number) => rotuloEmbalagem ? `${n.toLocaleString("pt-BR")} ${rotuloEmbalagem(n)}` : rotuloCaixas(n);
  const sugerida = lotesComSaldo.filter((p) => Number(p.saldo) > 0 && p.validade && p.validade.slice(0, 10) >= (dataFato || hoje())).sort((a, b) => (a.validade ?? "").localeCompare(b.validade ?? ""))[0];
  function alterar(i: number, patch: Partial<DistribuicaoPartida>) { onChange(valor.map((v, j) => i === j ? { ...v, ...patch } : v)); }
  function selecionar(i: number, id: string) {
    const p = partidas.find((l) => l.id === id);
    alterar(i, { partidaId: id || undefined, validade: p?.validade?.slice(0, 10) ?? null, cienciaValidadeDesconhecida: false });
  }
  const comErro = !!erroValidacao;
  // Na entrada, a validade é opcional: desligado, o item inteiro vai para o lote sem validade informada.
  const informarValidade = !saida && !(valor.length <= 1 && (valor[0]?.validade ?? null) === null);
  const loteSemValidade = previas["nao-informada"];
  const descricaoToggle = informarValidade ? "O mesmo produto e a mesma validade compartilham o lote."
    : loteSemValidade === undefined ? "Sem validade, a entrada vai para o lote sem validade informada."
    : loteSemValidade ? `Sem validade, a entrada será somada ao lote ${nomeLoteProduto(loteSemValidade)}.` : "Sem validade, a entrada criará o lote sem validade informada.";
  const alternarValidade = (ligar: boolean) => onChange([{ quantidade: quantidade ?? valor[0]?.quantidade ?? "", validade: ligar ? "" : null }]);
  const erroDeLinha = erroValidacao?.campo.startsWith(`${campo}.`) ? erroValidacao.campo.slice(campo.length + 1).split(".")[0] : undefined;
  const mensagemErro = erroValidacao && <p id={`erro-${campo}`} role="alert" tabIndex={-1} className="flex items-start gap-1.5 text-sm font-semibold text-destructive outline-none"><CircleAlert size={16} className="mt-px shrink-0" aria-hidden /><span>{erroValidacao.mensagem}</span></p>;
  if (sugerirDistribuicao && !editandoDistribuicao && !carregando && !erro && !erroValidacao &&
      valor.length > 0 && valor.every(v => v.partidaId && v.validade)) {
    return <section className="grid gap-2 border-t pt-3 text-sm" aria-label="Distribuição por validade">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>Distribuição por validade</strong>
        <Button secondary className="min-h-8 px-3 py-1 text-sm" onClick={() => setEditandoDistribuicao(true)}>Editar distribuição</Button>
      </div>
      {valor.map(v => {
        const partida = partidas.find(p => p.id === v.partidaId);
        if (!partida) return null;
        const formatar = (n: number) => fatorCaixa ? exibirEmbalagens(n) : `${n.toLocaleString("pt-BR")} ${unidade}`;
        return <div key={v.partidaId} className="flex items-center justify-between gap-2">
          <div><strong>{dataBR(v.validade!)} · {nomeLoteProduto(partida)}</strong>
            <div className="text-muted-foreground">Disponível: {formatar(fatorCaixa ? caixasDisponiveis(partida.saldo, fatorCaixa) : Number(partida.saldo))}</div>
          </div>
          <strong className="whitespace-nowrap">{formatar(Number(v.quantidade))}</strong>
        </div>;
      })}
    </section>;
  }
  return <fieldset id={`campo-${campo}`} tabIndex={-1} aria-invalid={comErro || undefined} aria-describedby={comErro ? `erro-${campo}` : undefined} className={`mt-3 grid gap-3 outline-none ${compacto ? "border-t pt-3" : saida ? "rounded-lg border p-3" : "rounded-lg"} ${comErro ? saida || compacto ? "border-red-400 ring-2 ring-red-200" : "ring-2 ring-red-200 ring-offset-4" : "border-border"}`}><legend className={saida ? "px-1 text-sm font-semibold" : "sr-only"}>{Lotes} por validade<AjudaCampo rotulo="Ajuda: agrupamento dos lotes" texto={<>O mesmo produto e a mesma validade compartilham o lote, independentemente do fornecedor.</>} /></legend><ErrorBox erro={erro} />{!saida && <ConfirmacaoCiencia id={`${campo}-informar-validade`} checked={informarValidade} onChange={alternarValidade} descricao={descricaoToggle}><span className="font-semibold">Informar validade</span></ConfirmacaoCiencia>}{carregando && <EsqueletoLinhas label={`Carregando ${lotes}`} linhas={2} />}
    {erro && <Button secondary onClick={() => setRevisao((r) => r + 1)}>Tentar novamente</Button>}
    {saida && !carregando && !erro && !lotesComSaldo.length && <p className="text-sm">{fatorCaixa ? "Nenhum lote tem saldo para uma embalagem inteira." : `Sem ${lotes} disponíveis. Confira as entradas do produto no Estoque.`}</p>}

    {saida && sugerida && <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span>Vencimento mais próximo: <strong>{nomeLoteProduto(sugerida)}</strong> · {dataBR(sugerida.validade!)}.</span>
      {/* A escolha continua explícita: um clique registra a sugestão; a seleção automática só vale quando autorizada nas configurações. */}
      {valor.length === 1 && valor[0].partidaId !== sugerida.id && <Button secondary className="min-h-8 px-3 py-1 text-sm" onClick={() => selecionar(0, sugerida.id)}>Usar este {lote}</Button>}
    </p>}
    {(saida || informarValidade) && <div className={saida ? "contents" : "grid gap-3 border-l-[3px] border-border pl-4"}>{valor.map((v, i) => {
      const existente = v.validade !== undefined ? previas[v.validade ?? "nao-informada"] : undefined;
      const erroLinha = erroValidacao?.campo.startsWith(`${campo}.${i}.`);
      return <div key={i} id={`campo-${campo}.${i}`} tabIndex={-1} aria-invalid={erroLinha || undefined} aria-describedby={erroLinha ? `erro-${campo}` : undefined} className={`grid gap-2 outline-none ${compacto || !saida ? "sm:grid-cols-2" : "rounded-lg border p-3"} ${!saida && i > 0 ? "border-t pt-3" : ""} ${erroLinha ? "border-red-400 ring-2 ring-red-200" : "border-border"}`}>
        {saida ? <><label className="text-sm">{Lote}<SelectCampo aria-label={`${Lote} ${i + 1}`} aria-invalid={erroValidacao?.campo === `${campo}.${i}.partidaId` || undefined} aria-describedby={erroValidacao?.campo === `${campo}.${i}.partidaId` ? `erro-${campo}` : undefined} required className={classeInput} value={v.partidaId ?? ""} onValueChange={(valorSelecionado) => selecionar(i, valorSelecionado)}><option value="">Selecione um {lote}</option>{lotesComSaldo.map((p) => <option key={p.id} value={p.id}>{nomeLoteProduto(p)} · saldo {fatorCaixa ? exibirEmbalagens(caixasDisponiveis(p.saldo, fatorCaixa)) : `${Number(p.saldo).toLocaleString("pt-BR")} ${unidade ?? ""}`} · validade {p.validade ? dataBR(p.validade) : "não informada"}</option>)}</SelectCampo></label>
          {v.partidaId && v.validade === null && <ConfirmacaoCiencia id={`ciencia-${campo}-${i}`} obrigatorio erro={erroValidacao?.campo === `${campo}.${i}.cienciaValidadeDesconhecida` ? erroValidacao.mensagem : undefined} checked={v.cienciaValidadeDesconhecida ?? false} onChange={(confirmado) => alterar(i, { cienciaValidadeDesconhecida: confirmado })}>Estou ciente de que a validade deste {lote} não foi informada.</ConfirmacaoCiencia>}</>
          : <><label className="text-sm">Data de validade *<DatePicker className="mt-1.5" aria-label={`Validade do lote ${i + 1}`} aria-invalid={erroValidacao?.campo === `${campo}.${i}.validade` || undefined} aria-describedby={erroValidacao?.campo === `${campo}.${i}.validade` ? `erro-${campo}` : undefined} required value={v.validade ?? ""} onChange={(valor) => alterar(i, { partidaId: undefined, validade: valor })} /></label>
            {!existente && <label className="text-sm">Nome do lote (opcional)<input aria-label={`Nome do lote ${i + 1}`} aria-invalid={erroValidacao?.campo === `${campo}.${i}.nome` || undefined} aria-describedby={erroValidacao?.campo === `${campo}.${i}.nome` ? `erro-${campo}` : undefined} maxLength={160} value={v.nome ?? ""} onChange={(e) => alterar(i, { nome: e.target.value.trim() ? e.target.value : undefined })} className={classeInput} /></label>}
            {v.validade !== undefined && v.validade !== "" && <p className="text-sm sm:col-span-2">{existente === undefined ? "Conferindo o lote desta validade…" : existente ? `Esta entrada será somada ao lote ${nomeLoteProduto(existente)}.` : "Esta entrada criará um lote para esta validade."}</p>}
          </>}
        {!((compacto || !saida) && valor.length === 1 && quantidade != null) && <label className="text-sm">Quantidade {unidade && `(${unidade})`}<input aria-label={`Quantidade do ${lote} ${i + 1}`} aria-invalid={erroValidacao?.campo === `${campo}.${i}.quantidade` || undefined} aria-describedby={erroValidacao?.campo === `${campo}.${i}.quantidade` ? `erro-${campo}` : undefined} required type="number" min={quantidadeInteira ? "1" : "0.001"} step={quantidadeInteira ? "1" : "0.001"} readOnly={valor.length === 1 && quantidade != null} value={v.quantidade} onChange={(e) => alterar(i, { quantidade: e.target.value })} className={classeInput} /></label>}
        {valor.length > 1 && <Button secondary onClick={() => onChange(valor.filter((_, j) => i !== j))}>Remover {lote}</Button>}
        {erroDeLinha === String(i) && erroValidacao?.campo !== `${campo}.${i}.cienciaValidadeDesconhecida` && mensagemErro}
      </div>;
    })}
    <Button secondary className={compacto || !saida ? "justify-self-start" : undefined} onClick={() => onChange([...valor, saida ? { quantidade: "" } : { quantidade: "", validade: "" }])}>{valor.length <= 1 ? saida ? `Dividir entre ${lotes}` : "Recebimento com validades diferentes" : `Adicionar outro ${lote}`}</Button>{valor.length > 1 && <p className="text-sm text-ink-3">A soma deve conferir com {quantidade ?? "a quantidade do movimento"} {unidade ?? ""}. Linhas com a mesma validade serão somadas.</p>}</div>}
    {erroDeLinha === undefined && mensagemErro}
  </fieldset>;
}
