# Financeiro · Estoque

## Escolher como a fazenda controla o estoque

Em **Financeiro → Configurações financeiras → Modo de operação**, abra **Estoque da fazenda**. A configuração administrativa vale para todos os sítios e é independente da escolha de **Gastos** ou **Contas e extratos** de cada sítio.

- **Por sítio** é o padrão. Cada sítio tem seu saldo e transfere produtos para abastecer outro sítio.
- **Estoque único** mantém um saldo por produto para toda a fazenda. Se São Francisco compra 100 kg de ração e Carlos Alves consome 20 kg, restam 80 kg nos dois sítios e no Consolidado. O movimento de compra pertence a São Francisco e o consumo a Carlos Alves. A compra conserva o valor total e suas parcelas quando o outro sítio consome a ração.

Escolha o modelo antes de registrar a primeira entrada. O cadastro de produtos pode ser feito antes ou depois. O painel informa quando movimentos anteriores, bases de custo, partidas ou pendências de lançamento impedem a troca. Um saldo que voltou a zero conserva o histórico. Confira a escolha, salve e confirme na janela de revisão.

Ao corrigir a contagem no modo único, selecione o sítio responsável e informe a quantidade referente ao **estoque total da fazenda**. Para uma baixa manual, o próprio modo define a origem. No estoque único, a origem é a fazenda. No estoque por sítio, selecione o sítio de origem. O filtro de movimentações continua indicando onde cada fato ocorreu. O alerta de mínimo acompanha o saldo físico do produto no modelo escolhido.

## Produtos e usos

Estoque acompanha quantidades com origem e destino justificáveis. O mesmo Produto pode ter uso sanitário, nutricional e genético; esses usos não criam estoques paralelos. Lote de animais agrupa o rebanho; partida/lote de produto identifica material e validade.

Saldo físico responde “quanto existe”; valor do saldo responde “qual valor está comprovado no remanescente”. Preço de venda, valor da compra, custo do consumo e referência comercial têm propósitos diferentes.

Na ficha de um produto vinculado a material genético, quem tem acesso à Pecuária pode consultar **Genética**. Para sêmen, a ficha mostra somente o touro. Para embriões, mostra a doadora, o touro e a composição racial prevista a partir dos dados disponíveis. Selecione um animal do rebanho para abrir a ficha dele. Genitores externos aparecem como texto.

Em **Movimentações**, a seta para baixo indica entrada, a seta para cima indica saída e as setas horizontais indicam ajuste. Para consultar o tipo ou o nome completo do fornecedor, passe o mouse, use o foco do teclado ou toque no campo.

## Rotina de entrada e saída

1. Cadastre o produto, unidade, usos e rastreio aplicável.
2. Registre a origem física: recebimento de compra, inventário documentado ou produção confirmada.
3. Se rastreado, identifique partidas e validade conforme a evidência disponível.
4. Consulte o saldo do estoque e a data relevantes.
5. Consuma pelo fluxo que originou o uso: aplicação, reprodução, fechamento de dieta ou destino leiteiro.
6. Para diferença de contagem, perda ou transferência, use o comando específico com motivo.

Ao cadastrar um produto de uso genético, escolha o material do catálogo. A última opção do seletor permite cadastrar um material durante o preenchimento. Cada produto mantém seus próprios lotes e saldo. Para um produto genético já incorporado do catálogo comercial e ainda sem identidade, abra a edição do produto e vincule o material antes de usá-lo na reprodução.

Uma aplicação não deve ser acompanhada de uma saída manual extra. Sua confirmação já produz o movimento vinculado quando a origem é estoque. Quando o material já veio de compra direta, identifique essa origem no lançamento.

### Conferir o estoque

Em **Movimentar → Conferir estoque**, informe a diferença ou a quantidade contada. Se uma retirada exceder o saldo, corrija a linha ou prossiga apenas com os produtos válidos. Para produtos rastreados, confira o lote. Uma entrada em lote sem saldo valorizado pede o custo e sua origem, mesmo que outro lote do mesmo produto já tenha valor.

