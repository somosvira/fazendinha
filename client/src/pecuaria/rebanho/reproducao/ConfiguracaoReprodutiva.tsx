import { ParametroOpcional } from "../../../components/ParametroOpcional";
import { DatePicker } from "../../../components/DatePicker";
import { Empty } from "@/financeiro/financeiro-ui";
import { CriteriosAptidaoFormulario, ResumoCriteriosAptidao, grupoCriteriosVazio } from "./CriteriosAptidaoFormulario";
import { ModalPolitica } from "./ModalPolitica";
import { getHojeISO } from "../../../lib/hoje";
import { ConfiguracaoAcompanhamento } from "./ConfiguracaoAcompanhamento";
import { VersoesPolitica } from "./VersoesPolitica";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Checkbox } from "../../../components/ui/checkbox";
import {
  criarPolitica,
  listarPoliticas,
  type ParametrosElegibilidade,
  type PapelElegibilidade,
  type PoliticaElegibilidade,
} from "./elegibilidade-api";
import { EsqueletoFormulario } from "../../../components/Esqueleto";
import { SelectCampo } from "@/financeiro/SelectCampo";
export function ConfiguracaoReprodutiva({
  propriedadeId,
  podeLancar,
}: {
  propriedadeId: number;
  podeLancar: boolean;
}) {
  const [formularioAberto, setFormularioAberto] = useState(false);
  const [edicao, setEdicao] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [vacas, setVacas] = useState(grupoCriteriosVazio);
  const [novilhas, setNovilhas] = useState(grupoCriteriosVazio);
  const [diasAvaliacao, setDiasAvaliacao] = useState<number | null>(null);
  const [motivoVersao, setMotivoVersao] = useState("");
  const [politicas, setPoliticas] = useState<PoliticaElegibilidade[]>([]);
  const [vigencia, setVigencia] = useState("");
  const [primiparas, setPrimiparas] = useState("");
  const [multiparas, setMultiparas] = useState("");
  const [aborto, setAborto] = useState("");
  const [pevAborto, setPevAborto] = useState("");
  const [descarte, setDescarte] = useState("");
  const [restricoes, setRestricoes] = useState("");
  const [perda, setPerda] = useState("");
  const [papeis, setPapeis] = useState<PapelElegibilidade[]>([]);
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // O mesmo sítio pode ser reaberto antes de o salvamento anterior terminar.
  const envio = useRef<symbol | null>(null);
  const chave = useRef<{ assinatura: string; chave: string } | null>(null);
  useEffect(() => {
    let ativo = true;
    setOcupado(false);
    setPoliticas([]);
    setErro("");
    setMensagem("");
    setFormularioAberto(false);
    setCarregando(true);
    limparFormulario();
    void listarPoliticas(propriedadeId)
      .then((v) => {
        if (ativo) { setPoliticas(v); preencherFormulario(politicaAtual(v)); }
      })
      .catch((e) => {
        if (ativo) setErro(e.message);
      }).finally(() => { if (ativo) setCarregando(false); });
    return () => {
      ativo = false;
      envio.current = null;
    };
  }, [propriedadeId]);
  function limparFormulario() {
    setVigencia("");
    setPrimiparas("");
    setMultiparas("");
    setAborto("");
    setPevAborto("");
    setDescarte("");
    setRestricoes("");
    setPerda("");
    setPapeis([]); setVacas(grupoCriteriosVazio()); setNovilhas(grupoCriteriosVazio()); setDiasAvaliacao(null); setMotivoVersao("");
    chave.current = null;
  }
  function preencherFormulario(p?: PoliticaElegibilidade) {
    limparFormulario();
    setVigencia(getHojeISO());
    if (p) {
      const v = p.parametros;
      setPrimiparas(String(v.pevPrimiparasDias)); setMultiparas(String(v.pevMultiparasDias));
      setAborto(v.aborto); setPevAborto(v.pevAposAbortoDias == null ? "" : String(v.pevAposAbortoDias));
      setDescarte(v.descarte); setRestricoes(v.restricoes); setPerda(v.perdaGestacional); setPapeis([...v.papeisIncluidos]);
      if (v.criteriosAptidao) { setVacas(v.criteriosAptidao.vacas); setNovilhas(v.criteriosAptidao.novilhas); setDiasAvaliacao(v.criteriosAptidao.diasAvaliacaoPosParto); }
    }
    setFormularioAberto(true); setEdicao(e => e + 1);
  }
  function politicaAtual(lista: PoliticaElegibilidade[]) {
    return [...lista].filter(p => p.vigenteDesde.slice(0,10) <= getHojeISO()).sort((a,b) => b.vigenteDesde.localeCompare(a.vigenteDesde) || b.versao-a.versao)[0];
  }
  function fecharFormulario() { preencherFormulario(vigente); setErro(""); }
  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (envio.current) return;
    setErro("");
    setMensagem("");
    if (!papeis.length) {
      setErro("Selecione ao menos um papel reprodutivo incluído.");
      return;
    }
    const parametros: ParametrosElegibilidade = {
      versao: 2,
      criteriosAptidao: { vacas, novilhas, diasAvaliacaoPosParto: diasAvaliacao },
      metodologia: "IDEAGRI_IILB_BASE_V1",
      pevPrimiparasDias: Number(primiparas),
      pevMultiparasDias: Number(multiparas),
      aborto: aborto as ParametrosElegibilidade["aborto"],
      pevAposAbortoDias:
        aborto === "PEV_CONFIGURADO" ? Number(pevAborto) : null,
      descarte: descarte as ParametrosElegibilidade["descarte"],
      restricoes: restricoes as ParametrosElegibilidade["restricoes"],
      perdaGestacional: perda as ParametrosElegibilidade["perdaGestacional"],
      papeisIncluidos: papeis,
    };
    const input = { propriedadeId, vigenteDesde: vigencia, parametros, motivo: motivoVersao };
    const assinatura = JSON.stringify(input);
    if (chave.current?.assinatura !== assinatura)
      chave.current = { assinatura, chave: crypto.randomUUID() };
    const tentativa = Symbol();
    envio.current = tentativa;
    setOcupado(true);
    try {
      const gravada = await criarPolitica({ ...input, chave: chave.current.chave });
      if (envio.current !== tentativa) return;
      let lista: PoliticaElegibilidade[];
      let aviso = "Alterações salvas. Os ciclos já vinculados conservam sua política.";
      try {
        lista = await listarPoliticas(propriedadeId);
      } catch {
        // A escrita foi confirmada. A falha da leitura não pede novo envio.
        lista = [gravada, ...politicas.filter(p => p.id !== gravada.id)];
        aviso = "Alterações salvas. Recarregue a página para atualizar o histórico de versões.";
      }
      if (envio.current !== tentativa) return;
      setPoliticas(lista);
      preencherFormulario(politicaAtual(lista));
      setMensagem(aviso);
    } catch (e) {
      if (envio.current === tentativa) {
        setErro(e instanceof Error ? e.message : "Não foi possível registrar a política.");
      }
    } finally {
      if (envio.current === tentativa) {
        envio.current = null;
        setOcupado(false);
      }
    }
  }
  const vigente = politicaAtual(politicas);
  const politicasOrdenadas = [...politicas].sort((a, b) => Number(b.id === vigente?.id) - Number(a.id === vigente?.id) || b.vigenteDesde.localeCompare(a.vigenteDesde) || b.versao - a.versao);
  return (
    <section className="space-y-5">
      {erro && !formularioAberto && (
        <p role="alert" className="rounded border border-destructive p-3">
          {erro}
        </p>
      )}
      {mensagem && <p role="status">{mensagem}</p>}

      {podeLancar && !carregando && formularioAberto && (
        <ModalPolitica emPagina key={edicao} aberto titulo="Regras de aptidão e indicadores" onFechar={fecharFormulario} bloqueado={ocupado} largura="ampla" rodape={<><Button form="nova-politica-reprodutiva" type="submit" disabled={ocupado}>{ocupado ? "Salvando…" : "Salvar alterações"}</Button></>}>
        {erro && <p role="alert" className="mb-4 text-destructive">{erro}</p>}
        <form id="nova-politica-reprodutiva"
          onSubmit={salvar}
          className="space-y-4"
        >
          <fieldset disabled={ocupado} className="space-y-4 min-w-0">

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label>
              Vigente desde
              <DatePicker required value={vigencia} onChange={(valor) => setVigencia(valor)} />
            </label>
            <label>
              PEV após primeiro parto (dias)
              <Input
                required
                type="number"
                min="0"
                max="2000"
                value={primiparas}
                onChange={(e) => setPrimiparas(e.target.value)}
              />
            </label>
            <label>
              PEV após demais partos (dias)
              <Input
                required
                type="number"
                min="0"
                max="2000"
                value={multiparas}
                onChange={(e) => setMultiparas(e.target.value)}
              />
            </label>
            <Escolha
              rotulo="Após aborto"
              valor={aborto}
              mudar={setAborto}
              opcoes={[
                ["PEV_CONFIGURADO", "Cumprir PEV específico"],
                ["LIBERACAO_EXPLICITA", "Exigir avaliação individual"],
              ]}
            />
            {aborto === "PEV_CONFIGURADO" && (
              <label>
                PEV após aborto (dias)
                <Input
                  required
                  type="number"
                  min="0"
                  max="2000"
                  value={pevAborto}
                  onChange={(e) => setPevAborto(e.target.value)}
                />
              </label>
            )}
            <Escolha
              rotulo="Matrizes em descarte"
              valor={descarte}
              mudar={setDescarte}
              opcoes={[
                ["EXCLUIR", "Excluir do denominador"],
                ["INCLUIR", "Incluir no denominador"],
              ]}
            />
            <Escolha
              rotulo="Restrições reprodutivas"
              valor={restricoes}
              mudar={setRestricoes}
              opcoes={[
                ["EXCLUIR", "Excluir enquanto vigentes"],
                ["APENAS_ALERTAR", "Apenas alertar"],
              ]}
            />
            <Escolha
              rotulo="Após perda gestacional"
              valor={perda}
              mudar={setPerda}
              opcoes={[
                ["EXIGE_LIBERACAO", "Exigir nova avaliação"],
                ["RETOMAR_CICLO", "Retomar regras do ciclo"],
              ]}
            />
          </div>
          <div className="border-t pt-5">
            <h4 className="text-base font-semibold">Critérios de avaliação reprodutiva</h4>
            <div className="mt-3"><ParametroOpcional id="criterio-avaliacao-pos-parto" rotulo="Solicitar avaliação após parto comprovado" rotuloCampo="Dias após parto comprovado" unidade="dias" min={0} max={2000}
              ativo={diasAvaliacao !== null} onAtivo={ligado => setDiasAvaliacao(ligado ? 45 : null)}
              valor={diasAvaliacao === null || Number.isNaN(diasAvaliacao) ? "" : String(diasAvaliacao)} onValor={texto => setDiasAvaliacao(texto === "" ? Number.NaN : Number(texto))}
              ajuda="Referência: 45 dias." /></div>
            <div className="mt-5 grid gap-8 lg:grid-cols-2"><CriteriosAptidaoFormulario titulo="Vacas" valor={vacas} onChange={setVacas}/><CriteriosAptidaoFormulario titulo="Novilhas" valor={novilhas} onChange={setNovilhas}/></div>
            <label className="mt-4 block">Motivo da alteração<Input required minLength={5} maxLength={1000} value={motivoVersao} onChange={e => setMotivoVersao(e.target.value)}/></label>
          </div>
          <fieldset>
            <legend className="mb-2 text-base font-semibold">Papéis incluídos nos indicadores</legend>
            {(
              [
                ["NENHUM", "Nenhum"],
                ["DOADORA", "Doadora"],
                ["RECEPTORA", "Receptora"],
              ] as const
            ).map(([id, nome]) => (
              <label className="mr-5 inline-flex min-h-6 items-center gap-2" key={id}>
                <Checkbox
                  checked={papeis.includes(id)}
                  onCheckedChange={() =>
                    setPapeis(
                      papeis.includes(id)
                        ? papeis.filter((p) => p !== id)
                        : [...papeis, id],
                    )
                  }
                />
                {nome}
              </label>
            ))}
          </fieldset>

          </fieldset>
        </form>
        </ModalPolitica>
      )}
      {carregando && <EsqueletoFormulario label="Carregando política" campos={12} />}
      {!carregando && !erro && !politicas.length && <Empty>Nenhuma política registrada neste sítio.</Empty>}
      {!carregando && vigente && (!formularioAberto || !podeLancar) && <ResumoPolitica p={vigente} />}
      {!carregando && politicasOrdenadas.length > 0 && <VersoesPolitica titulo="Versões das regras de aptidão e indicadores" versoes={politicasOrdenadas} vigenteId={vigente?.id} />}
      <ConfiguracaoAcompanhamento propriedadeId={propriedadeId} podeLancar={podeLancar}/>
    </section>
  );
}
function Escolha({
  rotulo,
  valor,
  mudar,
  opcoes,
}: {
  rotulo: string;
  valor: string;
  mudar: (v: string) => void;
  opcoes: string[][];
}) {
  return (
    <label>
      {rotulo}
      <SelectCampo
        required
        value={valor}
        onValueChange={(valor) => mudar(valor)}
        className="h-10 w-full rounded-md border bg-background px-3"
      >
        <option value="">Selecione a regra</option>
        {opcoes.map(([v, t]) => (
          <option value={v} key={v}>
            {t}
          </option>
        ))}
      </SelectCampo>
    </label>
  );
}

