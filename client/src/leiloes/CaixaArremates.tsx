// Caixa de arremates em "Arremates e vendas": a seção "Para conferir", o envio de documento e os CPF/CNPJ de "nós".
// Mockup aprovado: docs/design/leiloes-caixa/mockup-v1/index.html.
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { CAMPO } from "../financeiro/CamposOperacao";
import { brl, Button, ErrorBox } from "../financeiro/financeiro-ui";
import { DialogFinanceiro } from "../financeiro/DialogFinanceiro";
import { comissaoEmCentavos } from "./lib/rateio";
import { enviarDocumento, LeiloesApiError, lerConfiguracaoLeiloes, salvarConfiguracaoLeiloes, type PropostaResumo, type SituacaoProposta } from "./api";

const MAX_BYTES = 10 * 1024 * 1024;
const dataBR = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : null);
const TIPO_DOC: Record<string, string> = { NOTA_LEILAO: "Nota de leilão", CONTRATO: "Contrato", CARTA_ARREMATE: "Carta de arremate", BOLETO: "Boleto", CONFIRMACAO: "Confirmação" };
const extensao = (nome: string) => (nome.split(".").pop() ?? "").toUpperCase().replace("JPEG", "JPG").slice(0, 4) || "DOC";

function notaCheia(v: PropostaResumo["valores"]) {
  if (!v?.lanceParcela || !v.parcelas) return null;
  const lance = Math.round(v.lanceParcela * 100);
  return (lance * v.parcelas + comissaoEmCentavos(lance, v.parcelas, v.comissaoPct ?? 0)) / 100;
}

export function ParaConferir({ propostas, verValores, onAbrir }: { propostas: PropostaResumo[]; verValores: boolean; onAbrir: (id: string) => void }) {
  const quando = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
  return <div className="lei-propostas">{propostas.map((p) => {
    const ilegivel = p.situacao === "ILEGIVEL";
    const titulo = ilegivel ? "Documento recebido, não foi possível ler"
      : [p.animal.nome ?? "Animal não identificado", p.leilao.lote ? `lote ${p.leilao.lote}` : null].filter(Boolean).join(" · ");
    const nota = verValores ? notaCheia(p.valores) : null;
    const docs = p.documentos.map((d) => TIPO_DOC[d.tipo ?? ""] ?? `"${d.nome}"`).join(" + ");
    return <button key={p.id} type="button" className={`lei-proposta ${ilegivel ? "ilegivel" : ""}`} onClick={() => onAbrir(p.id)}>
      <span className="lei-doc-icone" aria-hidden>{extensao(p.documentos[0]?.nome ?? "")}</span>
      <span className="min-w-0">
        <strong>{titulo}</strong>
        {!ilegivel && <small>{[p.leilao.nome, dataBR(p.leilao.data), p.leilao.leiloeiraNome].filter(Boolean).join(" · ") || "Leilão não identificado"}</small>}
        <small>{docs} · recebido em {quando.format(new Date(p.criadoEm))}</small>
        {ilegivel && p.motivo && <small>{p.motivo}</small>}
      </span>
      <span className="lei-meta">
        {nota != null && <><b>{brl(nota)}</b>nota cheia · </>}
        <span className={`lei-etq ${ilegivel ? "erro" : p.pendencias ? "atencao" : "ok"}`}>
          {ilegivel ? "Registrar à mão" : p.pendencias ? `${p.pendencias} ${p.pendencias === 1 ? "campo" : "campos"} para revisar` : "Pronta para registrar"}
        </span>
      </span>
    </button>;
  })}</div>;
}

type ResultadoEnvio = { propostaId: string; situacao: SituacaoProposta; duplicado: boolean };

export function EnviarDocumento({ enviar = enviarDocumento, onEnviado }: { enviar?: (arquivo: File) => Promise<ResultadoEnvio>; onEnviado: (r: ResultadoEnvio) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return;
    setErro(null);
    if (arquivo.size > MAX_BYTES) { setErro("O arquivo passa de 10 MB."); return; }
    setEnviando(true);
    try { onEnviado(await enviar(arquivo)); }
    catch (e) { setErro(e instanceof LeiloesApiError ? e.message : "Não foi possível enviar o documento. Tente de novo."); }
    finally { setEnviando(false); if (input.current) input.current.value = ""; }
  }
  return <span className="inline-flex flex-col items-end gap-1">
    <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-hidden aria-label="Arquivo do documento" accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
      onChange={(e) => void escolher(e.target.files?.[0])} />
    <Button secondary disabled={enviando} onClick={() => input.current?.click()}>{enviando ? "Lendo o documento…" : "Enviar documento"}</Button>
    {erro && <span role="alert" className="text-sm text-destructive">{erro}</span>}
  </span>;
}

const digitos = (t: string) => t.replace(/\D/g, "");
const formatar = (d: string) => d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
  : d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : d;

export function NossosDocumentosDialog({ ler = lerConfiguracaoLeiloes, salvar = salvarConfiguracaoLeiloes, onFechar }: {
  ler?: () => Promise<{ documentosComprador: string[] }>;
  salvar?: (documentos: string[]) => Promise<{ documentosComprador: string[] }>;
  onFechar: () => void;
}) {
  const [linhas, setLinhas] = useState<string[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { ler().then((c) => setLinhas(c.documentosComprador.length ? c.documentosComprador.map(formatar) : [""])).catch(() => setErro("Não foi possível carregar a configuração.")); }, [ler]);
  const documentos = (linhas ?? []).filter((l) => l.trim());
  const preenchidas = documentos.map(digitos);
  const invalido = documentos.some((l) => /[^\d\s./-]/.test(l)) || preenchidas.some((d) => d.length !== 11 && d.length !== 14);
  async function confirmar() {
    setErro(null); setSalvando(true);
    try { await salvar([...new Set(preenchidas)]); onFechar(); }
    catch (e) { setErro(e instanceof LeiloesApiError ? e.message : "Não foi possível salvar."); }
    finally { setSalvando(false); }
  }
  return <DialogFinanceiro titulo="Nossos CPF/CNPJ" eyebrow="Usados para reconhecer a nossa parte entre os arrematantes de um documento." onClose={onFechar}>
    <div className="grid gap-3 p-5">
      <ErrorBox erro={erro} />
      {linhas?.map((l, i) => <div key={i} className="flex items-end gap-2">
        <label className="flex-1 text-sm font-medium">CPF ou CNPJ {i + 1}<Input className={CAMPO} inputMode="numeric" value={l} aria-label={`CPF ou CNPJ ${i + 1}`}
          onChange={(e) => setLinhas(linhas.map((x, j) => (j === i ? e.target.value : x)))} /></label>
        <button type="button" className="lei-remover" aria-label={`Remover CPF ou CNPJ ${i + 1}`} onClick={() => setLinhas(linhas.filter((_, j) => j !== i))}>×</button>
      </div>)}
      {invalido && <p role="alert" className="text-sm text-destructive">Use CPF (11 dígitos) ou CNPJ (14 dígitos).</p>}
      <div className="flex flex-wrap justify-between gap-2">
        <Button secondary disabled={!linhas || linhas.length >= 20 || salvando} onClick={() => linhas && setLinhas([...linhas, ""])}>+ Adicionar CPF ou CNPJ</Button>
        <span className="flex gap-2">
          <Button secondary onClick={onFechar}>Cancelar</Button>
          <Button disabled={!linhas || invalido || salvando} onClick={() => void confirmar()}>{salvando ? "Salvando…" : "Salvar"}</Button>
        </span>
      </div>
    </div>
  </DialogFinanceiro>;
}
