# Financeiro · Operações

## Conceito: negócio, obrigação e dinheiro

Uma **operação** registra o negócio. Um **compromisso** registra o restante a pagar ou receber. Uma **transação** registra dinheiro realizado. Um **movimento de conta** registra sua entrada ou saída numa conta. A **liquidação** liga o pagamento ou recebimento posterior à obrigação original.

Essas entidades são separadas porque suas datas e seus efeitos podem ser diferentes. Comprar hoje, receber amanhã e pagar no próximo mês é uma história coerente; o saldo bancário não deve mudar só porque existe uma obrigação.

## Acompanhar gastos por sítio

Em **Financeiro → Configurações → Modo de operação**, selecione o sítio. Quem tem permissão para gerenciar acessos pode escolher **Gastos** e cadastrar os nomes de banco que a equipe usa como referência. Digite um nome por vez. Ele aparece logo abaixo do campo. Use **Adicionar** ou Enter para escrever o próximo e o **×** para remover um nome. Clique em **Salvar configuração** para aplicar a lista ao sítio. O modo **Contas** é o padrão dos sítios existentes. Ao passar um sítio para **Gastos**, os saldos e os vínculos com contas desse sítio deixam de aparecer nas consultas. Os pagamentos, os recebimentos e o banco de referência informado na baixa continuam no histórico. Se uma transação antiga usou uma conta de outro sítio, o vínculo fica visível apenas quando ambos usam **Contas**. O saldo de uma conta autorizada continua considerando todos os seus movimentos.

Se outra pessoa salvar uma alteração enquanto a configuração estiver aberta, use **Comparar com a configuração salva**. A tela conserva a sua edição e mostra o modo e os bancos que estão em vigor. Escolha **Usar configuração salva** para adotar a versão atual ou **Salvar minha edição** depois de conferir as diferenças.

No modo Gastos, abra uma compra ou serviço, informe os itens e valores e anexe a nota fiscal à operação. A condição de pagamento define as parcelas e os vencimentos. Ao confirmar um valor pago, **Banco (opcional)** identifica a origem apenas daquele pagamento. Deixe em branco quando souber que houve pagamento e desconhecer o banco. O registro fica quitado do mesmo modo.

No Consolidado com um único sítio ativo, as operações novas usam esse sítio, inclusive quando a sede está inativa. O modo financeiro, o rascunho e os documentos seguem o mesmo destino. Para escolher o destino entre vários sítios ativos, use o seletor no topo da tela.

Na correção de uma compra, os novos anexos vão para a ficha da operação corrigida. Se um arquivo falhar após a confirmação, use **Reenviar documentos pendentes**. A correção já está registrada. Se você tiver saído da tela, abra a ficha da correção e escolha **Anexar nota fiscal**.

Para uma compra de ração de R$ 3.000, com três parcelas iguais e a primeira paga no ato, informe R$ 1.000 no pagamento parcial e programe duas parcelas de R$ 1.000. A ficha identifica as três parcelas. Em **Compromissos**, abra a segunda para registrar o pagamento quando ele ocorrer.

| Momento | Valor da compra | Pago acumulado | Falta pagar |
|---|---:|---:|---:|
| Confirmação com a primeira parcela paga | R$ 3.000 | R$ 1.000 | R$ 2.000 |
| Pagamento da segunda parcela | R$ 3.000 | R$ 2.000 | R$ 1.000 |
| Pagamento da última parcela | R$ 3.000 | R$ 3.000 | R$ 0 |

O gasto entra na análise de compras pela data do negócio. Cada pagamento entra no realizado na sua própria data. Se a ração entrou em estoque, as baixas das parcelas mantêm a quantidade recebida. O estorno de uma liquidação reabre o valor correspondente no compromisso. Nas vendas, o mesmo percurso acompanha os valores recebidos e a receber.

### Consultar o Balanço

