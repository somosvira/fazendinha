import type { LactacaoReprodutiva } from "../reproducao/api";
import { dadosPesoSecagemVazios, pesoSecagemPayload, validarPesoSecagem } from "../reproducao/peso-secagem";
import { hojeOperacional, lerLitros } from "./modelo";
import type { AnimalFolhaLeite, FolhaLeite, MedicaoInput, SalvarFolhaInput } from "./types";

export type AcaoLeite = "medicao" | "secagem";
export type ValoresLeite = Record<string, string>;
export type SecagemColetiva = ReturnType<typeof prepararSecagem> & { animalId: string };
export type EnvioLeite =
  | { tipo: "medicao"; folha: SalvarFolhaInput }
  | { tipo: "secagem"; secagens: (SecagemColetiva & { chave: string })[] };

export function prepararMedicao(animal: AnimalFolhaLeite, posicaoId: string, valores: ValoresLeite) {
  const anterior = animal.medicoes.find(m => m.posicaoId === posicaoId);
  if (!anterior) throw new Error("A ordenha não consta na folha. Atualize a consulta.");
  if (valores.estado && !["MEDIDO", "NAO_ORDENHADO"].includes(valores.estado)) throw new Error("Confira a situação da ordenha.");
  const litros = lerLitros(valores.litros ?? "");
  const motivo = valores.motivo?.trim() || null;
  const semOrdenha = valores.estado === "NAO_ORDENHADO";
  if (semOrdenha) {
    if (litros !== null) throw new Error("Retire os litros ou mude a situação para Medido.");
    if (!motivo || motivo.length < 5 || motivo.length > 500) throw new Error("Informe um motivo de 5 a 500 caracteres.");
  } else {
    if (motivo) throw new Error("Use o motivo apenas para Não ordenhado.");
    if (litros === null) throw new Error("Informe os litros medidos, inclusive se o valor for zero.");
  }
  const medicao: MedicaoInput = { animalId: animal.animalId, posicaoId, litros, motivo, estado: semOrdenha ? "NAO_ORDENHADO" : "MEDIDO" };
  if (anterior.estado === medicao.estado && anterior.litros === litros && anterior.motivo === motivo) return null;
  return { medicao, correcao: anterior.estado !== "PENDENTE" || animal.finalidade.estado !== "COMPROVADA" };
}

export function prepararSecagem(animal: AnimalFolhaLeite, propriedadeId: number, data: string, valores: ValoresLeite) {
  if (!animal.lactacaoId) throw new Error("Sem lactação vinculada na folha.");
  if (data > hojeOperacional()) throw new Error("A secagem não pode ter data futura.");
  const motivo = valores.motivo?.trim();
  if (!motivo || motivo.length < 5 || motivo.length > 1000) throw new Error("Informe um motivo de 5 a 1.000 caracteres.");
  const horario = valores.horario?.trim();
  if (horario && !/^([01]\d|2[0-3]):[0-5]\d$/.test(horario)) throw new Error("Informe o horário no formato HH:mm.");
  const peso = dadosPesoSecagemVazios();
  if (valores.pesoKg?.trim()) {
    const pesoKg = valores.pesoKg.trim().replace(",", ".");
    if (!/^\d+(?:\.\d{1,2})?$/.test(pesoKg)) throw new Error("Informe o peso com até duas casas decimais.");
    peso.acao = "REGISTRAR";
    peso.data = data;
    peso.pesoKg = pesoKg;
    const erro = validarPesoSecagem(peso, data, propriedadeId).pesoKg;
    if (erro) throw new Error(erro);
  }
  return {
    lactacaoId: animal.lactacaoId,
    corpo: { propriedadeId, data, motivo, ...(horario && { horario }), pesoSecagem: pesoSecagemPayload(peso) },
  };
}

// A API pode responder 2xx sem o recibo completo. A planilha deve continuar
// recuperável com a mesma chave quando qualquer linha não for confirmada.
export function conferirMedicoes(resposta: FolhaLeite, pedido: Omit<SalvarFolhaInput, "chave">) {
  if (resposta?.propriedadeId !== pedido.propriedadeId || resposta.dataOperacional !== pedido.dataOperacional ||
    !Number.isInteger(resposta.versao) || resposta.versao <= pedido.versaoEsperada || !Array.isArray(resposta.animais)) {
    throw new Error("Não foi possível confirmar a folha desta ordenha.");
  }
  const animais = new Map(resposta.animais.map(a => [a.animalId, a]));
  for (const item of pedido.medicoes) {
    const medicao = animais.get(item.animalId)?.medicoes?.find(m => m.posicaoId === item.posicaoId);
    if (!medicao?.id || medicao.estado !== item.estado || medicao.litros !== item.litros || medicao.motivo !== item.motivo) {
      throw new Error("A folha recebida não confirmou todas as medições enviadas.");
    }
  }
}

export function conferirSecagem(resposta: LactacaoReprodutiva, pedido: SecagemColetiva) {
  const { animalId, lactacaoId, corpo } = pedido;
  if (resposta?.id !== lactacaoId || resposta.animalId !== animalId ||
      resposta.encerramentoPropriedadeId !== corpo.propriedadeId ||
      resposta.encerradaEm?.slice(0, 10) !== corpo.data ||
      resposta.motivoEncerramento !== corpo.motivo ||
      resposta.encerramentoHorario !== (corpo.horario ?? null)) {
    throw new Error("Não foi possível confirmar a secagem desta matriz.");
  }
  const peso = corpo.pesoSecagem;
  if (peso.acao === "REGISTRAR") {
    const vinculo = resposta.vinculosPesagemSecagem?.find(v => !v.revogadoEm);
    const pesagem = vinculo?.pesagem;
    if (!vinculo?.id || vinculo.lactacaoId !== lactacaoId || vinculo.propriedadeId !== corpo.propriedadeId ||
        !pesagem?.id || pesagem.animalId !== animalId || pesagem.propriedadeId !== corpo.propriedadeId ||
        pesagem.data.slice(0, 10) !== peso.data || Number(pesagem.pesoKg) !== peso.pesoKg ||
        pesagem.origem !== peso.origem || pesagem.precisao !== peso.precisao || pesagem.tipo !== "SECAGEM") {
      throw new Error("Não foi possível confirmar a pesagem vinculada à secagem desta matriz.");
    }
  }
}
