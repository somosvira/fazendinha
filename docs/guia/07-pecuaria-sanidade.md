# Pecuária · Sanidade

## Conceito: ocorrência, tratamento e evidência

Ocorrência registra um problema acompanhado. Aplicação registra produto administrado. Exame registra coleta e resultados. Protocolo planeja ações; tarefa agenda uma realização. Carência representa uma restrição temporal associada à evidência de aplicação. Esses fatos podem se relacionar, mas um não prova automaticamente o outro.

Não existe um diagnóstico global de “saudável” por ausência de ocorrências. Encerrar um caso não comprova cura de todas as condições do animal. Uma aplicação pode ocorrer preventivamente; um exame pode ser inconclusivo.

## Rotina operacional

1. Selecione animal e data no sítio do fato.
2. Registre ocorrência com doença/classificação e observação disponíveis, quando houver um caso a acompanhar.
3. Registre a aplicação real: produto, origem, quantidade/unidade, precisão da data/hora, responsável e carências informadas.
4. Se houver exame, registre a coleta; informe resultados quando conhecidos, no formato original.
5. Acompanhe retorno, tarefas e restrições. Não concluir pelo silêncio do histórico.
6. Encerre/corrija/anule com motivo, preservando fatos e dependências.

Datas de aplicação são diferentes da data do lançamento. Perfil atual de um produto não substitui o registro usado numa aplicação passada. Alteração retroativa precisa considerar leite produzido/vendido e demais fatos afetados.

## Lançamentos coletivos por animal

Em **Sanidade**, abra a aba **Animais**, ao lado de **Agenda**. A aba está disponível para quem tem permissão de lançamento. Marque até 100 animais ativos do mesmo sítio e escolha **Aplicação**, **Coleta** ou **Iniciar protocolo**. A seleção permanece ao buscar outro animal ou mudar de página. Para um registro individual, você também pode abrir a ficha do animal.

A ação escolhida abre uma planilha na própria página. Confira o brinco de cada linha. Copie e cole células ou arraste o quadrado da célula para repetir o valor na coluna. **Desfazer** reverte o último preenchimento em bloco. Use **Tab** para avançar de coluna. **Enter** abre as opções de uma lista ou desce uma linha em campos de texto.

Para delimitar uma colagem, clique na primeira célula e, com **Shift**, na última. Se o bloco for maior que a seleção, a planilha preserva os dados anteriores. Em campos de horário, ajuste hora e minuto com as setas.

Em **Aplicação**, preencha no topo os dados que se repetem. A quantidade comum é a de cada animal. Ao selecionar um medicamento, a planilha usa a unidade, a via e os prazos de carência cadastrados e sugere o tipo de aplicação. Informe a quantidade aplicada. Um prazo de zero horas indica ausência de carência. Deixe como **Não informada** uma carência desconhecida.

Na planilha, ajuste as exceções por animal. Use os atalhos **Aplicação**, **Origem** e **Carências** para chegar às colunas desejadas. Se um animal recebeu outro medicamento, escolha-o na própria linha e informe a quantidade desse produto. Confira a unidade, a via e os prazos do novo medicamento. Se ele tiver rastreio, selecione o lote. As outras linhas mantêm seus dados.

Na linha de um animal, a quantidade e a unidade permanecem juntas quando você altera o cabeçalho. Se devolver as duas ao padrão do grupo, a linha volta a acompanhar o cabeçalho. O mesmo vale para a situação e o prazo de cada carência.

Clique em **Revisar aplicações** e abra cada animal para conferir os dados que serão gravados. Confira também os impactos que o sistema apresentar antes de confirmar.

Em **Coleta**, escolha o tipo de exame do grupo. Ajuste a data e os resultados em cada linha. Uma linha sem resultado registra somente a coleta. Ao preencher parte de um resultado composto, complete os campos obrigatórios daquele exame. Em **Revisar coletas**, confira quem já tem resultado e quem ainda aguarda.

Um resultado numérico simples aceita até 10 dígitos inteiros e 4 casas decimais. Se o formato ou a unidade mudar durante a revisão, confira os dados com o novo cadastro antes de confirmar.

Em **Iniciar protocolo**, escolha uma versão publicada para o grupo selecionado. Justifique as datas diferentes e confirme eventuais sobreposições por animal. Clique em **Revisar ciclo** para conferir datas, etapas e avisos por animal.

