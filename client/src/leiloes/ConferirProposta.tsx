// Conferência de uma proposta da caixa de arremates (mockup aprovado: docs/design/leiloes-caixa/mockup-v1/conferir.html).
// Documento original ao lado e "Registrar arremate" preenchido com o que foi lido. Campos "conferir"/"faltando"
// precisam ser marcados como revisados; nada é gravado até o clique em "Registrar arremate".
import { useEffect, useMemo, useState } from "react";
import { Button, ErrorBox, PaginaCarregando } from "../financeiro/financeiro-ui";
import { DialogFinanceiro } from "../financeiro/DialogFinanceiro";
import {
  buscarProposta, criarParceiroLeilao, descartarProposta, LeiloesApiError, linkDocumento, registrarArremate,
  type CamposProposta, type CampoProposta, type OpcoesLeiloes, type PropostaDetalhe, type RegistrarArremateEnvio,
} from "./api";
import { estadoDaProposta, type CadastroPendente } from "./lib/proposta";
import { RegistrarArremate } from "./RegistrarArremate";

type Api = {
  buscar: (id: string) => Promise<PropostaDetalhe>;
  link: (id: string) => Promise<{ url: string; mimeType: string; nome: string }>;
  descartar: (id: string, motivo: string, propriedadeId?: number) => Promise<unknown>;
  criarParceiro: (input: { nome: string; papel: "SOCIO_CONDOMINIO" | "FORNECEDOR"; documento?: string | null }) => Promise<{ id: string; nome: string; papeis: string[] }>;
  registrar: (envio: RegistrarArremateEnvio) => Promise<{ arremateId: string; operacaoId: string; condominioId: string | null }>;
};
const apiPadrao: Api = { buscar: buscarProposta, link: linkDocumento, descartar: descartarProposta, criarParceiro: criarParceiroLeilao, registrar: registrarArremate };

const TIPO_DOC: Record<string, string> = { NOTA_LEILAO: "Nota de leilão", CONTRATO: "Contrato", CARTA_ARREMATE: "Carta de arremate", BOLETO: "Boleto", CONFIRMACAO: "Confirmação", OUTRO: "Documento" };
const mensagem = (e: unknown, padrao: string) => (e instanceof LeiloesApiError ? e.message : padrao);

function Documento({ proposta, verValores, link }: { proposta: PropostaDetalhe; verValores: boolean; link: Api["link"] }) {
  const [atual, setAtual] = useState(proposta.documentos[0]?.id ?? null);
  const [arquivo, setArquivo] = useState<{ id: string; url: string; mimeType: string; nome: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!verValores || !atual) return;
    setErro(null);
    link(atual).then((r) => setArquivo({ id: atual, ...r })).catch((e) => setErro(mensagem(e, "Não foi possível abrir o documento.")));
  }, [atual, verValores, link]);
  const doc = proposta.documentos.find((d) => d.id === atual);
  return <aside className="lei-painel-doc" aria-label="Documentos recebidos">
    {proposta.documentos.length > 1 && <div className="lei-abas-doc">{proposta.documentos.map((d) =>
      <button key={d.id} type="button" aria-pressed={d.id === atual} onClick={() => setAtual(d.id)}>{TIPO_DOC[d.tipo ?? ""] ?? d.nome}</button>)}</div>}
    {!verValores ? <p className="lei-doc-vazio">Seu acesso não mostra valores, por isso o documento fica oculto.</p>
      : erro ? <ErrorBox erro={erro} />
        : arquivo && arquivo.id === atual
          ? <>
            {arquivo.mimeType === "application/pdf"
              ? <iframe className="lei-folha-doc" src={arquivo.url} title={arquivo.nome} />
              : <img className="lei-folha-doc" src={arquivo.url} alt={`Documento ${arquivo.nome}`} />}
            <a className="mt-2 inline-block text-sm text-primary underline" href={arquivo.url} target="_blank" rel="noreferrer">Abrir {doc?.nome ?? "documento"} em outra aba</a>
          </>
          : <p className="lei-doc-vazio">Abrindo o documento…</p>}
  </aside>;
}

