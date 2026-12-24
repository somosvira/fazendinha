import { campos as camposBusca, type ChaveBusca } from "../pecuaria/rebanho/busca-catalogo.js";
import { camposFiltroRelatorio } from "../pecuaria/relatorios/filtros.js";
import originais from "./pecuaria-catalogo.json";
import type { Campo, Fonte } from "./tipos.js";

export const texto = (id: string, nome: string, ajuda = nome): Campo => ({ id, nome, tipo: "texto", ajuda });
export const numero = (id: string, nome: string, unidade?: string, ajuda = nome): Campo => ({
  id,
  nome,
  tipo: "numero",
  unidade,
  ajuda,
});
export const data = (id: string, nome: string): Campo => ({ id, nome, tipo: "data", ajuda: nome });
export const booleano = (id: string, nome: string): Campo => ({ id, nome, tipo: "booleano", ajuda: nome });
export const brinco = texto("animal", "Brinco");
export const dia = (d: Date) => d.toISOString().slice(0, 10);
export const agrupados = <T>(itens: T[], chave: (item: T) => string) => {
  const grupos = new Map<string, T[]>();
  for (const item of itens) {
    const id = chave(item);
    if (!grupos.has(id)) grupos.set(id, []);
    grupos.get(id)!.push(item);
  }
  return grupos;
};

export function fonte(
  id: string,
  eixo: string,
  nome: string,
  linha: string,
  campos: Campo[],
  opcoes: Partial<Pick<Fonte, "chaveAnimal" | "dataEvento" | "periodo" | "aviso" | "padrao">> = {},
): Fonte {
  return { id, eixo, nome, linha, campos, padrao: campos.slice(0, 6).map((c) => c.id), periodo: true, ...opcoes };
}

// As três informações de saída pertencem à fonte baixas. Os demais campos
// já presentes no catálogo de animais continuam com seus IDs originais.
const adicionais: Partial<Record<ChaveBusca, string>> = {
  reg: "registros",
  breed: "racas",
  rep: "situacaoReprodutiva",
  gest: "diasGestacao",
  due: "previsaoParto",
  dg: "diagnostico",
  dgDate: "dataDiagnostico",
  lastService: "ultimaTentativa",
  serviceDays: "diasTentativa",
  tech: "tecnica",
  services: "tentativasCiclo",
  bull: "touro",
  protocol: "protocolo",
  dpp: "diasPosParto",
  delivery: "ultimoParto",
  parity: "partos",
  kind: "tipoParto",
  calfSex: "sexoCria",
  interval: "iep",
  prod: "situacaoProdutiva",
  del: "del",
  start: "inicioLactacao",
  dryPlan: "secagemPrevista",
  dryDate: "ultimaSecagem",
  liters: "ultimaAfericao",
  measure: "dataAfericao",
  avg: "media30",
  scc: "ccs",
  fat: "gordura",
  protein: "proteina",
  issue: "ocorrencia",
  issueDate: "dataOcorrencia",
  exam: "exame",
  examDate: "dataExame",
  vaccine: "vacina",
  vaccDate: "dataVacina",
  milkHold: "carenciaLeite",
  meatHold: "carenciaCarne",
  moved: "movimentacao",
  diet: "dieta",
  weightDays: "diasPesagem",
  score: "ecc",
  birthWt: "pesoNascimento",
  weanDate: "desmame",
  weanWt: "pesoDesmame",
  donor: "doadora",
  recipient: "receptora",
};
export const camposDaBusca = camposBusca.flatMap((c) => {
  const id = adicionais[c.chave];
  if (!id) return [];
  const campo =
    c.tipo === "num"
      ? numero(id, c.rotulo, c.unidade ?? undefined)
      : c.tipo === "date"
        ? data(id, c.rotulo)
        : texto(id, c.rotulo);
  return [
    {
      chave: c.chave,
      campo: {
        ...campo,
        grupo: c.grupo,
        ajuda: [c.rotulo, c.termos, "Posição ao fim do período, conforme a busca de animais."]
          .filter(Boolean)
          .join(" · "),
      },
    },
  ];
});