No modo **Gastos**, abra **Financeiro → Balanço**. No app instalado no celular, abra **Mais → Balanço**. Escolha o período e use **Filtros** para selecionar o banco de referência ou o tipo de lançamento. Grafias como **Sicoob** e **SICOOB** entram no mesmo filtro. Cada linha conserva o nome registrado no pagamento ou recebimento. **Sem banco informado** inclui os pagamentos e recebimentos cujo banco de referência ficou em branco. Quando o consolidado reúne modos diferentes, selecione um sítio em Gastos para consultar o Balanço.

O **Resultado de caixa** é o valor recebido menos o valor pago no período. Numa venda de leite de R$ 5.000 com R$ 4.000 recebidos, entram R$ 4.000 no Balanço. O restante entra quando o laticínio pagar. O estorno reduz o total da mesma natureza na data em que ocorreu. O resultado de caixa e o lucro da atividade medem coisas diferentes. O cálculo do lucro depende também das receitas e dos custos atribuídos ao período.

Use **Linhas** para acompanhar o acumulado e **Barras** para comparar os valores de cada dia ou mês. A tabela mostra 15 lançamentos por página. O gráfico e os totais consideram todos os lançamentos do período que atendem à busca e aos filtros. Você pode trocar de página para conferir os demais valores. Clique em um lançamento vinculado a uma operação para abrir a ficha completa. Use **Balanço** no topo da ficha para voltar à mesma linha com os filtros aplicados. Se o lançamento for avulso ou se o seu perfil só permitir consultar o Balanço, a linha abre o detalhe do lançamento.

Uma parcela de R$ 1.000 com uma baixa de R$ 400 mostra quanto já foi pago e os R$ 600 a pagar. Na lista de operações, **quitada** indica que todas as parcelas foram liquidadas. Uma operação com saldo exigível aparece como **a pagar** ou **a receber**. No histórico da parcela, um estorno reabre o valor correspondente. Em **Visão geral**, abra **Pagamentos** ou **Recebimentos** para conferir os lançamentos do período, inclusive os registrados antes de uma troca de modo.

O histórico conserva a data, o valor do pagamento e o banco de referência informado. Para ver o vínculo de uma baixa antiga com uma conta financeira, é preciso ter permissão de visualizar valores no Financeiro e os sítios da baixa e da conta precisam usar o modo **Contas**.

Em **Operações → Pagamentos e recebimentos avulsos**, escolha o sítio ao registrar pelo Consolidado com vários sítios. O campo **Banco (opcional)** oferece os nomes do sítio escolhido. Se um banco usado em um rascunho for removido da configuração, selecione outro ou **Nenhum informado** antes de confirmar. O histórico dos pagamentos já registrados conserva o nome original.

## Tipos de operação e efeitos

| Tipo | Uso | Efeito a conferir |
|---|---|---|
| Compra para estoque | Material que ficará disponível para uso posterior | Entrada quando recebido; dinheiro/obrigação conforme condição |
| Compra para consumo direto | Material comprado para destinação direta comprovada | Origem para o consumo, sem inventar saldo armazenado |
| Serviço | Trabalho contratado | Valor e condição financeira; procedimentos podem ser vinculados |
| Venda | Comercialização | Receita/obrigação; quantidade física apenas quando o percurso exige |
| Aporte | Entrada de recursos próprios | Entrada em conta; não confundir com venda |
| Retirada | Saída de recursos | Saída em conta; não confundir com compra de material |
| Transferência financeira | Circulação entre contas próprias | Duas pontas equivalentes; não cria receita ou despesa consolidada |
| Inventário, bonificação e devolução | Origens físicas específicas | Conferir documentação, quantidade, valor e vínculo exigidos |
| Ajuste e transferência de estoque | Regularização ou mudança física | Fluxo próprio de Estoque; não usar para simular compra/pagamento |
| Compra de animais | Compra de animais com cadastro no Rebanho | Mesmos efeitos de uma compra; animais entram no Rebanho na confirmação; devolução de cabeças pela ficha da compra; correção pela ficha da compra cancelada |
| Produção de leite | Volume produzido na ordenha | Entrada pela Pecuária; não criar operação financeira fictícia de valor zero |

