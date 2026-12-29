import { agruparPorAnimal } from "../agrupar-por-animal.js";
import type { Prisma } from "@prisma/client";
import { carregarCriasLeiteTx } from "./populacao-crias.js";
import { contextoAnimalLeite, criaEmCrescimentoLeite, lactacaoVigenteLeite, type AnimalContextoLeite, type LactacaoContextoLeite } from "./populacao.calc.js";
import { ORDENHAS_INICIAIS } from "./producao.calc.js";
import { resolverFinalidadeLeite } from "./finalidade.calc.js";
import { RebanhoError } from "../rebanho/regras.js";
export type EstadoPopulacaoLeite = "ELEGIVEIS" | "SEM_ANIMAIS_ELEGIVEIS" | "FINALIDADE_PENDENTE";
type SessoesPorDia = ReadonlyMap<number, readonly { id: string; horario: string | null }[]>;
type Turno = { id?: string; horario: string | null };

/** Uma folha grava seus próprios horários. Para lacunas, só precisamos das
 * versões históricas quando há uma fronteira com hora ou filtro de ordenha. */
async function preverTurnosTx(
  tx: Prisma.TransactionClient, propriedadeId: number, inicio: number, fim: number,
  lactacoes: readonly LactacaoContextoLeite[], sessoes?: SessoesPorDia, posicaoId?: string,
) {
  const datas = new Set<number>();
  const incluir = (t: number) => { if (t >= inicio && t <= fim && !sessoes?.has(t)) datas.add(t); };
  if (posicaoId) {
    for (let t = inicio; t <= fim; t += 86400000) incluir(t);
  } else {
    for (const l of lactacoes) {
      if (l.inicioHorario) incluir(+l.inicio);
      if (l.encerradaEm && l.encerramentoHorario) incluir(+l.encerradaEm);
    }
  }
  const previstos = new Map<number, Turno[]>();
  if (!datas.size) return previstos;
  const versoes = await tx.configuracaoOrdenha.findMany({
    where: { propriedadeId, vigenteDesde: { lte: new Date(Math.max(...datas)) } },
    orderBy: { vigenteDesde: "desc" },
    select: { vigenteDesde: true, ordenhas: { select: { posicaoId: true, horario: true } } },
  });
  for (const t of datas) {
    const configuradas = versoes.find(v => +v.vigenteDesde <= t)?.ordenhas;
    const ordenhas = configuradas?.length ? configuradas : ORDENHAS_INICIAIS;
    previstos.set(t, ordenhas.filter(o => !posicaoId || o.posicaoId === posicaoId).map(o => ({ horario: o.horario ?? null })));
  }
  return previstos;
}

/** Após validar uma produtora, todos os turnos dos dias intermediários têm
 * o mesmo contexto. A própria data de cada mudança volta à validação completa,
 * inclusive para horários de parto/secagem e para a exceção do dia da baixa. */
function proximaMudanca(animal: AnimalContextoLeite, lactacoes: readonly LactacaoContextoLeite[], hoje: number) {
  let limite = Infinity;
  function considerar(data: Date | null) {
    if (data && +data >= hoje) limite = Math.min(limite, +data);
  }
  for (const intervalo of [...animal.localizacoes, ...animal.destinos]) {
    considerar(intervalo.desde);
    considerar(intervalo.ate);
  }
  for (const baixa of animal.baixas) considerar(baixa.data);
  for (const lactacao of lactacoes) {
    considerar(lactacao.inicio);
    considerar(lactacao.encerradaEm);
  }
  return limite;
}

