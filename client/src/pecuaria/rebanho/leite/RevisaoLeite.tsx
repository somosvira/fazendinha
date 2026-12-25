import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBRDateISO } from "@/lib/hoje";
import { DadosRevisaoManejo, RevisaoManejo, type ItemRevisaoManejo } from "../manejo/RevisaoManejo";
import type { EnvioLeite } from "./lancamentoColetivo";
import { formatarLitros, rotuloPendenciaLeite } from "./modelo";
import type { AnimalFolhaLeite, MedicaoInput, MedicaoLeite, PosicaoOrdenha } from "./types";

type Props = {
  envio: EnvioLeite;
  animais: AnimalFolhaLeite[];
  sitio?: string;
  turno: PosicaoOrdenha;
  ignoradas: number;
  ocupado: boolean;
  onVoltar: () => void;
  onSalvar: () => void;
};

function situacao(m: MedicaoInput | MedicaoLeite) {
  return m.estado === "MEDIDO" ? formatarLitros(m.litros) : m.estado === "NAO_ORDENHADO" ? "Não ordenhado" : "Pendente";
}

const identificar = (a: AnimalFolhaLeite) => [a.brinco, a.nome].filter(Boolean).join(" · ");
const pendencias = (a: AnimalFolhaLeite) => a.pendencias.map(rotuloPendenciaLeite).join(" · ");

export function RevisaoLeite({ envio, animais, sitio, turno, ignoradas, ocupado, onVoltar, onSalvar }: Props) {
  const porId = new Map(animais.map(a => [a.animalId, a]));
  const itens: ItemRevisaoManejo[] = envio.tipo === "medicao"
    ? envio.folha.medicoes.map(m => {
      const animal = porId.get(m.animalId)!;
      const anterior = animal.medicoes.find(anterior => anterior.posicaoId === m.posicaoId)!;
      const corrigindo = anterior.estado !== "PENDENTE";
      const conciliando = animal.finalidade.estado !== "COMPROVADA";
      const campos: [string, string | null | undefined][] = [
        ["Ordenha", [turno.nome, turno.horario].filter(Boolean).join(" · ")],
        ["Lactação na folha", animal.lactacaoId ? "Vinculada" : "Sem vínculo"],
        ["Situação", m.estado === "MEDIDO" ? "Medido" : "Não ordenhado"],
        m.estado === "MEDIDO" ? ["Volume", formatarLitros(m.litros)] : ["Motivo", m.motivo],
      ];
      if (corrigindo) campos.push(["Registro anterior", [situacao(anterior), anterior.motivo].filter(Boolean).join(" · ")]);
      if (conciliando && !animal.pendencias.includes("FINALIDADE_NAO_COMPROVADA")) campos.push(["Finalidade", "Pendente de conciliação"]);
      if (animal.pendencias.length) campos.push(["Pendências da folha", pendencias(animal)]);
      if (envio.folha.motivoCorrecao) campos.push(["Motivo da correção ou conciliação do grupo", envio.folha.motivoCorrecao]);
      return {
        id: m.animalId, animal: identificar(animal), data: formatBRDateISO(envio.folha.dataOperacional),
        resumo: situacao(m), alerta: conciliando ? "Conciliação" : corrigindo ? "Correção" : animal.pendencias.length ? "Conferir" : undefined,
        detalhes: <DadosRevisaoManejo campos={campos}/>,
      };
    })
    : envio.secagens.map(({ animalId, corpo }) => {
      const peso = corpo.pesoSecagem;
      const animal = porId.get(animalId)!;
      const campos: [string, string][] = [
        ["Lactação", "Encerrar a lactação vinculada à folha"],
        ["Horário", corpo.horario || "Não informado"],
        ["Motivo da secagem", corpo.motivo],
        ["Nova pesagem manual", peso.acao === "REGISTRAR"
          ? peso.pesoKg.toLocaleString("pt-BR") + " kg · " + formatBRDateISO(peso.data)
          : "Sem nova pesagem"],
      ];
      if (animal.pendencias.length) campos.push(["Pendências da folha", pendencias(animal)]);
      return {
        id: animalId, animal: identificar(animal), data: formatBRDateISO(corpo.data),
        resumo: corpo.horario ? "Secagem às " + corpo.horario : "Secagem",
        alerta: animal.pendencias.length ? "Conferir" : undefined,
        detalhes: <DadosRevisaoManejo campos={campos}/>,
      };
    });

  const secagem = envio.tipo === "secagem";
  const unidade = secagem ? (itens.length === 1 ? "secagem" : "secagens") : (itens.length === 1 ? "medição" : "medições");
  const total = itens.length + " " + unidade;
  return <RevisaoManejo titulo={secagem ? "Revisar secagens" : "Revisar medições"}
    contexto={[sitio, total, !secagem && turno.nome].filter(Boolean).join(" · ")}
    itens={itens} ocupado={ocupado} onVoltar={onVoltar}
    rodape={<>
      <div role="status">
        <strong>{total} para confirmar</strong>
        {ignoradas > 0 && <p>{ignoradas === 1 ? "1 linha sem alteração." : ignoradas + " linhas sem alteração."}</p>}
      </div>
      <Button type="button" onClick={onSalvar} disabled={ocupado}>
        <Check aria-hidden/>{ocupado ? "Salvando…" : "Salvar " + total}
      </Button>
    </>}/>;
}