const extras: Record<string, Campo[]> = {
  animais: [
    ...camposDaBusca.map((c) => c.campo),
    {
      ...data("dataControleAtual", "Último controle da lactação atual"),
      grupo: "Lactação e secagem",
      ajuda: "Último dia medido no período, vinculado à lactação vigente no corte.",
    },
    {
      ...numero("litrosControleAtual", "Leite no último controle", "L/dia"),
      grupo: "Lactação e secagem",
      ajuda: "Volume no último dia medido no período para a lactação vigente no corte.",
    },
    data("ultimaIa", "Última IA no ciclo"),
    data("servicoFertil", "Serviço fértil confirmado"),
    numero(
      "diasServico",
      "Período de serviço",
      "dias",
      "Dias do último parto ao serviço confirmado da gestação vigente. TE exige idade do embrião.",
    ),
    texto("estadoServico", "Situação do período de serviço"),
    ...Array.from({ length: 6 }, (_, i) =>
      texto("anotacao" + (i + 1), "Anotação " + (i + 1), "Espaço livre para preenchimento na ficha impressa."),
    ),
  ],
  pesagens: [
    numero("idadeMeses", "Idade ao pesar", "meses"),
    booleano("nascimentoEstimado", "Nascimento estimado"),
    texto("precisao", "Precisão"),
    texto("contextoHistorico", "Contexto histórico"),
    data("dataAnterior", "Data da pesagem anterior"),
    numero("pesoAnterior", "Peso anterior", "kg"),
    numero(
      "gmd",
      "Ganho médio diário",
      "kg/dia",
      "Variação do peso dividida pelos dias entre duas pesagens elegíveis do animal neste sítio e período. Exige datas distintas.",
    ),
  ],
  baixas: [texto("sexo", "Sexo"), numero("peso", "Peso na data da baixa", "kg")],
  ocorrencias: [booleano("valida", "Ocorrência válida")],
  aplicacoes: [
    texto("partida", "Partida aplicada"),
    data("validade", "Validade da partida"),
    texto("origemInsumo", "Origem do insumo"),
    numero("quantidadeUtilizada", "Quantidade utilizada"),
    texto("tarefaId", "ID da tarefa"),
    texto("movimentoEstoqueId", "ID do movimento de estoque"),
    numero("horasLeite", "Carência de leite", "h"),
    numero("horasCarne", "Carência de carne", "h"),
  ],
  lactacoes: [
    numero("ordem", "Nº da lactação registrada no sítio"),
    numero("duracao", "Duração até o corte", "dias"),
    numero("pico", "Pico observado", "L/dia"),
    data("dataPico", "Data do pico"),
    numero("controles", "Dias com controle válido"),
    numero(
      "persistencia",
      "Persistência",
      "%",
      "Média dos índices de Levatti dos pares consecutivos a partir do pico, com ajuste de 30 dias pelo intervalo real.",
    ),
    numero("pares", "Pares usados na persistência"),
    texto("fonteControles", "Origem dos controles"),
  ],
  tentativas: [
    texto("embriao", "Embrião"),
    texto("doadora", "Doadora"),
    texto("touro", "Reprodutor"),
    numero("idadeEmbriao", "Idade do embrião", "dias"),
    texto("desfecho", "Desfecho documentado"),
    booleano("conclusivo", "Resultado conclusivo"),
    texto("protocolo", "Protocolo vinculado"),
    texto("partida", "Partida"),
    texto("material", "Material genético"),
    numero("quantidade", "Quantidade de material"),
    texto("movimentoEstoqueId", "ID do movimento de estoque"),
  ],
  custos: [brinco],
};

const chaves: Record<string, string> = {
  animais: "",
  peso: "",
  pesagens: "data",
  movimentos: "data",
  baixas: "data",
  gestacoes: "confirmacao",
  lactacoes: "inicio",
  protocolos: "previsao",
  ocorrencias: "data",
  aplicacoes: "data",
  exames: "data",
  carencias: "data",
  qualidade: "data",
  custos: "data",
  iep: "partoAtual",
  perdas: "primeiroDg",
  espera: "inicioCiclo",
  concepcoes: "confirmacao",
  partos: "data",
  tentativas: "data",
};
const eixos: Record<string, string> = {
  lactacoes: "Produção de leite",
  ordenhas: "Produção de leite",
  qualidade: "Qualidade do leite",
  custos: "Custos",
};
export function fontesDoCatalogo(valores: boolean): Fonte[] {
  return originais.map((s) => {
    const filtros = camposFiltroRelatorio(s.id, true);
    const campos = s.campos.flatMap((c) => {
      const filtro = filtros.find((f) => f.id === c.id);
      // A chave de deduplicação de material pode conter o UUID do movimento financeiro.
      if (!valores && (filtro?.monetario || c.unidade === "R$" || (s.id === "custos" && c.id === "id"))) return [];
      const tipo = s.id === "partos" && c.id === "grauPlacenta" ? "numero" : (filtro?.tipo ?? "texto");
      if (s.id === "animais" && c.id === "idadeMeses")
        return [{ ...c, tipo, nome: "Idade ao corte", ajuda: "Meses completos até a data final." } as Campo];
      return [{ ...c, tipo, ajuda: c.ajuda.replace("até hoje", "até a data final") } as Campo];
    });
    campos.push(...(extras[s.id] ?? []).filter((c) => valores || c.id !== "movimentoEstoqueId"));
    const eixo = eixos[s.id] ?? (s.area === "Leite" ? "Produção de leite" : (s.area ?? "Reprodução"));
    const posicao = s.id === "animais" || s.id === "peso";
    return fonte(s.id, eixo, s.id === "animais" ? "Animais ativos na data de corte" : s.nome, s.linha, campos, {
      padrao: s.padrao.filter((id) => campos.some((c) => c.id === id)),
      ...(Object.hasOwn(chaves, s.id) ? { chaveAnimal: "animalId", dataEvento: chaves[s.id] || undefined } : {}),
      periodo: posicao || s.referencia !== "ATUAL",
      aviso: posicao
        ? "Animais ativos no sítio ao fim do período. A identificação corresponde ao cadastro atual."
        : s.criterio,
    });
  });
}