Para registrar um frete ou outro serviço cadastrado como item da despesa, abra **Compra para consumo direto**. Escolha o serviço em **Meus produtos** ou procure a referência na aba **Catálogo**, informe o valor e o centro de custo. Na primeira utilização de uma referência, confira também a categoria. A confirmação registra o item financeiro e a condição de pagamento. O saldo físico do estoque permanece igual.

Para confirmar leite produzido, abra **Pecuária → Leite** e confira a origem da produção.

## Exemplo completo: compra com pagamento parcial

No modo **Contas**, considere uma compra de R$ 1.000, recebida integralmente, com R$ 300 pagos no ato.

1. Cadastre fornecedor, itens, quantidade/unidade, classificação, sítio e datas.
2. Informe recebimento físico e condição financeira real.
3. Confira a prévia: entrada física, transação de R$ 300 e compromisso de R$ 700.
4. Confirme. A conta sofre apenas R$ 300 de saída; o recebimento físico não espera os R$ 700.
5. Ao pagar R$ 200 depois, liquide essa parcela. O compromisso passa a parcial e resta R$ 500.
6. O pagamento final de R$ 500 liquida o compromisso. O estoque não recebe o produto novamente.

No modo Contas, uma compra totalmente paga no ato não precisa criar compromisso para depois liquidá-lo artificialmente. Em pagamento a menor, o restante continua devido; a liquidação atual não possui abatimento automático do saldo.

Se a lista de contas falhar ao registrar um pagamento ou recebimento, use **Recarregar contas** na própria janela. O valor, a data, a forma de pagamento e a nota fiscal selecionada ficam preenchidos.

## Transferências e saldo disponível

Em **Todos os sítios**, o saldo disponível soma as contas incluídas no saldo geral dos sítios que usam **Contas e extratos**. Quando parte dos sítios usa **Gastos**, a Visão geral informa essa cobertura junto ao saldo.

Se a conexão cair ao transferir entre contas, repita a confirmação no mesmo formulário sem alterar os dados. Se o lançamento já foi concluído, o sistema devolve a transferência original. Depois de receber a confirmação, uma nova transferência com os mesmos dados gera outro lançamento. Ao fechar a página sem confirmação, confira o extrato antes de iniciar outra transferência.

## Conferir o saldo antes de pagar

No modo **Contas**, em **Nova operação**, ao pagar uma compra ou serviço à vista ou em parte, selecione a **Conta financeira**. Com permissão para ver valores, confira o saldo atual da conta, o valor que sai agora e o saldo após o pagamento. No pagamento parcial, a projeção considera só a parcela paga no ato.

Se o saldo projetado ficar negativo, use **Revisar conta** para voltar ao seletor com o formulário preenchido. Para prosseguir, clique em **Confirmar com saldo negativo**. A operação é gravada e sua ficha abre após a confirmação. Se o saldo mudar durante a conferência e a projeção continuar ou ficar negativa, confira os valores atualizados antes de confirmar.

## Comprar animais ou devolver cabeças

Na compra de animais, informe o fornecedor e os animais que entraram. Confira o sítio, a identificação das cabeças e a condição de pagamento antes de confirmar. Ao usar **Valor do lote**, confira a parcela atribuída a cada cabeça. O ECC opcional informado no cadastro de uma cabeça é registrado como exame de escala 1–5 na confirmação, na data de entrada; o rascunho não cria o exame.

Se devolver parte da compra, abra a ficha da compra confirmada e escolha **Devolver cabeças**. Selecione os animais que saíram, confira quanto o fornecedor devolverá e informe se o valor já foi recebido ou se ficará a receber. A devolução registra a saída dessas cabeças e o crédito ou recebimento correspondente. Se a compra tiver saldo a pagar, confira esse compromisso separadamente.

## Estados e transições

