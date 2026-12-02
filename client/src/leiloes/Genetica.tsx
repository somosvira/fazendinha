// Leilões → Genética: prenhezes, aspirações e embriões comprados, até virarem animal
// (mockup aprovado: docs/design/ativos-geneticos/mockup-v1/index.html).
import { useCallback, useEffect, useMemo, useState } from "react";
import { DatePicker } from "@/components/DatePicker";
import { Input } from "@/components/ui/input";
import { getHojeISO } from "@/lib/hoje";
import { CAMPO, SELECT } from "../financeiro/CamposOperacao";
import { brl, Button, Empty, ErrorBox, Modal, PageHeader, PaginaCarregando, PaginaFinanceira } from "../financeiro/financeiro-ui";
import { SelectCampo } from "../financeiro/SelectCampo";
import { navegarPara, URL_NOVO_ARREMATE } from "../router";
import {
  formatarPct, LeiloesApiError, listarAtivos, opcoesLeiloes, receberLoteNoSitio, registrarNascimentoAtivo, registrarPerdaAtivo, registrarResultadoAspiracao, transferirEmbrioes,
  type AtivoGenetico, type ContagemAtivos, type DecisaoDono, type NascimentoEnvio, type OpcoesLeiloes, type TipoAtivo,
} from "./api";
import { BarraComposicao } from "./Condominios";
import { DonoCria, donoCriaPendente } from "./DonoCria";
import "./leiloes.css";

type Api = {
  listar: typeof listarAtivos;
  nascimento: typeof registrarNascimentoAtivo;
  perda: typeof registrarPerdaAtivo;
  resultado: typeof registrarResultadoAspiracao;
  transferencia: typeof transferirEmbrioes;
  recebimento: typeof receberLoteNoSitio;
  opcoes: typeof opcoesLeiloes;
};
const apiPadrao: Api = { listar: listarAtivos, nascimento: registrarNascimentoAtivo, perda: registrarPerdaAtivo, resultado: registrarResultadoAspiracao, transferencia: transferirEmbrioes, recebimento: receberLoteNoSitio, opcoes: opcoesLeiloes };

const dataBR = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const mensagem = (e: unknown, padrao: string) => (e instanceof LeiloesApiError ? e.message : padrao);
const ABAS: { tipo: TipoAtivo; rotulo: string }[] = [{ tipo: "PRENHEZ", rotulo: "Prenhezes" }, { tipo: "ASPIRACAO", rotulo: "Aspirações" }, { tipo: "EMBRIOES", rotulo: "Embriões" }];
type Filtro = "pendentes" | "atrasadas" | "conosco" | "terceiros" | "concluidas";
const GESTACAO_DIAS = 283;
const somarDias = (iso: string, dias: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);

/** Linha do ciclo: aspiração → embrião → prenhez → nascimento (só os passos que fazem sentido para o ativo). */
function Ciclo({ ativo }: { ativo: AtivoGenetico }) {
  if (ativo.tipo === "EMBRIOES") {
    // Lote no estoque do sítio: o que saiu foi usado na TE em Pecuária; antes disso, transferido a terceiros.
    const saiu = ativo.quantidade - ativo.disponivel;
    const verbo = ativo.material ? (saiu === 1 ? "usado" : "usados") : saiu === 1 ? "transferido" : "transferidos";
    return <ol className="lei-ciclo" aria-label="Ciclo do ativo">
      <li className={ativo.disponivel ? "agora" : "feito"}><span className="p" aria-hidden />{ativo.disponivel} {ativo.disponivel === 1 ? "disponível" : "disponíveis"}</li>
      {saiu > 0 && <li className="feito"><span className="p" aria-hidden />{saiu} {verbo}</li>}
    </ol>;
  }
  const passos = ativo.tipo === "ASPIRACAO" ? ["Aspiração", "Embriões", "Prenhez", "Nascimento"] : [...(ativo.origemAtivo ? ["Aspiração"] : []), "Embrião", "Prenhez", "Nascimento"];
  const atual = ativo.situacao === "CONCLUIDO" ? (ativo.tipo === "ASPIRACAO" ? 1 : passos.length) : passos.indexOf(ativo.tipo === "ASPIRACAO" ? "Aspiração" : "Prenhez");
  return <ol className="lei-ciclo" aria-label="Ciclo do ativo">{passos.map((p, i) =>
    <li key={p} className={i < atual ? "feito" : i === atual ? "agora" : ""}><span className="p" aria-hidden />{p}</li>)}</ol>;
}