Cada linha é confirmada separadamente. Se a conexão cair, mantenha a tela aberta e reenvie as linhas pendentes sem editar a quantidade. O sistema confere o resultado do pedido original e mantém os ajustes já registrados. Editar a quantidade inicia outro ajuste. Se já fechou a tela, consulte as movimentações antes de lançar de novo.

Em **Ajustar quantidade** na ficha, a contagem e a justificativa ficam disponíveis enquanto o formulário estiver aberto. Ao tentar sair com alterações, escolha **Continuar preenchendo** para manter os dados ou **Sair sem registrar** para descartá-los.

### Dar baixa em um produto

Para produtos sem retirada por embalagem, na lista de estoque, abra as ações do produto e escolha **Dar baixa**. A ficha do produto oferece a mesma ação.

1. Escolha **Consumo interno** para material utilizado pela fazenda ou **Perda** para material vencido, avariado ou extraviado. No consumo, confira o centro de custo. Na perda, indique o motivo.
2. Informe a data e a quantidade. Para um produto com embalagem cadastrada, escolha entre embalagens inteiras e a unidade do estoque. Por exemplo, um frasco de 1 L retira 1.000 mL.
3. Para um produto rastreado, confira o lote e a validade. Quando houver vários lotes, distribua a quantidade conforme os lotes efetivamente utilizados ou descartados.
4. Escreva a justificativa. Use **Vincular pessoa** se precisar identificar outra pessoa envolvida. A autoria do lançamento vem da sessão.
5. Confira o saldo previsto no rodapé e confirme a baixa. O histórico do produto permite consultar os dados da retirada e registrar um estorno justificado em caso de erro.

A baixa valoriza o material que saiu de estoque. O pagamento continua vinculado à compra original. Se a saída já foi registrada por um manejo, consulte o movimento desse manejo. Para retirar ou descartar leite com origem na produção, use o fluxo de leite do sítio da origem.

### Comprar ou contar por embalagem

Depois de cadastrar um produto em **Estoque**, escolha **Registrar compra** ou **Registrar inventário inicial**. A operação já abre com o produto selecionado. Até o primeiro lançamento, a lista indica **Sem entrada**. Registre a entrada física no dia em que aconteceu, até hoje no horário de São Paulo. As parcelas podem vencer depois.

A quantidade na unidade de estoque admite até três casas decimais. Para contar frascos ou caixas sem informar o conteúdo, use quantidades inteiras. A apresentação comercial pode sugerir uma conversão na compra. Para retirar pela ficha, configure a embalagem no produto.

Em **Compra para estoque** ou **Inventário inicial**, escolha o produto e a apresentação da embalagem. Informe quantas embalagens inteiras entraram e o valor de cada uma. Confira a quantidade convertida antes de salvar. Se a contagem já estiver em mL ou g, escolha essa unidade e digite a quantidade medida.

| O que foi contado | Entrada no estoque | Valor da entrada |
|---|---|---|
| 5 frascos de 500 mL a R$ 40 por frasco | 2.500 mL | R$ 200 |
| 5 pacotes de 500 g a R$ 30 por pacote | 2.500 g | R$ 150 |

A compra conserva o preço por embalagem. O inventário registra o valor da abertura. Depois, uma saída de 25 mL do primeiro produto deixa 2.475 mL em estoque. Para um material vendido por peça, como uma seringa vazia de 60 mL, registre as peças. Os 60 mL descrevem a capacidade da seringa.

### Registrar retirada por embalagem ou pela unidade de estoque

Em **Editar produto**, ative **Possui embalagem**. Se a equipe apenas conta embalagens, escolha a denominação e deixe o conteúdo em branco. Para usar uma equivalência, informe a unidade de estoque e o conteúdo de cada embalagem. Escolha a unidade principal para o saldo, o consumo e os limites de reposição.

- **Luvas**. Cadastre 100 unidades por caixa e escolha a caixa como principal. Deixe a retirada fracionada desligada. Ao pegar duas das oito caixas, registre 2 em **Registrar retirada**. O saldo passa a seis caixas. A equipe não precisa lançar cada luva utilizada.
- **Frasco de 100 mL**. Escolha mL como principal e ative **Permitir retirada fracionada**. Ao retirar 20 mL de 500 mL, sobram 480 mL, equivalentes a 4 frascos e 80 mL. A equivalência é matemática e não indica quantos frascos estão lacrados.

