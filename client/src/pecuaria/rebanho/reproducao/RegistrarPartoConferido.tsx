import { Baby } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { DatePicker } from "../../../components/DatePicker";
import { getHojeISO, formatBRDateISO } from "../../../lib/hoje";
import { FormReproducao } from "./FormReproducao";
import { SelectCampo } from "../../../financeiro/SelectCampo";
import { ModalRegistroReprodutivo } from "./ModalRegistroReprodutivo";
import { EtapasParto } from "./PartoCampos";
import type { ReactNode } from "react";
import { RebanhoApiError } from "../api";
import { registrarParto, type CriaInput, type PainelReprodutivo, type PartoInput } from "./api";
import {
  declararParto,
  consultarContextoParto,
  listarPartosDeclarados,
  type ContextoParto,
  type PartoDeclarado,
} from "./maternidade-api";
import { IdentificarParto, referenciaParto } from "./IdentificarParto";
import { AvisoDataParto, avisoDataParto } from "./AvisoDataParto";
import { diferencaDiasParto } from "./previsao-parto-api";

type Escolha = {
  partosNaData?: ContextoParto["partosNaData"];
  tentativaId?: string;
  tentativa?: ContextoParto["tentativas"][number];
  previsao?: string | null;
  gestacaoId?: string | null;
  semTentativa?: true;
  declaracao?: PartoDeclarado;
};
const dataBR = (date: string) => formatBRDateISO(date.slice(0, 10));