| Objeto | Estados | Transição e significado |
|---|---|---|
| Operação | Rascunho, Confirmada, Cancelada | Preparar não produz efeitos; confirmar produz os efeitos validados; cancelar conserva histórico |
| Compromisso | Pendente, Parcial, Liquidado, Cancelado | Pagamentos/recebimentos alteram o saldo exigível; cancelado não é liquidado |
| Transação | Confirmada, Revertida | A reversão gera o efeito inverso e conserva o original |
| Período financeiro | Aberto, Fechado | Fechamento protege fatos; correção não pode contornar essa trava |

“Vencido” é uma condição da data e do saldo ainda devido, não prova de inadimplência definitiva nem um novo pagamento. Valor original e saldo pendente continuam separados. Um título cancelado pode mostrar saldo atual zero sem ter sido pago.

## Cadastros e classificação gerencial

No cadastro de parceiro, ative **Informar endereço** e digite ao menos cinco números para buscar endereços dos parceiros cadastrados; com os oito números, a consulta usa o ViaCEP. A busca parcial cobre apenas endereços já cadastrados. Ao escolher uma, revise logradouro, bairro, cidade e UF; número, complemento, referência e campos não informados pela consulta são preservados. Se não houver resultado ou a consulta falhar, preencha o endereço manualmente.

A conta identifica onde o dinheiro circula. Em **Papéis do parceiro**, selecione um ou mais papéis conforme os negócios. Se o número informado também receber mensagens, ative **Este telefone possui WhatsApp** ao lado do telefone. Categoria classifica a operação ou o item; grupo organiza categorias; centro de custo identifica a destinação gerencial. Ao cadastrar uma categoria, escolha seu grupo. Categorias antigas sem grupo podem ser regularizadas no cadastro.

O grupo vem da categoria, sem uma escolha independente na operação. Alterar o agrupamento atual pode mudar a organização de consultas futuras do histórico, mas não os valores dos fatos nem relatórios já emitidos. Campos ausentes não devem ser preenchidos por inferência do nome do fornecedor.

Desconto comercial reduz os itens elegíveis, com distribuição que conserva centavos. Logística do fornecedor é item próprio, sem estoque, e não entra automaticamente no custo da dose. Cobrança de terceiro tem operação própria.

Ao criar, corrigir os dados bancários ou reativar uma conta, confira o aviso **Conta semelhante encontrada** quando aparecer. O modal mostra a instituição, a agência, o número, o dígito informado e a situação de contas semelhantes no mesmo sítio. Use **Revisar dados** para voltar ao formulário preenchido. Se o cadastro for intencional, ligue a confirmação no modal e escolha a ação para continuar. Se as correspondências mudarem durante a revisão, faça uma nova conferência.

## Onde trabalhar

**Operações** consulta os fatos por tipo e impacto: movimentou estoque, gerou conta a pagar, gerou conta a receber ou movimentou dinheiro. Um registro pode ter vários impactos. O detalhe mostra itens, compromissos, documentos, histórico e movimentos vinculados.

**Compromissos** separa pagar/receber, saldo, vencimento e situação; lista e calendário são apresentações da mesma obrigação. **Contas** separa cadastro, extrato geral e análise. Transferências próprias são excluídas do fluxo consolidado de receita/despesa. **Relatórios** preservam a emissão; alternar Resumo, Análises, Itens e Documento não recalcula os fatos.

Busca, filtros e ordenação devem agir sobre o recorte completo autorizado antes de paginar. Abrir um filtro cria rascunho; Aplicar confirma o recorte, Cancelar preserva a consulta. Links para parceiro, compromisso e movimento abrem o registro exato.

## Correções e documentos

Rascunhos permitem retomar o trabalho; sua exclusão é diferente de cancelar uma operação confirmada. A fila de gravação precisa terminar antes de descartar, para não recriar o rascunho. Correções de confirmados exigem motivo, análise das dependências e período aberto.

Estornar um pagamento pode reabrir o saldo devido; não significa devolver fisicamente um produto. Cancelar uma compra já consumida exige tratar os consumidores, e não apenas ocultar a operação. Comprovantes e PDFs são privados e só podem ser baixados com o acesso correspondente.

## Como interpretar relatórios