Na ficha, abra **Registrar retirada**. Se estiver em **Todos os sítios** e os estoques forem separados, selecione o sítio de origem. Informe a quantidade e confira o saldo previsto. Para produtos rastreados, confira a distribuição sugerida entre os lotes com vencimento mais próximo e ajuste conforme o material retirado. Se o lote não tiver validade informada, selecione-o e confirme a ciência. Consulte a movimentação para conferir quanto saiu de cada lote ou estornar uma retirada incorreta com justificativa.

Para registrar avaria ou outra perda da reserva, use **Estoque → Movimentar estoque → Registrar perda**. Se um manejo já registrou o consumo, não lance outra retirada.

O primeiro abastecimento vem de uma entrada ou do inventário inicial. Se o produto tiver controle de partidas, confira os lotes usados na retirada. No estoque único, o sítio responsável identifica onde ocorreu o movimento e o saldo representa a reserva de toda a fazenda.

Na contagem, confira a medida antes de confirmar. Se o tamanho da embalagem mudar durante o preenchimento, confira a nova conversão. Se faltar uma base de custo para aumentar o saldo ou incluir um lote, registre a entrada documentada ou regularize o custo. Uma transferência comum exige lotes dentro da validade ou ciência explícita se a validade for desconhecida.

Na ficha, o consumo considera o dia de hoje e os 29 anteriores. A duração estimada divide o saldo disponível pelo consumo médio diário desses 30 dias. Transferências, perdas, vendas, ajustes e movimentos estornados ficam fora da média. No histórico, confira a medida indicada junto ao custo. Um lançamento de cinco frascos por R$ 200 tem custo de R$ 40 por frasco.

### Consultar o que precisa de reposição

O **estoque mínimo** é a reserva que dispara a necessidade de repor. O **aviso de reposição** antecipa o alerta. Com mínimo de 3 caixas e aviso de 6, de 4 a 6 caixas o produto aparece em **Próximos do mínimo**. Com 3 ou menos, aparece em **Repor agora**. Os limites aceitam até duas casas decimais na unidade de estoque. Se a conversão para embalagens gerar uma dízima, edite o valor na unidade de estoque.

A lista, a ficha e o PDF usam a quantidade disponível para consumo. Material vencido ou com validade desconhecida permanece no saldo físico. Para uma retirada inteira, cada lote precisa completar a embalagem por conta própria. Dois lotes de 60 e 40 unidades não formam uma caixa disponível de 100. Antes de desativar um produto, regularize o saldo de cada sítio ou o saldo comum no modo único.

Abra **Estoque → Reposição**. A lista reúne materiais com retirada por embalagem e os demais produtos do estoque. **Repor agora** reúne saldos negativos, zerados após movimentação, abaixo do mínimo e no mínimo. Se a retirada exige uma embalagem inteira e o saldo positivo é menor que uma embalagem, o produto também entra em **Repor agora**. Para produtos fracionáveis, valem os limites configurados. **Próximos do mínimo** reúne os saldos positivos que chegaram à faixa de aviso configurada. Um produto ainda sem entrada ou movimentação não aparece como esgotado.

O motivo em cada linha explica por que o material entrou na lista. Abra o produto para conferir o saldo e os movimentos. No modo por sítio, confira o sítio da necessidade para planejar o abastecimento. Com permissão de exportação, **Baixar PDF** gera o relatório com o filtro da tela, as quantidades e o motivo de cada produto.

## Movimentos e rastreabilidade

| Fato | Quantidade | Dinheiro e história |
|---|---|---|
| Recebimento | Entrada no estoque definido pela fazenda | Valor e vínculo à compra; pagamento pode ocorrer depois |
| Consumo operacional | Saída vinculada ao fato | Atribui custo; não cria outra despesa |
| Transferência | Saída na origem e entrada no destino | Conserva quantidade, unidade, parcelas e valor; anula-se no consolidado |
| Perda | Saída justificada | Distingue material perdido de material administrado |
| Ajuste de contagem | Diferença documentada | Não substitui comprovação de preço nem corrige todos os fatos passados |
| Estorno | Movimento inverso | Mantém original e vínculos; depende da disponibilidade e dos consumidores |

