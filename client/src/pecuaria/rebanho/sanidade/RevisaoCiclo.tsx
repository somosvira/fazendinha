import { DadosRevisaoManejo, type ItemRevisaoManejo } from "../manejo/RevisaoManejo";
import type { AnimalResumo } from "../types";
import { nomeExame } from "./nomeExame";
import type { CriarRodadaInput, PreviaRodada } from "./rodadas-api";
import { dataSanitaria, nomeAnimalSanitario, unidadeSanitaria } from "./rotulos";

function descricaoEtapa(p: PreviaRodada["itens"][number]["tarefas"][number]["parametros"]) {
  if (p.tipo === "MANEJO") return "Manejo";
  if (p.tipo === "RETIRADA") return "Retirada de dispositivo";
  if (p.tipo === "EXAME") return "Exame · " + nomeExame(p.tipoExameId, p.tipoExameNomeSnapshot);
  const dose = p.dose && [p.dose.replace(".", ","), unidadeSanitaria(p.unidade)].filter(Boolean).join(" ");
  return [p.tipoAplicacaoNomeSnapshot || "Aplicação", p.produtoNomeSnapshot, dose, p.via].filter(Boolean).join(" · ");
}

export function prepararRevisaoCiclo(previa: PreviaRodada, dados: CriarRodadaInput, animais: AnimalResumo[], protocolo: string): ItemRevisaoManejo[] {
  const erro = "Não foi possível conferir o calendário de todos os participantes.";
  if (!Array.isArray(previa?.itens) || previa.itens.length !== animais.length) throw new Error(erro);
  const calendario = new Map(previa.itens.map(i => [i?.animalId, i]));
  const primeirasEtapas = previa.itens[0]?.tarefas;
  const etapasEsperadas = new Map(Array.isArray(primeirasEtapas) ? primeirasEtapas.map(t => [t?.etapaId, t?.parametros?.tipo] as const) : []);
  if (calendario.size !== animais.length || !etapasEsperadas.size) throw new Error(erro);
  return animais.map((animal, indice) => {
    const item = dados.itens[indice];
    const plano = calendario.get(animal.id);
    if (item.animalId !== animal.id || !plano || plano.inicio !== (item.inicio ?? dados.inicioReferencia) ||
        !Array.isArray(plano.tarefas) || plano.tarefas.length !== etapasEsperadas.size ||
        new Set(plano.tarefas.map(t => t?.etapaId)).size !== etapasEsperadas.size ||
        plano.tarefas.some(t => !t?.etapaId || etapasEsperadas.get(t.etapaId) !== t.parametros?.tipo || !t.previstaPara ||
          !["APLICACAO", "EXAME", "MANEJO", "RETIRADA"].includes(t.parametros?.tipo))) throw new Error(erro);
    const campos: [string, string][] = [
      ["Nome do ciclo", dados.nome],
      ["Protocolo publicado", protocolo],
      ["Início de referência", dataSanitaria(dados.inicioReferencia)],
      ["Início do animal", dataSanitaria(plano.inicio)],
    ];
    if (item.justificativaInicio) campos.push(["Motivo da data diferente", item.justificativaInicio]);
    if (item.confirmarSobreposicao) campos.push(["Sobreposição confirmada", "Sim"], ["Motivo da sobreposição", item.justificativaSobreposicao ?? ""]);
    const total = plano.tarefas.length;
    const avisos = plano.avisos?.length ?? 0;
    return {
      id: animal.id, animal: nomeAnimalSanitario(animal), data: dataSanitaria(plano.inicio),
      resumo: total === 1 ? "1 etapa prevista" : total + " etapas previstas",
      alerta: !avisos ? undefined : avisos === 1 ? "1 aviso" : avisos + " avisos",
      detalhes: <>
        <DadosRevisaoManejo campos={campos}/>
        <section className="grid gap-2 text-sm">
          <h3 className="font-semibold">Calendário previsto</h3>
          {plano.avisos?.map((aviso, i) => <p role="alert" key={i}>{aviso}</p>)}
          <ol className="grid gap-1">
            {plano.tarefas.map(t => <li key={t.etapaId}>
              <time className="font-medium tabular-nums" dateTime={t.previstaPara}>{dataSanitaria(t.previstaPara)}</time>
              {" · "}{descricaoEtapa(t.parametros)}
            </li>)}
          </ol>
        </section>
      </>,
    };
  });
}
