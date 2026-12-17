import { formatarLancamento } from "./data-lancamento";
import { ModalHistoriaCiclo, VinculoModalHistoria } from "./ModalHistoriaCiclo";
import { DetalheCriaHistoria } from "./DetalheCriaHistoria";
import { useState } from "react";
import { Button } from "../../../financeiro/financeiro-ui";
import {
  declararParto,
  revisarPartoDeclarado,
  type PartoDeclarado,
} from "./maternidade-api";
import { IdentificarParto, referenciaParto } from "./IdentificarParto";
import "./modais-parto.css";

export function DeclararPartoModal({
  animalId,
  identificacaoAnimal,
  sitio,
  fechar,
  aoSalvar,
}: {
  animalId: string;
  identificacaoAnimal?: string;
  sitio: number;
  fechar: () => void;
  aoSalvar: () => void;
}) {
  return (
      <IdentificarParto
        modalDeclaracao={{ titulo: "Informar parto anterior", contexto: identificacaoAnimal, voltar: "Voltar" }}
        matrizId={animalId}
        propriedadeId={sitio}
        onVoltar={fechar}
        onIncluir={async ({ identidades: _identidades, ...parto }) => {
          await declararParto(animalId, sitio, parto);
          aoSalvar();
        }}
      />
  );
}