export function ConferirProposta({ id, opcoes: opcoesIniciais, sitioNome, verValores, podeLancar, api = apiPadrao, onConcluir, onDescartado, onVoltar }: {
  id: string;
  opcoes: OpcoesLeiloes;
  sitioNome: (id: number) => string;
  verValores: boolean;
  podeLancar: boolean;
  api?: Api;
  onConcluir: (r: { arremateId: string; condominioId: string | null }) => void;
  onDescartado: () => void;
  onVoltar: () => void;
}) {
  const [proposta, setProposta] = useState<PropostaDetalhe | null>(null);
  const [campos, setCampos] = useState<CamposProposta | null>(null);
  const [opcoes, setOpcoes] = useState(opcoesIniciais);
  const [revisados, setRevisados] = useState<Set<CampoProposta>>(new Set());
  const [avisoCadastro, setAvisoCadastro] = useState<string | null>(null);
  const [cadastrando, setCadastrando] = useState<string | null>(null);
  const [descartando, setDescartando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviandoDescarte, setEnviandoDescarte] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    setErro(null); setProposta(null);
    api.buscar(id).then((p) => { setProposta(p); setCampos(p.campos); }).catch((e) => setErro(mensagem(e, "Não foi possível abrir a proposta.")));
  }, [id, api]);

  const estado = useMemo(() => (campos ? estadoDaProposta(campos) : null), [campos]);
  if (!proposta || !campos || !estado) return <><ErrorBox erro={erro} />{!erro && <PaginaCarregando label="Abrindo a proposta" />}</>;

  const resolvida = proposta.situacao === "REGISTRADA" || proposta.situacao === "DESCARTADA";
  const faltam = estado.pendencias.filter((p) => !revisados.has(p.campo)).length;
  const bloqueio = faltam ? `Revise ${faltam} ${faltam === 1 ? "campo marcado" : "campos marcados"} antes de registrar.` : null;

  async function cadastrar(c: CadastroPendente) {
    setErro(null); setCadastrando(c.nome);
    try {
      const novo = await api.criarParceiro({ nome: c.nome, papel: c.tipo === "LEILOEIRA" ? "FORNECEDOR" : "SOCIO_CONDOMINIO", documento: c.documento });
      setOpcoes((o) => ({ ...o, parceiros: [...o.parceiros, novo].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) }));
      setCampos((atual) => atual && (c.tipo === "LEILOEIRA"
        ? { ...atual, leilao: { ...atual.leilao, leiloeiraId: novo.id } }
        : { ...atual, compradores: atual.compradores.map((x, i) => (i === c.indice ? { ...x, papel: "SOCIO" as const, parceiroId: novo.id } : x)) }));
      setAvisoCadastro(`${novo.nome} cadastrado.`);
    } catch (e) { setErro(mensagem(e, `Não foi possível cadastrar ${c.nome}.`)); }
    finally { setCadastrando(null); }
  }

  async function descartar() {
    setErro(null); setEnviandoDescarte(true);
    try { await api.descartar(proposta!.id, motivo.trim(), proposta!.propriedadeId); setDescartando(false); onDescartado(); }
    catch (e) { setErro(mensagem(e, "Não foi possível descartar a proposta.")); }
    finally { setEnviandoDescarte(false); }
  }

  const recebido = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(proposta.criadoEm));
  return <div className="lei-conferir">
    <Documento proposta={proposta} verValores={verValores} link={api.link} />
    <div className="grid content-start gap-3">
      <p className="text-sm text-ink-3">{sitioNome(proposta.propriedadeId)} · Recebido em {recebido} · {proposta.documentos.map((d) => TIPO_DOC[d.tipo ?? ""] ?? d.nome).join(" + ")}.{!resolvida && " Nada foi registrado ainda."}</p>
      <ErrorBox erro={erro} />
      {proposta.situacao === "ILEGIVEL" && <p role="status" className="lei-aviso">Não foi possível ler este documento. {proposta.motivo} Preencha o arremate à mão, conferindo pelo documento original.</p>}
      {resolvida
        ? <div className="rounded-2xl border border-border bg-card p-5 text-sm">
          <p className="font-semibold text-ink">{proposta.situacao === "REGISTRADA" ? "Esta proposta já foi registrada." : "Esta proposta foi descartada."}</p>
          {proposta.motivo && proposta.situacao === "DESCARTADA" && <p className="mt-1 text-ink-3">Motivo: {proposta.motivo}</p>}
          <Button className="mt-3" secondary onClick={onVoltar}>Voltar para Arremates e vendas</Button>
        </div>
        : <>
          {campos.avisos.length > 0 && <ul className="lei-avisos-leitura">{campos.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
          {estado.pendencias.length > 0 && <fieldset className="lei-pendencias">
            <legend>Campos para revisar</legend>
            <p className="text-sm text-ink-3">Confira no documento e corrija no formulário. Depois marque como revisado.</p>
            {estado.pendencias.map((p) => <label key={p.campo} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={revisados.has(p.campo)} aria-label={`Revisei: ${p.rotulo}`}
                onChange={(e) => setRevisados((r) => { const n = new Set(r); if (e.target.checked) n.add(p.campo); else n.delete(p.campo); return n; })} />
              <span><strong className="font-medium">{p.rotulo}</strong> <span className={`lei-origem ${p.origem}`}>{p.origem === "faltando" ? "faltando no documento" : "leitura duvidosa"}</span></span>
            </label>)}
          </fieldset>}
          {(estado.cadastros.length > 0 || avisoCadastro) && podeLancar && <div className="lei-pendencias">
            {estado.cadastros.length > 0 && <>
              <p className="text-sm font-semibold text-ink">Cadastros novos</p>
              <p className="text-sm text-ink-3">Estes nomes do documento ainda não estão cadastrados. Cadastre antes de editar o formulário, ou escolha outro cadastro no formulário.</p>
              <div className="mt-2 flex flex-wrap gap-2">{estado.cadastros.map((c) =>
                <Button key={`${c.tipo}-${c.indice ?? ""}`} secondary disabled={!!cadastrando} onClick={() => void cadastrar(c)}>
                  {cadastrando === c.nome ? "Cadastrando…" : `Cadastrar ${c.nome} como ${c.tipo === "LEILOEIRA" ? "leiloeira" : "sócio"}`}
                </Button>)}</div>
            </>}
            {avisoCadastro && <p role="status" className="mt-2 text-sm text-primary">{avisoCadastro}</p>}
          </div>}
          {podeLancar
            ? <RegistrarArremate key={proposta.id} compacto opcoes={opcoes} sitioNome={sitioNome(proposta.propriedadeId)} inicial={estado.inicial} origens={campos.origens}
              propostaId={proposta.id} bloqueio={bloqueio}
              // Grava no sítio da proposta: na visão consolidada o escopo da sessão não é o dela.
              registrar={(envio) => api.registrar({ ...envio, propriedadeId: proposta.propriedadeId })} onConcluir={onConcluir} onCancelar={onVoltar}
              acaoExtra={<Button type="button" secondary onClick={() => { setMotivo(""); setDescartando(true); }}>Descartar…</Button>} />
            : <p className="text-sm text-ink-3">Seu acesso não permite registrar arremates.</p>}
        </>}
    </div>
    {descartando && <DialogFinanceiro titulo="Descartar proposta" eyebrow="O documento continua guardado. Nada é registrado." onClose={() => setDescartando(false)}>
      <div className="grid gap-3 p-5">
        <label className="text-sm font-medium" htmlFor="lei-motivo-descarte">Motivo</label>
        <textarea id="lei-motivo-descarte" className="min-h-24 rounded-lg border border-input bg-card p-2 text-sm" value={motivo} maxLength={500}
          placeholder="Ex.: lote arrematado por outro comprador" onChange={(e) => setMotivo(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button secondary onClick={() => setDescartando(false)}>Cancelar</Button>
          <Button danger disabled={motivo.trim().length < 3 || enviandoDescarte} onClick={() => void descartar()}>{enviandoDescarte ? "Descartando…" : "Descartar proposta"}</Button>
        </div>
      </div>
    </DialogFinanceiro>}
  </div>;
}