**Caixa realizado** usa pagamentos/recebimentos. **Compras e serviços** usam a data do negócio. **Compromissos** representam a posição pendente. **Saldo** inclui a abertura e os movimentos da conta. Esses valores não devem ser somados entre si.

Ao consultar **Todos os sítios**, o histórico pode incluir relatórios emitidos por um sítio que depois ficou inativo. Isso não inclui o sítio nos totais das operações atuais. Se ele estiver no modo **Gastos**, os saldos das contas ficam ocultos na tela e no PDF, inclusive em documentos antigos. Para baixar o arquivo, você precisa da permissão de exportar.

Resultado de caixa não é lucro: pode incluir aporte e não contempla necessariamente depreciação, custos não registrados ou competência econômica completa. A linha acumulada do relatório é resultado de caixa acumulado, não uma série de saldos bancários mensais reconstruída.

Linhas truncadas de um relatório não recompõem seu total; o documento emitido pode conter agregados de um recorte maior. Valores ocultos ou desconhecidos continuam indisponíveis. Novas correções pedem nova emissão para aparecer no documento.

## Integração com Pecuária

Um Serviço pode ser ligado a aplicações, exames, tentativas e procedimentos realizados, respeitando o total contratado e as atribuições explícitas. O vínculo não cria outro procedimento nem outra despesa. Custo de material e Serviço podem coexistir; material já incluído num pacote não deve ser contado de novo.

Uma coleta de leite com preço pendente pode reduzir estoque antes de existir venda financeira. O fechamento comercial cria a venda e a obrigação/recebimento normal, sem reduzir novamente os litros. O capítulo Produção detalha esse percurso.

### Identificar a instituição da conta

No cadastro de uma conta bancária ou aplicação, digite o nome, o código ou o ISPB no campo **Instituição**. Selecione uma sugestão para associá-la ao catálogo ou mantenha o nome digitado. Contas anteriores mantêm o nome registrado; ao editar, é possível buscar e selecionar a instituição para associá-la ao catálogo. O caixa físico não exige instituição.

## Pessoas e pagamento de folha

Toda conta pessoal com acesso ao **Financeiro** inclui **Pessoas** e **Folha de pagamento**. No aplicativo instalado, abra **Mais** para consultar as duas telas. Quem tem **Ver valores em R$** também pode consultar salários e totais. Com valores ocultos, a folha mostra a equipe, o cargo, o vencimento e a situação de cada pagamento. Para registrar pagamentos ou configurar a folha, é preciso poder ver valores e lançar.

Em **Financeiro → Pessoas**, selecione o sítio e clique em **Novo colaborador**. Você também pode acessar a página por **Configurações → Financeiro → Pessoas**. Informe o nome e, se disponíveis, documento, telefone, e-mail e endereço. Registre a admissão e, quando disponível, a função e o valor combinado por mês ou diária. Ao mudar a remuneração, informe a data de vigência. Ao encerrar o vínculo, informe a data de saída para manter o histórico acessível.

Para aproveitar o cadastro de uma planilha, abra a importação de Excel e confira as linhas na prévia. Revise as correspondências de nomes antes de confirmar. A importação registra o cadastro e a referência salarial. O valor líquido devido depende da conferência da folha do mês.

Para automatizar a folha, acesse **Configurações → Financeiro → Configurar folha** e habilite a recorrência no sítio. Escolha o dia de vencimento no mês seguinte e a antecedência do aviso. Quando o dia escolhido excede a duração do mês, o vencimento fica no último dia. Em **Pessoas**, habilite a participação de cada vínculo e confirme o valor líquido recorrente com a data de vigência. A recorrência usa apenas valores confirmados que cubram toda a competência. A importação do Excel registra o salário-base e a adesão é feita separadamente.

A partir do dia 1º de cada competência, a rotina prepara os compromissos dos vínculos elegíveis. Se o sítio for habilitado depois do primeiro dia, a próxima execução abrange a competência atual. Alterações de valor seguem a vigência cadastrada e os itens já preparados podem ser corrigidos na folha. No Radar, revise vínculos com valor ausente, vigência parcial ou outro impedimento e confira os vencimentos conforme a antecedência configurada. A preparação cria os compromissos. A baixa registra a saída do dinheiro.