/** Confere calendário sem transformar falta de folha ou cadastro em zero medido. */
export async function consultarPopulacaoPeriodoLeiteTx(tx: Prisma.TransactionClient, propriedadeId: number, inicio: string, fim: string, animalId?: string,
  sessoesPorDia?: SessoesPorDia, posicaoId?: string,
) {
  const animais = await tx.animal.findMany({ where: { sexo: "F", ...(animalId ? { id: animalId } : {}),
    localizacoes: { some: { propriedadeId, desde: { lte: new Date(fim) }, OR: [{ ate: null }, { ate: { gte: new Date(inicio) } }] } } },
    select: {
      id: true, sexo: true, brinco: true, nome: true, dataNascimento: true, dataEntrada: true, nascimentoEstimado: true, partosAntesDaEntrada: true,
      destinos: { select: { id: true, aptidao: true, desde: true, ate: true } },
      localizacoes: { select: { id: true, propriedadeId: true, desde: true, ate: true } },
      baixas: { where: { estornadaEm: null }, select: { id: true, data: true, destinoFechadoId: true, localizacaoFechadaId: true } },
    } });
  const lactacoes = animais.length ? await tx.lactacaoAnimal.findMany({
    where: { animalId: { in: animais.map(a => a.id) }, inicio: { lte: new Date(fim) } },
    select: { id: true, animalId: true, inicio: true, encerradaEm: true, inicioHorario: true, encerramentoHorario: true },
  }) : [];
  const porAnimal = agruparPorAnimal(lactacoes);
  const crias = await carregarCriasLeiteTx(tx, animais, porAnimal, new Date(inicio), new Date(fim));
  const validarEm = new Map<string, number>();
  const previstos = animais.length ? await preverTurnosTx(tx, propriedadeId, Date.parse(inicio), Date.parse(fim), lactacoes, sessoesPorDia, posicaoId) : new Map<number, Turno[]>();
  const dias = [];
  const fimMs = Date.parse(fim);
  for (let t = Date.parse(inicio); t <= fimMs; t += 86400000) {
    const data = new Date(t), elegiveis: string[] = [], potenciais: string[] = [], pendentes: string[] = [];
    const sessoes = sessoesPorDia?.get(t);
    const porSessao = sessoes?.length ? new Map(sessoes.map(s => [s.id, [] as string[]])) : undefined;
    const turnos: readonly Turno[] | undefined = sessoes ?? previstos.get(t);
    for (const animal of turnos?.length === 0 ? [] : animais) {
      if (t < (validarEm.get(animal.id) ?? -Infinity)) {
        elegiveis.push(animal.id);
        porSessao?.forEach(ids => ids.push(animal.id));
        continue;
      }
      if (animal.dataEntrada > data || animal.dataNascimento > data || animal.baixas.some(b => b.data < data)) continue;
      if (!animal.localizacoes.some(l => l.propriedadeId === propriedadeId && l.desde <= data && (l.ate === null || l.ate > data || animal.baixas.some(b => b.data.getTime() === t && b.localizacaoFechadaId === l.id)))) continue;
      const finalidade = resolverFinalidadeLeite(animal.destinos, data, animal.baixas);
      if (!finalidade.elegivel) {
        if (["FINALIDADE_AUSENTE", "FINALIDADE_CONFLITANTE"].includes(finalidade.codigo)) pendentes.push(animal.id);
        continue;
      }
      const proprias = porAnimal.get(animal.id) ?? [];
      // A vaca pode parir ou secar entre duas ordenhas. Somente o turno
      // compatível exige sua presença. No custo do dia ela entra uma única vez.
      const vigentes = turnos?.filter(s => proprias.some(l =>
        (sessoes || s.horario || +l.inicio !== t || !l.inicioHorario) && lactacaoVigenteLeite(l, data, s.horario)));
      if (vigentes ? !vigentes.length : !proprias.some(l => lactacaoVigenteLeite(l, data))) {
        // Sem horário não há como excluir uma ordenha dentro do intervalo,
        // mas tampouco há evidência para atribuí-la à vaca ou ao tanque.
        if (turnos?.some(s => !s.horario) && proprias.some(l =>
          lactacaoVigenteLeite(l, data, +l.inicio === t ? l.inicioHorario ?? "00:00" : "00:00"))) {
          potenciais.push(animal.id);
          continue;
        }
        if (vigentes && proprias.some(l => +l.inicio === t && l.inicioHorario)) continue;
        // Uma lactação desconhecida pode ser conciliada por inclusão explícita.
        // Sem essa conferência não é possível provar um dia vazio.
        if (!proprias.some(l => l.encerradaEm !== null && l.encerradaEm <= data) &&
            !criaEmCrescimentoLeite(crias.get(animal.id), animal.dataNascimento, data)) potenciais.push(animal.id);
        continue;
      }
      try {
        if (vigentes) {
          for (const s of vigentes) contextoAnimalLeite(animal, proprias, propriedadeId, data, s.horario);
          for (const s of vigentes) if (s.id) porSessao?.get(s.id)?.push(animal.id);
        } else contextoAnimalLeite(animal, proprias, propriedadeId, data);
        elegiveis.push(animal.id);
        if (t < fimMs) validarEm.set(animal.id, proximaMudanca(animal, proprias, t));
      }
      catch (e) { if (!(e instanceof RebanhoError)) throw e; potenciais.push(animal.id); }
    }
    dias.push({ data: data.toISOString().slice(0, 10), estado: (pendentes.length ? "FINALIDADE_PENDENTE" : elegiveis.length || potenciais.length ? "ELEGIVEIS" : "SEM_ANIMAIS_ELEGIVEIS") as EstadoPopulacaoLeite, elegiveis, potenciais, pendentes, ...(porSessao && { porSessao }) });
  }
  return dias;
}
