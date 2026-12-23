import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Destaques } from "@/financeiro/financeiro-ui";
import { buscarFichaAnimal } from "../api";
import { ROTULO_SITUACAO } from "../lib/rotulos";

import { buscarAnimais, type ItemBusca } from "./busca-contrato";

import type { AnimalFicha, AnimalResumo } from "../types";
import { formatarDataBR } from "../lib/rotulos";
import { rotuloTipoPesoSecagem as rotuloTipoPesagem } from "../reproducao/peso-secagem";

const REPRODUCAO: Record<string, string> = {
  GESTANTE: "Gestante",
  VAZIA: "Vazia",
  APTA: "Apta",
  AGUARDANDO_DIAGNOSTICO: "Aguardando diagnóstico",
};
const litros = (v: number | null | undefined) =>
  v == null ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} L`;

/** Resumo do animal escolhido na busca: números principais e histórico recente; a ficha completa fica a um clique. */
export function ResumoAnimalBusca({
  animal,
  data,
  onVoltar,
  onVerMais,
}: {
  animal: AnimalResumo;
  data?: string;
  onVoltar: () => void;
  onVerMais?: () => void;
}) {
  const sitioId = animal.propriedade?.id ?? null;
  const [ficha, setFicha] = useState<AnimalFicha | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true;
    setFicha(null);
    setErro(false);
    buscarFichaAnimal(animal.id, undefined, sitioId ?? undefined)
      .then((f) => {
        if (vivo) setFicha(f);
      })
      .catch(() => {
        if (vivo) setErro(true);
      });
    return () => {
      vivo = false;
    };
  }, [animal.id, sitioId]);
  const femea = animal.sexo !== "M";
  const [indicadores, setIndicadores] = useState<ItemBusca | null>(null);
  const [erroIndicadores, setErroIndicadores] = useState(false);
  useEffect(() => {
    if (!femea) return;
    const controller = new AbortController();
    setIndicadores(null);
    setErroIndicadores(false);
    buscarAnimais(
      {
        data,
        animalIds: [animal.id],
        filtros: {},
        colunas: ["rep", "prod", "del", "dpp", "avg", "liters", "measure", "gest", "parity"],
        page: 1,
        pageSize: 1,
        propriedadeId: sitioId ?? undefined,
      },
      controller.signal,
    )
      .then((r) => {
        if (!controller.signal.aborted) {
          setIndicadores(r.itens[0] ?? null);
          setErroIndicadores(!r.itens.length);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setErroIndicadores(true);
      });
    return () => controller.abort();
  }, [animal.id, femea, sitioId, data]);
  const v = indicadores?.valores;
  const media = typeof v?.avg === "number" ? v.avg : null;
  const ultima = typeof v?.liters === "number" ? v.liters : null;
  const referencia = animal.baixa?.data ?? data;
  const reproducao = femea
    ? (v?.rep ?? REPRODUCAO[animal.contextoCartao?.situacaoReprodutiva ?? ""] ?? "Não informada")
    : "Não se aplica";
  const destaques = [
    ...(femea
      ? [
          {
            chave: "media",
            valor: erroIndicadores ? "—" : !v ? "…" : media == null ? "—" : litros(media) + "/dia",
            rotulo: "média por dia medido (30 dias)",
          },
          { chave: "del", valor: v?.del ?? "—", rotulo: "dias em lactação (DEL)" },
          {
            chave: "ultima",
            valor: litros(ultima),
            rotulo:
              typeof v?.measure === "string" ? `última aferição · ${formatarDataBR(v.measure)}` : "última aferição",
          },
          { chave: "partos", valor: v?.parity ?? "—", rotulo: "partos" },
        ]
      : []),
    {
      chave: "peso",
      valor: animal.ultimoPeso ? `${animal.ultimoPeso.kg.toLocaleString("pt-BR")} kg` : "—",
      rotulo: animal.ultimoPeso ? `último peso · ${formatarDataBR(animal.ultimoPeso.data)}` : "último peso",
    },
    { chave: "idade", valor: `${animal.idadeMeses} m`, rotulo: "idade" },
  ];
  const localizacoes = (ficha?.historicoLocalizacoes ?? []).slice(0, 4);
  const pesagens = (ficha?.historicoPesagens ?? []).slice(0, 4);
  return (
    <section className="busca-animal-resumo" aria-label={`Resumo de ${animal.brinco}`}>
      <header>
        <Button variant="ghost" onClick={onVoltar}>
          <ArrowLeft size={16} aria-hidden />
          Voltar à busca
        </Button>
        <div className="busca-animal-identidade">
          <h3>
            {animal.brinco}
            {animal.nome ? ` · ${animal.nome}` : ""}
          </h3>
          <p>
            <span className={`busca-animais-situacao ${animal.situacao === "ATIVO" ? "ativa" : ""}`}>
              {ROTULO_SITUACAO[animal.situacao]}
            </span>{" "}
            {animal.categoria?.nome ?? "Categoria não informada"} · {animal.lote?.nome ?? "Sem lote"}
            {animal.propriedade ? ` · ${animal.propriedade.nome}` : ""}
          </p>
        </div>
        {onVerMais && (
          <Button onClick={onVerMais}>
            Ver ficha completa
            <ArrowUpRight size={15} aria-hidden />
          </Button>
        )}
      </header>
      {referencia && <p>Indicadores em {formatarDataBR(referencia)}</p>}
      <Destaques itens={destaques} />
      {erroIndicadores && <p role="alert">Não foi possível consultar os indicadores de leite e reprodução.</p>}
      <dl className="busca-animal-fatos">
        <div>
          <dt>Reprodução</dt>
          <dd>{reproducao}</dd>
        </div>
        <div>
          <dt>Produção</dt>
          <dd>{femea ? (v?.prod ?? "Não informada") : "Não se aplica"}</dd>
        </div>
        {femea && typeof v?.dpp === "number" && (
          <div>
            <dt>Pós-parto</dt>
            <dd>{v.dpp} dias</dd>
          </div>
        )}
        {femea && typeof v?.gest === "number" && (
          <div>
            <dt>Gestação</dt>
            <dd>{v.gest} dias</dd>
          </div>
        )}
      </dl>
      {referencia && <h4>Histórico atual da ficha</h4>}
      {erro ? (
        <p role="alert" className="busca-animais-aviso">
          Não foi possível carregar o histórico deste animal.
        </p>
      ) : !ficha ? (
        <p role="status" className="busca-animais-estado">
          Carregando histórico…
        </p>
      ) : (
        <div className="busca-animal-historico">
          <section aria-label="Movimentações recentes">
            <h4>Movimentações recentes</h4>
            {localizacoes.length ? (
              <ul>
                {localizacoes.map((l) => (
                  <li key={l.id}>
                    <strong>{l.lote?.nome ?? "Sem lote"}</strong>
                    <span>{l.propriedade?.nome ?? ""}</span>
                    <time>
                      {formatarDataBR(l.desde)}
                      {l.ate ? ` a ${formatarDataBR(l.ate)}` : " · atual"}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Nenhuma movimentação registrada.</p>
            )}
          </section>
          <section aria-label="Pesagens recentes">
            <h4>Pesagens recentes</h4>
            {pesagens.length ? (
              <ul>
                {pesagens.map((p) => (
                  <li key={p.id}>
                    <strong>{p.pesoKg.toLocaleString("pt-BR")} kg</strong>
                    <span>{rotuloTipoPesagem(p.tipo)}</span>
                    <time>{formatarDataBR(p.data)}</time>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Nenhuma pesagem registrada.</p>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