Em **Financeiro → Folha de pagamento**, escolha o sítio e a competência. Ao preparar a folha, confira as pessoas, os valores líquidos devidos e os vencimentos. Se alguém ficou de fora, use **Incluir funcionários** na mesma competência. A folha gera um compromisso por vencimento e soma os valores das pessoas dessa data. Compromissos individuais anteriores continuam disponíveis com seus pagamentos e histórico.

Na própria folha, escolha o vencimento e use **Equipe** para ver quem falta pagar e **Pagamentos** para consultar as operações. O resumo mostra o total devido, quanto já foi pago e quanto falta. Na agenda financeira, abra o compromisso para consultar **Quem falta pagar** ou use **Ver folha** para abrir a competência.

Para corrigir um valor individual pendente, use **Corrigir valor devido**. Para mudar o vencimento de uma ou mais pessoas, abra **Configurações → Financeiro → Configurar folha → Vencimentos da competência**, selecione os itens e informe a nova data e o motivo. A alteração transfere os valores selecionados para a parcela da nova data. Quando um item tem histórico de baixa, estorne as baixas ativas, retire o item e inclua novamente com o novo vencimento. A retirada reduz o total da parcela e cancela o compromisso quando era seu último item.

Na preparação ou inclusão, **Vincular compromisso existente** aproveita o valor, o vencimento e os pagamentos de um compromisso da mesma pessoa. A retirada desse item desfaz o vínculo com a folha e preserva o compromisso e os pagamentos de origem. Se precisar corrigir os dados, abra a operação que gerou a obrigação antes de vinculá-la novamente.

Para registrar a baixa de uma pessoa, use **Registrar pagamento** na sua linha. Para registrar as baixas em lote, use **Pagar todos** na folha ou no compromisso da agenda. A lista mostra os funcionários com saldo em aberto no vencimento escolhido. Desmarque quem ainda não recebeu e confira o total atualizado. Se o pagamento gerou saídas individuais, marque **Registrar uma saída por funcionário** e ajuste os dados de cada saída quando necessário. Cada pessoa selecionada é baixada pelo saldo integral em aberto. Informe a data efetiva, a forma de pagamento e a origem do dinheiro. Em **Contas**, selecione a conta movimentada. Em **Gastos**, use o banco de referência conforme o registro disponível. A preparação e a baixa aceitam até 500 pessoas por confirmação.

Se as saídas já constarem no Financeiro, use **Já lancei no Financeiro · Vincular saída**. Informe o período e selecione o débito compartilhado ou as saídas por pessoa. Uma pessoa pode ter o valor integral distribuído entre várias saídas. Confira as alocações e o saldo disponível de cada débito antes de **Confirmar conciliação**. Cada confirmação gera uma OP de **Pagamento de folha salarial**. A conciliação mantém a saída original no extrato. Ao estornar o pagamento, os saldos correspondentes voltam a ficar em aberto. A conciliação é desfeita para débitos existentes. Para saídas criadas no próprio pagamento, o estorno registra a movimentação inversa.

Para automatizar a preparação, abra **Configurações → Financeiro → Configurar folha** e habilite **Gerar folha automaticamente** no sítio. Escolha o dia de vencimento no mês seguinte e a antecedência do lembrete. Na ficha da pessoa, abra **Configurar participação na folha**, habilite **Incluir automaticamente na folha** e confirme o líquido mensal. A rotina usa os valores confirmados da competência e sinaliza casos que exigem conferência. As baixas são registradas pela equipe quando o pagamento acontece.

No caixa realizado, o filtro de parceiro usa a referência registrada no item de cada pessoa. Ao conciliar parte de um débito, a parte usada entra no recorte de **Folha salarial** e o restante segue a operação de origem. Na composição por competência, os compromissos criados na folha aparecem na própria folha e os compromissos adotados aparecem na operação que os originou.
