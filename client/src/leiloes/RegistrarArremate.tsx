// Registrar arremate (mockup aprovado: docs/design/condominio/mockup-v1/index.html).
// O valor entra como o leilão anuncia (lance por parcela × parcelas + comissão). Com condomínio, o rateio
// acumulado (lib/rateio, espelho do servidor) mostra a parte de cada sócio; o servidor recalcula ao gravar.
import { ArrowRight, ArrowUpDown, Gavel, PawPrint, Users, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { DatePicker } from "@/components/DatePicker";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { getHojeISO } from "@/lib/hoje";
import { CAMPO, SELECT } from "../financeiro/CamposOperacao";
import { brl, Button, ErrorBox } from "../financeiro/financeiro-ui";
import { SelectCampo } from "../financeiro/SelectCampo";
import { LeiloesApiError, registrarArremate as registrarApi, type CampoProposta, type CotaEnvio, type OpcoesLeiloes, type OrigemCampo, type RegistrarArremateEnvio } from "./api";
import { dividirIgualmente, fecharSoma, percentualEmUnidades, ratearParcelasAcumulado, UM_INTEIRO, type CotaRateio } from "./lib/rateio";

export type EstadoInicialArremate = {
  leilao?: Partial<{ nome: string; data: string; lote: string; leiloeiraId: string; vendedorId: string }>;
  animal?: Partial<{ nome: string; brinco: string; sexo: "F" | "M"; dataNascimento: string; registro: string }>;
  /** Lote de genética lido pela caixa de arremates. */
  objeto?: "ANIMAL" | "PRENHEZ" | "ASPIRACAO" | "EMBRIOES";
  genetica?: Partial<{ doadora: string; doadoraRegistro: string; touro: string; touroRegistro: string; previsao: string; sexoPrevisto: "F" | "M"; dataPrevista: string; laboratorio: string; quantidade: string; estado: "VITRIFICADO" | "FRESCO" }>;
  lance?: Partial<{ valorParcela: string; parcelas: string; comissaoPct: string }>;
  socios?: { parceiroId: string; percentual: string }[];
  nossaParte?: string;
  centroCustoId?: string;
  pagamento?: { comissaoVencimento?: string; grupos?: GrupoParcelas[] };
};

export type GrupoParcelas = { quantidade: number; vencimento: string; mensal: boolean };
type LinhaGrupo = { chave: number; quantidade: string; vencimento: string; mensal: boolean };

type LinhaSocio = { chave: number; parceiroId: string; texto: string; valor: string };
let proximaChave = 1;
const linha = (parceiroId = "", percentual = ""): LinhaSocio => ({ chave: proximaChave++, parceiroId, texto: percentual, valor: percentual });
const exibir = (canonico: string) => Number(canonico).toLocaleString("pt-BR", { maximumFractionDigits: 4, useGrouping: false });
const unidades = (texto: string): bigint | null => { try { return texto.trim() ? percentualEmUnidades(texto) : null; } catch { return null; } };
const pctTexto = (u: bigint) => `${(Number(u) / 1e10).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;
const somarMeses = (iso: string, meses: number) => { const [a, m, d] = iso.split("-").map(Number); const dt = new Date(Date.UTC(a, m - 1 + meses, d)); return dt.toISOString().slice(0, 10); };
const somarDiasCorridos = (iso: string, dias: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
let proximoGrupo = 1;
/** Padrão dos leilões de elite: 2 à vista + 2/30 + 2/60 + 2/90 + 2/120 + o restante mensal a partir de 150 dias. */
export function planoPadraoLeilao(dataLeilao: string, parcelas: number): GrupoParcelas[] {
  const fixos = [0, 30, 60, 90, 120].map((dias) => ({ quantidade: 2, vencimento: somarDiasCorridos(dataLeilao, dias), mensal: false }));
  const usados: GrupoParcelas[] = [];
  let restante = parcelas;
  for (const g of fixos) { if (restante <= 0) break; const q = Math.min(g.quantidade, restante); usados.push({ ...g, quantidade: q }); restante -= q; }
  if (restante > 0) usados.push({ quantidade: restante, vencimento: somarDiasCorridos(dataLeilao, 150), mensal: true });
  return usados;
}

function Secao({ icone: Icone, titulo, acao, children }: { icone: typeof Gavel; titulo: string; acao?: React.ReactNode; children: React.ReactNode }) {
  return <section className="lei-secao">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h3 className="flex items-center gap-3 text-sm font-semibold text-ink"><span className="fin-section-icon fin-form-icon"><Icone aria-hidden /></span>{titulo}</h3>
      {acao}
    </div>
    {children}
  </section>;
}

const TEXTO_ORIGEM: Record<OrigemCampo, string> = { lido: "lido do documento", conferir: "conferir", faltando: "faltando" };

export function RegistrarArremate({ opcoes, sitioNome, inicial = {}, origens, propostaId, bloqueio, acaoExtra, compacto = false, registrar = registrarApi, onConcluir, onCancelar }: {
  opcoes: OpcoesLeiloes;
  sitioNome: string;
  inicial?: EstadoInicialArremate;
  /** Conferência de proposta: de onde veio cada campo (etiqueta ao lado do rótulo). */
  origens?: Partial<Record<CampoProposta, OrigemCampo>>;
  /** Proposta da caixa de arremates: vai junto no registro e é marcada como registrada. */
  propostaId?: string;
  /** Motivo que impede registrar (pendências da conferência). */
  bloqueio?: string | null;
  acaoExtra?: React.ReactNode;
  /** Uma coluna só (o resumo vai abaixo): usado na conferência, que já tem o documento ao lado. */
  compacto?: boolean;
  registrar?: (envio: RegistrarArremateEnvio) => Promise<{ arremateId: string; operacaoId: string; condominioId: string | null }>;
  onConcluir: (r: { arremateId: string; condominioId: string | null }) => void;
  onCancelar: () => void;
}) {
  const hoje = getHojeISO();
  const [leilao, setLeilao] = useState({ nome: "", data: hoje, lote: "", leiloeiraId: "", vendedorId: "", ...inicial.leilao });
  const [animal, setAnimal] = useState({ nome: "", brinco: "", sexo: "F" as "F" | "M", dataNascimento: "", registro: "", ...inicial.animal });
  // O que foi arrematado: o animal ou uma prenhez (ativo de genética, ver docs/pecuaria/planos/ativos-geneticos.md).
  const [objeto, setObjeto] = useState<"ANIMAL" | "PRENHEZ" | "ASPIRACAO" | "EMBRIOES">(inicial.objeto ?? "ANIMAL");
  const [prenhez, setPrenhez] = useState({ doadora: "", doadoraRegistro: "", touro: "", touroRegistro: "", previsao: "", sexoPrevisto: "" as "" | "F" | "M", receptoraOnde: "FORA" as "FORA" | "SITIO", receptoraCom: "", receptoraBrinco: "", receptoraNascimento: "", dataPrevista: "", laboratorio: "", quantidade: "", estado: "VITRIFICADO" as "VITRIFICADO" | "FRESCO", ...inicial.genetica });
  const [lance, setLance] = useState({ valorParcela: "", parcelas: "30", comissaoPct: "0", ...inicial.lance });
  const [dono, setDono] = useState<"nos" | "condominio">(inicial.socios?.length ? "condominio" : "nos");
  const [nossa, setNossa] = useState(() => linha("", inicial.nossaParte ?? "50"));
  const [socios, setSocios] = useState<LinhaSocio[]>(() => inicial.socios?.map((s) => linha(s.parceiroId, s.percentual)) ?? [linha()]);
  const [onde, setOnde] = useState<"SITIO" | "FORA">("SITIO");
  const [custodianteId, setCustodianteId] = useState("");
  const [pagamento, setPagamento] = useState({ primeiroVencimento: somarMeses(hoje, 1), comissaoVencimento: inicial.pagamento?.comissaoVencimento ?? hoje, frequencia: "MENSAL" as "MENSAL" | "SEMANAL" });
  const [centroCustoId, setCentroCustoId] = useState(inicial.centroCustoId ?? "");
  const [modoParcelas, setModoParcelas] = useState<"iguais" | "grupos">(inicial.pagamento?.grupos?.length ? "grupos" : "iguais");
  const [grupos, setGrupos] = useState<LinhaGrupo[]>(() => (inicial.pagamento?.grupos ?? []).map((g) => ({ chave: proximoGrupo++, quantidade: String(g.quantidade), vencimento: g.vencimento, mensal: g.mensal })));
  const [enviando, setEnviando] = useState(false);
  // Uma chave por formulário: reenvio (clique duplo, rede instável) devolve o mesmo arremate em vez de duplicar.
  const [chave] = useState(() => crypto.randomUUID());
  const [erro, setErro] = useState<string | null>(null);

  const leiloeiras = opcoes.parceiros.filter((p) => p.papeis.includes("FORNECEDOR"));
  // Etiqueta de origem do campo (só na conferência de proposta).
  const etq = (campo: CampoProposta) => { const o = origens?.[campo]; return o ? <span className={`lei-origem ${o}`}>{TEXTO_ORIGEM[o]}</span> : null; };
  const condominio = dono === "condominio";
  // "Com outro sócio ou terceiro" só existe no condomínio: em "Só nós" o animal vem sempre para o sítio.
  const destino: "SITIO" | "FORA" = condominio ? onde : "SITIO";
  const ehPrenhez = objeto === "PRENHEZ";
  const ehGenetica = objeto !== "ANIMAL";
  const qtdEmbrioes = Number.parseInt(prenhez.quantidade, 10) || 0;
  const prenhezOk = !!(prenhez.doadora.trim() && (objeto === "ASPIRACAO"
    || (prenhez.touro.trim() && (objeto === "EMBRIOES" ? qtdEmbrioes > 0
      : prenhez.previsao && (prenhez.receptoraOnde === "FORA" ? prenhez.receptoraCom : prenhez.receptoraBrinco.trim() && prenhez.receptoraNascimento)))));
  const genitorNovo = (nome: string, registro: string) => ({ novo: { nome: nome.trim(), registro: registro.trim() || null } });

  const calculo = useMemo(() => {
    const lanceCentavos = Math.round(Number(lance.valorParcela || 0) * 100);
    const parcelas = Math.max(0, Math.floor(Number(lance.parcelas || 0)));
    const comissao = Math.round((lanceCentavos * parcelas * Number(lance.comissaoPct || 0)) / 100);
    const nota = lanceCentavos * parcelas + comissao;
    const linhas = condominio ? [nossa, ...socios] : [nossa];
    const us = condominio ? linhas.map((l) => unidades(l.valor)) : [UM_INTEIRO];
    const soma = us.reduce<bigint>((s, u) => s + (u ?? 0n), 0n);
    const completo = !condominio || (us.every((u) => u != null && u > 0n) && socios.every((s) => s.parceiroId));
    // A tela mostra 4 casas: diferença de arredondamento (até 0,0001%) vai para o último sócio.
    const fechado = condominio && socios.length ? fecharSoma(linhas.map((l) => l.valor || "0"), socios.length) : { fecha: !condominio, valores: ["100"] };
    const fecha = fechado.fecha;
    const finais = fechado.valores;
    const cotas: CotaRateio[] = condominio ? finais.map((v, i) => ({ percentual: v, propria: i === 0 })) : [{ percentual: "100", propria: true }];
    const valores = [...(comissao > 0 ? [comissao] : []), ...Array<number>(parcelas).fill(lanceCentavos)];
    const matriz = fecha && valores.length ? ratearParcelasAcumulado(valores, cotas) : null;
    const partes = matriz ? cotas.map((_, i) => matriz.reduce((s, l) => s + l[i], 0)) : us.map((u) => Math.floor((nota * Number(u ?? 0n)) / Number(UM_INTEIRO)));
    const nossas = matriz ? matriz.map((l) => l[0]) : [];
    return { lanceCentavos, parcelas, comissao, nota, soma, fecha, completo, partes, nossas, finais };
  }, [lance, condominio, nossa, socios]);

  const nossaTotal = calculo.partes[0] ?? 0;
  const somaGrupos = grupos.reduce((s, g) => s + (Number.parseInt(g.quantidade, 10) || 0), 0);
  const gruposOk = modoParcelas === "iguais" || (grupos.length > 0 && somaGrupos === calculo.parcelas && grupos.every((g) => (Number.parseInt(g.quantidade, 10) || 0) > 0 && g.vencimento));
  const podeRegistrar = gruposOk && !!(leilao.nome.trim() && leilao.lote.trim() && leilao.leiloeiraId && centroCustoId && calculo.lanceCentavos > 0 && calculo.parcelas > 0
    && (ehGenetica ? prenhezOk : animal.nome.trim() && (destino === "FORA" ? custodianteId : animal.brinco.trim() && animal.dataNascimento))
    && calculo.fecha && calculo.completo && !enviando && !bloqueio);

  const dividir = () => {
    const partes = dividirIgualmente(socios.length + 1);
    setNossa({ ...nossa, valor: partes[0], texto: exibir(partes[0]) });
    setSocios(socios.map((s, i) => ({ ...s, valor: partes[i + 1], texto: exibir(partes[i + 1]) })));
  };

  async function enviar() {
    setErro(null); setEnviando(true);
    const cotas: CotaEnvio[] | null = condominio ? [{ propria: true, percentual: calculo.finais[0] }, ...socios.map((s, i) => ({ parceiroId: s.parceiroId, percentual: calculo.finais[i + 1] }))] : null;
    const envio: RegistrarArremateEnvio = {
      chave,
      ...(propostaId ? { propostaId } : {}),
      leilao: { nome: leilao.nome.trim(), data: leilao.data, lote: leilao.lote.trim(), leiloeiraId: leilao.leiloeiraId, vendedorId: leilao.vendedorId || null },
      ...(objeto === "ASPIRACAO" ? {
        ativo: {
          tipo: "ASPIRACAO" as const,
          doadora: genitorNovo(prenhez.doadora, prenhez.doadoraRegistro),
          touro: prenhez.touro.trim() ? genitorNovo(prenhez.touro, prenhez.touroRegistro) : null,
          dataPrevista: prenhez.dataPrevista || null,
          local: prenhez.laboratorio.trim() || null,
        },
      } : objeto === "EMBRIOES" ? {
        ativo: {
          tipo: "EMBRIOES" as const,
          doadora: genitorNovo(prenhez.doadora, prenhez.doadoraRegistro),
          touro: genitorNovo(prenhez.touro, prenhez.touroRegistro),
          quantidade: qtdEmbrioes,
          estado: prenhez.estado,
          local: prenhez.laboratorio.trim() || null,
        },
      } : ehPrenhez ? {
        ativo: {
          tipo: "PRENHEZ" as const,
          doadora: genitorNovo(prenhez.doadora, prenhez.doadoraRegistro),
          touro: genitorNovo(prenhez.touro, prenhez.touroRegistro),
          previsaoParto: prenhez.previsao,
          sexoPrevisto: prenhez.sexoPrevisto || null,
          receptora: prenhez.receptoraOnde === "FORA"
            ? { onde: "FORA" as const, custodianteId: prenhez.receptoraCom }
            : { onde: "SITIO" as const, dados: { brinco: prenhez.receptoraBrinco.trim(), sexo: "F" as const, dataNascimento: prenhez.receptoraNascimento, aptidao: "REPRODUCAO" as const } },
        },
      } : {
        animal: destino === "FORA"
          ? { destino: "FORA" as const, custodianteId, nome: animal.nome.trim(), sexo: animal.sexo, registro: animal.registro.trim() || null }
          : { destino: "SITIO" as const, registro: animal.registro.trim() || null, dados: { brinco: animal.brinco.trim(), nome: animal.nome.trim() || null, sexo: animal.sexo, dataNascimento: animal.dataNascimento, aptidao: "REPRODUCAO" as const } },
      }),
      lance: { valorParcela: calculo.lanceCentavos / 100, parcelas: calculo.parcelas, comissaoPct: Number(lance.comissaoPct || 0) },
      pagamento: modoParcelas === "grupos"
        ? { frequencia: "MENSAL", comissaoVencimento: calculo.comissao > 0 ? pagamento.comissaoVencimento : null, grupos: grupos.map((g) => ({ quantidade: Number.parseInt(g.quantidade, 10), vencimento: g.vencimento, mensal: g.mensal })) }
        : { primeiroVencimento: pagamento.primeiroVencimento, frequencia: pagamento.frequencia, comissaoVencimento: calculo.comissao > 0 ? pagamento.comissaoVencimento : null },
      cotas,
      centroCustoId,
    };
    try { onConcluir(await registrar(envio)); }
    catch (e) { setErro(e instanceof LeiloesApiError ? e.message : "Não foi possível registrar o arremate. Tente de novo."); }
    finally { setEnviando(false); }
  }

  const statusSoma = calculo.fecha ? "Soma 100% ✓" : `Soma ${pctTexto(calculo.soma)} · ${calculo.soma < UM_INTEIRO ? "faltam" : "sobram"} ${pctTexto(calculo.soma < UM_INTEIRO ? UM_INTEIRO - calculo.soma : calculo.soma - UM_INTEIRO)}`;
  const nomeParceiro = (id: string) => opcoes.parceiros.find((p) => p.id === id)?.nome ?? "";
  const vencimentosLance = (n: number) => pagamento.frequencia === "MENSAL" ? somarMeses(pagamento.primeiroVencimento, n - 1) : null;
  const dataBR = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "semanal");
  const nossaLance = calculo.nossas.slice(calculo.comissao > 0 ? 1 : 0);
  const faixa = nossaLance.length ? [Math.min(...nossaLance), Math.max(...nossaLance)] : null;

  return <form className={`lei-arremate grid gap-4 ${compacto ? "" : "lg:grid-cols-[minmax(0,1fr)_340px]"}`} onSubmit={(e) => { e.preventDefault(); if (podeRegistrar) void enviar(); }} noValidate>
    <div className="lei-formulario rounded-2xl border border-border bg-card px-5 sm:px-6">
      <Secao icone={Gavel} titulo="Leilão">
        <div className="grid gap-3 md:grid-cols-4">
          <label className="text-sm font-medium md:col-span-2">Leilão *{etq("leilao.nome")}<Input className={CAMPO} value={leilao.nome} onChange={(e) => setLeilao({ ...leilao, nome: e.target.value })} /></label>
          <label className="text-sm font-medium">Data *{etq("leilao.data")}<DatePicker aria-label="Data do leilão" className="mt-1.5" value={leilao.data} onChange={(v) => setLeilao({ ...leilao, data: v })} /></label>
          <label className="text-sm font-medium">Lote *{etq("leilao.lote")}<Input className={CAMPO} value={leilao.lote} onChange={(e) => setLeilao({ ...leilao, lote: e.target.value })} /></label>
          <label className="text-sm font-medium md:col-span-2">Leiloeira *{etq("leilao.leiloeira")}<SelectCampo aria-label="Leiloeira" className={SELECT} value={leilao.leiloeiraId} onValueChange={(v) => setLeilao({ ...leilao, leiloeiraId: v })}><option value="">Selecione</option>{leiloeiras.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</SelectCampo></label>
          <label className="text-sm font-medium md:col-span-2">Vendedor{etq("leilao.vendedor")}<SelectCampo aria-label="Vendedor" className={SELECT} value={leilao.vendedorId} onValueChange={(v) => setLeilao({ ...leilao, vendedorId: v })}><option value="">Não informado</option>{opcoes.parceiros.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</SelectCampo></label>
        </div>
      </Secao>

      <Secao icone={PawPrint} titulo="O que foi arrematado">
        {etq("objeto")}
        <div className="lei-objeto" role="radiogroup" aria-label="O que foi arrematado">
          {([["ANIMAL", "Animal", "Matriz, touro, bezerro"], ["PRENHEZ", "Prenhez", "Receptora prenhe de um embrião"], ["ASPIRACAO", "Aspiração", "Direito de aspirar uma doadora"], ["EMBRIOES", "Embriões", "Lote vitrificado ou fresco"]] as const).map(([v, rotulo, ajuda]) =>
            <label key={v}><input type="radio" name="objeto-arremate" value={v} checked={objeto === v} aria-label={rotulo} onChange={() => setObjeto(v)} /><strong>{rotulo}</strong><small>{ajuda}</small></label>)}
        </div>
        {ehGenetica && <div className="mt-4 grid gap-3 md:grid-cols-4">
          <label className="text-sm font-medium md:col-span-2">Doadora (mãe genética) *{etq("genetica.doadora")}<Input aria-label="Doadora (mãe genética) *" className={CAMPO} value={prenhez.doadora} onChange={(e) => setPrenhez({ ...prenhez, doadora: e.target.value })} /></label>
          <label className="text-sm font-medium md:col-span-2">Registro da doadora<Input aria-label="Registro da doadora" className={CAMPO} value={prenhez.doadoraRegistro} placeholder="Ex.: SAUS 410" onChange={(e) => setPrenhez({ ...prenhez, doadoraRegistro: e.target.value })} /></label>
          <label className="text-sm font-medium md:col-span-2">{objeto === "ASPIRACAO" ? "Touro" : "Touro *"}{etq("genetica.touro")}<Input aria-label={objeto === "ASPIRACAO" ? "Touro" : "Touro *"} className={CAMPO} value={prenhez.touro} placeholder={objeto === "ASPIRACAO" ? "Em branco: livre acasalamento" : undefined} onChange={(e) => setPrenhez({ ...prenhez, touro: e.target.value })} /></label>
          <label className="text-sm font-medium md:col-span-2">Registro do touro<Input aria-label="Registro do touro" className={CAMPO} value={prenhez.touroRegistro} onChange={(e) => setPrenhez({ ...prenhez, touroRegistro: e.target.value })} /></label>
          {objeto === "ASPIRACAO" && <>
            <label className="text-sm font-medium">Data prevista<DatePicker aria-label="Data prevista da aspiração" className="mt-1.5" value={prenhez.dataPrevista} min={leilao.data} onChange={(v) => setPrenhez({ ...prenhez, dataPrevista: v })} /></label>
            <label className="text-sm font-medium md:col-span-3">Laboratório<Input aria-label="Laboratório" className={CAMPO} value={prenhez.laboratorio} onChange={(e) => setPrenhez({ ...prenhez, laboratorio: e.target.value })} /></label>
          </>}
          {objeto === "EMBRIOES" && <>
            <label className="text-sm font-medium">Quantidade de embriões *{etq("genetica.quantidade")}<Input aria-label="Quantidade de embriões *" type="number" min="1" className={CAMPO} value={prenhez.quantidade} onChange={(e) => setPrenhez({ ...prenhez, quantidade: e.target.value })} /></label>
            <label className="text-sm font-medium">Estado *<SelectCampo aria-label="Estado dos embriões" className={SELECT} value={prenhez.estado} onValueChange={(v) => setPrenhez({ ...prenhez, estado: v as "VITRIFICADO" | "FRESCO" })}><option value="VITRIFICADO">Vitrificados</option><option value="FRESCO">Frescos</option></SelectCampo></label>
            <label className="text-sm font-medium md:col-span-2">Laboratório<Input aria-label="Laboratório" className={CAMPO} value={prenhez.laboratorio} onChange={(e) => setPrenhez({ ...prenhez, laboratorio: e.target.value })} /></label>
          </>}
          {ehPrenhez && <><label className="text-sm font-medium">Previsão de parto *{etq("genetica.previsao")}<DatePicker aria-label="Previsão de parto" className="mt-1.5" value={prenhez.previsao} min={leilao.data} onChange={(v) => setPrenhez({ ...prenhez, previsao: v })} /></label>
          <label className="text-sm font-medium">Sexo previsto<SelectCampo aria-label="Sexo previsto" className={SELECT} value={prenhez.sexoPrevisto} onValueChange={(v) => setPrenhez({ ...prenhez, sexoPrevisto: v as "" | "F" | "M" })}><option value="">Não informado</option><option value="F">Fêmea</option><option value="M">Macho</option></SelectCampo></label>
          </>}
          <p className="text-sm text-ink-3 md:col-span-2 md:self-end">Doadora e touro de fora são cadastrados pelo nome; se já existirem, o cadastro é reaproveitado.</p>
          {ehPrenhez && <fieldset className="grid gap-2.5 md:col-span-4">
            <legend className="mb-2 text-sm font-semibold text-ink">Onde está a receptora</legend>
            <RadioGroup value={prenhez.receptoraOnde} onValueChange={(v) => setPrenhez({ ...prenhez, receptoraOnde: v as "FORA" | "SITIO" })} aria-label="Onde está a receptora" className="grid gap-2.5">
              <label className="flex items-start gap-2.5 text-sm"><RadioGroupItem value="FORA" className="mt-0.5" aria-label="Fica com o vendedor até o nascimento" /><span><strong className="font-medium">Fica com o vendedor ou um sócio até o nascimento</strong><small className="block text-ink-3">A prenhez aparece em Leilões → Genética; o nascimento é registrado lá.</small></span></label>
              <label className="flex items-start gap-2.5 text-sm"><RadioGroupItem value="SITIO" className="mt-0.5" aria-label={`Vem para o ${sitioNome}`} /><span><strong className="font-medium">Vem para o {sitioNome}</strong><small className="block text-ink-3">A receptora entra no rebanho prenhe; o parto segue o fluxo normal de Pecuária.</small></span></label>
            </RadioGroup>
            {prenhez.receptoraOnde === "FORA"
              ? <label className="ml-7 max-w-sm text-sm font-medium">Com quem *<SelectCampo aria-label="Com quem está a receptora" className={SELECT} value={prenhez.receptoraCom} onValueChange={(v) => setPrenhez({ ...prenhez, receptoraCom: v })}><option value="">Selecione</option>{opcoes.parceiros.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</SelectCampo></label>
              : <div className="ml-7 grid max-w-lg gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">Brinco da receptora *<Input aria-label="Brinco da receptora" className={CAMPO} value={prenhez.receptoraBrinco} onChange={(e) => setPrenhez({ ...prenhez, receptoraBrinco: e.target.value })} /></label>
                <label className="text-sm font-medium">Nascimento da receptora *<DatePicker aria-label="Nascimento da receptora" className="mt-1.5" value={prenhez.receptoraNascimento} max={hoje} onChange={(v) => setPrenhez({ ...prenhez, receptoraNascimento: v })} /></label>
              </div>}
          </fieldset>}
        </div>}
        {!ehGenetica && <><div className="mt-4 grid gap-3 md:grid-cols-4">
          <label className="text-sm font-medium md:col-span-2">Nome *{etq("animal.nome")}<Input className={CAMPO} value={animal.nome} onChange={(e) => setAnimal({ ...animal, nome: e.target.value })} /></label>
          <label className="text-sm font-medium">Registro (ABCZ){etq("animal.registro")}<Input className={CAMPO} value={animal.registro} onChange={(e) => setAnimal({ ...animal, registro: e.target.value })} placeholder="Ex.: VCED 1287" /></label>
          <label className="text-sm font-medium">Sexo *{etq("animal.sexo")}<SelectCampo aria-label="Sexo" className={SELECT} value={animal.sexo} onValueChange={(v) => setAnimal({ ...animal, sexo: v as "F" | "M" })}><option value="F">Fêmea</option><option value="M">Macho</option></SelectCampo></label>
          {destino === "SITIO" && <>
            <label className="text-sm font-medium">Brinco *<Input className={CAMPO} value={animal.brinco} onChange={(e) => setAnimal({ ...animal, brinco: e.target.value })} /></label>
            <label className="text-sm font-medium">Nascimento *{etq("animal.nascimento")}<DatePicker aria-label="Data de nascimento" className="mt-1.5" value={animal.dataNascimento} max={hoje} onChange={(v) => setAnimal({ ...animal, dataNascimento: v })} /></label>
          </>}
        </div>
        <p className={`lei-estado-animal ${destino === "FORA" ? "fora" : ""}`}>{destino === "FORA"
          ? `Não entra no nosso rebanho. Fica com ${nomeParceiro(custodianteId) || "quem você escolher abaixo"} e aparece em Leilões → Condomínios.`
          : `Entra no rebanho do ${sitioNome} ao registrar. Lote, peso e composição racial se completam depois na ficha.`}</p></>}
      </Secao>

      <Secao icone={Wallet} titulo="Valor do arremate">
        <div className="grid items-end gap-3 md:grid-cols-4">
          <label className="text-sm font-medium">Lance por parcela (R$) *{etq("valores.lanceParcela")}<Input type="number" min="0" step="0.01" inputMode="decimal" className={CAMPO} value={lance.valorParcela} onChange={(e) => setLance({ ...lance, valorParcela: e.target.value })} /></label>
          <label className="text-sm font-medium">Parcelas *{etq("valores.parcelas")}<Input type="number" min="1" max="120" step="1" className={CAMPO} value={lance.parcelas} onChange={(e) => setLance({ ...lance, parcelas: e.target.value })} /></label>
          <label className="text-sm font-medium">Comissão (%){etq("valores.comissaoPct")}<Input type="number" min="0" max="20" step="0.01" className={CAMPO} value={lance.comissaoPct} onChange={(e) => setLance({ ...lance, comissaoPct: e.target.value })} /></label>
          <div className="lei-total-nota"><span>Nota cheia</span><output aria-label="Nota cheia">{brl(calculo.nota / 100)}</output><small>{brl((calculo.lanceCentavos * calculo.parcelas) / 100)} de lance + {brl(calculo.comissao / 100)} de comissão</small></div>
        </div>
      </Secao>

      <Secao icone={Users} titulo="Quem comprou" acao={etq("compradores")}>
        <RadioGroup value={dono} onValueChange={(v) => setDono(v as "nos" | "condominio")} className="grid gap-2.5 sm:grid-cols-2" aria-label="Quem comprou">
          <label className="lei-escolha"><RadioGroupItem value="nos" aria-label="Só nós" /><span><strong>Só nós</strong><small>A nota inteira é nossa.</small></span></label>
          <label className="lei-escolha"><RadioGroupItem value="condominio" aria-label="Condomínio com outros sócios" /><span><strong>Condomínio com outros sócios</strong><small>Cada sócio fica com o seu percentual. Registramos só a nossa parte.</small></span></label>
        </RadioGroup>

        {condominio && <>
          <table className="lei-socios mt-4" aria-label="Sócios do condomínio">
            <thead><tr><th>Sócio</th><th>Participação</th><th className="text-right">Parte na nota</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>
              {[nossa, ...socios].map((l, i) => <tr key={l.chave}>
                <td>{i === 0 ? <span><strong>Nós</strong><small className="block text-ink-3">{sitioNome}</small></span>
                  : <SelectCampo aria-label={`Sócio ${i}`} className={SELECT} value={l.parceiroId} onValueChange={(v) => setSocios(socios.map((s) => s.chave === l.chave ? { ...s, parceiroId: v } : s))}>
                    <option value="">Selecione um sócio</option>
                    {opcoes.parceiros.filter((p) => p.id === l.parceiroId || !socios.some((s) => s.parceiroId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </SelectCampo>}</td>
                <td><span className="flex items-center gap-1.5"><Input inputMode="decimal" aria-label={i === 0 ? "Nossa participação" : `Participação do sócio ${i}`} aria-invalid={!calculo.fecha || unidades(l.valor) == null || undefined} className={`${CAMPO} mt-0 text-right`} value={l.texto}
                  onChange={(e) => { const t = e.target.value; if (i === 0) setNossa({ ...nossa, texto: t, valor: t }); else setSocios(socios.map((s) => s.chave === l.chave ? { ...s, texto: t, valor: t } : s)); }} /><span className="text-ink-3">%</span></span></td>
                <td className="text-right tabular-nums">{brl((calculo.partes[i] ?? 0) / 100)}</td>
                <td>{i > 0 && <button type="button" className="lei-remover" aria-label={`Remover ${nomeParceiro(l.parceiroId) || "sócio"}`} onClick={() => setSocios(socios.filter((s) => s.chave !== l.chave))}>×</button>}</td>
              </tr>)}
            </tbody>
          </table>
          <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
            <Button type="button" secondary onClick={() => setSocios([...socios, linha()])}>+ Adicionar sócio</Button>
            <Button type="button" secondary onClick={dividir}>Dividir igualmente</Button>
            <span role="status" className={`ml-auto text-sm font-semibold ${calculo.fecha ? "text-primary" : "text-destructive"}`}>{statusSoma}</span>
          </div>

          {ehGenetica && <p className="mt-3 text-sm text-ink-3">{{ PRENHEZ: "A cria desta prenhez vai herdar estes sócios. Dá para ajustar no nascimento.", ASPIRACAO: "Os embriões e prenhezes desta aspiração vão herdar estes sócios.", EMBRIOES: "As prenhezes e crias deste lote vão herdar estes sócios." }[objeto as "PRENHEZ" | "ASPIRACAO" | "EMBRIOES"]}</p>}
          {!ehGenetica && <fieldset className="mt-5 grid gap-2.5">
            <legend className="mb-2 text-sm font-semibold text-ink">Onde o animal vai ficar</legend>
            <RadioGroup value={onde} onValueChange={(v) => setOnde(v as "SITIO" | "FORA")} aria-label="Onde o animal vai ficar" className="grid gap-2.5">
              <label className="flex items-start gap-2.5 text-sm"><RadioGroupItem value="SITIO" className="mt-0.5" aria-label={`No nosso sítio, ${sitioNome}`} /><span><strong className="font-medium">No nosso sítio, {sitioNome}</strong><small className="block text-ink-3">Entra no rebanho como os demais animais comprados.</small></span></label>
              <label className="flex items-start gap-2.5 text-sm"><RadioGroupItem value="FORA" className="mt-0.5" aria-label="Com outro sócio ou terceiro" /><span><strong className="font-medium">Com outro sócio ou terceiro</strong><small className="block text-ink-3">Não entra no nosso rebanho. Aparece em Leilões → Condomínios.</small></span></label>
            </RadioGroup>
            {onde === "FORA" && <label className="ml-7 max-w-sm text-sm font-medium">Com quem *<SelectCampo aria-label="Com quem o animal fica" className={SELECT} value={custodianteId} onValueChange={setCustodianteId}><option value="">Selecione</option>{opcoes.parceiros.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</SelectCampo></label>}
          </fieldset>}

          <div className="lei-divisor" aria-live="polite">
            <div><span>Nota cheia</span><strong>{brl(calculo.nota / 100)}</strong></div>
            <ArrowRight aria-hidden />
            <div data-testid="nossa-parte"><span>Nossa parte · {pctTexto(unidades(nossa.valor) ?? 0n)}</span><strong>{brl(nossaTotal / 100)}</strong></div>
          </div>
        </>}
      </Secao>

      <Secao icone={ArrowUpDown} titulo="Pagamento" acao={etq("plano")}>
        <RadioGroup value={modoParcelas} onValueChange={(v) => setModoParcelas(v as "iguais" | "grupos")} aria-label="Como vencem as parcelas" className="mb-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
          <label className="flex items-center gap-1.5"><RadioGroupItem value="iguais" aria-label="Parcelas iguais e periódicas" /> Parcelas iguais e periódicas</label>
          <label className="flex items-center gap-1.5"><RadioGroupItem value="grupos" aria-label="Plano de leilão em grupos" /> Plano de leilão em grupos (ex.: 2+2+2+2+2+20)</label>
        </RadioGroup>
        <div className="grid gap-3 md:grid-cols-4">
          {calculo.comissao > 0 && <label className="text-sm font-medium">Comissão vence em<DatePicker aria-label="Vencimento da comissão" className="mt-1.5" value={pagamento.comissaoVencimento} onChange={(v) => setPagamento({ ...pagamento, comissaoVencimento: v })} /></label>}
          {modoParcelas === "iguais" && <>
            <label className="text-sm font-medium">1ª parcela em *<DatePicker aria-label="Primeira parcela" className="mt-1.5" value={pagamento.primeiroVencimento} onChange={(v) => setPagamento({ ...pagamento, primeiroVencimento: v })} /></label>
            <label className="text-sm font-medium">Frequência<SelectCampo aria-label="Frequência" className={SELECT} value={pagamento.frequencia} onValueChange={(v) => setPagamento({ ...pagamento, frequencia: v as "MENSAL" | "SEMANAL" })}><option value="MENSAL">Mensal</option><option value="SEMANAL">Semanal</option></SelectCampo></label>
          </>}
          <label className="text-sm font-medium">Centro de custo *<SelectCampo aria-label="Centro de custo" className={SELECT} value={centroCustoId} onValueChange={setCentroCustoId}><option value="">Selecione</option>{opcoes.centrosCusto.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</SelectCampo></label>
        </div>
        {modoParcelas === "grupos" && <div className="mt-3">
          <table className="lei-socios" aria-label="Grupos de parcelas">
            <thead><tr><th>Parcelas</th><th>Vencimento</th><th>Como vencem</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>{grupos.map((g, i) => <tr key={g.chave}>
              <td><Input type="number" min="1" step="1" aria-label={`Quantidade do grupo ${i + 1}`} className={`${CAMPO} mt-0`} value={g.quantidade} onChange={(e) => setGrupos(grupos.map((x) => x.chave === g.chave ? { ...x, quantidade: e.target.value } : x))} /></td>
              <td><DatePicker aria-label={`Vencimento do grupo ${i + 1}`} value={g.vencimento} onChange={(v) => setGrupos(grupos.map((x) => x.chave === g.chave ? { ...x, vencimento: v } : x))} /></td>
              <td><SelectCampo aria-label={`Como vence o grupo ${i + 1}`} className={SELECT} value={g.mensal ? "mensal" : "unica"} onValueChange={(v) => setGrupos(grupos.map((x) => x.chave === g.chave ? { ...x, mensal: v === "mensal" } : x))}><option value="unica">Todas nesta data</option><option value="mensal">Uma por mês a partir desta data</option></SelectCampo></td>
              <td><button type="button" className="lei-remover" aria-label={`Remover grupo ${i + 1}`} onClick={() => setGrupos(grupos.filter((x) => x.chave !== g.chave))}>×</button></td>
            </tr>)}</tbody>
          </table>
          <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
            <Button type="button" secondary onClick={() => setGrupos(planoPadraoLeilao(leilao.data, calculo.parcelas || 30).map((g) => ({ chave: proximoGrupo++, quantidade: String(g.quantidade), vencimento: g.vencimento, mensal: g.mensal })))}>Usar padrão 2+2+2+2+2+{Math.max((calculo.parcelas || 30) - 10, 0)}</Button>
            <Button type="button" secondary onClick={() => setGrupos([...grupos, { chave: proximoGrupo++, quantidade: "", vencimento: leilao.data, mensal: false }])}>+ Grupo</Button>
            <span role="status" className={`ml-auto text-sm font-semibold ${gruposOk ? "text-primary" : "text-destructive"}`}>{`Grupos somam ${somaGrupos} de ${calculo.parcelas} parcelas${gruposOk ? " ✓" : ""}`}</span>
          </div>
        </div>}
        {condominio && calculo.fecha && gruposOk && modoParcelas === "grupos" && grupos.length > 0 && <table className="lei-parcelas mt-3" aria-label="Parcelas por grupo">
          <thead><tr><th>Grupo</th><th>Vencimento</th><th className="text-right">Na nota</th><th className="text-right">Nossa parte</th></tr></thead>
          <tbody>
            {calculo.comissao > 0 && <tr><td>Comissão do leiloeiro</td><td>{dataBR(pagamento.comissaoVencimento)}</td><td className="text-right">{brl(calculo.comissao / 100)}</td><td className="text-right font-semibold">{brl(calculo.nossas[0] / 100)}</td></tr>}
            {(() => { let inicio = 0; return grupos.map((g, i) => {
              const q = Number.parseInt(g.quantidade, 10) || 0;
              const fatia = nossaLance.slice(inicio, inicio + q); inicio += q;
              const [min, max] = fatia.length ? [Math.min(...fatia), Math.max(...fatia)] : [0, 0];
              return <tr key={g.chave}><td>{q} × {g.mensal ? "mensais" : "na mesma data"}</td><td>{dataBR(g.vencimento)}{g.mensal && q > 1 ? ` a ${dataBR(somarMeses(g.vencimento, q - 1))}` : ""}</td>
                <td className="text-right">{brl(calculo.lanceCentavos / 100)}{q > 1 ? " cada" : ""}</td>
                <td className="text-right font-semibold">{min === max ? brl(min / 100) : `${brl(min / 100)} a ${brl(max / 100)}`}{q > 1 && min === max ? " cada" : ""}</td></tr>;
            }); })()}
            <tr className="lei-total"><td>Total</td><td /><td className="text-right">{brl(calculo.nota / 100)}</td><td className="text-right">{brl(nossaTotal / 100)}</td></tr>
          </tbody>
        </table>}
        {condominio && calculo.fecha && calculo.parcelas > 0 && modoParcelas === "iguais" && <>
          <p className="mt-3 text-sm text-ink-3">Cada parcela da nota é dividida pelos mesmos percentuais. Os valores a pagar são os da coluna <strong>Nossa parte</strong>.</p>
          <table className="lei-parcelas mt-2" aria-label="Parcelas">
            <thead><tr><th>Parcela</th><th>Vencimento</th><th className="text-right">Na nota</th><th className="text-right">Nossa parte</th></tr></thead>
            <tbody>
              {calculo.comissao > 0 && <tr><td>Comissão do leiloeiro</td><td>{dataBR(pagamento.comissaoVencimento)}</td><td className="text-right">{brl(calculo.comissao / 100)}</td><td className="text-right font-semibold">{brl(calculo.nossas[0] / 100)}</td></tr>}
              <tr><td>{calculo.parcelas > 1 ? `Parcelas 1 a ${calculo.parcelas}` : "Parcela única"}</td><td>{dataBR(pagamento.primeiroVencimento)}{calculo.parcelas > 1 ? ` a ${dataBR(vencimentosLance(calculo.parcelas))}` : ""}</td><td className="text-right">{brl(calculo.lanceCentavos / 100)} cada</td>
                <td className="text-right font-semibold">{faixa && faixa[0] !== faixa[1] ? `${brl(faixa[0] / 100)} a ${brl(faixa[1] / 100)}` : brl((faixa?.[0] ?? 0) / 100)}</td></tr>
              <tr className="lei-total"><td>Total</td><td /><td className="text-right">{brl(calculo.nota / 100)}</td><td className="text-right">{brl(nossaTotal / 100)}</td></tr>
            </tbody>
          </table>
        </>}
      </Secao>
    </div>

    <aside className="lei-previa self-start rounded-2xl border border-border bg-card p-5" aria-label="O que será registrado">
      <h2 className="mb-3 text-base font-semibold text-ink">O que será registrado</h2>
      {condominio && <div className="lei-bloco"><h4>Condomínio</h4><p>{socios.length + 1} sócios · nossa parte {pctTexto(unidades(nossa.valor) ?? 0n)}</p>
        <dl><div><dt>Nota cheia</dt><dd>{brl(calculo.nota / 100)}</dd></div><div><dt>Partes dos outros sócios</dt><dd>{brl((calculo.partes.slice(1).reduce((s, v) => s + v, 0)) / 100)}</dd></div></dl></div>}
      <div className="lei-bloco"><h4>A pagar</h4><p><strong data-testid="previa-total">{brl(nossaTotal / 100)}</strong> em {calculo.parcelas + (calculo.comissao > 0 ? 1 : 0)} parcelas</p><p className="text-ink-3">{nomeParceiro(leilao.leiloeiraId) || "Leiloeira não escolhida"}</p></div>
      {ehGenetica && <div className="lei-bloco"><h4>Genética</h4><p>{objeto === "ASPIRACAO" ? `1 aspiração em Leilões → Genética${prenhez.dataPrevista ? `, agendada para ${prenhez.dataPrevista.split("-").reverse().join("/")}` : ""}.`
        : objeto === "EMBRIOES" ? `1 lote de ${qtdEmbrioes || "?"} embriões em Leilões → Genética.`
          : `1 prenhez em Leilões → Genética${prenhez.previsao ? `, previsão de parto ${prenhez.previsao.split("-").reverse().join("/")}` : ""}.`}</p></div>}
      <div className="lei-bloco"><h4>Rebanho</h4><p>{ehGenetica
        ? (ehPrenhez && prenhez.receptoraOnde === "SITIO" ? `A receptora entra no ${sitioNome}, prenhe.` : ehPrenhez ? "Nada entra no rebanho agora. A cria entra quando nascer, se vier para o sítio." : "Nada entra no rebanho agora.")
        : destino === "FORA" ? `Nenhum animal entra no rebanho. ${animal.nome || "O animal"} fica com ${nomeParceiro(custodianteId) || "outra pessoa"}.` : `1 animal entra no ${sitioNome}`}</p></div>
      {condominio && !calculo.fecha && <p role="alert" className="lei-aviso">Os percentuais somam {pctTexto(calculo.soma)}. Ajuste para 100% para registrar.</p>}
      {bloqueio && <p role="status" className="lei-aviso">{bloqueio}</p>}
      <ErrorBox erro={erro} />
      <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-border pt-3">
        {acaoExtra}
        <Button type="button" secondary onClick={onCancelar}>Cancelar</Button>
        <Button type="submit" disabled={!podeRegistrar}>{enviando ? "Registrando…" : "Registrar arremate"}</Button>
      </div>
    </aside>
  </form>;
}