Para definir o ciclo primeiro, use **Agenda → Iniciar protocolo**. Em **Selecionar animais**, escolha o **Lote** ou abra **Filtros avançados → Brinco**. Na condição **Lista de identificações**, cole os brincos separados por vírgula, espaço ou quebra de linha. As datas de cada participante aparecem na mesma planilha. Se a agenda estiver filtrada por um animal, **Iniciar protocolo** atende esse animal e **Novo ciclo** abre o lançamento coletivo.

Confira as pendências em **Status**. A seta circular desfaz os ajustes da linha e o **×** retira o animal do grupo. Em grupos com mais de 12 animais, a busca por nome ou brinco filtra apenas a visualização. A revisão inclui todos os animais mantidos no grupo.

Na revisão, abra o resumo de cada animal para conferir os dados. Com um único animal, o resumo já vem aberto. Use **Voltar à planilha** para editar sem perder os dados. A seta da planilha retorna aos animais ou à agenda. Descartar as alterações elimina os dados digitados. Ao confirmar o lançamento, o conjunto é salvo de uma vez e a seleção é limpa. Confira os registros nas abas **Aplicações**, **Exames** ou **Agenda → Ciclos**.

Se o sistema não confirmar o recebimento, mantenha a revisão aberta e use **Tentar novamente**. Se necessário, restabeleça o acesso antes de repetir. Se já fechou a tela, confira os registros na aba correspondente antes de iniciar outro lançamento.

## Origens e custos

Estoque exige saldo/partida e gera saída vinculada. Compra direta destina material comprovado sem criar outro estoque nem despesa. Origem documentada e reconciliação preservam evidência e compatibilidade de unidade/produto. Equivalência de produto exige a confirmação prevista no fluxo, sem troca silenciosa.

Serviço financeiro pode reunir procedimentos realizados. Parcela monetária é opcional e zero difere de não informado. Material incluído em pacote não é somado de novo. O custo direto do animal reúne fontes identificadas, não soma repetidamente os resumos da aplicação, protocolo e visita.

## Carência de leite e carne

Carências de leite e carne são calculadas separadamente. O prazo vem da aplicação histórica e da precisão disponível. Com apenas data, o cálculo adota uma referência conservadora no fim do dia local e identifica aproximação; não inventa horário exato.

| Estado/contexto | Significado |
|---|---|
| Prazo conhecido e ativo | Existe restrição até o instante calculado |
| Prazo zero informado | Evidência explícita de zero; diferente de campo vazio |
| Prazo conhecido encerrado | Aquele prazo terminou; outras restrições continuam sendo consideradas |
| Não informado | Falta prazo; não equivale a liberação |
| Não aplicável | A carência não se aplica ao destino conforme o registro |
| Nenhuma | Nenhuma aplicação no conjunto consultado; não é certificado de saúde |
| Em revisão | Administração/dados não confirmados exigem esclarecimento |

Em **Sanidade → Carências**, **Carência vigente** e **Prazo não informado** filtram todos os animais da consulta antes da divisão em páginas. Um prazo informado de zero horas não cria uma restrição no dia da aplicação nem estende uma dose anterior. Confira outras doses e pendências do animal.

Na produção, essa evidência é apresentada como Sem restrição registrada, Em carência ou Não aferível. Comercialização valida o contexto da produção; expiração posterior não torna comercial a origem restrita. Não há escolha de prazo clínico universal pelo software.

## Correção de aplicação com material já usado

Anular o lançamento pode manter o consumo. Nesse caso é preciso distinguir administração confirmada, descarte sem administração e informação não confirmada. Administração confirmada conserva a evidência de carência; informação não confirmada deixa o contexto em revisão. Uma aplicação substituta válida pode assumir o vínculo clínico sem duplicar o consumo.

Para esclarecer uma administração avulsa em revisão, sem tarefa ou visita vinculada, use uma aplicação clínica válida da mesma dose.

