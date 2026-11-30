import { useState } from "react";
import { Button } from "../../../financeiro/financeiro-ui";
import { DialogFinanceiro } from "../../../financeiro/DialogFinanceiro";
import {
  declararParto,
  revisarPartoDeclarado,
  type PartoDeclarado,
} from "./maternidade-api";
import { linkFichaAnimal } from "../lib/navegacao";
import { IdentificarParto, referenciaParto } from "./IdentificarParto";

export function DeclararPartoModal({
  animalId,
  sitio,
  fechar,
  aoSalvar,
}: {
  animalId: string;
  sitio: number;
  fechar: () => void;
  aoSalvar: () => void;
}) {
  return (
    <DialogFinanceiro titulo="Informar parto anterior" onClose={fechar}>
      <IdentificarParto
        matrizId={animalId}
        propriedadeId={sitio}
        onVoltar={fechar}
        onIncluir={async ({ identidades: _identidades, ...parto }) => {
          await declararParto(animalId, sitio, parto);
          aoSalvar();
        }}
      />
    </DialogFinanceiro>
  );
}

export function DetalhePartoDeclarado({
  detalhe,
  fechar,
  edicao,
}: {
  detalhe: PartoDeclarado;
  fechar: () => void;
  edicao?: { animalId: string; sitio: number; aoSalvar: () => void };
}) {
  const [editando, setEditando] = useState(false);
  const referenciaDivergente = detalhe.fonteData === "NASCIMENTO_CRIAS" && detalhe.crias.length > 0 && (
    detalhe.crias.some(c => c.cria.dataNascimento.slice(0, 10) !== detalhe.referencia) ||
    detalhe.crias.some(c => c.cria.nascimentoEstimado) !== detalhe.nascimentoEstimado
  );
  const [motivo, setMotivo] = useState("");
  return (
    <DialogFinanceiro
      titulo={
        editando
          ? "Rever declaração"
          : detalhe.crias.length
            ? "Maternidade informada"
            : "Parto declarado"
      }
      onClose={fechar}
      rodape={
        edicao &&
        !editando &&
        detalhe.parto?.status !== "VALIDO" && (
          <Button type="button" secondary onClick={() => setEditando(true)}>
            Rever declaração
          </Button>
        )
      }
    >
      {editando && edicao ? (
        <>
          <label className="mx-4 mt-4 grid gap-1 text-sm">
            Motivo da alteração
            <input
              maxLength={500}
              className="rounded border border-border p-2"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </label>
          <IdentificarParto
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
            onVoltar={() => setEditando(false)}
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
          />
        </>
      ) : (
        <dl className="grid gap-3 p-5 text-sm">
          <div>
            <dt className="text-ink-3">Referência do parto</dt>
            <dd>
              {referenciaParto(detalhe.referencia)}
              {detalhe.nascimentoEstimado && " · estimado"}
            </dd>
          </div>
          <div>
            <dt className="text-ink-3">Origem da data</dt>
            <dd>
              {detalhe.fonteData === "NASCIMENTO_CRIAS"
                ? "Nascimento na ficha da cria"
                : "Relato da fazenda"}
            </dd>
          </div>
          <div>
            <dt className="text-ink-3">Contagem</dt>
            <dd>
              {
                {
                  INCLUIDO: "Incluído no saldo anterior",
                  ADICIONAL: "Acrescenta um parto",
                  A_CONFERIR: "A conferir",
                }[detalhe.saldoAnterior]
              }
            </dd>
          </div>
          <div>
            <dt className="text-ink-3">Autoria</dt>
            <dd>
              {detalhe.criadoPor?.nome ?? "Não informada"} ·{" "}
              {referenciaParto(detalhe.criadoEm.slice(0, 10))}
            </dd>
          </div>
          {detalhe.crias.length > 0 && <div>
            <dt className="text-ink-3">Crias vinculadas</dt>
            {detalhe.crias.map(({ cria }) => <dd key={cria.id}>
              <a className="text-primary underline" href={linkFichaAnimal(cria.id)}>{[cria.brinco, cria.nome].filter(Boolean).join(" · ")}</a>
              {" · "}{referenciaParto(cria.dataNascimento.slice(0, 10))}{cria.nascimentoEstimado && " · estimado"}
            </dd>)}
            {referenciaDivergente && <dd className="mt-1 text-sm">A data ou a precisão do nascimento na ficha diverge da referência guardada. Confira a declaração.</dd>}
          </div>}
          {detalhe.observacao && (
            <div>
              <dt className="text-ink-3">Fonte ou observação</dt>
              <dd>{detalhe.observacao}</dd>
            </div>
          )}
        </dl>
      )}
    </DialogFinanceiro>
  );
}
