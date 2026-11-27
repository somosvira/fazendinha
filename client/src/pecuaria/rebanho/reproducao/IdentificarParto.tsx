import { useState, type FormEvent } from "react";
import { CalendarDays } from "lucide-react";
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
  emCadastro,
  onIncluir,
  onVoltar,
}: {
  propriedadeId: number;
  matrizId?: string;
  dataEntrada?: string;
  dataNascimento?: string;
  inicial?: Rascunho;
  emCadastro?: boolean;
  onIncluir: (parto: Rascunho) => void | Promise<unknown>;
  onVoltar: () => void;
}) {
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
    setOcupado(true);
    setErro("");
    try {
      await onIncluir({
        id,
        crias: semCria ? [] : crias,
        identidades: semCria ? [] : identidades,
        saldoAnterior: saldo,
        referencia: semCria && precisao ? referencia : null,
        observacao: nota.trim() || null,
      });
    } catch (e) {
      setErro(
        e instanceof Error ? e.message : "Não foi possível incluir o parto.",
      );
    } finally {
      setOcupado(false);
    }
  }
  function bloquearEnvio(e: FormEvent) {
    e.stopPropagation();
  }

  return (
    <div className="grid gap-3 p-4" onSubmit={bloquearEnvio}>
      <ErrorBox erro={erro || conflito} />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={semCria}
          onChange={(e) => setSemCria(e.target.checked)}
        />{" "}
        Cria não cadastrada
      </label>
      {!semCria ? (
        <>
          {(crias.length ? crias : [{ animalId: "" }]).map((cria, i) => (
            <div key={i} className="grid gap-2 border-b border-border pb-3">
              <div className="grid items-start gap-3 sm:grid-cols-2">
                <SelectBuscavel<Cria>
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
                        data: a.dataNascimento,
                        estimada: a.nascimentoEstimado,
                      }));
                    return {
                      itens,
                      total: Math.max(itens.length, resultado.total),
                    };
                  }}
                  onChange={(animalId, opcao) => {
                    setCrias((atuais) =>
                      Array.from(
                        { length: Math.max(atuais.length, i + 1) },
                        (_, j) => (j === i ? { animalId } : atuais[j]),
                      ),
                    );
                    if (opcao)
                      setIdentidades((atuais) => [
                        ...atuais.filter((c) => c.id !== cria.animalId),
                        opcao,
                      ]);
                    else
                      setIdentidades((atuais) =>
                        atuais.filter((c) => c.id !== cria.animalId),
                      );
                  }}
                />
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
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={!!cria.maeGeneticaDeclarada}
                    onChange={(e) =>
                      setCrias((atuais) =>
                        atuais.map((c, j) =>
                          j === i
                            ? { ...c, maeGeneticaDeclarada: e.target.checked }
                            : c,
                        ),
                      )
                    }
                  />{" "}
                  A matriz também é mãe genética desta cria
                </label>
              )}
              {i > 0 && (
                <Button
                  type="button"
                  secondary
                  className="justify-self-start"
                  onClick={() => {
                    setCrias((atuais) => atuais.filter((_, j) => i !== j));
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
                onClick={() => setCrias((c) => [...c, { animalId: "" }])}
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
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <p className="mr-auto text-sm text-ink-3">
          {emCadastro
            ? "O vínculo será salvo com o animal."
            : "O relato entra no histórico e preserva gestação, ciclo e lactação."}
        </p>
        <Button type="button" secondary disabled={ocupado} onClick={onVoltar}>
          Voltar
        </Button>
        <Button
          type="button"
          disabled={
            ocupado ||
            !!conflito ||
            (semCria
              ? !!precisao && referencia.length !== precisao
              : !crias.length || crias.some((c) => !c.animalId))
          }
          onClick={() => void incluir()}
        >
          {emCadastro ? "Incluir parto" : "Salvar declaração"}
        </Button>
      </div>
    </div>
  );
}