function Prazo({ ativo }: { ativo: AtivoGenetico }) {
  const investido = ativo.investido != null && <span className="valor">Investido <b>{brl(ativo.investido)}</b></span>;
  if (ativo.situacao !== "PENDENTE") return <div className="lei-quando">
    <span className="rot">{ativo.situacao === "CONCLUIDO" ? (ativo.tipo === "PRENHEZ" ? "Nasceu em" : "Concluído em") : "Encerrado em"}</span><strong>{dataBR(ativo.encerradoEm)}</strong>
    {ativo.cria && <span className="falta">{ativo.cria.nome}</span>}{ativo.motivoEncerramento && <span className="falta">{ativo.motivoEncerramento}</span>}
  </div>;
  if (ativo.tipo === "EMBRIOES") return <div className="lei-quando"><span className="rot">Disponíveis</span><strong>{ativo.disponivel} de {ativo.quantidade}</strong>{ativo.gerados > 0 && <span className="falta">{ativo.gerados} prenhez{ativo.gerados > 1 ? "es" : ""} geradas</span>}{investido}</div>;
  if (ativo.tipo === "ASPIRACAO") return <div className="lei-quando"><span className="rot">Aspiração agendada</span><strong>{dataBR(ativo.previsao)}</strong>{investido}</div>;
  const p = ativo.prazo;
  return <div className="lei-quando">
    <span className="rot">Previsão de parto</span><strong>{dataBR(ativo.previsao)}</strong>
    {p?.atrasada ? <span className="atraso">Atrasada {p.diasAtraso} dias</span>
      : p?.diasParaParto != null ? <span className="falta">{p.diasParaParto >= 0 ? `em ${p.diasParaParto} dias` : `${-p.diasParaParto} dias após a previsão`}</span> : null}
    {investido}
  </div>;
}

function origemTexto(a: AtivoGenetico) {
  const verbo = a.tipo === "PRENHEZ" ? "comprada" : "comprado";
  if (a.origem) return `${a.origem.leilao} · lote ${a.origem.lote} · ${a.tipo === "ASPIRACAO" ? "comprada" : verbo} em ${dataBR(a.origem.data)}`;
  return a.origemAtivo ? `Origem: ${a.origemAtivo.descricao}` : "Compra particular";
}

function Etiquetas({ ativo }: { ativo: AtivoGenetico }) {
  if (ativo.tipo === "PRENHEZ") return <div className="lei-etqs">
    <span className={`lei-etq-local ${ativo.local.tipo === "SITIO" ? "sitio" : "fora"}`}>{ativo.local.tipo === "SITIO" ? `${ativo.local.nome} · conosco` : `Receptora com ${ativo.local.nome}`}</span>
    {ativo.sexoPrevisto && <span className="lei-etq-neutra">Sexo previsto: {ativo.sexoPrevisto === "F" ? "fêmea" : "macho"}</span>}
  </div>;
  if (ativo.material) return <div className="lei-etqs">
    <span className="lei-etq-local sitio">No estoque do sítio</span>
    <span className="lei-etq-neutra">{ativo.estadoEmbrioes === "FRESCO" ? "Frescos" : "Vitrificados"}</span>
  </div>;
  return <div className="lei-etqs">
    {ativo.laboratorio && <span className="lei-etq-local fora">{ativo.tipo === "EMBRIOES" ? `${ativo.estadoEmbrioes === "FRESCO" ? "Frescos" : "Vitrificados"} · ${ativo.laboratorio}` : `Laboratório ${ativo.laboratorio}`}</span>}
    {ativo.tipo === "ASPIRACAO" && !ativo.touro && <span className="lei-etq-neutra">Touro a definir</span>}
  </div>;
}

function Cartao({ ativo, podeLancar, onNascimento, onPerda, onResultado, onTransferir, onReceber }: {
  ativo: AtivoGenetico; podeLancar: boolean; onNascimento: () => void; onPerda: () => void; onResultado: () => void; onTransferir: () => void; onReceber: () => void;
}) {
  const outros = ativo.socios.filter((s) => !s.propria).map((s) => s.nome);
  const pendente = ativo.situacao === "PENDENTE";
  return <li className={`lei-ativo${ativo.prazo?.atrasada ? " atrasado" : ""}${pendente ? "" : " concluido"}`}>
    <div className="min-w-0">
      <h3>{ativo.descricao}</h3>
      <p className="meta">{origemTexto(ativo)}</p>
      <Etiquetas ativo={ativo} />
      <Ciclo ativo={ativo} />
      {pendente && <div className="lei-dono-mini">{ativo.condominioId ? <><BarraComposicao socios={ativo.socios} mini /><span>Nossa parte {formatarPct(ativo.nossaParte)} · com {outros.join(", ")}</span></> : <span>Só nós</span>}</div>}
    </div>
    <Prazo ativo={ativo} />
    <div className="lei-acoes-ativo">
      {pendente && ativo.tipo === "PRENHEZ" && (ativo.local.tipo === "SITIO"
        ? <><Button secondary onClick={() => navegarPara(`/pecuaria/rebanho/animais/${(ativo.local as { receptoraId: string }).receptoraId}`)}>{`Ver ${ativo.local.nome.replace("Receptora", "receptora")}`}</Button><small className="text-ink-3">O parto é registrado na receptora, em Pecuária.</small></>
        : podeLancar && <><Button onClick={onNascimento}>Registrar nascimento</Button><Button secondary onClick={onPerda}>Registrar perda</Button></>)}
      {pendente && podeLancar && ativo.tipo === "ASPIRACAO" && <><Button onClick={onResultado}>Registrar resultado</Button><Button secondary onClick={onPerda}>Cancelar aspiração</Button></>}
      {pendente && ativo.tipo === "EMBRIOES" && (ativo.material
        ? <small className="text-ink-3">{`Para usar numa receptora nossa, registre a TE em Pecuária e escolha “${ativo.material.nome}”. A cria herda os sócios do lote.`}</small>
        : podeLancar && <><Button onClick={onTransferir}>Transferir</Button><Button secondary onClick={onReceber}>Receber no sítio</Button><Button secondary onClick={onPerda}>Registrar perda</Button></>)}
    </div>
  </li>;
}

