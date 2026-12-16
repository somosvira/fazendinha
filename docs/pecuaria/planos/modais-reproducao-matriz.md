# Modais de Reprodução na ficha da matriz

Plano e critérios de aceite para **Pecuária → Rebanho → Animais → Reprodução**. Referência de partida em `staging` no commit `85a0cee8`, após o [PR #475](https://github.com/somosvira/fazendinha/pull/475). Os itens abaixo descrevem trabalho a executar. A [operação atual](../../guia/05-pecuaria-reproducao.md) permanece como referência para regras e permissões.

## O que a pessoa deve conseguir fazer

Abrir um evento e enxergar de imediato o que aconteceu, a qual animal e ciclo pertence e qual é a próxima ação disponível. Ao lançar um fato, a pessoa deve conseguir conferir vínculos e efeitos antes de gravar, encontrar o registro depois de recarregar a ficha e retornar à consulta de origem.

Preservar o círculo, os indicadores, a tabela, o seletor de ciclo, a paginação e o menu **Mais ações** da ficha. Incluir os diálogos alcançáveis a partir deles, inclusive detalhes, ações secundárias, revisões, confirmações e correções. Verificar os consumidores compartilhados em visitas, manejo, protocolos e cadastro animal sem redesenhar essas páginas.

## Ordem de execução e responsabilidade

Os componentes citados ficam no [módulo da reprodução](../../../client/src/pecuaria/rebanho/reproducao). Cada frente entrega código e testes dos próprios cenários. Manter uma única pessoa responsável pela integração dos arquivos centrais.

| Ordem | Frente | Entrega e dependência |
|---|---|---|
| 0 | Contratos e inventário | Enumerar entradas de `ReproducaoIndividual`, diálogos filhos, condições de acesso, campos, chamadas, efeitos e destinos de retorno. Registrar testes de comportamento antes de trocar a apresentação. Comparar os arquivos em comum com o [PR #363](https://github.com/somosvira/fazendinha/pull/363) se ainda estiver aberto. |
| 1 | Estrutura e integração | Adaptar `ModalHistoriaCiclo` e as primitivas já utilizadas. Concentrar aqui as edições em `ReproducaoIndividual.tsx`, `FormReproducao.tsx` e CSS compartilhado. Separar a apresentação por ação mantendo validação, estado, prévias e envio. Entregar primeiro uma tentativa consultada e um diagnóstico editável. |
| 2A | Histórico, tentativas e protocolos | Após 1, cobrir H1, T1, T2 e P1. Trabalhar em `DetalheFato`, `CamposOrigemTentativa`, `SituacaoSanitariaTentativa`, `ProtocolosReprodutivosAnimal` e vínculos. |
| 2B | Avaliações e acompanhamento | Após 1, cobrir D1, D2, D3, A1 e G1. Usar `CamposAvaliacao`, `AvaliacaoContextualCampos`, `CamposAptidao`, `DemandasAcompanhamento` e `AcoesReprodutivas`. Validar as regras de conclusão antes de alterar contratos. |
| 2C | Partos, crias e pós-parto | Após 1, cobrir B1 a B4. Usar `RegistrarPartoConferido`, `PartoCampos`, `DetalheParto`, `DetalheCriaHistoria`, `PartosDeclarados` e `ColostroCria`. Reutilizar os vínculos entregues por 2A. |
| 3 | Correções e integração final | Após 2A–2C, finalizar C1 e C2 com `CorrigirFato` e `AnularFato`. Conferir menu, painéis de consulta, retornos, filtros e dados recarregados. |
| 4 | Revisão independente | Percorrer os cenários em desktop e celular, comparar com o desenho e auditar permissões e efeitos persistidos. Registrar evidências e lacunas por identificador. |

As três frentes da etapa 2 podem avançar em paralelo em arquivos distintos. Mudanças em contratos comuns passam pela integração antes de serem consumidas. Se houver necessidade de alteração no servidor, delimitar o contrato, os casos antigos e os testes afetados antes de implementá-la.

## Padrão visual e de interação

- Usar a identidade do Terrano, ícone por evento, título da ação, brinco e nome, contexto do ciclo e data sem quebra. Manter rótulos, tipografia, larguras e alinhamento de valores consistentes.
- Na consulta, deixar dados do registro visíveis ao abrir. Ações compactas lado a lado, com destaque para a próxima ação válida. O botão inteiro responde a foco e ponteiro. Vínculos têm controles identificáveis.
- No lançamento, mostrar os campos da decisão principal sem resultado pré-marcado. Manter dados do exame, conduta e observações abertos. Usar expansíveis completos com resumo apenas para complementos. Mudanças de escolha retiram valores incompatíveis da revisão e do envio.
- Reutilizar o diálogo e o seletor compartilhados. Menu sobreposto dentro da camada ativa, corpo com rolagem, rodapé acessível, foco contido e devolvido ao acionador. Voltar da revisão conserva o rascunho. Cancelar, fechar ou pressionar Escape com alterações oferece descarte explícito.
- Exibir carregamento, ausência de dados, erro com nova tentativa e acesso restrito separadamente. Distinguir zero, resposta negativa e informação desconhecida. Omitir dados protegidos também em resumos, detalhes e revisões.

## Matriz de cobertura

| ID | Percurso | Verificações obrigatórias |
|---|---|---|
| H1 | Fase atual, histórico, tentativas do ciclo e consultas | Abrir por linha, indicador, próximo manejo, menu e endereço direto quando disponível. Percorrer eventos relacionados e voltar sem perder sítio, animal, ciclo, busca, página, rolagem ou foco. Cobrir histórico anterior à entrada e fatos no mesmo dia do parto. Preservar intervalos, custos e suas origens. |
| T1 | Inseminação, transferência ou cobertura | Conferir data, sítio, responsável, reprodutor interno ou externo, doadora, receptora, idade do embrião, material, origem por estoque, serviço ou documentação e campos próprios da cobertura. Preservar partida, saldo, validade, quantidade excepcional, justificativas, vínculos financeiros, custos e acesso ao movimento. |
| T2 | Elegibilidade da tentativa | Reproduzir aviso, ciência, bloqueio e alteração da revisão sanitária, restrição vigente, gestação, protocolo ativo e troca de sítio. Conferir nova prévia após mudanças e impedir envio duplicado. |
| P1 | Protocolo e etapa | Iniciar participação individual, abrir execução e etapas, acompanhar prazo e acessar o manejo permitido. Exibir protocolo e data do diagnóstico na tentativa, lançamento, revisão e consulta quando houver vínculo. Distinguir tentativa avulsa, protocolo sem diagnóstico, diagnóstico e reconfirmação independentes, data alterada e participação encerrada. |
| D1 | Diagnóstico e avaliação avulsa | Oferecer a tentativa elegível mais recente do ciclo na data do exame e a opção sem vínculo. Preservar vínculo explícito ao abrir uma demanda ou corrigir histórico. Revalidar animal, sítio e data. Cobrir positivo com previsão calculada, editável ou ausente, motivo de origem desconhecida, negativo com decisão de nova IATF, inconclusivo e exame não realizado. |
| D2 | Reconfirmação e sexagem | Um lançamento na mesma gestação, com sexagem opcional no positivo. Testar sexo informado, não observado e inconclusivo conforme o catálogo. Tratar conclusão inconclusiva e divergência negativa sem registrar perda automaticamente. Preservar exames antigos, busca por sexagem, resultados contextuais e vínculos de conclusão por finalidade. |
| D3 | Conduta, agenda e retorno | Exibir tipo de exame, responsável, anotação original, observações, restrição, condutas e retorno. Conferir calendário, filtros, pendências, registro de atendimento, reprogramação disponível, resolução e novo retorno. Comparar ficha, agenda e Visão geral após recarregar. |
| A1 | Aptidão, restrição e situação inicial | Consultar aptidão por data, critérios, PEV, avisos e histórico. Registrar exame com os resultados do catálogo, abertura e encerramento de restrição com motivo, prazo e responsável. Preservar situação inicial, classe, evidência e origem. Distinguir aptidão da situação reprodutiva. |
| G1 | Gestação e perdas | Acompanhar gestação, consultar e editar previsão, corrigir vínculo da tentativa e registrar perda com as validações atuais. Testar retorno pendente, gestação sem vínculo, histórico de perdas e reabertura quando permitida. Diferenciar perda gestacional de aborto lançado no parto. |
| B1 | Parto, cuidados e revisão | Preservar a conferência de matriz, data e tentativa, inclusive parto avulso e sem vínculo. Usar seletor suspenso sem deslocar a data. Cobrir horário exato ou estimado, tipo, indução, assistência, dificuldade, nascimento, natimorto e aborto. Reconfirmar após mudança de data ou invalidação da tentativa sem perder dados. |
| B2 | Crias e pós-parto | Uma faixa reúne nascimento e crias. Exercitar uma e várias crias, desfechos mistos, sexo, peso, identificação provisória ou definitiva, completar identificação, lote, sem lote e Bezerreiro. Cobrir pesagem nova ou vinculada, ECC opcional e escala, retenção de placenta, grau, ocorrência sanitária nova ou vinculada, colostro, volume, Brix e lactação conforme regras e acessos. |
| B3 | Consulta do parto | Autoria e origem no topo. Agrupar tipo e assistência, depois matriz e cria com métricas alinhadas, cuidados, produto genético, lote e filiação. Abrir ficha de cada cria, pós-parto, complementos, colostro e vínculos de tentativa, diagnóstico e protocolo do ciclo correto. Conferir múltiplas retiradas sem duplicar volume. |
| B4 | Parto anterior e histórico declarado | Preservar declaração, consulta, edição permitida, limites de data, proveniência, saldo histórico e intervalos. Conferir que a declaração não gera nova cria, movimentação ou lactação operacional indevida. |
| C1 | Corrigir e complementar | Mostrar original, alteração, motivo e impacto. Preservar campos intactos, sítio do fato, concorrência, vínculos e confirmações. Cobrir troca de data, alteração clínica, ocorrência, escore, peso, reabertura e efeitos no histórico. |
| C2 | Anular | Exibir dependências e impedimentos. Exigir motivo e decisão explícita entre manter consumo ou devolver ao estoque quando aplicável. Conferir auditoria, saldos, custos, etapa, situação da matriz e próximo manejo após a operação. |

## Decisões que precisam de verificação funcional

1. **Data do protocolo.** Usar a tarefa e a participação da versão vinculada. Exibir previsto e realizado. A justificativa obrigatória para divergência foi simulada no desenho. Validar a política vigente e acordar qualquer nova exigência antes de bloquear o salvamento. Não concluir uma etapa pelo simples fato de existir um protocolo ativo.
2. **Sexagem.** A interface unificada deve respeitar o [vínculo de conclusões](../../../server/src/services/pecuaria/reproducao/acompanhamento.ts) e as garantias do banco para conclusão gestacional e sexo fetal. Testar apenas reconfirmação pendente, apenas sexagem, ambas e nenhuma. Conferir resultado elegível, data e vínculo antes de resolver cada demanda. Se o catálogo não permitir concluir ambas, mostrar o que permanece pendente. Não criar gestação, exame ou tentativa em duplicidade.
3. **Retorno.** O [planejamento](../../../server/src/services/pecuaria/reproducao/planner.ts) combina retornos e demandas compatíveis. A [ficha](../../../client/src/pecuaria/rebanho/reproducao/ReproducaoIndividual.tsx) prioriza a reconfirmação pendente da gestação. Testar com e sem demanda, data operacional já definida, retorno de hoje, futuro e vencido. Mostrar o efeito confirmado após salvar. Tratar eventual divergência entre a agenda e o destaque da ficha como decisão de produto antes de alterar a prioridade ou criar tarefas.
4. **Dados ausentes.** Usar vínculos persistidos e datas do sítio. Preservar informações de registros importados e tipos de exames específicos. As datas, saldos, preços, opções e cálculos da demonstração são exemplos.

## Critérios para liberar a revisão

- [ ] Cada ação de entrada, campo condicional, permissão, erro, confirmação e efeito encontrado no inventário da etapa 0 tem responsável, cenário, teste ou evidência manual. Registrar pendências e justificar qualquer diferença.
- [ ] Comparar chamadas de leitura, prévia e gravação antes e depois. Exercitar voltar, cancelar, trocar escolhas, resposta perdida, reenvio e dado desatualizado. Uma confirmação deve produzir um único efeito operacional.
- [x] Rodar testes direcionados da ficha, formulários, demandas, vínculos, parto e correções. Rodar testes dos consumidores compartilhados, contratos e serviços afetados. Conferir compilação dos pacotes alterados. Revisar busca global, rotas e permissões quando o acesso mudar.
- [ ] Percorrer os fluxos com leitura, lançamento e valores restritos, sítio divergente e histórico incompleto. Conferir em 1252 × 960, 390 × 844 e 320 × 844, com teclado, toque e rolagem. Menu aberto preserva a posição dos campos e o fechamento devolve foco.
- [ ] Reabrir cada registro salvo e verificar vínculos, agenda, custos, estoque, sanidade, lactação, genética e ciclo conforme o caso. Seguir o [guia de desenvolvimento](../../desenvolvimento.md) para dados de teste.
- [x] Anexar resultados por ID ao PR, distinguindo testes automatizados, revisão manual, itens bloqueados e homologação. Atualizar o manual apenas para alterações de operação confirmadas.

## Evidências da implementação no PR #504

As tabelas abaixo se referem à ficha individual. O histórico, os atalhos e as permissões continuam sendo os pontos de entrada. Os modelos de protocolo, as visitas, o cadastro e o manejo coletivo conservam suas próprias apresentações.

| Percurso | Conferência automatizada | Conferência que exige dados persistidos de teste |
|---|---|---|
| H1 | `ReproducaoIndividual`, `ciclo-reprodutivo` e `vinculos-historia` cobrem URL, foco, filtros, paginação, histórico parcial e relações entre ciclos. | Reabrir uma matriz transferida em cada sítio com perfis diferentes. |
| T1, T2 e P1 | `FormReproducao`, `DetalheFato` e `FormParticipacaoIndividual` cobrem material, visibilidade de custos, alertas sanitários, versão, prévia e reenvio. | Conferir movimentação, atribuição de custo e tarefa do protocolo após a gravação. |
| D1, D2 e D3 | `CamposAvaliacao`, `AvaliacaoContextualCampos`, `DemandasAcompanhamento` e `ReproducaoIndividual` cobrem tentativa sugerida, desvinculação, sexagem, resultados por finalidade, reagendamento e leitura do retorno. | Conferir em conjunto o exame, a agenda, a fila da Visão geral e o próximo manejo. O aviso confirma a data lida no exame, sem prometer outra tarefa. |
| A1 e G1 | `AcoesReprodutivas` e `FormReproducao` cobrem aptidão, restrições, situação inicial, previsão, vínculo e perda. | Reabrir uma gestação com previsão alterada e conferir o histórico de perdas. |
| B1 a B4 | `RegistrarPartoConferido`, `PartoCampos`, `DetalheParto`, `ColostroCria` e `PartosDeclarados` cobrem reconferência, crias múltiplas, ocorrência, escore, colostro e conciliação. | Conferir filiação, lactação, pesagens, sanidade e saldo histórico. O tipo segue a dificuldade registrada. A retirada de colostro é registrada no Bezerreiro. |
| C1 e C2 | `CorrigirFato` e `AnularFato` cobrem conferência das mudanças, preservação de campos, impedimentos e decisão explícita sobre estoque. | Conferir auditoria, saldo, custos, vínculos e reabertura após correção ou anulação. |

Na revisão visual foram usados componentes reais em navegador com respostas de demonstração, em 1252 × 960, 390 × 844 e 320 × 844. Foram exercitados o acesso ao diagnóstico pela tentativa, a sexagem opcional, o descarte por Escape, os campos de aptidão, o seletor de tentativa no parto e as etapas de nascimento, cuidados e revisão. A abertura do seletor preservou a posição dos campos. O detalhe do parto e a prévia da anulação também foram inspecionados. O teste em tela estreita não substitui a conferência em aparelho físico.

### Reteste local de 15/12/2026

A rodada seguinte usou a aplicação, a API e o PostgreSQL locais com três matrizes de teste. O PR ajusta as respostas de serviços existentes e as regras de acompanhamento, aptidão, restrições e categoria, sem mudança no esquema do banco.

- **T1, P1 e C2** — A aptidão pendente impediu a revisão. Com a matriz apta, a ficha exibiu lote e validade separadamente. A anulação devolveu uma dose ao estoque. A data individual de diagnóstico ficou visível na prévia e na participação antes da tentativa.
- **D1 a D3** — Um exame avulso inconclusivo e um diagnóstico vinculado geraram dois retornos. A reconfirmação com sexagem preservou o retorno vinculado. Um diagnóstico negativo compatível encerrou o avulso. Depois da perda, o retorno da gestação saiu da ficha, da Agenda e da Visão geral. O exame aberto pela Agenda mostrou o responsável e os vínculos.
- **A1, G1 e C1** — Foram exercitados o exame de aptidão, o encerramento antecipado da restrição, a edição da previsão, a abertura da correção do vínculo e a gravação da perda. O menu de gestação aceitou clique e toque simulado. Escape devolveu o foco nos menus de gestação e lactação.
- **B1 a B4** — Um parto com uma cria viva e outra natimorta preservou o escore decimal, a ocorrência de retenção de placenta e os dados genéticos. A produção exibiu a lactação. Em outra matriz, a declaração adicional atualizou a categoria automática após recarregar. O perfil de consulta abriu os detalhes sem valores nem comandos de lançamento.

A rodada local usou 132 casos com PostgreSQL, incluindo sete com transação externa revertida para isolar os dados de IATF e visitas. Os 21 casos condicionados ao GitHub Actions ficaram fora dessa execução. Pesagens e colostro foram verificados por integração. Os testes não abrangem todas as combinações de permissões nem aparelhos físicos. A conferência das 228 tabelas após a limpeza encontrou as mesmas quantidades e conteúdo de linhas de antes dos testes.

O [PR #363](https://github.com/somosvira/fazendinha/pull/363) tem alterações em arquivos comuns. Rever as diferenças se ele avançar.
