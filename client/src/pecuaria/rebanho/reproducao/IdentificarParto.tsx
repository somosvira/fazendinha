import { ConfirmacaoCiencia } from "../../../components/ConfirmacaoCiencia";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { SeletorCria } from "../components/SeletorCria";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CalendarDays, Baby } from "lucide-react";
import { PainelCadastro } from "../../../financeiro/PainelCadastro";
import { SelectBuscavel } from "../../../components/SelectBuscavel";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { listarAnimais } from "../api";
import type { PartoDeclaradoInput } from "./maternidade-api";

export function referenciaParto(valor?: string | null) {
  return valor ? valor.split("-").reverse().join("/") : "Data desconhecida";
}

type Cria = { id: string; nome: string; data?: string; estimada?: boolean };
type Rascunho = PartoDeclaradoInput & { identidades?: Cria[] };
export type PartoEntrada = Rascunho & { saldoAnterior: "INCLUIDO" };

export function IdentificarParto({
  propriedadeId,
  matrizId,
  dataEntrada,
  dataNascimento,
  inicial,
  modalDeclaracao,
  emCadastro,
  criasReservadas,
  datasReservadas,
  retornoFoco,
  onIncluir,
  onVoltar,
}: {
  propriedadeId: number;
  matrizId?: string;
  dataEntrada?: string;
  dataNascimento?: string;
  inicial?: Rascunho;
  modalDeclaracao?: { titulo: string; contexto?: string; voltar: string; cabecalho?: ReactNode; alteracoes?: boolean };
  emCadastro?: boolean;
  criasReservadas?: ReadonlySet<string>;
  datasReservadas?: ReadonlySet<string>;
  retornoFoco?: HTMLElement | null;
  onIncluir: (parto: Rascunho) => void | Promise<unknown>;
  onVoltar: () => void;
}) {
  const controleId = useId();
  const enviando = useRef(false);
  const [buscando, setBuscando] = useState<number | null>(inicial?.crias.length ? null : 0);
  const [id] = useState(() => inicial?.id ?? crypto.randomUUID());
  const [crias, setCrias] = useState(inicial?.crias ?? []);
  const [identidades, setIdentidades] = useState(inicial?.identidades ?? []);
  const [semCria, setSemCria] = useState(!!inicial && !inicial.crias.length);
  const [referencia, setReferencia] = useState(inicial?.referencia ?? "");
  const [precisao, setPrecisao] = useState(inicial?.referencia?.length ?? 0);
  const [saldo, setSaldo] = useState<PartoDeclaradoInput["saldoAnterior"]>(
    inicial?.saldoAnterior ?? (emCadastro ? "INCLUIDO" : "A_CONFERIR"),
  );
  const [nota, setNota] = useState(inicial?.observacao ?? "");
  const [mostrarNota, setMostrarNota] = useState(!!inicial?.observacao);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const data = semCria ? referencia : identidades[0]?.data;
  const referenciaAnterior = emCadastro && inicial && !inicial.crias.length ? referencia : undefined;
  function selecionarCria(indice: number, animalId: string, nova?: Cria) {
    const anterior = crias[indice]?.animalId;
    setCrias(atuais => Array.from({ length: Math.max(atuais.length, indice + 1) }, (_, i) =>
      i === indice && atuais[i]?.animalId !== animalId ? { animalId } : atuais[i],
    ));
    setIdentidades(atuais => [...atuais.filter(c => c.id !== anterior), ...(nova ? [nova] : [])]);
  }
  const antes =
    data &&
    dataEntrada &&
    (data.length === 10
      ? data >= dataEntrada
      : data > dataEntrada.slice(0, data.length));
  const nascimentoIncompativel =
    data &&
    dataNascimento &&
    (data < dataNascimento.slice(0, data.length) || data === dataNascimento);
  const conflito = nascimentoIncompativel
    ? "Confira o nascimento da matriz e a referência do parto."
    : antes && saldo === "INCLUIDO"
      ? "Este parto precisa ser anterior à entrada da matriz."
      : "";

  async function incluir() {
    if (enviando.current || invalido) return;
    enviando.current = true;
    setOcupado(true);
    setErro("");
    try {
      await onIncluir({
        id,
        crias: semCria ? [] : crias,
        identidades: semCria ? [] : identidades,
        saldoAnterior: saldo,
        referencia: semCria && precisao ? referencia : referenciaAnterior || null,
        observacao: nota.trim() || null,
      });
    } catch (e) {
      setErro(
        e instanceof Error ? e.message : "Não foi possível incluir o parto.",
      );
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }
  function bloquearEnvio(e: FormEvent) {
    e.stopPropagation();
  }

  const invalido = ocupado || !!conflito || (semCria
    ? !!precisao && referencia.length !== precisao
    : !crias.length || crias.some(c => !c.animalId));

  const campos = (
    <div className={modalDeclaracao ? "grid gap-4" : "grid gap-3 p-5"} onSubmit={bloquearEnvio}>
      {modalDeclaracao?.cabecalho}
      <ErrorBox erro={erro || conflito} />
      {!emCadastro && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={semCria} onChange={e => setSemCria(e.target.checked)} /> Cria não cadastrada</label>}
      {emCadastro && inicial && !inicial.crias.length && <ConfirmacaoCiencia
        id={`${controleId}-sem-cria`}
        checked={!semCria}
        onChange={valor => setSemCria(!valor)}
      >Vincular cria a este parto</ConfirmacaoCiencia>}
      {!semCria ? (
        <>
          {(crias.length ? crias : [{ animalId: "" }]).map((cria, i) => (
            <div key={i} className="grid gap-2 border-b border-border pb-3">
              <div className="grid items-start gap-3 sm:grid-cols-2">
                {emCadastro ? <div className="sm:col-span-2">
                  {buscando === i ? <SeletorCria
                    propriedadeId={propriedadeId}
                    selecionado={cria.animalId}
                    impedimento={animal => {
                      const nascimento = animal.dataNascimento.slice(0, 10);
                      if (criasReservadas?.has(animal.id) || crias.some((c, j) => j !== i && c.animalId === animal.id))
                        return "Cria já vinculada neste cadastro.";
                      if ((dataNascimento && nascimento <= dataNascimento) || (dataEntrada && nascimento >= dataEntrada))
                        return "Nascimento fora do período anterior à entrada da matriz.";
                      if (datasReservadas?.has(nascimento))
                        return "Já há um parto nesta data. Reveja o vínculo para incluir outra cria.";
                      const outra = identidades.find(c => c.id !== cria.animalId && c.data);
                      if ((outra?.data && nascimento !== outra.data) || (referenciaAnterior && !nascimento.startsWith(referenciaAnterior)))
                        return "Nascimento incompatível com a data deste parto.";
                    }}
                    onSelecionar={animal => selecionarCria(i, animal.id, {
                      id: animal.id,
                      nome: [animal.brinco, animal.nome].filter(Boolean).join(" · "),
                      data: animal.dataNascimento.slice(0, 10),
                      estimada: animal.nascimentoEstimado,
                    })}
                  /> : <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-sm">{identidades.find(c => c.id === cria.animalId)?.nome ?? `Cria ${i + 1}`}</strong>
                    <Button secondary type="button" onClick={() => setBuscando(i)}>Trocar cria{crias.length > 1 ? ` ${i + 1}` : ""}</Button>
                  </div>}
                </div> : <SelectBuscavel<Cria>
                  rotulo={i === 0 ? "Cria" : `Cria ${i + 1}`}
                  valor={cria.animalId}
                  placeholder="Selecione pelo brinco ou nome"
                  buscar={async ({ busca, selecionadoId }) => {
                    const pronta = identidades.find(
                      (c) => c.id === selecionadoId,
                    );
                    if (pronta) return { itens: [pronta], total: 1 };
                    if (selecionadoId) return { itens: [], total: 0 };
                    const resultado = await listarAnimais(
                      { busca, situacao: "TODOS", pageSize: 15 },
                      propriedadeId,
                    );
                    const itens = resultado.itens
                      .filter(
                        (a) =>
                          a.id !== matrizId &&
                          (a.id === cria.animalId ||
                            !crias.some((c) => c.animalId === a.id)),
                      )
                      .map((a) => ({
                        id: a.id,
                        nome: [a.brinco, a.nome].filter(Boolean).join(" · "),
                        data: a.dataNascimento.slice(0, 10),
                        estimada: a.nascimentoEstimado,
                      }));
                    return {
                      itens,
                      total: Math.max(itens.length, resultado.total),
                    };
                  }}
                  onChange={(animalId, opcao) => selecionarCria(i, animalId, opcao)}
                />}
                {identidades.find((c) => c.id === cria.animalId)?.data && (
                  <div className="text-sm text-ink-3">
                    Nascimento da cria
                    <strong className="mt-1 flex items-center gap-2 text-foreground">
                      <CalendarDays size={16} aria-hidden />
                      {referenciaParto(
                        identidades.find((c) => c.id === cria.animalId)?.data,
                      )}
                      {identidades.find((c) => c.id === cria.animalId)
                        ?.estimada && " · estimado"}
                    </strong>
                  </div>
                )}
              </div>
              {cria.animalId && (
                <ConfirmacaoCiencia
                  id={`${controleId}-mae-genetica-${i}`}
                  checked={!!cria.maeGeneticaDeclarada}
                  onChange={valor => setCrias(atuais => atuais.map((c, j) =>
                    j === i ? { ...c, maeGeneticaDeclarada: valor } : c,
                  ))}
                >A matriz também é mãe genética desta cria</ConfirmacaoCiencia>
              )}
              {i > 0 && (
                <Button
                  type="button"
                  secondary
                  className="justify-self-start"
                  onClick={() => {
                    setCrias((atuais) => atuais.filter((_, j) => i !== j));
                    setBuscando(null);
                    setIdentidades((atuais) =>
                      atuais.filter((c) => c.id !== cria.animalId),
                    );
                  }}
                >
                  Remover cria
                </Button>
              )}
            </div>
          ))}
          {crias.length > 0 &&
            crias.length < 10 &&
            crias.every((c) => c.animalId) && (
              <Button
                type="button"
                secondary
                className="justify-self-start"
                onClick={() => {
                  setBuscando(crias.length);
                  setCrias(c => [...c, { animalId: "" }]);
                }}
              >
                Adicionar outra cria do mesmo parto
              </Button>
            )}
        </>
      ) : (
        <div className="flex flex-wrap gap-3">
          <label className="grid gap-1 text-sm">
            Precisão da data
            <select
              className="rounded border border-border p-2"
              value={precisao}
              onChange={(e) => {
                setPrecisao(Number(e.target.value));
                setReferencia("");
              }}
            >
              <option value={0}>Data desconhecida</option>
              <option value={4}>Ano</option>
              <option value={7}>Mês e ano</option>
              <option value={10}>Data exata</option>
            </select>
          </label>
          {!!precisao && (
            <label className="grid gap-1 text-sm">
              Referência
              <input
                className="rounded border border-border p-2"
                type={
                  precisao === 10 ? "date" : precisao === 7 ? "month" : "text"
                }
                inputMode={precisao === 4 ? "numeric" : undefined}
                maxLength={precisao}
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
              />
            </label>
          )}
        </div>
      )}
      {!emCadastro && (
        <label className="grid gap-1 text-sm">
          O parto já está no saldo declarado na entrada?
          <select
            className="rounded border border-border p-2"
            value={saldo}
            onChange={(e) => setSaldo(e.target.value as typeof saldo)}
          >
            <option value="A_CONFERIR">A conferir</option>
            <option value="INCLUIDO">Sim, já está no saldo</option>
            <option value="ADICIONAL">Não, acrescenta um parto</option>
          </select>
        </label>
      )}
      {mostrarNota ? (
        <label className="grid gap-1 text-sm">
          Fonte ou observação
          <input
            maxLength={500}
            className="rounded border border-border p-2"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
        </label>
      ) : (
        <Button
          type="button"
          secondary
          className="justify-self-start"
          onClick={() => setMostrarNota(true)}
        >
          Adicionar fonte ou observação
        </Button>
      )}
      {!emCadastro && !modalDeclaracao && <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        
        <Button type="button" disabled={invalido} onClick={() => void incluir()}>Salvar declaração</Button>
      </div>}
    </div>
  );
  const envio = <Button type="button" disabled={invalido} onClick={() => void incluir()}>
    {ocupado ? "Salvando…" : inicial ? "Salvar revisão" : "Salvar declaração"}
  </Button>;
  if (modalDeclaracao) return <PainelCadastro icon={Baby} aberto camada="sobreDetalhe" titulo={modalDeclaracao.titulo}
    subtitulo={modalDeclaracao.contexto} onFechar={onVoltar} bloqueado={ocupado}
    alteracoesExternas={Boolean(modalDeclaracao.alteracoes || semCria !== Boolean(inicial && !inicial.crias.length)
      || nota !== (inicial?.observacao ?? "") || referencia !== (inicial?.referencia ?? "")
      || saldo !== (inicial?.saldoAnterior ?? "A_CONFERIR") || JSON.stringify(crias) !== JSON.stringify(inicial?.crias ?? []))}
    rodape={fechar => <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" secondary disabled={ocupado} onClick={fechar}>{modalDeclaracao.voltar}</Button>
      {envio}
    </div>}>{campos}</PainelCadastro>;
  if (!emCadastro) return campos;
  return <DialogFinanceiro icon={Baby}
    titulo={inicial ? "Rever parto anterior" : "Vincular cria existente"}
    onClose={onVoltar}
    elevado
    retornoFoco={retornoFoco}
    className="z-[1420]"
    rodape={<div className="flex flex-wrap justify-end gap-2">
      <Button type="button" disabled={invalido} onClick={() => void incluir()}>
        {inicial ? "Aplicar alterações" : crias.length > 1 ? "Vincular crias" : "Vincular cria"}
      </Button>
    </div>}
  >{campos}</DialogFinanceiro>;
}
