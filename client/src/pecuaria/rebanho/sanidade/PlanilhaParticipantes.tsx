import { PlanilhaManejo, type ColunaManejo, type LinhaManejo } from "../manejo/PlanilhaManejo";
import type { AnimalResumo } from "../types";
import type { ItemEntradaRodada } from "./rodadas-api";

type Props = {
  animais: AnimalResumo[];
  inicio: string;
  itens: Record<string, ItemEntradaRodada>;
  ocupado: boolean;
  campoErro: string;
  erro: string | null;
  onEditar: (itens: Record<string, ItemEntradaRodada>) => void;
  onRetirar: (id: string) => void;
};

export function PlanilhaParticipantes({ animais, inicio, itens, ocupado, campoErro, erro, onEditar, onRetirar }: Props) {
  const dataDiferente = (linha: LinhaManejo) => linha.valores.inicio !== inicio;
  const confirma = (linha: LinhaManejo) => linha.valores.sobreposicao === "SIM";
  const colunas: ColunaManejo[] = [
    { campo: "inicio", tipo: "data", titulo: "Início", largura: 170, obrigatoria: true },
    { campo: "justificativaInicio", titulo: "Motivo da data diferente", largura: 260, limite: 500,
      obrigatoria: dataDiferente, bloqueada: linha => !dataDiferente(linha) },
    { campo: "sobreposicao", titulo: "Confirmo sobreposição", tipo: "lista", largura: 218,
      opcoes: [{ valor: "NAO", rotulo: "Não" }, { valor: "SIM", rotulo: "Sim" }] },
    { campo: "justificativaSobreposicao", titulo: "Motivo da sobreposição", largura: 260, limite: 500,
      obrigatoria: confirma, bloqueada: linha => !confirma(linha) },
  ];
  const linhas = animais.map((a, i): LinhaManejo => {
    const item = itens[a.id];
    const diferente = item.inicio && item.inicio !== inicio;
    return {
      id: a.id, animal: a.brinco, detalhe: a.nome ?? undefined,
      iniciada: item.inicio !== undefined || !!item.confirmarSobreposicao,
      estado: "Pronto",
      erro: !(item.inicio ?? inicio) ? "Informe o início." : campoErro.startsWith("itens." + i + ".") ? erro ?? undefined
        : diferente && (item.justificativaInicio?.trim().length ?? 0) < 5 ? "Justifique a data."
        : item.confirmarSobreposicao && (item.justificativaSobreposicao?.trim().length ?? 0) < 5 ? "Justifique a sobreposição." : undefined,
      valores: {
        inicio: item.inicio ?? inicio,
        justificativaInicio: diferente ? item.justificativaInicio ?? "" : "",
        sobreposicao: item.confirmarSobreposicao ? "SIM" : "NAO",
        justificativaSobreposicao: item.confirmarSobreposicao ? item.justificativaSobreposicao ?? "" : "",
      },
    };
  });
  return <PlanilhaManejo titulo="Participantes do ciclo" linhas={linhas} colunas={colunas} bloqueada={ocupado}
    onRetirar={onRetirar} onLimpar={id => onEditar({ ...itens, [id]: { animalId: id } })}
    onEditar={(edicoes, origem) => {
      const novos = { ...itens };
      for (const { id, campo, valor } of edicoes) {
        const item = { ...novos[id] };
        if (campo === "inicio") {
          if ((item.inicio ?? inicio) === valor) continue;
          item.inicio = valor === inicio ? undefined : valor;
          delete item.justificativaInicio;
          item.confirmarSobreposicao = false;
          delete item.justificativaSobreposicao;
        } else if (campo === "sobreposicao") {
          if (valor === "SIM" && origem === "bloco") throw new Error("Confirme a sobreposição de cada animal separadamente.");
          item.confirmarSobreposicao = valor === "SIM";
          if (!item.confirmarSobreposicao) delete item.justificativaSobreposicao;
        } else if (campo === "justificativaInicio" || campo === "justificativaSobreposicao") {
          item[campo] = valor;
        }
        novos[id] = item;
      }
      onEditar(novos);
    }} />;
}
