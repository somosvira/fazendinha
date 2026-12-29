import { exigirFinalidadeLeite, type FinalidadeContextoLeite, type BaixaFinalidadeContextoLeite } from "./finalidade.calc.js";
import { regraCasa, type RegraCategoria } from "../rebanho/categoria.calc.js";
import { RebanhoError } from "../rebanho/regras.js";

export interface AnimalContextoLeite {
  id: string; sexo: string; brinco: string; nome: string | null;
  dataNascimento: Date; dataEntrada: Date;
  destinos: FinalidadeContextoLeite[];
  localizacoes: { id: string; propriedadeId: number; desde: Date; ate: Date | null }[];
  baixas: (BaixaFinalidadeContextoLeite & { localizacaoFechadaId: string | null })[];
}
export interface LactacaoContextoLeite {
  id: string; animalId: string; inicio: Date; encerradaEm: Date | null; inicioHorario?: string | null; encerramentoHorario?: string | null;
}
export interface EvidenciaCriaLeite {
  primeiroParto: Date | null;
  primeiraDeclaracao: string | null;
  categoriasManuais: { categoriaId: string; desde: Date; ate: Date | null }[];
  categoriaCrescimentoId: string;
  regras: RegraCategoria[];
}

/** A categoria só restringe a exceção de histórico desconhecido, nunca uma lactação comprovada. */
export function criaEmCrescimentoLeite(cria: EvidenciaCriaLeite | undefined, dataNascimento: Date, data: Date) {
  if (!cria || (cria.primeiroParto && cria.primeiroParto <= data) ||
      (cria.primeiraDeclaracao !== null && cria.primeiraDeclaracao <= data.toISOString().slice(0, 10))) return false;
  const manual = cria.categoriasManuais.find(c => c.desde <= data && (!c.ate || data < c.ate));
  const categoriaId = manual?.categoriaId ?? cria.regras.find(r => regraCasa(r, { sexo: "F", dataNascimento, partos: 0 }, data))?.id;
  return categoriaId === cria.categoriaCrescimentoId;
}
/** Limite físico da ordenha. O meio-dia só é usado na média do plantel. */
export function lactacaoVigenteLeite(lactacao: LactacaoContextoLeite, data: Date, horario?: string | null): boolean {
  if (data < lactacao.inicio) return false;
  if (+data === +lactacao.inicio && horario && lactacao.inicioHorario && horario < lactacao.inicioHorario) return false;
  const fim = lactacao.encerradaEm;
  return !fim || data < fim || (+data === +fim && Boolean(horario && lactacao.encerramentoHorario && horario < lactacao.encerramentoHorario));
}
/** Ausência simples admite conciliação explícita; secagem comprovada exige corrigir a origem. */
export function contextoAnimalLeite(animal: AnimalContextoLeite, lactacoes: readonly LactacaoContextoLeite[], propriedadeId: number, data: Date, horario?: string | null, cria?: EvidenciaCriaLeite) {
  if (animal.sexo !== "F") throw new RebanhoError("VALIDACAO", "A produção individual exige uma fêmea", "animalId");
  if (animal.dataNascimento > data || animal.dataEntrada > data)
    throw new RebanhoError("VALIDACAO", "A produção não pode anteceder o nascimento ou a entrada", "dataOperacional");
  const baixa = animal.baixas.find(b => b.data < data);
  if (baixa) throw new RebanhoError("CONFLITO", "A produção não pode ocorrer após a baixa do animal");
  const locais = animal.localizacoes.filter(l => l.desde <= data && (l.ate === null || l.ate > data ||
    animal.baixas.some(b => b.data.getTime() === data.getTime() && b.localizacaoFechadaId === l.id)));
  if (locais.length !== 1 || locais[0].propriedadeId !== propriedadeId)
    throw new RebanhoError("CONFLITO", "A localização histórica do animal não comprova este sítio na data", "animalId");
  const finalidade = exigirFinalidadeLeite(animal.destinos, data, animal.baixas);
  const proprias = lactacoes.filter(l => l.animalId === animal.id);
  const vigentes = proprias.filter(l => lactacaoVigenteLeite(l, data, horario));
  if (!vigentes.length && horario && proprias.some(l => +l.inicio === +data && l.inicioHorario && horario < l.inicioHorario))
    throw new RebanhoError("CONFLITO", "Esta ordenha antecede o horário de abertura da lactação.");
  if (vigentes.length > 1) throw new RebanhoError("CONFLITO", "Há lactações sobrepostas; concilie o histórico antes de medir");
  if (!vigentes.length && proprias.some(l => l.encerradaEm !== null && l.encerradaEm <= data))
    throw new RebanhoError("CONFLITO", "Há lactação explicitamente encerrada nesta data; concilie a lactação antes de medir");
  if (!vigentes.length && criaEmCrescimentoLeite(cria, animal.dataNascimento, data))
    throw new RebanhoError("CONFLITO", "Esta cria ainda está em crescimento e não tem parto ou lactação próprios na data da ordenha.", "animalId");
  return { ...finalidade, animalId: animal.id, brinco: animal.brinco, nome: animal.nome, localizacaoId: locais[0].id,
    lactacaoId: vigentes[0]?.id ?? null, pendencias: vigentes.length ? [] : ["LACTACAO_NAO_INFORMADA"] };
}
