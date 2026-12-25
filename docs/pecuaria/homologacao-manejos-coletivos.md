# Homologação dos manejos coletivos

Em 23/12/2026, as seis planilhas foram confirmadas pelo navegador com duas matrizes fictícias na Fazenda Teste local. As consultas ao PostgreSQL conferiram os vínculos por animal, os recibos e o estoque após a gravação e os reenvios. Os testes com cenários sintéticos de falha são descritos separadamente.

## Repetir o percurso

| Tela | Ação | Resultado a conferir |
|---|---|---|
| Reprodução → Animais e acompanhamentos | Marcar duas matrizes leiteiras e escolher Parto. Informar crias e pesos diferentes. Revisar e confirmar. | Um parto válido por matriz, uma cria e sua pesagem por parto. As duas lactações começaram no dia do parto. |
| Leite → Ordenhas → Controle individual | Selecionar as duas matrizes e registrar 13,2 L e 0 L no mesmo turno. | Duas medições vinculadas às respectivas lactações. O total foi 13,2 L. As demais células ficaram pendentes e sem volume. |
| Leite → Ordenhas → Controle individual | Secar as duas matrizes em horários distintos e preencher o peso de uma delas. | As duas lactações foram encerradas, com uma única pesagem de secagem vinculada. |
| Sanidade → Animais | Marcar as duas matrizes e escolher **Aplicação**. Usar um insumo simulado de 3 mL. Informar 1 mL e 2 mL. | Duas aplicações, duas saídas confirmadas e saldo zero. Os dois animais aparecem nas carências configuradas. |
| Sanidade → Animais | Marcar as duas matrizes e escolher **Coleta**. Registrar uma coleta com 7,1254 pontos e outra sem resultado. | Dois exames avulsos. A coleta sem resultado permaneceu em aberto. |
| Sanidade → Animais | Marcar as duas matrizes e escolher **Iniciar protocolo**. Usar um ciclo com exames no D0 e D7. Deslocar em um dia o início de uma participante e justificar. | Uma programação, duas participações e quatro tarefas. O D7 respeitou a data de cada participante. |

Na agenda sanitária, atender as duas tarefas do D0. Voltar da conferência para justificar a antecipação de uma delas e confirmar. O teste preservou os dois resultados, a justificativa e as datas originais. Cada exame ficou vinculado à tarefa correta. Os dois D7 permaneceram abertos.

Em Reprodução, **Começar protocolo** levou as duas matrizes à etapa Animais. Depois da ciência do aviso de aptidão, a programação gerou um exame futuro por participante.

## Falhas e recuperação

- O reenvio pela API dos oito pedidos das seis planilhas retornou os mesmos IDs, inclusive após o esgotamento do insumo. Partos e secagens têm um pedido por matriz.
- O servidor rejeitou o uso de uma chave com um parto diferente, folha desatualizada e formato de exame divergente. Rejeitou também saldo insuficiente, precisão excessiva do exame e participante repetido. A recusa de um item de exame preservou a atomicidade do grupo.
- Na interface, o teste de regressão de parto combina sucesso, recusa, perda de resposta e uma linha vazia. A recuperação deve repetir somente o pedido sem confirmação, com a chave original. A correção da recusa exige outra revisão. A linha vazia permanece selecionada.
- Duas instâncias da folha com serviço simulado disputam a mesma versão. A segunda deve recarregar a folha atual e preservar os valores confirmados pela primeira, inclusive ao registrar zero em outro animal. Durante a recarga a grade antiga fica oculta.
- A criação de um ciclo agora grava o autor também na programação. O ensaio com banco e reversão confirmou a mesma autoria na auditoria e na nova programação. O código não altera programações anteriores.

### Ensaio com a versão integrada

Depois da integração com a busca de animais, os cenários abaixo foram exercitados com o navegador, a API e o PostgreSQL local, dentro de uma transação temporária. A consulta posterior confirmou a reversão das matrizes, do usuário temporário e da folha de teste.

1. O servidor interrompeu a conexão depois de processar o segundo de três partos. A repetição automática enviou o mesmo pedido, inclusive a chave. A terceira linha foi recusada por brinco em uso. Só ela voltou à revisão depois da correção. O recibo final mostrou três partos.
2. Com a folha aberta no navegador, um segundo operador de teste registrou 11 L pelo serviço. A versão anterior recebeu HTTP 409. Ao voltar à lista, a interface exibiu 11 L e a outra célula vazia. Depois de lançar zero para a segunda matriz, a consulta exibiu duas medições e 11 L no total.
3. Em largura de celular simulada, oito das dez matrizes receberam valores de teste. A revisão mostrou oito resumos e duas linhas sem alteração. O rascunho foi descartado.

## Limites

Os registros do cenário local são fictícios. O aceite em aparelho físico, com a planilha de campo e um operador da fazenda, é uma validação operacional distinta. A integração de acompanhamento e transferência de reprodutor depende do PostgreSQL descartável do GitHub Actions.
