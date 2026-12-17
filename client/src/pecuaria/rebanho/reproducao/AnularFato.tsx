import { History, TriangleAlert, Warehouse, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { CampoFormulario, classeInput, PainelCadastro } from "../../../financeiro/PainelCadastro";
import { ConfirmacaoCiencia } from "../../../components/ConfirmacaoCiencia";
import { getPropriedadeAtiva } from "../../../propriedadeScope";
import { ModalAjusteReprodutivo } from "./ModalAjusteReprodutivo";
import { reqV4 } from "./api";
import "./modal-ajuste-reprodutivo.css";

type Previa = {
  fingerprint: string;
  impedimentos: string[];
  efeitos: string[];
  criasIds: string[];
  exigeDestinoConsumo?: boolean;
};

const destinos = {
  DEVOLVER_ESTOQUE: { rotulo: "Devolver ao estoque", descricao: "O material não foi usado nem descartado." },
  MANTER_CONSUMO: { rotulo: "Manter o consumo", descricao: "O material foi usado ou descartado." },
};

export function AnularFato({
  tipo,
  id,
  propriedadeId,
  onFechar,
  onSalvo,
  sobreDetalhe,
  animal,
  contexto,
  resumo,
}: {
  sobreDetalhe?: boolean;
  tipo: string;
  id: string;
  propriedadeId?: number | null;
  onFechar: () => void;
  onSalvo: () => void;
  animal?: string;
  contexto?: string;
  resumo?: Array<[string, string]>;
}) {
  const [destinoConsumo, setDestinoConsumo] = useState<"" | keyof typeof destinos>("");
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [ciencia, setCiencia] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [revisando, setRevisando] = useState(false);
  const envia = useRef(false);
  const ultimaPrevia = useRef<Previa | null>(null);
  const envio = useRef<{ payload: string; chave: string } | null>(null);
  const prop = propriedadeId ?? getPropriedadeAtiva();
  const carregar = useCallback(async (signal?: AbortSignal) => {
    setCarregando(true);
    setErro(null);
    setPrevia(null);
    setRevisando(false);
    try {
      if (!prop) throw new Error("Selecione o sítio do fato.");
      const novaPrevia = await reqV4<Previa>(
        `/reproducao/${tipo}/${id}/anulacao/previa?propriedadeId=${prop}`, undefined, "GET", prop, signal,
      );
      if (signal?.aborted) return;
      if (!novaPrevia?.fingerprint || !Array.isArray(novaPrevia.impedimentos)
        || !Array.isArray(novaPrevia.efeitos) || !Array.isArray(novaPrevia.criasIds)) {
        throw new Error("A prévia está incompleta. Consulte os efeitos novamente antes de anular.");
      }
      if (ultimaPrevia.current?.fingerprint !== novaPrevia.fingerprint) {
        setDestinoConsumo("");
        setCiencia(false);
      }
      ultimaPrevia.current = novaPrevia;
      setPrevia(novaPrevia);
    } catch (e) {
      if (!signal?.aborted) setErro(e instanceof Error ? e.message : String(e));
    } finally {
      if (!signal?.aborted) setCarregando(false);
    }
  }, [id, prop, tipo]);
  useEffect(() => {
    const consulta = new AbortController();
    void carregar(consulta.signal);
    return () => consulta.abort();
  }, [carregar]);

  const exigeDestino = previa?.exigeDestinoConsumo === true;
  const autorizado = !!previa && !previa.impedimentos.length
    && (!previa.criasIds.length || ciencia) && (!exigeDestino || !!destinoConsumo)
    && motivo.trim().length >= 5;
  const emRevisao = sobreDetalhe && revisando;
  const titulo = emRevisao || !sobreDetalhe ? "Conferir anulação do fato" : "Anular registro";

  async function salvar() {
    if (envia.current || !autorizado || !previa || !prop) return;
    if (sobreDetalhe && !emRevisao) {
      setErro(null);
      setRevisando(true);
      return;
    }
    const payload = {
      propriedadeId: prop,
      motivo,
      fingerprint: previa.fingerprint,
      cienciaPreservacaoCrias: ciencia,
      ...(exigeDestino ? { destinoConsumo } : {}),
    };
    const serializado = JSON.stringify(payload);
    if (envio.current?.payload !== serializado) {
      envio.current = { payload: serializado, chave: crypto.randomUUID() };
    }
    envia.current = true;
    setOcupado(true);
    setErro(null);
    try {
      await reqV4(`/reproducao/${tipo}/${id}/anulacao`, { ...payload, chave: envio.current.chave }, "POST", prop);
      onSalvo();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      envia.current = false;
      setOcupado(false);
    }
  }

  const rodape = <>
    {emRevisao && <Button secondary disabled={ocupado} onClick={() => { setRevisando(false); setErro(null); }}>Voltar à anulação</Button>}
    {(!sobreDetalhe || !(previa?.impedimentos.length)) && <Button danger={!sobreDetalhe || emRevisao} type="submit" form="anular-fato-v4"
      disabled={ocupado || !autorizado}>
      {ocupado ? "Anulando…" : sobreDetalhe && !emRevisao ? "Revisar anulação" : "Confirmar anulação"}
    </Button>}
  </>;

  const corpo = <form id="anular-fato-v4" className="grid gap-4" onSubmit={e => { e.preventDefault(); void salvar(); }}>
    <ErrorBox erro={erro} />
    {sobreDetalhe && contexto && <div className="modal-terrano-faixa"><History aria-hidden="true" />{contexto}</div>}
    {sobreDetalhe && !emRevisao && !!resumo?.length && <dl className="modal-terrano-grade modal-terrano-resumo">
      {resumo.map(([rotulo, valor]) => <div key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>)}
    </dl>}
    {carregando && <p role="status">Consultando os efeitos e impedimentos…</p>}
    {previa && <>
      {!!previa.efeitos.length && <section className={sobreDetalhe ? "modal-terrano-secao" : undefined}>
        {sobreDetalhe && <h3><TriangleAlert aria-hidden="true" />Efeitos da anulação</h3>}
        <ul className={sobreDetalhe ? "list-disc space-y-2 ps-5 text-sm" : "space-y-2 text-sm"}>
          {previa.efeitos.map(efeito => <li key={efeito}>{efeito}</li>)}
        </ul>
      </section>}
      {!!previa.impedimentos.length && <ErrorBox erro={previa.impedimentos.join(". ")} />}
      {emRevisao ? <dl className="modal-terrano-grade modal-terrano-resumo">
        {exigeDestino && destinoConsumo && <div><dt>Estoque</dt><dd>{destinos[destinoConsumo].rotulo}</dd></div>}
        <div><dt>Motivo da anulação</dt><dd>{motivo}</dd></div>
        {!!previa.criasIds.length && <div><dt>Cadastros e filiação das crias</dt><dd>Preservados</dd></div>}
      </dl> : !previa.impedimentos.length && <>
        {exigeDestino && <fieldset className={sobreDetalhe ? "repro-ajuste-escolhas" : "rounded-lg border border-border p-4"} disabled={ocupado}>
          <legend className="font-semibold">Destino do material consumido</legend>
          <p className="flex items-center gap-2 text-sm mb-3">
            {sobreDetalhe && <Warehouse className="size-4 shrink-0" aria-hidden="true" />}
            Confirme o que aconteceu com o material consumido.
          </p>
          {Object.entries(destinos).map(([valor, { rotulo, descricao }]) =>
            <label key={valor} className={sobreDetalhe ? "repro-ajuste-opcao" : "flex gap-2 mt-3 text-sm"}>
              <input type="radio" name="destino-consumo" required checked={destinoConsumo === valor}
                onChange={() => setDestinoConsumo(valor as keyof typeof destinos)} />
              <span><strong>{rotulo}</strong><span className={sobreDetalhe ? "block" : " ms-1"}>{descricao}</span></span>
            </label>,
          )}
        </fieldset>}
        {sobreDetalhe ?
          <CampoFormulario id="anular-motivo" rotulo="Motivo" obrigatorio>
            {props => <textarea {...props} required minLength={5} maxLength={1000} rows={2}
              className={classeInput} value={motivo} disabled={ocupado} onChange={e => setMotivo(e.target.value)} />}
          </CampoFormulario> :
          <label>Motivo
            <input required minLength={5} maxLength={1000} className={classeInput} value={motivo}
              disabled={ocupado} onChange={e => setMotivo(e.target.value)} />
          </label>}

        {!!previa.criasIds.length && <ConfirmacaoCiencia id="anular-preservar-crias" checked={ciencia} onChange={setCiencia}>
          Estou ciente de que os cadastros e a filiação das crias serão preservados.
        </ConfirmacaoCiencia>}
      </>}
    </>}
    {!carregando && (!emRevisao || erro) && <div className={sobreDetalhe ? undefined : "contents"}>
      <Button secondary disabled={ocupado} onClick={() => void carregar()}>
        {previa ? "Revisar prévia atualizada" : "Tentar novamente"}
      </Button>
    </div>}
  </form>;

  if (sobreDetalhe) {
    const acao = tipo === "tentativas" ? "tentativa" : tipo === "partos" ? "parto" : tipo === "avaliacoes" ? "avaliacao" : "situacao";
    return <ModalAjusteReprodutivo acao={acao} titulo={titulo} animal={animal}
      etapa={emRevisao ? "revisao" : "preparacao"} alterado={!!(motivo || destinoConsumo || ciencia)}
      onFechar={onFechar} bloqueado={ocupado} rodape={fechar => <>
        {!emRevisao && <Button secondary disabled={ocupado} onClick={fechar}>{previa?.impedimentos.length ? "Voltar ao registro" : "Cancelar"}</Button>}
        {rodape}
      </>}>{corpo}</ModalAjusteReprodutivo>;
  }
  return <PainelCadastro icon={Undo2} aberto titulo={titulo} onFechar={onFechar} bloqueado={ocupado} rodape={rodape}>{corpo}</PainelCadastro>;
}