function ResumoPolitica({ p }: { p: PoliticaElegibilidade }) {
  return <section aria-label="Política vigente" className="rounded-lg border border-border bg-card p-4">
    <h4 className="text-base font-semibold">Política vigente · versão {p.versao} · desde {p.vigenteDesde.slice(0, 10).split("-").reverse().join("/")}</h4>
      <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-ink-3">PEV primeiro parto</dt>
          <dd className="font-medium">{p.parametros.pevPrimiparasDias} dias</dd>
        </div>
        <div>
          <dt className="text-sm text-ink-3">PEV demais partos</dt>
          <dd className="font-medium">{p.parametros.pevMultiparasDias} dias</dd>
        </div>
        <div>
          <dt className="text-sm text-ink-3">Aborto</dt>
          <dd className="font-medium">
            {p.parametros.aborto === "PEV_CONFIGURADO"
              ? `${p.parametros.pevAposAbortoDias} dias de PEV`
              : "Avaliação individual (regra histórica)"}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-ink-3">Descarte</dt>
          <dd className="font-medium">
            {p.parametros.descarte === "EXCLUIR" ? "Excluir" : "Incluir"}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-ink-3">Restrições</dt>
          <dd className="font-medium">
            {p.parametros.restricoes === "EXCLUIR"
              ? "Excluir enquanto vigentes"
              : "Apenas alertar"}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-ink-3">Perda gestacional</dt>
          <dd className="font-medium">
            {p.parametros.perdaGestacional === "EXIGE_LIBERACAO"
              ? "Exigir avaliação individual (regra histórica)"
              : "Retomar ciclo"}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-ink-3">Papéis incluídos</dt>
          <dd className="font-medium">
            {p.parametros.papeisIncluidos
              .map((v) =>
                v === "NENHUM"
                  ? "Nenhum"
                  : v === "DOADORA"
                    ? "Doadora"
                    : "Receptora",
              )
              .join(", ")}
          </dd>
        </div>
      </dl>
      {p.parametros.criteriosAptidao && <div className="mt-4 space-y-3 border-t pt-3"><p>{p.parametros.criteriosAptidao.diasAvaliacaoPosParto === null ? "Sem disparo por dias pós-parto." : `Avaliação devida após ${p.parametros.criteriosAptidao.diasAvaliacaoPosParto} dias de parto comprovado.`}</p><ResumoCriteriosAptidao titulo="Vacas" valor={p.parametros.criteriosAptidao.vacas}/><ResumoCriteriosAptidao titulo="Novilhas" valor={p.parametros.criteriosAptidao.novilhas}/></div>}
      <p className="mt-3 text-sm text-muted-foreground">
        Base IDEAGRI/IILB — política de critérios {p.parametros.versao === 2 ? "com critérios de aviso" : "histórica"}
      </p>
  </section>;
}