export function DetalhePartoDeclarado({
  detalhe,
  identificacaoAnimal,
  fechar,
  edicao,
}: {
  detalhe: PartoDeclarado;
  identificacaoAnimal?: string;
  fechar: () => void;
  edicao?: { animalId: string; sitio: number; aoSalvar: () => void };
}) {
  const [editando, setEditando] = useState(false);
  const [ocorrenciaCria, setOcorrenciaCria] = useState<{ id: string; acionador: HTMLButtonElement } | null>(null);
  const referenciaDivergente = detalhe.fonteData === "NASCIMENTO_CRIAS" && detalhe.crias.length > 0 && (
    detalhe.crias.some(c => c.cria.dataNascimento.slice(0, 10) !== detalhe.referencia) ||
    detalhe.crias.some(c => c.cria.nascimentoEstimado) !== detalhe.nascimentoEstimado
  );
  const [motivo, setMotivo] = useState("");
  const cancelarEdicao = () => { setEditando(false); setMotivo(""); };
  const podeEditar = edicao && detalhe.parto?.status !== "VALIDO";
  const formulario = editando && podeEditar && <IdentificarParto
            modalDeclaracao={{
              titulo: "Rever declaração", contexto: identificacaoAnimal, voltar: "Voltar à declaração", alteracoes: Boolean(motivo),
              cabecalho: <>
                <p className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm">
                  Referência original · {referenciaParto(detalhe.referencia)}{detalhe.nascimentoEstimado && " · estimada"}
                </p>
                <label className="grid gap-1 text-sm">Motivo da alteração
                  <input maxLength={500} className="rounded border border-border p-2"
                    value={motivo} onChange={e => setMotivo(e.target.value)} />
                </label>
              </>,
            }}
            matrizId={edicao.animalId}
            propriedadeId={edicao.sitio}
            inicial={{
              ...detalhe,
              crias: detalhe.crias.map((c) => ({
                animalId: c.animalId,
                maeGeneticaDeclarada: c.maeGeneticaDeclarada,
              })),
              identidades: detalhe.crias.map((c) => ({
                id: c.animalId,
                nome: [c.cria.brinco, c.cria.nome].filter(Boolean).join(" · "),
                data: c.cria.dataNascimento.slice(0, 10),
                estimada: c.cria.nascimentoEstimado,
              })),
            }}
            onVoltar={cancelarEdicao}
            onIncluir={async ({ identidades: _identidades, ...parto }) => {
              if (motivo.trim().length < 5)
                throw new Error("Informe o motivo da revisão.");
              await revisarPartoDeclarado(
                edicao.animalId,
                edicao.sitio,
                parto,
                detalhe.versao,
                motivo,
              );
              edicao.aoSalvar();
            }}
          />;
  const titulo = detalhe.crias.length ? "Maternidade informada" : "Parto declarado";
  const data = referenciaParto(detalhe.referencia);
  const fonte = detalhe.fonteData === "NASCIMENTO_CRIAS" ? "Nascimento na ficha da cria" : "Relato da fazenda";
  const vinculada = detalhe.crias.find(c => c.animalId === ocorrenciaCria?.id);
  const identificacao = (cria: PartoDeclarado["crias"][number]["cria"]) =>
    [cria.brinco, cria.nome].filter(Boolean).join(" · ") || "Identificação não informada";
  const dataCria = (cria: PartoDeclarado["crias"][number]["cria"]) =>
    `${referenciaParto(cria.dataNascimento.slice(0, 10))}${cria.nascimentoEstimado ? " · estimado" : ""}`;
  const autoria = <>
    <div><dt>Declarado por</dt><dd>{detalhe.criadoPor?.nome ?? "Não informado"}</dd></div>
    <div><dt>Data da declaração</dt><dd>{formatarLancamento(detalhe.criadoEm)}</dd></div>
    <div><dt>Origem da data</dt><dd>{fonte}</dd></div>
  </>;

  return <>
    <ModalHistoriaCiclo titulo={titulo} animal={identificacaoAnimal} assunto="Declaração" fechar={fechar}
      sintese={detalhe.referencia ? `${titulo} · ${data}${detalhe.nascimentoEstimado ? " (estimado)" : ""}`
        : "Parto anterior informado sem data de referência"}
      complemento={fonte}
      acoes={podeEditar && <Button type="button" secondary onClick={() => setEditando(true)}>Rever declaração</Button>}
      vinculos={detalhe.crias.length > 0 && detalhe.crias.map(({ animalId, cria }) => <VinculoModalHistoria
        key={animalId} id={animalId} motivo="Cria da declaração" titulo={identificacao(cria)}
        metadado={`${dataCria(cria)} · Nascimento na ficha da cria`}
        onAbrir={acionador => setOcorrenciaCria({ id: animalId, acionador })}/>)}
      registro={<dl className="parto-consulta-grade">
        {autoria}
        {detalhe.observacao && <div className="col-span-full"><dt>Fonte ou observação</dt><dd className="whitespace-pre-wrap">{detalhe.observacao}</dd></div>}
      </dl>}>
      <section className="parto-consulta-grupo parto-consulta-resumo" aria-label="Parto informado">
        <dl className="parto-consulta-grade">
          <div><dt>Referência do parto</dt><dd>{data}{detalhe.nascimentoEstimado && " · estimado"}</dd></div>
          <div><dt>Contagem</dt><dd>{
            { INCLUIDO: "Incluído no saldo anterior", ADICIONAL: "Acrescenta um parto", A_CONFERIR: "A conferir" }[detalhe.saldoAnterior]
          }</dd></div>
          <div><dt>Crias vinculadas</dt><dd>{detalhe.crias.length}</dd></div>
        </dl>
      </section>
      {referenciaDivergente && <p className="mt-3 text-sm">A data ou a precisão do nascimento na ficha diverge da referência guardada. Confira a declaração.</p>}
    </ModalHistoriaCiclo>
    {formulario}
    {vinculada && ocorrenciaCria && <DetalheCriaHistoria
      titulo={`Cria · ${identificacao(vinculada.cria)}`} animal={identificacao(vinculada.cria)}
      sintese={`Cria vinculada à declaração · ${dataCria(vinculada.cria)}`}
      complemento="Data de nascimento na ficha da cria" origem={titulo} dataOrigem={data}
      animalId={vinculada.cria.id === vinculada.animalId ? vinculada.animalId : null} sitio={detalhe.propriedadeId}
      acionador={ocorrenciaCria.acionador} voltar={() => setOcorrenciaCria(null)} fechar={fechar}
      registro={<dl className="parto-consulta-grade">
        {autoria}
        <div><dt className="text-ink-3">Referência da declaração</dt><dd>{data}</dd></div>
      </dl>}>
      <dl className="parto-consulta-grade">
        <div><dt className="text-ink-3">Identificação</dt><dd>{identificacao(vinculada.cria)}</dd></div>
        <div><dt className="text-ink-3">Nascimento informado na ficha</dt><dd>{dataCria(vinculada.cria)}</dd></div>
        <div><dt className="text-ink-3">Sexo</dt><dd>{vinculada.cria.sexo === "F" ? "Fêmea" : "Macho"}</dd></div>
        {vinculada.maeGeneticaDeclarada && <div><dt className="text-ink-3">Maternidade genética</dt><dd>Informada na declaração</dd></div>}
      </dl>
    </DetalheCriaHistoria>}
  </>;
}
