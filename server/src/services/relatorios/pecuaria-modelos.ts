import type { Modelo } from "./tipos.js";
const igual = (campo: string, valor: string) => ({ campo, op: "igual" as const, valor });
const matrizes = { eixo: "Reprodução", filtros: [igual("sexo", "F")] };
const vigentes = [igual("situacao", "VIGENTE")];
const baixa = "animal nome sexo data tipo motivo situacao";
const modelo = (
  id: number,
  nome: string,
  fonte: string,
  campos: string,
  descricao: string,
  opcoes: Partial<Modelo> = {},
): Modelo => ({ id, nome, fonte, campos: campos.split(" "), descricao, ...opcoes });

// Os laudos históricos (1000, 1029) aguardam validação de unidades. As amostras operacionais são distintas.
export function modelosPecuaria(valores: boolean): Modelo[] {
  return [
    modelo(
      64,
      "Acompanhamento do rebanho",
      "animais",
      "animal lote sexo situacaoReprodutiva situacaoProdutiva ultimaIa del controles.data controles.litros" +
        (valores ? " custos.valor" : ""),
      "Fêmeas ativas, situação reprodutiva e produtiva no corte e último dia medido no intervalo." +
        (valores ? " Inclui custos diretos conhecidos." : ""),
      {
        filtros: matrizes.filtros,
        agregacoes: valores
          ? { "custos.valor": "soma", "controles.litros": "ultimo" }
          : { "controles.litros": "ultimo" },
      },
    ),
    modelo(
      1001,
      "Ficha de coleta de peso",
      "animais",
      "animal nome lote sexo nascimento nascimentoEstimado anotacao1 anotacao2 anotacao3 anotacao4 anotacao5 anotacao6",
      "Lista de animais ativos com seis espaços para anotar as medidas em campo.",
    ),
    modelo(
      1014,
      "Medidas dos animais",
      "escores",
      "animal data exame escore escala",
      "Escores corporais válidos, com a escala documentada.",
    ),
    modelo(
      1017,
      "Histórico de pesagens",
      "pesagens",
      "animal data tipo idadeMeses peso dataAnterior pesoAnterior gmd",
      "Peso observado e ganho diário entre pesagens elegíveis no sítio e período.",
      {
        variacoes: [
          {
            id: 1033,
            nome: "Peso observado por idade",
            ordenar: "idadeMeses",
            aviso: "Série observada, sem referências por raça.",
          },
        ],
      },
    ),
    modelo(
      1051,
      "Sobrevivência por idade",
      "sobrevivencia",
      "faixa acompanhados mortes sobrevivencia desconhecidas voluntarias incompletos",
      "Sobrevivência por faixa etária com acompanhamento desde o nascimento.",
    ),
    modelo(
      1004,
      "Animais ativos",
      "animais",
      "animal nome categoria lote idadeMeses peso",
      "Uma linha por animal ativo na data final, incluindo animais sem lote.",
    ),
    modelo(
      1002,
      "Animais baixados",
      "baixas",
      baixa,
      "Baixas vigentes no período, com tipo e motivo registrados.",
      {
        filtros: vigentes,
        variacoes: [
          {
            id: 1003,
            nome: "Baixas por venda",
            filtro: igual("tipo", "VENDA"),
            aviso: "A classificação da saída não comprova recebimento.",
          },
          {
            id: 1049,
            nome: "Baixas por abate",
            filtro: igual("tipo", "ABATE"),
            campos: [...baixa.split(" "), "peso"],
            aviso: "Peso registrado na data da baixa, sem rendimento de carcaça.",
          },
        ],
      },
    ),
    modelo(
      63,
      "Desmamas documentadas",
      "desmamasDocumentais",
      "animal data idade peso origem conferencia",
      "Datas do arquivo IDEAGRI com vínculo explícito de animal e sítio.",
      { aviso: "Documento histórico. A data arquivada não comprova um manejo." },
    ),
    modelo(
      1011,
      "Lotes por sítio",
      "lotes",
      "lote sitio ativo efetivo",
      "Lotes cadastrados e quantidade de animais ativos, incluindo lotes vazios.",
    ),
    modelo(
      60,
      "Situação reprodutiva",
      "animais",
      "animal lote sexo situacaoReprodutiva ultimoParto ultimaTentativa ultimaIa diasPosParto diasGestacao previsaoParto",
      "Situação das fêmeas ativas ao fim do período, último parto e coberturas no ciclo.",
      matrizes,
    ),
    modelo(
      1046,
      "Agenda de IATF e TETF",
      "agendaIatf",
      "data hora programa atividade participantes situacao",
      "Atividades agrupadas por programação, dia, horário e situação.",
    ),
    modelo(
      1153,
      "Ficha de protocolo IATF",
      "etapas",
      "protocolo versao publicado ordem etapa intervalo unidade procedimento instrucao produto dose unidadeDose via",
      "Etapas na ordem cadastrada com situação de publicação. Uso para conferência do protocolo.",
    ),
    modelo(
      1028,
      "Perda de prenhez",
      "perdasFase",
      "fase acompanhadas perdas taxa incompletas",
      "Gestações confirmadas no período, com uma perda por gestação e acompanhamento por fase.",
    ),
    modelo(
      1031,
      "Histórico da matriz leiteira",
      "animais",
      "animal nome sexo finalidade ultimoParto situacaoReprodutiva servicoFertil diasServico del controles.data controles.litros",
      "Serviço fértil e último dia de controle com lactação comprovada no período.",
      { ...matrizes, filtros: [...matrizes.filtros, igual("finalidade", "LEITE")] },
    ),
    modelo(
      1041,
      "Concepção após o parto",
      "concepcaoPosParto",
      "faixa concepcoes vazias pendentes",
      "Distribuição por dias pós-parto de fêmeas ativas no corte.",
    ),
    modelo(
      1057,
      "Período de serviço",
      "animais",
      "animal sexo ultimoParto ultimaIa tentativasCiclo situacaoReprodutiva servicoFertil diasServico estadoServico",
      "Do último parto à tentativa fértil comprovada da gestação em curso.",
      matrizes,
    ),
    modelo(
      1042,
      "Concepção por protocolo e touro",
      "concepcaoProtocolo",
      "protocolo touro positivas negativas abertas denominador taxa",
      "Inseminações com protocolo e touro comprovados e diagnósticos diretamente vinculados.",
      { aviso: "Sem vínculo inequívoco, a tentativa é excluída. Casos inconclusivos ficam fora da taxa." },
    ),
    modelo(
      1043,
      "Execução de IATF e TETF",
      "execucaoIatf",
      "programa incluidos preparo vinculados semVinculo",
      "Participantes e preparos por programação. A execução das tarefas não comprova uma prenhez.",
    ),
    modelo(
      1038,
      "Resultados das transferências",
      "tentativas",
      "animal data tipo situacao embriao doadora desfecho",
      "Transferências válidas por receptora e desfechos documentados, sem estimar eficiência laboratorial.",
      {
        filtros: [igual("tipo", "TE"), igual("situacao", "VALIDO")],
        variacoes: [
          {
            id: 1064,
            nome: "Desfechos das transferências",
            campos: ["desfecho", "animal", "data", "tipo", "situacao", "embriao", "doadora", "conclusivo"],
            filtro: igual("conclusivo", "Sim"),
            ordenar: "desfecho",
          },
        ],
      },
    ),
    modelo(
      1008,
      "Ocorrências sanitárias",
      "ocorrencias",
      "animal doenca data fim situacao valida",
      "Episódios válidos com início no período e encerramento quando documentado.",
      {
        filtros: [igual("valida", "Sim")],
        variacoes: [
          {
            id: 61,
            nome: "Ocorrências de mastite",
            filtro: { campo: "doenca", op: "contem", valor: "mastite" },
            aviso:
              "Episódios registrados. O mesmo animal pode ter vários episódios. Não mede prevalência clínica.",
          },
        ],
      },
    ),
    modelo(
      1010,
      "Exames realizados",
      "examesRealizados",
      "animal data exame resultado contexto",
      "Um exame válido realizado por linha, com o resultado registrado.",
      {
        variacoes: [
          {
            id: 1055,
            nome: "Conferência de testes",
            campos: ["animal", "data", "exame", "resultado", "contexto", "conjunto"],
            filtro: igual("conjunto", "Sim"),
            aviso: "Conferência interna de exames conjuntos de brucelose e tuberculose, sem emissão de atestado.",
          },
        ],
      },
    ),
    modelo(
      65,
      "Análise de resultados",
      "resultadosExames",
      "exame versao parametro resultado unidade tipo quantidade base percentual",
      "Frequência de respostas por formato compatível, parâmetro e unidade.",
    ),
    modelo(
      1009,
      "Catálogo de exames",
      "tiposExame",
      "exame contexto formato versao parametros unidade ativo",
      "Tipos de exame, parâmetros, unidades e versões.",
    ),
    modelo(
      1013,
      "Aplicações por animal",
      "aplicacoes",
      "animal data produto dose unidade via partida origem tarefaId situacao",
      "Aplicações válidas por origem, incluindo produtos de protocolos.",
      { filtros: [igual("situacao", "VALIDO")] },
    ),
    modelo(
      1012,
      "Lactações",
      "lactacoes",
      "animal ordem inicio encerramento duracao pico dataPico controles",
      "Duração e pico observado dos controles vinculados à lactação.",
    ),
    modelo(
      1034,
      "Projeção de vacas em leite",
      "projecaoLeite",
      "mes inicio entradas secagens fim",
      "Projeção mensal após o fim do período, com entradas e secagens previstas.",
    ),
    modelo(
      1053,
      "Persistência de lactação",
      "lactacoes",
      "animal ordem inicio pico controles pares persistencia",
      "Persistência por Levatti nos intervalos documentados após o pico.",
    ),
    modelo(
      1050,
      "Rebanho por faixa de peso",
      "faixasPeso",
      "faixa sexo cabecas arrobas",
      "Cabeças e arrobas de peso vivo por sexo e faixa na data de corte.",
    ),
    modelo(
      62,
      "Produção de arrobas e desfrute",
      "arrobas",
      "categoria producao area porHa desfrute incluidos excluidos",
      "Variação do estoque de peso, vendas e compras. Informe a área para obter o resultado por hectare.",
    ),
  ];
}