Ao investigar uma diferença de saldo, consulte o movimento original e o eventual estorno.

## Partidas e validade

Produto rastreado exige alocação das saídas por partida, unidade compatível e tratamento explícito da validade na data. Vencida, desconhecida e conhecida são condições distintas. Um alias de partida resolve para o grupo canônico; não pode ser contado como outro estoque.

A ficha só mostra **Validades** quando o controle de lotes está ativo, mesmo que ainda não haja lotes no sítio selecionado. Para ativar o controle em um produto já cadastrado, abra **Editar produto → Lotes e validade → Controlar lotes por validade**. Confira a prévia antes de confirmar. A ativação é permanente e preserva a quantidade e o valor do saldo existente.

## Valor do saldo e custo utilizado

Produto rastreado usa média do saldo remanescente do grupo de produto/validade no estoque físico selecionado pelo modelo da fazenda. Produto sem rastreio usa bases econômicas disponíveis em FIFO. Transferência conserva uma base de destino por parcela de origem; preços diferentes não são achatados numa média arbitrária.

Exemplo: dez unidades a R$ 40 e dez a R$ 65 no mesmo grupo formam 20 unidades e R$ 1.050. Consumir duas atribui R$ 105, deixando 18 unidades e R$ 945. Uma compra posterior não altera os R$ 105 daquele uso.

O total monetário é autoritativo; o custo unitário arredondado é apresentação. A última saída absorve o resíduo de centavos. A conservação precisa fechar: abertura + entradas + ajustes líquidos = saídas líquidas + saldo final, em quantidade e valor.

Saldo histórico sem preço não recebe custo inventado. A abertura documentada exige quantidade correspondente, valor, referência, evidência, motivo e conferência de versão. Não cria compra, pagamento ou custo histórico novo. Quantidade zero, custo zero comprovado e custo desconhecido são diferentes.

## Como conferir o estoque de leite

Leite pode entrar fisicamente com custo produtivo ainda pendente, quando há uma origem leiteira comprovada. Essa exceção exige origem leiteira e alocações comprovadas; não relaxa a regra para os demais produtos.

Produzir 1.000 L, vender 600 L, fornecer 100 L e guardar 300 L conserva a quantidade. Uma apuração documentada posterior de R$ 1.500 atribui R$ 900 à venda, R$ 150 ao fornecimento e R$ 450 ao saldo. Não lança outra despesa ou recebimento. Histórico e versões da apuração permanecem consultáveis.

No leite, o saldo comercial é uma parte do físico: 50 L comerciais + 10 L de colostro = 60 L físicos, mas apenas 50 L candidatos à venda. Encerrar a carência do animal hoje não torna comercial o leite produzido durante a restrição.

## Interface e interpretação

Produtos e Movimentações têm consultas próprias. Produtos oferece cartões/tabela, saldo, mínimo e valor conhecido; não soma kg, litros e unidades como uma única quantidade. Reposição compara saldo com mínimo cadastrado e não prevê dias até faltar sem uma base de consumo.

Validades consideram grupos com saldo positivo. Ausência de grupos não prova validade conhecida. O detalhe abre as origens, movimentos e valorização; links para fatos de Pecuária conservam o contexto. Transferir, ajustar e perder são comandos distintos.

Estoque Leite é um recorte da mesma base. Mesmo com estoque único, a retirada operacional do leite e do colostro considera as origens elegíveis do sítio e a finalidade registrada. Ordenhas ainda sem confirmação aparecem na produção, mas não no saldo disponível. O tanque registrado na ordenha identifica o recipiente de origem; o sistema não promete saber em qual tanque está cada sobra hoje.

## Limites e correções

Não existe motor geral de recálculo retroativo do estoque. Entrada com consumidores, período fechado e classificação restritiva exigem regularização explícita. Corrigir um lançamento não pode devolver material que foi realmente utilizado ou descartado.

O produto leiteiro atual deve ser ativo, em litros, sem rastreio por partida e dedicado ao percurso leiteiro. Misturar métodos/históricos ou usar transferência/ajuste genérico para resolver um saldo leiteiro não reconciliado não é um percurso suportado automaticamente.