1. Confira o animal, o sítio, a data, o medicamento, a quantidade, o horário e os prazos no comprovante. Se ainda faltar o registro clínico, use **Origem não localizada** e justifique com a referência à aplicação anulada. Preserve o nome do medicamento. O consumo já consta na aplicação original. Não registre nova saída, compra ou serviço.
2. Em **Sanidade → Aplicações**, filtre por **Anulada**, abra o detalhe da aplicação original e escolha **Regularizar administração** com permissão de lançamento.
3. Em **Fato substituto comprovado**, selecione a aplicação compatível sem outro consumo, tarefa ou visita. Descreva a evidência conferida e confirme. Sem comprovação, mantenha a revisão aberta.
4. Confira novamente a origem do leite. O sistema considera a administração comprovada no momento da ordenha. A revisão não libera automaticamente uma produção com restrição ou prazo desconhecido.

A auditoria preserva o responsável, o motivo e o vínculo entre os registros. Anular a substituta reabre a revisão da aplicação original e mantém o consumo físico.

O sistema não devolve ao saldo utilizável uma dose realmente usada só porque o registro foi corrigido. Também não conserva um diagnóstico falso por conveniência contábil: fato clínico e efeito físico precisam de regularização coerente.

## Exames e resultados

O tipo define campos, unidade e formato. Depois da primeira coleta, inclusive pendente/anulada, ou do uso em protocolo publicado, esse formato fica protegido; mudanças exigem versão nova. Coleta sem resultado não é negativo, zero ou falso.

Resultados e interpretações reprodutivas podem ficar associados à mesma coleta. Várias observações podem existir no mesmo fato. Consulte a amostra individual no exame correspondente e confira os anexos do laudo.

## Protocolos individuais e coletivos

Versão publicada define ações e momentos. A programação/ciclo reúne participações; cada animal mantém suas tarefas, datas e fatos. Adicionar participante não recalcula os anteriores. Retirar exige motivo e encerra pendências; reentrada cria outra participação.

Prévia de execução mostra planejado, realizado, diferenças, carências e consumo. Data, dose, produto, unidade, via ou tipo divergentes exigem justificativa. Quando o planejamento original é desconhecido, a comparação fica indisponível.

Não atendimento e adiamento são eventos de tarefa. Não administram produto e não geram resultado clínico. Tarefa concluída com exame inconclusivo pode deixar acompanhamento clínico em aberto. Listas paginadas não mudam o conjunto da confirmação.

## Interface e leitura dos estados

Sanidade reúne ciclos, tarefas, ocorrências, aplicações e exames; a ficha oferece o contexto individual. Visões gráficas complementam tabelas e precisam declarar recorte. O progresso de tarefas é operacional, sem afirmar eficácia do tratamento.

Tags anunciam ocorrência vigente e participação comprovada. Programação futura é diferente de protocolo iniciado. Participação sem pendências pode deixar de aparecer como ativa; necessidade de regularização continua visível. Erro de leitura não significa ausência de doença.

Restrições reprodutivas por doença/ação dependem de configuração por sítio, podendo alertar ou bloquear. Não são inferidas de qualquer ocorrência. Encerrar uma ocorrência não remove outras restrições ou carências independentes.

## Acompanhar alertas e cuidados

Abra **Alertas** na ficha para ver o que exige atenção naquele animal. Confira o sítio, a data prevista e a origem do cuidado antes de agir. Reagendar muda a previsão. Dispensar exige um motivo. Registre a aplicação ou o exame somente quando tiver ocorrido. Para um cuidado compartilhado, confira o animal e o registro de atendimento antes de lançar outra aplicação.

## Aplicações no tablet

1. Selecione o sítio e procure as vacas pelo brinco ou nome. Agrupe somente as que receberam os mesmos itens e quantidades.
2. Em **Adicionar medicamentos**, selecione os produtos ou use **Selecionar doença** para consultar um modelo do sítio. Confira cada item, a unidade e a quantidade por vaca. Os detalhes do produto ajudam na conferência. Um dado ainda pendente no catálogo exige verificação.
3. Revise a data e a hora reais da aplicação, no horário de São Paulo. **Agora** preenche o horário atual. Envie para aprovação.
4. Na ordenha, um envio pendente pode deixar a carência sem conclusão. Em **Aprovação**, confira animais, saldo, partidas, validade, quantidades e carências. É a aprovação que registra as aplicações e as saídas de medicamento.
5. Se houver devolução para ajuste, consulte o motivo e faça o reenvio vinculado. O envio original fica no histórico. Quando faltar saldo, regularize a entrada antes de aprovar.

Enviar, revisar e configurar modelos são permissões independentes. Para uma carência desconhecida, deixe o valor sem informar. Digitar zero declara um prazo conhecido de zero.