const num = (t: string) => { const n = Number.parseInt(t, 10); return Number.isFinite(n) && n > 0 ? n : 0; };

function SeletorParceiro({ rotulo, valor, onChange, opcoes }: { rotulo: string; valor: string; onChange: (v: string) => void; opcoes: OpcoesLeiloes | null }) {
  return <label className="text-sm font-medium">{rotulo} *<SelectCampo aria-label={rotulo} className={SELECT} value={valor} onValueChange={onChange}><option value="">Selecione</option>{(opcoes?.parceiros ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</SelectCampo></label>;
}

function ResultadoDialog({ ativo, opcoes, registrar, onFechar, onSalvo }: { ativo: AtivoGenetico; opcoes: OpcoesLeiloes | null; registrar: Api["resultado"]; onFechar: () => void; onSalvo: () => void }) {
  const [data, setData] = useState(ativo.previsao && ativo.previsao <= getHojeISO() ? ativo.previsao : getHojeISO());
  const [touro, setTouro] = useState(""); const [touroRegistro, setTouroRegistro] = useState("");
  const [viaveis, setViaveis] = useState(""); const [frescos, setFrescos] = useState(""); const [vitrificados, setVitrificados] = useState("");
  const [com, setCom] = useState(""); const [local, setLocal] = useState(ativo.laboratorio ?? "");
  const [dono, setDono] = useState<DecisaoDono>({ modo: "HERDAR" });
  const [erro, setErro] = useState<string | null>(null); const [salvando, setSalvando] = useState(false);
  const nV = num(viaveis), nF = num(frescos), nZ = num(vitrificados);
  const origem = useMemo(() => ({ titulo: "Herdado da aspiração", descricao: `Composição vigente em ${dataBR(data)}`, cotas: ativo.socios }), [ativo, data]);
  const pendente = !viaveis.trim() ? "Informe quantos embriões foram viáveis."
    : nF + nZ > nV ? `Transferidos e vitrificados passam dos ${nV} viáveis.`
      : (nF + nZ > 0 && !ativo.touro && !touro.trim()) ? "Informe o touro usado."
        : (nF > 0 && !com) ? "Escolha com quem estão as receptoras." : donoCriaPendente(dono);
  async function salvar() {
    setErro(null); setSalvando(true);
    try {
      await registrar(ativo.id, {
        data, viaveis: nV, dono,
        ...(!ativo.touro && touro.trim() ? { touro: { novo: { nome: touro.trim(), registro: touroRegistro.trim() || null } } } : {}),
        ...(nF ? { frescos: { quantidade: nF, custodianteId: com, previsaoParto: null } } : {}),
        ...(nZ ? { vitrificados: { quantidade: nZ, local: local.trim() || null } } : {}),
      });
      onSalvo();
    } catch (e) { setErro(mensagem(e, "Não foi possível registrar o resultado.")); } finally { setSalvando(false); }
  }
  return <Modal titulo="Registrar resultado da aspiração" eyebrow={`${ativo.descricao}${ativo.laboratorio ? ` · ${ativo.laboratorio}` : ""}`} onClose={onFechar}>
    <div className="grid gap-4 p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Data da aspiração *<DatePicker aria-label="Data da aspiração" className="mt-1.5" value={data} max={getHojeISO()} onChange={setData} /></label>
        {ativo.touro ? <p className="self-end text-sm text-ink-3">Touro: <strong>{ativo.touro}</strong></p>
          : <label className="text-sm font-medium">Touro usado *<Input aria-label="Touro usado *" className={CAMPO} value={touro} onChange={(e) => setTouro(e.target.value)} /></label>}
        {!ativo.touro && <label className="text-sm font-medium">Registro do touro<Input aria-label="Registro do touro" className={CAMPO} value={touroRegistro} onChange={(e) => setTouroRegistro(e.target.value)} /></label>}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-medium">Viáveis *<Input aria-label="Viáveis *" type="number" min="0" className={CAMPO} value={viaveis} onChange={(e) => setViaveis(e.target.value)} /></label>
        <label className="text-sm font-medium">Transferidos a fresco<Input aria-label="Transferidos a fresco" type="number" min="0" className={CAMPO} value={frescos} onChange={(e) => setFrescos(e.target.value)} /></label>
        <label className="text-sm font-medium">Vitrificados<Input aria-label="Vitrificados" type="number" min="0" className={CAMPO} value={vitrificados} onChange={(e) => setVitrificados(e.target.value)} /></label>
      </div>
      {nF > 0 && <div className="grid gap-3 sm:grid-cols-2"><SeletorParceiro rotulo="Com quem estão as receptoras" valor={com} onChange={setCom} opcoes={opcoes} /><p className="self-end text-sm text-ink-3">Receptoras do sítio: registre a TE em Pecuária com o embrião cadastrado.</p></div>}
      {nZ > 0 && <label className="max-w-sm text-sm font-medium">Onde ficam os vitrificados<Input aria-label="Onde ficam os vitrificados" className={CAMPO} value={local} onChange={(e) => setLocal(e.target.value)} /></label>}
      {ativo.condominioId && nF + nZ > 0 && <div><p className="mb-2 text-sm font-semibold text-ink">Quem é dono do que for gerado</p><DonoCria origem={origem} valor={dono} onChange={setDono} rotuloHerdar="Como a aspiração" /></div>}
      <div className="lei-gera" aria-live="polite"><h4>Vai gerar</h4><ul>
        {nF > 0 && <li><b>{nF} {nF === 1 ? "prenhez" : "prenhezes"}</b> pendentes, previsão em {dataBR(somarDias(data, GESTACAO_DIAS))}</li>}
        {nZ > 0 && <li><b>1 lote de {nZ} {nZ === 1 ? "embrião" : "embriões"}</b> vitrificados</li>}
        {nF + nZ === 0 && <li>Nada: a aspiração é concluída {viaveis.trim() && nV === 0 ? "sem embriões viáveis" : "com o resultado informado"}.</li>}
      </ul></div>
      {pendente && <p role="status" className="text-sm text-ink-3">{pendente}</p>}
      <ErrorBox erro={erro} />
      <div className="flex justify-end gap-2"><Button secondary onClick={onFechar}>Cancelar</Button><Button disabled={!!pendente || salvando} onClick={() => void salvar()}>{salvando ? "Registrando…" : "Registrar resultado"}</Button></div>
    </div>
  </Modal>;
}

function TransferirDialog({ ativo, opcoes, transferir, onFechar, onSalvo }: { ativo: AtivoGenetico; opcoes: OpcoesLeiloes | null; transferir: Api["transferencia"]; onFechar: () => void; onSalvo: () => void }) {
  const [data, setData] = useState(getHojeISO());
  const [quantidade, setQuantidade] = useState("");
  const [com, setCom] = useState("");
  const [dono, setDono] = useState<DecisaoDono>({ modo: "HERDAR" });
  const [erro, setErro] = useState<string | null>(null); const [salvando, setSalvando] = useState(false);
  const n = num(quantidade);
  const origem = useMemo(() => ({ titulo: "Herdado do lote", descricao: `Composição vigente em ${dataBR(data)}`, cotas: ativo.socios }), [ativo, data]);
  const pendente = !n ? "Informe quantos embriões." : n > ativo.disponivel ? `O lote tem só ${ativo.disponivel} disponíveis.` : !com ? "Escolha com quem estão as receptoras." : donoCriaPendente(dono);
  async function salvar() {
    setErro(null); setSalvando(true);
    try { await transferir(ativo.id, { data, quantidade: n, custodianteId: com, previsaoParto: null, dono }); onSalvo(); }
    catch (e) { setErro(mensagem(e, "Não foi possível transferir.")); } finally { setSalvando(false); }
  }
  return <Modal titulo="Transferir embriões" eyebrow={`${ativo.descricao} · ${ativo.disponivel} disponíveis`} onClose={onFechar}>
    <div className="grid gap-4 p-5">
      <p className="text-sm text-ink-3">Para receptoras de terceiros. Para receptoras do sítio, use “Receber no sítio” e registre a TE em Pecuária.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-medium">Quantidade *<Input aria-label="Quantidade *" type="number" min="1" max={ativo.disponivel} className={CAMPO} value={quantidade} onChange={(e) => setQuantidade(e.target.value)} /></label>
        <label className="text-sm font-medium">Data *<DatePicker aria-label="Data da transferência" className="mt-1.5" value={data} max={getHojeISO()} onChange={setData} /></label>
        <SeletorParceiro rotulo="Com quem estão as receptoras" valor={com} onChange={setCom} opcoes={opcoes} />
      </div>
      {ativo.condominioId && <div><p className="mb-2 text-sm font-semibold text-ink">Quem é dono das prenhezes</p><DonoCria origem={origem} valor={dono} onChange={setDono} rotuloHerdar="Como o lote" /></div>}
      <div className="lei-gera" aria-live="polite"><h4>Vai gerar</h4><ul>
        <li><b>{n || 0} {n === 1 ? "prenhez" : "prenhezes"}</b> pendentes, previsão em {dataBR(somarDias(data, GESTACAO_DIAS))}</li>
        <li>O lote fica com <b>{Math.max(ativo.disponivel - n, 0)} disponíveis</b>{ativo.disponivel - n === 0 ? " e é concluído" : ""}</li>
      </ul></div>
      {pendente && <p role="status" className="text-sm text-ink-3">{pendente}</p>}
      <ErrorBox erro={erro} />
      <div className="flex justify-end gap-2"><Button secondary onClick={onFechar}>Cancelar</Button><Button disabled={!!pendente || salvando} onClick={() => void salvar()}>{salvando ? "Transferindo…" : "Transferir"}</Button></div>
    </div>
  </Modal>;
}

function NascimentoDialog({ ativo, opcoes, registrar, onFechar, onSalvo }: { ativo: AtivoGenetico; opcoes: OpcoesLeiloes | null; registrar: Api["nascimento"]; onFechar: () => void; onSalvo: () => void }) {
  const [data, setData] = useState(getHojeISO());
  const [sexo, setSexo] = useState<"F" | "M">(ativo.sexoPrevisto ?? "F");
  const [nome, setNome] = useState("");
  const [onde, setOnde] = useState<"SITIO" | "FORA">("SITIO");
  const [brinco, setBrinco] = useState("");
  const [registro, setRegistro] = useState("");
  const [custodianteId, setCustodianteId] = useState("");
  const [dono, setDono] = useState<DecisaoDono>({ modo: "HERDAR" });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const origem = useMemo(() => ({ titulo: "Herdado da prenhez", descricao: `Composição vigente em ${dataBR(data)}`, cotas: ativo.socios }), [ativo, data]);
  const pendente = (onde === "SITIO" ? (!brinco.trim() ? "Informe o brinco." : null) : (!custodianteId ? "Escolha com quem a cria fica." : null)) ?? donoCriaPendente(dono);
  async function salvar() {
    setErro(null); setSalvando(true);
    const envio: NascimentoEnvio = { data, sexo, nome: nome.trim() || null, destino: onde === "SITIO" ? { onde, brinco: brinco.trim(), registro: registro.trim() || null } : { onde, custodianteId }, dono };
    try { await registrar(ativo.id, envio); onSalvo(); } catch (e) { setErro(mensagem(e, "Não foi possível registrar o nascimento.")); } finally { setSalvando(false); }
  }
  return <Modal titulo="Registrar nascimento" eyebrow={`${ativo.descricao} · receptora com ${ativo.local.nome}`} onClose={onFechar}>
    <div className="grid gap-4 p-5">
      <dl className="lei-origem-gen"><div><dt>Mãe genética</dt><dd>{ativo.doadora ?? "—"}</dd></div><div><dt>Pai</dt><dd>{ativo.touro ?? "—"}</dd></div><div><dt>Receptora</dt><dd>Com {ativo.local.nome}</dd></div></dl>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-medium">Nascimento *<DatePicker aria-label="Data do nascimento" className="mt-1.5" value={data} max={getHojeISO()} onChange={setData} /></label>
        <label className="text-sm font-medium">Sexo *<SelectCampo aria-label="Sexo" className={SELECT} value={sexo} onValueChange={(v) => setSexo(v as "F" | "M")}><option value="F">Fêmea</option><option value="M">Macho</option></SelectCampo></label>
        <label className="text-sm font-medium">Nome<Input className={CAMPO} value={nome} onChange={(e) => setNome(e.target.value)} /></label>
      </div>
      <fieldset className="grid gap-2"><legend className="mb-1 text-sm font-semibold text-ink">Para onde a cria vai</legend>
        <label className="flex items-start gap-2 text-sm"><input type="radio" name="destino-cria" checked={onde === "SITIO"} onChange={() => setOnde("SITIO")} /><span><strong className="font-medium">Para o nosso sítio</strong><small className="block text-ink-3">Entra no rebanho, com brinco e pais genéticos.</small></span></label>
        <label className="flex items-start gap-2 text-sm"><input type="radio" name="destino-cria" checked={onde === "FORA"} onChange={() => setOnde("FORA")} /><span><strong className="font-medium">Fica com o vendedor ou um sócio</strong><small className="block text-ink-3">Não entra no rebanho. Aparece em Condomínios.</small></span></label>
      </fieldset>
      {onde === "SITIO"
        ? <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-medium">Brinco *<Input className={CAMPO} value={brinco} onChange={(e) => setBrinco(e.target.value)} /></label><label className="text-sm font-medium">Registro (ABCZ)<Input className={CAMPO} value={registro} placeholder="Quando sair o RGN" onChange={(e) => setRegistro(e.target.value)} /></label></div>
        : <label className="max-w-sm text-sm font-medium">Com quem *<SelectCampo aria-label="Com quem a cria fica" className={SELECT} value={custodianteId} onValueChange={setCustodianteId}><option value="">Selecione</option>{(opcoes?.parceiros ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</SelectCampo></label>}
      <div><p className="mb-2 text-sm font-semibold text-ink">Quem é dono da cria</p>
        {ativo.condominioId ? <DonoCria origem={origem} valor={dono} onChange={setDono} rotuloHerdar="Como a prenhez" /> : <p className="text-sm text-ink-3">A prenhez é só nossa: a cria também.</p>}</div>
      {pendente && <p role="status" className="text-sm text-ink-3">{pendente}</p>}
      <ErrorBox erro={erro} />
      <div className="flex justify-end gap-2"><Button secondary onClick={onFechar}>Cancelar</Button><Button disabled={!!pendente || salvando} onClick={() => void salvar()}>{salvando ? "Registrando…" : "Registrar nascimento"}</Button></div>
    </div>
  </Modal>;
}

function ReceberDialog({ ativo, opcoes, receber, onFechar, onSalvo }: { ativo: AtivoGenetico; opcoes: OpcoesLeiloes | null; receber: Api["recebimento"]; onFechar: () => void; onSalvo: () => void }) {
  const [data, setData] = useState(getHojeISO());
  const [categoriaId, setCategoriaId] = useState("");
  const [erro, setErro] = useState<string | null>(null); const [salvando, setSalvando] = useState(false);
  const categorias = opcoes?.categorias ?? [];
  // Sugere a categoria de material genético; o usuário pode trocar.
  useEffect(() => {
    if (categoriaId || !categorias.length) return;
    const sugerida = categorias.find((c) => c.usoGenetico) ?? categorias.find((c) => /embri|s[êe]men|gen[ée]tic/i.test(c.nome));
    if (sugerida) setCategoriaId(sugerida.id);
  }, [categorias, categoriaId]);
  const n = ativo.disponivel;
  async function salvar() {
    setErro(null); setSalvando(true);
    try { await receber(ativo.id, { data, categoriaId }); onSalvo(); }
    catch (e) { setErro(mensagem(e, "Não foi possível receber o lote.")); } finally { setSalvando(false); }
  }
  return <Modal titulo="Receber no sítio" eyebrow={ativo.descricao} onClose={onFechar}>
    <div className="grid gap-4 p-5">
      <p className="text-sm text-ink-3">Os embriões entram no estoque do sítio como material genético, para a TE em receptoras nossas pelo fluxo de Pecuária. A cria herda os sócios do lote.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Data de chegada *<DatePicker aria-label="Data de chegada" className="mt-1.5" value={data} max={getHojeISO()} onChange={setData} /></label>
        <label className="text-sm font-medium">Categoria *<SelectCampo aria-label="Categoria do produto" className={SELECT} value={categoriaId} onValueChange={setCategoriaId}><option value="">Selecione</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</SelectCampo></label>
      </div>
      <div className="lei-gera" aria-live="polite"><h4>Vai gerar</h4><ul>
        <li>Entrada de <b>{n} {n === 1 ? "embrião" : "embriões"}</b> no estoque do sítio, sem valor</li>
        <li>O valor da nossa parte já está na compra do arremate; com valor no estoque, o custo contaria duas vezes</li>
      </ul></div>
      <ErrorBox erro={erro} />
      <div className="flex justify-end gap-2"><Button secondary onClick={onFechar}>Cancelar</Button><Button disabled={!categoriaId || salvando} onClick={() => void salvar()}>{salvando ? "Recebendo…" : "Receber no sítio"}</Button></div>
    </div>
  </Modal>;
}

function PerdaDialog({ ativo, registrar, onFechar, onSalvo }: { ativo: AtivoGenetico; registrar: Api["perda"]; onFechar: () => void; onSalvo: () => void }) {
  const [data, setData] = useState(getHojeISO());
  const [motivo, setMotivo] = useState("Aborto");
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setErro(null); setSalvando(true);
    try { await registrar(ativo.id, { data, motivo, observacao: observacao.trim() || null }); onSalvo(); } catch (e) { setErro(mensagem(e, "Não foi possível registrar a perda.")); } finally { setSalvando(false); }
  }
  return <Modal titulo="Registrar perda" eyebrow="A prenhez sai dos pendentes. O histórico e a compra continuam." onClose={onFechar}>
    <div className="grid gap-3 p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Data *<DatePicker aria-label="Data da perda" className="mt-1.5" value={data} max={getHojeISO()} onChange={setData} /></label>
        <label className="text-sm font-medium">Motivo *<SelectCampo aria-label="Motivo da perda" className={SELECT} value={motivo} onValueChange={setMotivo}>{["Aborto", "Diagnóstico negativo", "Morte da receptora", "Outro"].map((m) => <option key={m} value={m}>{m}</option>)}</SelectCampo></label>
      </div>
      <label className="text-sm font-medium">Observação<textarea className="mt-1.5 min-h-16 w-full rounded-lg border border-input bg-card p-2 text-sm" value={observacao} maxLength={500} placeholder="Ex.: vendedor informou por e-mail em 20/11" onChange={(e) => setObservacao(e.target.value)} /></label>
      <ErrorBox erro={erro} />
      <div className="flex justify-end gap-2"><Button secondary onClick={onFechar}>Cancelar</Button><Button disabled={salvando} onClick={() => void salvar()}>{salvando ? "Registrando…" : "Registrar perda"}</Button></div>
    </div>
  </Modal>;
}

export function GeneticaModulo({ podeLancar, verValores: _verValores, api = apiPadrao }: { podeLancar: boolean; verValores: boolean; api?: Api }) {
  const [aba, setAba] = useState<TipoAtivo>("PRENHEZ");
  const [filtro, setFiltro] = useState<Filtro>("pendentes");
  const [dados, setDados] = useState<{ itens: AtivoGenetico[]; contagem: ContagemAtivos } | null>(null);
  const [opcoes, setOpcoes] = useState<OpcoesLeiloes | null>(null);
  const [nascendo, setNascendo] = useState<AtivoGenetico | null>(null);
  const [perdendo, setPerdendo] = useState<AtivoGenetico | null>(null);
  const [resultando, setResultando] = useState<AtivoGenetico | null>(null);
  const [transferindo, setTransferindo] = useState<AtivoGenetico | null>(null);
  const [recebendo, setRecebendo] = useState<AtivoGenetico | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(() => { setErro(null); api.listar(aba, "todos").then(setDados).catch((e) => setErro(mensagem(e, "Não foi possível carregar a genética."))); }, [api, aba]);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { if ((nascendo || resultando || transferindo || recebendo) && !opcoes) api.opcoes().then(setOpcoes).catch(() => undefined); }, [api, nascendo, resultando, transferindo, recebendo, opcoes]);

  const itens = dados?.itens ?? [];
  // Lote recebido no sítio e todo usado na TE segue pendente no servidor (as crias herdam dele), mas aqui sai da lista.
  const encerrado = (a: AtivoGenetico) => a.situacao !== "PENDENTE" || (!!a.material && a.disponivel === 0);
  const pendentes = itens.filter((a) => !encerrado(a));
  const visiveis = filtro === "concluidas" ? itens.filter(encerrado)
    : filtro === "atrasadas" ? pendentes.filter((a) => a.prazo?.atrasada)
      : filtro === "conosco" ? pendentes.filter((a) => a.local.tipo === "SITIO")
        : filtro === "terceiros" ? pendentes.filter((a) => a.local.tipo === "FORA") : pendentes;
  const c = dados?.contagem;
  const resumo: Record<TipoAtivo, { total: number; alerta?: string; detalhe: string }> = {
    PRENHEZ: { total: c?.PRENHEZ.total ?? 0, alerta: c?.PRENHEZ.atrasadas ? `${c.PRENHEZ.atrasadas} atrasada${c.PRENHEZ.atrasadas > 1 ? "s" : ""}` : undefined, detalhe: "pendentes" },
    ASPIRACAO: { total: c?.ASPIRACAO.total ?? 0, detalhe: "pendentes" },
    EMBRIOES: { total: c?.EMBRIOES.total ?? 0, detalhe: c?.EMBRIOES.lotes ? `em ${c.EMBRIOES.lotes} lote${c.EMBRIOES.lotes > 1 ? "s" : ""}` : "disponíveis" },
  };
  const filtros: [Filtro, string, number][] = [
    ["pendentes", "Pendentes", pendentes.length], ["atrasadas", "Atrasadas", pendentes.filter((a) => a.prazo?.atrasada).length],
    ["conosco", "Receptora conosco", pendentes.filter((a) => a.local.tipo === "SITIO").length], ["terceiros", "Com terceiros", pendentes.filter((a) => a.local.tipo === "FORA").length],
    ["concluidas", "Concluídas", itens.length - pendentes.length],
  ];

  return <PaginaFinanceira>
    <PageHeader titulo="Genética" descricao="Prenhezes, aspirações e embriões comprados, até virarem animal. A cria herda os sócios de onde veio."
      acao={podeLancar ? <Button onClick={() => navegarPara(URL_NOVO_ARREMATE)}>Registrar arremate</Button> : undefined} />
    {aviso && <p role="status" className="mb-3 rounded-lg bg-[var(--fin-positive-bg)] p-3 text-sm">{aviso}</p>}
    <ErrorBox erro={erro} />
    <div className="lei-abas" role="tablist" aria-label="Tipos de ativo">
      {ABAS.map((a) => <button key={a.tipo} type="button" role="tab" aria-selected={aba === a.tipo} className="lei-aba" onClick={() => { setAba(a.tipo); setFiltro("pendentes"); setDados(null); }}>
        <span className="rot">{a.rotulo}</span><strong>{resumo[a.tipo].total}</strong>
        {resumo[a.tipo].alerta ? <small className="alerta">{resumo[a.tipo].alerta}</small> : <small>{resumo[a.tipo].detalhe}</small>}
      </button>)}
    </div>
    {!dados && !erro ? <PaginaCarregando label="Carregando" />
      : <>
        {aba === "PRENHEZ" && itens.length > 0 && <div className="lei-chips" role="group" aria-label="Filtrar prenhezes">
          {filtros.map(([f, rotulo, n]) => <button key={f} type="button" className="lei-chip" aria-pressed={filtro === f} onClick={() => setFiltro(f)}>{rotulo} ({n})</button>)}
        </div>}
        {visiveis.length
          ? <ul className="lei-ativos">{visiveis.map((a) => <Cartao key={a.id} ativo={a} podeLancar={podeLancar} onNascimento={() => { setAviso(null); setNascendo(a); }} onPerda={() => { setAviso(null); setPerdendo(a); }} onResultado={() => { setAviso(null); setResultando(a); }} onTransferir={() => { setAviso(null); setTransferindo(a); }} onReceber={() => { setAviso(null); setRecebendo(a); }} />)}</ul>
          : <Empty acao={podeLancar ? <Button onClick={() => navegarPara(URL_NOVO_ARREMATE)}>Registrar arremate</Button> : undefined}>
            {aba === "PRENHEZ" ? (filtro === "pendentes" ? "Nenhuma prenhez pendente. Ao registrar o arremate de uma prenhez, ela aparece aqui até o nascimento." : "Nenhuma prenhez neste filtro.")
              : aba === "ASPIRACAO" ? "Nenhuma aspiração registrada." : itens.length ? "Nenhum lote com embriões disponíveis." : "Nenhum lote de embriões registrado."}
          </Empty>}
      </>}
    {nascendo && <NascimentoDialog ativo={nascendo} opcoes={opcoes} registrar={api.nascimento} onFechar={() => setNascendo(null)} onSalvo={() => { setNascendo(null); setAviso("Nascimento registrado. A cria herdou os sócios da prenhez."); carregar(); }} />}
    {resultando && <ResultadoDialog ativo={resultando} opcoes={opcoes} registrar={api.resultado} onFechar={() => setResultando(null)} onSalvo={() => { setResultando(null); setAviso("Resultado registrado. O que foi gerado herdou os sócios da aspiração."); carregar(); }} />}
    {transferindo && <TransferirDialog ativo={transferindo} opcoes={opcoes} transferir={api.transferencia} onFechar={() => setTransferindo(null)} onSalvo={() => { setTransferindo(null); setAviso("Transferência registrada. As prenhezes estão na aba Prenhezes."); carregar(); }} />}
    {recebendo && <ReceberDialog ativo={recebendo} opcoes={opcoes} receber={api.recebimento} onFechar={() => setRecebendo(null)} onSalvo={() => { setRecebendo(null); setAviso("Lote recebido no estoque do sítio. Registre a TE em Pecuária com o embrião do lote."); carregar(); }} />}
    {perdendo && <PerdaDialog ativo={perdendo} registrar={api.perda} onFechar={() => setPerdendo(null)} onSalvo={() => { setPerdendo(null); setAviso("Perda registrada."); carregar(); }} />}
  </PaginaFinanceira>;
}
