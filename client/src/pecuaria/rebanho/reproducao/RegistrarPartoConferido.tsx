import { useEffect, useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import { DatePicker } from "../../../components/DatePicker";
import { getHojeISO, formatBRDateISO } from "../../../lib/hoje";
import { FormReproducao } from "./FormReproducao";
import { registrarParto, type PainelReprodutivo, type PartoInput } from "./api";
import {
  declararParto,
  consultarContextoParto,
  listarPartosDeclarados,
  type ContextoParto,
  type PartoDeclarado,
} from "./maternidade-api";
import { IdentificarParto, referenciaParto } from "./IdentificarParto";

type Escolha = {
  tentativaId?: string;
  gestacaoId?: string | null;
  semTentativa?: true;
  declaracao?: PartoDeclarado;
};
const dataBR = (date: string) => formatBRDateISO(date.slice(0, 10));

export function RegistrarPartoConferido({
  painel,
  animalInicial,
  propriedadeId,
  onFechar,
  onSalvo,
}: {
  painel: PainelReprodutivo;
  animalInicial?: string;
  propriedadeId?: number;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [animalId, setAnimalId] = useState(animalInicial ?? "");
  const [data, setData] = useState(getHojeISO);
  const [contexto, setContexto] = useState<ContextoParto | null>(null);
  const [declaracoes, setDeclaracoes] = useState<PartoDeclarado[]>([]);
  const [tentativaId, setTentativaId] = useState("");
  const [declaracaoId, setDeclaracaoId] = useState("");
  const [declarando, setDeclarando] = useState(false);
  const [escolha, setEscolha] = useState<Escolha>();
  const [reconferir, setReconferir] = useState("");
  const [erro, setErro] = useState("");
  const [revisao, setRevisao] = useState(0);
  const matriz = painel.animais.find((a) => a.animalId === animalId);
  const sitio = propriedadeId ?? matriz?.propriedadeId ?? undefined;
  const consultaData = reconferir || data;
  const tentativa = contexto?.tentativas.find((t) => t.id === tentativaId);
  const candidatas = declaracoes.filter(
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
    setDeclaracoes([]);
    setDeclaracaoId("");
    if (sitio && animalId)
      void listarPartosDeclarados(animalId, sitio)
        .then((r) => {
          if (atual) setDeclaracoes(r);
        })
        .catch((e) => {
          if (atual) setErro(e.message);
        });
    return () => {
      atual = false;
    };
  }, [animalId, sitio, revisao]);
  function avancar(semTentativa = false) {
    const declaracao =
      escolha?.declaracao ?? candidatas.find((p) => p.id === declaracaoId);
    setEscolha({
      tentativaId: semTentativa ? undefined : tentativa?.id,
      gestacaoId: contexto?.gestacao?.id,
      semTentativa: semTentativa ? true : undefined,
      declaracao,
    });
    if (reconferir) setData(reconferir);
    setReconferir("");
  }
  const previsao = contexto?.gestacao?.previsaoParto;
  const material = tentativa?.geneticaSnapshot?.material;
  const resumo = tentativa && (
    <dl className="grid gap-2 text-sm sm:grid-cols-2">
      <div>
        <dt className="text-ink-3">Previsão de parto</dt>
        <dd>{previsao ? dataBR(previsao) : "Não informada"}</dd>
      </div>
      <div>
        <dt className="text-ink-3">Material utilizado</dt>
        <dd>
          {material?.nomeProduto ?? "Não informado"}
          {material?.partida?.codigo && ` · ${material.partida.codigo}`}
        </dd>
      </div>
      <div>
        <dt className="text-ink-3">Mãe genética</dt>
        <dd>
          {tentativa.geneticaSnapshot?.mae?.nome ??
            (tentativa.tipo !== "TE"
              ? (matriz?.nome ?? matriz?.brinco)
              : "Não informada")}
        </dd>
      </div>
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
        <dd>{tentativa.geneticaSnapshot?.pai?.nome ?? "Não informado"}</dd>
      </div>
    </dl>
  );
  async function salvar(parto: PartoInput) {
    if (!escolha) throw new Error("Confirme o contexto do parto.");
    const vigente = escolha;
    const revisto = await consultarContextoParto(
      parto.animalId,
      parto.propriedadeId,
      parto.data,
    );
    if (
      (vigente.tentativaId &&
        !revisto.tentativas.some((t) => t.id === vigente.tentativaId)) ||
      (revisto.gestacao?.id ?? null) !== (vigente.gestacaoId ?? null)
    ) {
      setReconferir(parto.data);
      throw new Error("Confira a tentativa para a data efetiva do parto.");
    }
    await registrarParto({
      ...parto,
      gestacaoId: vigente.gestacaoId ?? undefined,
      tentativaConfirmadaId: vigente.tentativaId,
      semTentativa: vigente.semTentativa,
      declaracaoId: vigente.declaracao?.id,
      crias: parto.crias,
    });
  }
  return (
    <>
      {escolha && (
        <FormReproducao
          acao="parto"
          painel={painel}
          animalInicial={animalId}
          propriedadeId={sitio}
          matrizFixa
          dataInicial={data}
          partoSemTentativa={!!escolha.semTentativa}
          criasIniciais={
            escolha.declaracao?.crias.length
              ? escolha.declaracao.crias.map((c) => ({
                  viva: true,
                  sexo: c.cria.sexo,
                  aptidao: "LEITE",
                  brinco: c.cria.brinco,
                  nome: c.cria.nome ?? undefined,
                  animalExistenteId: c.animalId,
                }))
              : undefined
          }
          conteudoExtra={
            escolha.semTentativa ? (
              <p className="text-sm text-ink-3">
                Parto acompanhado sem tentativa vinculada.
              </p>
            ) : (
              resumo
            )
          }
          onRegistrar={(p) => salvar(p as PartoInput)}
          onFechar={onFechar}
          onSalvo={onSalvo}
        />
      )}
      {(!escolha || reconferir) && (
        <DialogFinanceiro
          titulo={
            declarando ? "Informar parto anterior" : "Confirmar tentativa"
          }
          onClose={escolha ? () => setReconferir("") : onFechar}
          rodape={
            !declarando && (
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  secondary
                  onClick={escolha ? () => setReconferir("") : onFechar}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  disabled={!tentativa || !contexto}
                  onClick={() => avancar()}
                >
                  Confirmar tentativa e continuar
                </Button>
              </div>
            )
          }
        >
          {declarando && sitio ? (
            <IdentificarParto
              matrizId={animalId}
              propriedadeId={sitio}
              onVoltar={() => setDeclarando(false)}
              onIncluir={async ({ identidades: _identidades, ...parto }) => {
                await declararParto(animalId, sitio, parto);
                onSalvo();
              }}
            />
          ) : (
            <div className="grid gap-4 p-5">
              <ErrorBox erro={erro} />
              {erro && (
                <Button
                  type="button"
                  secondary
                  onClick={() => setRevisao((r) => r + 1)}
                >
                  Tentar novamente
                </Button>
              )}
              {animalInicial ? (
                <p className="text-sm">
                  <strong>Matriz</strong> · {matriz?.brinco} {matriz?.nome}
                </p>
              ) : (
                <label className="grid gap-1 text-sm">
                  Matriz
                  <select
                    className="rounded border border-border p-2"
                    value={animalId}
                    onChange={(e) => {
                      setContexto(null);
                      setAnimalId(e.target.value);
                    }}
                  >
                    <option value="">Escolha a matriz</option>
                    {painel.animais.map((a) => (
                      <option key={a.animalId} value={a.animalId}>
                        {a.brinco} {a.nome}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {escolha && (
                <p className="text-sm">
                  Confira a tentativa para a data efetiva de{" "}
                  {dataBR(consultaData)}.
                </p>
              )}
              {!escolha && (
                <label className="grid gap-1 text-sm">
                  Data de referência
                  <DatePicker
                    value={data}
                    onChange={(d) => {
                      setContexto(null);
                      setDeclaracaoId("");
                      setData(d);
                    }}
                  />
                </label>
              )}
              {animalId && !sitio && (
                <p className="text-sm">
                  Selecione o sítio da matriz para continuar.
                </p>
              )}
              {contexto && (
                <>
                  <p className="text-sm">
                    Situação reprodutiva em {dataBR(consultaData)} ·{" "}
                    {contexto.situacao.replaceAll("_", " ").toLowerCase()}
                  </p>
                  {contexto.tentativas.length ? (
                    <label className="grid gap-1 text-sm">
                      Tentativa compatível
                      <select
                        className="rounded border border-border p-2"
                        value={tentativaId}
                        onChange={(e) => setTentativaId(e.target.value)}
                      >
                        <option value="">Selecione a tentativa</option>
                        {contexto.tentativas.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.tipo} · {dataBR(t.data)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p className="text-sm">
                      Nenhuma tentativa compatível encontrada para essa data.
                    </p>
                  )}
                  {resumo}
                  {!escolha && candidatas.length > 0 && (
                    <label className="grid gap-1 text-sm">
                      Declaração do mesmo parto
                      <select
                        className="rounded border border-border p-2"
                        value={declaracaoId}
                        onChange={(e) => setDeclaracaoId(e.target.value)}
                      >
                        <option value="">Sem conciliação selecionada</option>
                        {candidatas.map((p) => (
                          <option key={p.id} value={p.id}>
                            {referenciaParto(p.referencia)} ·{" "}
                            {p.crias.map((c) => c.cria.brinco).join(", ") ||
                              "Cria não cadastrada"}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                    {!escolha && (
                      <Button
                        type="button"
                        secondary
                        onClick={() => setDeclarando(true)}
                      >
                        Informar parto anterior
                      </Button>
                    )}
                    {!contexto.gestacao?.tentativaId && (
                      <Button
                        type="button"
                        secondary
                        onClick={() => avancar(true)}
                      >
                        {contexto.gestacao ? "Confirmar gestação sem tentativa" : "Continuar sem tentativa"}
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </DialogFinanceiro>
      )}
    </>
  );
}