export function RegistrarPartoConferido({
  painel,
  animalInicial,
  propriedadeId,
  modalMatriz = false,
  onFechar,
  onSalvo,
}: {
  painel: PainelReprodutivo;
  animalInicial?: string;
  propriedadeId?: number;
  modalMatriz?: boolean;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [acionador] = useState(() => document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const [animalId, setAnimalId] = useState(animalInicial ?? "");
  const [data, setData] = useState(getHojeISO);
  const [contexto, setContexto] = useState<ContextoParto | null>(null);
  const [declaracoes, setDeclaracoes] = useState<PartoDeclarado[] | null>(null);
  const [tentativaId, setTentativaId] = useState("");
  const [declaracaoId, setDeclaracaoId] = useState("");
  const [declarando, setDeclarando] = useState(false);
  const [escolha, setEscolha] = useState<Escolha>();
  const [reconferir, setReconferir] = useState("");
  const [motivoConferencia, setMotivoConferencia] = useState("");
  const [erro, setErro] = useState("");
  const [erroRelatos, setErroRelatos] = useState("");
  const [revisao, setRevisao] = useState(0);
  const [revisaoContexto, setRevisaoContexto] = useState(0);
  const [vinculoDesatualizado, setVinculoDesatualizado] = useState(false);
  const matriz = painel.animais.find((a) => a.animalId === animalId);
  const sitio = propriedadeId ?? matriz?.propriedadeId ?? undefined;
  const consultaData = reconferir || data;
  const selecionada = contexto?.tentativas.find((t) => t.id === tentativaId);
  const tentativa = escolha && !reconferir ? escolha.tentativa : selecionada;
  const candidatas = (declaracoes ?? []).filter(
    (p) =>
      p.parto?.status !== "VALIDO" &&
      (!p.referencia || consultaData.startsWith(p.referencia)),
  );
  useEffect(() => {
    let atual = true;
    setContexto(null);
    setErro("");
    if (sitio && animalId && consultaData) {
      void consultarContextoParto(animalId, sitio, consultaData)
        .then((r) => {
          if (!atual) return;
          setContexto(r);
          setTentativaId((antes) =>
            r.tentativas.some((t) => t.id === antes)
              ? antes
              : r.tentativas.length === 1
                ? r.tentativas[0].id
                : "",
          );
        })
        .catch((e) => {
          if (atual) setErro(e.message);
        });
    }
    return () => {
      atual = false;
    };
  }, [animalId, consultaData, sitio, revisao]);
  useEffect(() => {
    let atual = true;
    setDeclaracoes(null);
    setErroRelatos("");
    if (sitio && animalId)
      void listarPartosDeclarados(animalId, sitio)
        .then((r) => {
          if (atual) setDeclaracoes(r);
        })
        .catch((e) => {
          if (atual) setErroRelatos(e.message);
        });
    return () => {
      atual = false;
    };
  }, [animalId, sitio, revisao]);
  function avancar(semTentativa = false) {
    if (!contexto || !declaracoes) return;
    const declaracao = candidatas.find((p) => p.id === declaracaoId);
    setEscolha({
      tentativaId: semTentativa ? undefined : selecionada?.id ?? contexto.gestacao?.tentativaId ?? undefined,
      tentativa: semTentativa ? undefined : selecionada,
      previsao: contexto.gestacao?.previsaoParto,
      partosNaData: contexto.partosNaData,
      gestacaoId: contexto?.gestacao?.id,
      semTentativa: semTentativa ? true : undefined,
      declaracao,
    });
    if (reconferir) setData(reconferir);
    if (escolha) setRevisaoContexto(v => v + 1);
    setVinculoDesatualizado(false);
    setReconferir("");
  }
  const criasDaDeclaracao = useMemo<CriaInput[] | undefined>(() => escolha?.declaracao?.crias.map(c => ({
    viva: true, sexo: c.cria.sexo, aptidao: "LEITE", brinco: c.cria.brinco,
    nome: c.cria.nome ?? undefined, animalExistenteId: c.animalId,
  })), [escolha?.declaracao]);
  const previsao = escolha && !reconferir ? escolha.previsao : contexto?.gestacao?.previsaoParto;
  const aviso = contexto && avisoDataParto(contexto, consultaData);
  const diferenca = previsao ? diferencaDiasParto(consultaData, previsao) : null;
  const genetica = tentativa?.geneticaSnapshot;
  const material = genetica?.material;
  const usouEstoque = tentativa?.origemMaterial === "ESTOQUE" || !!tentativa?.movimentoEstoqueId;
  const nomeMaterial = material?.nome ?? (!usouEstoque ? material?.nomeProduto : null);
  const partida = material?.partida?.codigo || material?.partida?.numero;
  const maeGenetica = genetica?.mae?.nome || genetica?.mae?.brinco || genetica?.mae?.codigo;
  const paiGenetico = genetica?.pai?.nome || genetica?.pai?.brinco || genetica?.pai?.codigo;
  const tentativaEmOutroSitio = escolha && !reconferir ? !!escolha.tentativaId && !tentativa : contexto?.tentativaVinculadaForaDoSitio;
  const resumo = tentativa ? (
    <dl className={modalMatriz ? "parto-contexto-tentativa" : "grid gap-2 text-sm sm:grid-cols-2"}>
      {(!modalMatriz || escolha && !reconferir) && <div>
        <dt className="text-ink-3">Tentativa</dt>
        <dd>{rotuloTentativa(tentativa.tipo)} · {dataBR(tentativa.data)}</dd>
      </div>}
      <div>
        <dt className="text-ink-3">Previsão de parto</dt>
        <dd>{previsao ? dataBR(previsao) : "Não informada"}</dd>
      </div>
      <div>
        <dt className="text-ink-3">Material do catálogo</dt>
        <dd>{nomeMaterial ?? "Não informado"}</dd>
      </div>
      {usouEstoque && material?.nomeProduto && (
        <div>
          <dt className="text-ink-3">Produto utilizado</dt>
          <dd>{material.nomeProduto}{partida && ` · ${partida}`}</dd>
        </div>
      )}
      <div>
        <dt className="text-ink-3">Mãe genética</dt>
        <dd>{maeGenetica || (tentativa.tipo === "TE" ? "Não informada" : matriz?.nome || matriz?.brinco || "Não informada")}</dd>
      </div>
      {tentativa.tipo === "TE" && <div>
        <dt className="text-ink-3">Receptora</dt>
        <dd>{matriz?.brinco} {matriz?.nome}</dd>
      </div>}
      {tentativa.tarefa && (
        <div>
          <dt className="text-ink-3">Protocolo</dt>
          <dd>
            {tentativa.tarefa.execucao?.protocolo?.nome ??
              tentativa.tarefa.nomeSnapshot}
          </dd>
        </div>
      )}
      <div>
        <dt className="text-ink-3">Pai genético</dt>
        <dd>{paiGenetico || "Não informado"}</dd>
      </div>
    </dl>
  ) : tentativaEmOutroSitio ? (
    <p className="text-sm text-ink-3">
      Tentativa vinculada à gestação em outro sítio. Previsão de parto {previsao ? dataBR(previsao) : "não informada"}.
    </p>
  ) : null;
  function conferirDataParto(novaData: string) {
    if (!escolha) return false;
    if (novaData === data && !vinculoDesatualizado) return true;
    setContexto(null);
    setReconferir(novaData);
    setDeclaracaoId(escolha.declaracao?.id ?? "");
    if (vinculoDesatualizado) setRevisao(r => r + 1);
    else setMotivoConferencia("A data observada mudou. Confira a previsão e o vínculo nesta data.");
    return false;
  }
  async function salvar(parto: PartoInput) {
    if (!escolha) throw new Error("Confirme o contexto do parto.");
    if (!conferirDataParto(parto.data)) throw new Error("Confira novamente a data observada do parto.");
    try {
      await registrarParto({
        ...parto,
        gestacaoId: escolha.gestacaoId ?? undefined,
        ...(escolha.partosNaData?.length ? { partosConferidosNaData: escolha.partosNaData } : {}),
        previsaoPartoConferida: escolha.previsao?.slice(0, 10) ?? null,
        tentativaConfirmadaId: escolha.tentativaId,
        semTentativa: escolha.semTentativa,
        declaracaoId: escolha.declaracao?.id,
        declaracaoVersao: escolha.declaracao?.versao,
        crias: parto.crias.map(c => c.animalExistenteId
          ? { animalExistenteId: c.animalExistenteId, sexo: c.sexo, viva: c.viva, aptidao: c.aptidao, pesoKg: c.pesoKg }
          : c),
      });
    } catch (falha) {
      if (falha instanceof RebanhoApiError && ["tentativaConfirmadaId", "gestacaoId", "declaracaoId", "previsaoPartoConferida", "partosConferidosNaData"].includes(falha.campo ?? "")) {
        setContexto(null);
        setDeclaracoes(null);
        setVinculoDesatualizado(true);
        setReconferir(parto.data);
        setMotivoConferencia(falha.message);
        setDeclaracaoId(escolha.declaracao?.id ?? "");
        setRevisao(r => r + 1);
      }
      throw falha;
    }
  }
  const cancelarConferencia = escolha ? () => setReconferir("") : onFechar;
  const titulo = modalMatriz && !escolha ? "Registrar parto" : "Confirmar tentativa";
  const acoes = <div className="flex min-w-0 flex-wrap justify-end gap-2">
    {escolha && <Button type="button" secondary onClick={cancelarConferencia}>Voltar</Button>}
    {(!contexto || contexto.tentativas.length > 0 || contexto.tentativaVinculadaForaDoSitio) && <Button
      type="button"
      disabled={!declaracoes || (!selecionada && !contexto?.tentativaVinculadaForaDoSitio)}
      onClick={() => avancar()}>
      {modalMatriz ? escolha ? "Reconfirmar tentativa" : "Continuar com a tentativa" : "Confirmar tentativa e continuar"}
    </Button>}
    {contexto && !contexto.gestacao?.tentativaId && (
      <Button type="button" className="h-auto min-w-0 max-w-full whitespace-normal text-center" secondary={contexto.tentativas.length > 0} disabled={!declaracoes} onClick={() => avancar(true)}>
        {contexto.gestacao ? "Confirmar gestação sem tentativa" : "Continuar sem tentativa"}
      </Button>
    )}
  </div>;
  const matrizNome = [matriz?.brinco, matriz?.nome].filter(Boolean).join(" · ");
  const formularioDeclaracao = declarando && sitio && (
    <IdentificarParto
      modalDeclaracao={{ titulo: "Informar parto anterior", contexto: matrizNome, voltar: "Voltar ao parto" }}
      matrizId={animalId}
      propriedadeId={sitio}
      onVoltar={() => setDeclarando(false)}
      onIncluir={async ({ identidades: _identidades, ...parto }) => {
        await declararParto(animalId, sitio, parto);
        onSalvo();
      }}
    />
  );
  const confirmacao = (
    <div className={modalMatriz ? "grid gap-4" : "grid gap-4 p-5"}>
      {modalMatriz && !escolha && <EtapasParto etapa="parto" />}
      <ErrorBox erro={erro || erroRelatos || (reconferir && motivoConferencia)} />
      {(erro || erroRelatos) && <Button type="button" secondary onClick={() => setRevisao(r => r + 1)}>Tentar novamente</Button>}
      {animalInicial || escolha ? (modalMatriz ? null : <p className="text-sm"><strong>Matriz</strong> · {matrizNome}</p>)
        : <label className="grid gap-1 text-sm">Matriz
          <SeletorContextoParto modalMatriz={modalMatriz} valor={animalId} rotulo="Matriz" onChange={v => {
            setContexto(null);
            setDeclaracoes(null);
            setDeclaracaoId("");
            setTentativaId("");
            setAnimalId(v);
          }}>
            <option value="">Escolha a matriz</option>
            {painel.animais.map(a => <option key={a.animalId} value={a.animalId}>{a.brinco} {a.nome}</option>)}
          </SeletorContextoParto>
        </label>}
      {escolha ? <p className="text-sm">Confira a tentativa para a data efetiva de {dataBR(consultaData)}.</p>
        : <label className="grid gap-1 text-sm">Data observada do parto
          <DatePicker popoverClassName={modalMatriz ? "z-[1300]" : undefined} value={data} max={getHojeISO()} onChange={d => {
            setContexto(null);
            setDeclaracaoId("");
            setData(d);
          }} />
        </label>}
      {animalId && !sitio && <p className="text-sm">Selecione o sítio da matriz para continuar.</p>}
      {animalId && sitio && consultaData && !erro && !erroRelatos && (!contexto || !declaracoes) &&
        <p role="status" className="text-sm text-ink-3">Consultando as tentativas e declarações da matriz…</p>}
      {contexto && <>
        <p className="text-sm">Situação reprodutiva em {dataBR(consultaData)} · {contexto.situacao.replaceAll("_", " ").toLowerCase()}</p>
        {contexto.tentativas.length ? <label className="grid gap-1 text-sm">Tentativa compatível
          <SeletorContextoParto modalMatriz={modalMatriz} valor={tentativaId} rotulo="Tentativa compatível" onChange={setTentativaId}>
            <option value="">Selecione a tentativa</option>
            {contexto.tentativas.map(t => <option key={t.id} value={t.id}>{modalMatriz ? rotuloTentativa(t.tipo) : t.tipo} · {dataBR(t.data)}</option>)}
          </SeletorContextoParto>
        </label> : !contexto.tentativaVinculadaForaDoSitio && (
          <p className="text-sm">Nenhuma tentativa compatível encontrada para essa data.</p>
        )}
        {resumo}
        {contexto.gestacao && !tentativa && !tentativaEmOutroSitio && <p className="text-sm">
          Previsão de parto · {previsao ? dataBR(previsao) : "Não informada"}
        </p>}
        {aviso && sitio && <AvisoDataParto aviso={aviso} propriedadeId={sitio}/>}
        {!aviso && diferenca !== null && <p role="status" className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
          {diferenca === 0 ? "Parto na data prevista." :
            `Confira a data observada: ${Math.abs(diferenca)} ${Math.abs(diferenca) === 1 ? "dia" : "dias"} ${diferenca < 0 ? "antes" : "depois"} da previsão.`}
        </p>}
        {candidatas.length > 0 && <label className="grid gap-1 text-sm">Declaração do mesmo parto
          <SeletorContextoParto modalMatriz={modalMatriz} valor={declaracaoId} rotulo="Declaração do mesmo parto" onChange={setDeclaracaoId}>
            <option value="">Sem conciliação selecionada</option>
            {candidatas.map(p => <option key={p.id} value={p.id}>
              {referenciaParto(p.referencia)} · {p.crias.map(c => c.cria.brinco).join(", ") || "Cria não cadastrada"}
            </option>)}
          </SeletorContextoParto>
        </label>}
      </>}
      {!escolha && animalId && sitio && <Button type="button" secondary className="justify-self-start" onClick={() => setDeclarando(true)}>
        Informar parto anterior
      </Button>}
    </div>
  );
  return (
    <>
      {escolha && (
        <FormReproducao
          acao="parto"
          painel={painel}
          animalInicial={animalId}
          propriedadeId={sitio}
          matrizFixa
          modalMatriz={modalMatriz}
          onConferirDataParto={conferirDataParto}
          retornoFoco={acionador}
          revisaoContextoParto={revisaoContexto}
          dataInicial={data}
          partoSemTentativa={!!escolha.semTentativa}
          criasIniciais={criasDaDeclaracao}
          conteudoExtra={<>
            {escolha.semTentativa ? <>
              <p className="text-sm text-ink-3">Parto acompanhado sem tentativa vinculada.</p>
              {escolha.previsao && <p className="text-sm">Previsão de parto · {dataBR(escolha.previsao)}</p>}
            </> : resumo}
            {escolha.declaracao && <p className="text-sm">Conciliação com declaração de {referenciaParto(escolha.declaracao.referencia)}</p>}
          </>}
          onRegistrar={(p) => salvar(p as PartoInput)}
          onFechar={onFechar}
          onSalvo={onSalvo}
        />
      )}
      {(!escolha || reconferir) && (modalMatriz ? (
        <ModalRegistroReprodutivo acao="parto" titulo={titulo} animal={matrizNome} elevado={!!escolha} retornoFoco={escolha ? undefined : acionador}
          onFechar={cancelarConferencia} rodape={acoes}>
          {confirmacao}
        </ModalRegistroReprodutivo>
      ) : (
        <DialogFinanceiro icon={Baby} titulo={titulo} onClose={cancelarConferencia} rodape={acoes}>
          {confirmacao}
        </DialogFinanceiro>
      ))}
      {formularioDeclaracao}
    </>
  );
}

const rotulosTentativa: Record<string, string> = { IA: "Inseminação", TE: "Transferência de embrião", COBERTURA: "Cobertura" };
const rotuloTentativa = (tipo?: string) => tipo ? rotulosTentativa[tipo] ?? tipo : "Tentativa";

function SeletorContextoParto({ modalMatriz, valor, rotulo, onChange, children }: {
  modalMatriz: boolean; valor: string; rotulo: string; onChange: (valor: string) => void; children: ReactNode;
}) {
  return modalMatriz
    ? <SelectCampo value={valor} aria-label={rotulo} onValueChange={onChange}>{children}</SelectCampo>
    : <select className="rounded border border-border p-2" value={valor} onChange={e => onChange(e.target.value)}>{children}</select>;
}
