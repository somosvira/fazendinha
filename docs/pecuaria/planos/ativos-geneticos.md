# Especificação: ativos de genética (prenhez, aspiração e embriões comprados) e a cria que herda a participação

> Rascunho de 01/12/2026. Primeiro bloco do [mapa de lacunas frente ao MeuBoi](meuboi-mapa-lacunas.md). Parte do [condomínio](condominio-leilao.md) e da [caixa de arremates](leiloes-caixa-arremates.md), que já existem.

## Por que

Quem compra genética em leilão não compra só animais. Num leilão de elite, boa parte dos lotes são:

- **prenhezes**: a receptora já está prenhe de um embrião de doadora × touro conhecidos;
- **aspirações**: o direito de aspirar uma doadora numa data, com o touro definido ou "livre acasalamento";
- **lotes de embriões**: vitrificados num laboratório.

Quase sempre essas compras são em condomínio. O cliente pediu exatamente isso nos áudios: "estoque de embriões por estado (no laboratório, na receptora, vitrificado)" e o "direito de aspirar".

Hoje o Fazendinha só registra o arremate de um **animal**. Uma prenhez comprada não tem onde ficar até nascer. O mesmo vale para uma aspiração até virar embriões e para um embrião até virar prenhez. E quando nasce o bezerro de um animal em condomínio, ele entra no rebanho como se fosse 100% nosso, perdendo os sócios.

## Objetivos

1. Registrar **prenhez, aspiração e lote de embriões** como ativos com dono, percentual, valor de compra e situação. Pode ser pelo "Registrar arremate" ou por compra particular.
2. Acompanhar o **ciclo de cada ativo** até virar animal:
   - aspiração → embriões ou prenhezes;
   - embrião → prenhez;
   - prenhez → nascimento.

   Com previsão de parto, prenhezes atrasadas e o local onde o ativo está.
3. A **cria herda a participação** de onde veio: da mãe em condomínio, da prenhez comprada, do lote de embriões ou da aspiração. Pode ser ajustada no registro.
4. Mostrar tudo em **Leilões → Genética**: abas por tipo com contagem, e "Nascimentos previstos" com pendentes e atrasados.

## Fora do objetivo

Estes itens ficam para blocos seguintes:

- **Valorização e retorno**, **venda e compra de cota** e **venda de ativos** (bloco 2 do mapa);
- **agenda de aspiração e parceria**: direito rotativo entre sócios, embriões cedidos e reserva da doadora;
- **sêmen arrematado**: o sêmen já existe como material genético em estoque. Por ora a compra de sêmen continua sendo compra de produto no Financeiro;
- custos de manutenção da receptora e de laboratório, rateados entre sócios.

## O que não pode acontecer

- **Contar o mesmo animal duas vezes.** A prenhez é um ativo até o nascimento; a partir dali existe a cria (animal ou condomínio "fora"), e o ativo fica encerrado com a ligação para ela.
- **A herança de participação gerar movimento financeiro.** Herdar é registrar quem é dono, não comprar nem vender.
- **Perder a ascendência.** Doadora e touro do embrião são os pais genéticos da cria. A receptora fica registrada como receptora, nunca como mãe.
- **Uma TE ou um parto lançados no rebanho mudarem um ativo de outro sítio.**

## Como funciona hoje

- **Embriões e sêmen** são `MaterialGenetico` (SEMEN ou EMBRIAO, com touro e doadora internos ou externos), ligados a um produto de estoque. A TE consome um embrião do estoque numa receptora **do nosso rebanho** (`TentativaReprodutiva` tipo TE). O parto dessa receptora cria o bezerro com pai e mãe genéticos tirados do material, e a receptora vai no `filiacaoSnapshot`.
- A **gestação** (`GestacaoAnimal`) só existe numa fêmea do nosso rebanho.
- O **condomínio** (`CondominioAnimal`) aponta para um animal do rebanho ou para um `GenitorExterno` (animal que fica com sócio ou terceiro). Tem composição versionada e cotas. O enum de origem já reserva `VENDA_COTA` e `COMPRA_COTA`.
- O **arremate** (`ArremateLeilao`) registra leilão, lote, leiloeira, lance, parcelas, comissão e nota cheia, e gera a compra só com a nossa parte.
- O **parto** cria `CriaParto` e o `Animal` da cria, sem olhar condomínio.

## Abordagens consideradas

| | Abordagem | Prós | Contras |
|---|---|---|---|
| **A** ✅ | **Novo `AtivoGenetico`** (PRENHEZ, ASPIRACAO, EMBRIOES), com ciclo próprio. O condomínio passa a poder apontar para um ativo | Um lugar só para o que ainda não é animal; reaproveita composição, cotas, rateio e arremate; o ciclo fica explícito | Uma entidade nova e a ligação com gestação, TE e parto |
| B | Prenhez como `GestacaoAnimal` numa receptora `GenitorExterno` | Reaproveita a gestação | A gestação supõe fêmea do rebanho; quebra relatórios reprodutivos e não serve para aspiração |
| C | Tudo como produto de estoque, como o sêmen | Já existe | Estoque não tem previsão de parto, situação por unidade nem dono por percentual |

**Escolha: A.** O estoque de material genético continua como está. O ativo guarda o que o estoque não sabe guardar: dono, ciclo, local e o que ele gerou.

## Modelo de dados (rascunho, schema `pecuaria`)

```
AtivoGenetico
  id, propriedadeId
  tipo            PRENHEZ | ASPIRACAO | EMBRIOES
  situacao        PENDENTE | EM_ANDAMENTO | CONCLUIDO | PERDIDO | CANCELADO
  descricao       texto do lote ("Prenhez Piorra FIV × Havenger FIV")
  doadoraId | doadoraExternaId     mãe genética (animal do rebanho ou GenitorExterno)
  touroId | touroExternoId         pai genético; nulo = "livre acasalamento"
  quantidade      EMBRIOES: nº de embriões; demais: 1
  disponivel      EMBRIOES: quantos ainda não foram transferidos
  estadoEmbrioes  EMBRIOES: VITRIFICADO | FRESCO
  local           texto: laboratório, fazenda do vendedor, nosso sítio
  custodianteId   Parceiro com quem o ativo está, quando não está conosco
  dataPrevista    ASPIRACAO: data agendada; PRENHEZ: previsão de parto
  sexoPrevisto    PRENHEZ: sexagem fetal, quando houver
  receptoraId     PRENHEZ: receptora no nosso rebanho (liga com a gestação)
  gestacaoId      PRENHEZ com receptora nossa: a GestacaoAnimal correspondente
  origemAtivoId   ativo de onde veio (embriões ← aspiração; prenhez ← embriões)
  criaAnimalId | criaGenitorExternoId   PRENHEZ concluída: a cria
  arremateId      quando veio de leilão
  encerradoEm, motivoEncerramento, criadoEm, criadoPorId
```

Mudanças nos modelos existentes:

- **`CondominioAnimal`** ganha `ativoGeneticoId`. O CHECK passa a exigir exatamente um entre `animalId`, `genitorExternoId` e `ativoGeneticoId`. O nome do modelo fica (renomear é caro); na tela vira "condomínio".
- **`OrigemComposicaoCondominio`** ganha `HERANCA`: a composição copiada de onde a cria ou o ativo veio, com `origemCondominioId` apontando a composição de origem.
- **`ItemOperacao`** ganha `ativoGeneticoId`, como já tem `animalId` e `condominioId`.
- **`ArremateLeilao`** passa a ter `objeto`: ANIMAL | PRENHEZ | ASPIRACAO | EMBRIOES.

## Ciclo de cada ativo

**Prenhez comprada**
1. Registrada com doadora, touro, previsão de parto, sexo previsto, local e, se houver, a receptora.
2. **Receptora vem para o nosso rebanho:** a receptora entra como animal comprado, com papel RECEPTORA. É criada uma `GestacaoAnimal` nela, com origem "COMPRA_PRENHEZ", ligada ao ativo. O parto segue o fluxo normal do rebanho, e o parto conclui o ativo e aplica a herança.
3. **Receptora fica com o vendedor ou com um sócio:** o ativo fica PENDENTE com o local e o custodiante. **Registrar nascimento** pede data, sexo, nome, brinco e para onde a cria vai: nosso sítio (cria vira animal comprado sem valor, com pais genéticos) ou fora (condomínio "fora", como já existe).
4. **Perda** (aborto, morte embrionária): o ativo vira PERDIDO, com motivo e data, e o condomínio do ativo é encerrado.

**Aspiração**
1. Registrada com a doadora, o touro ou "livre acasalamento", a data prevista e o local (laboratório).
2. **Registrar resultado:** número de embriões viáveis, quantos frescos foram transferidos e quantos foram vitrificados.
   - Os frescos transferidos geram **prenhezes** (passo 3 abaixo).
   - Os vitrificados geram um ativo **EMBRIOES**.
   - A aspiração vira CONCLUIDO. Resultado zero também conclui ("sem embriões viáveis").
3. Tudo o que a aspiração gerou **herda a composição** dela.

**Lote de embriões**
1. Registrado com quantidade, doadora, touro, estado e laboratório. Pode vir de compra ou de uma aspiração.
2. **Transferir:**
   - **em receptoras nossas:** usa a TE de hoje. Para isso o lote é "recebido no sítio", gerando o material genético e a entrada no estoque com a quantidade. Cada TE cria a gestação, e cada gestação positiva cria um ativo PRENHEZ ligado a ela;
   - **em receptoras de terceiros:** gera direto ativos PRENHEZ pendentes, com local e custodiante.
3. `disponivel` diminui a cada transferência. O lote fica CONCLUIDO quando chega a zero.

## Herança de participação

Regra única: **quem nasce ou é gerado herda a composição vigente de onde veio, na data do fato.**

| Fato | De onde herda |
|---|---|
| Parto de uma fêmea do rebanho em condomínio (cria natural ou de TE da própria doadora) | Condomínio da mãe |
| Parto de receptora com embrião de lote em condomínio | Condomínio do lote (ou da prenhez, se ela existir) |
| Nascimento de prenhez comprada | Condomínio da prenhez |
| Embriões e prenhezes gerados de uma aspiração | Condomínio da aspiração |

- Se a origem não está em condomínio, não há herança: a cria é 100% nossa, como hoje.
- No registro do parto ou do nascimento, a seção **Quem é dono da cria** já vem com os percentuais herdados. O usuário pode trocar para "Só nós" ou ajustar, por exemplo quando o acordo da aspiração dá o produto a um sócio só. Ajustar grava um motivo.
- A composição herdada tem origem `HERANCA`, aponta a composição de onde veio e **não gera lançamento financeiro**.
- A cria "fora" (nasceu com terceiro e lá ficou) vira condomínio com `GenitorExterno`, como no arremate de animal que fica com sócio.

## Registrar arremate

No topo, **O que foi arrematado**: Animal, Prenhez, Aspiração ou Embriões. O resto do formulário (leilão, lance, plano de parcelas, quem comprou e o rateio) não muda.

| Objeto | Campos próprios |
|---|---|
| Animal | Como hoje |
| Prenhez | Doadora e touro (busca no rebanho, nos genitores externos ou cadastro rápido com registro), previsão de parto, sexo previsto, onde está a receptora (vem para o sítio, com brinco, ou fica com o vendedor ou um sócio) |
| Aspiração | Doadora, touro ou "livre acasalamento", data prevista, laboratório |
| Embriões | Quantidade, doadora, touro, estado (vitrificado ou fresco), laboratório |

- A compra no Financeiro leva o item do ativo (`ativoGeneticoId`) em vez do item do animal. Categoria: "Compra de genética".
- A **caixa de arremates** passa a ler o tipo do lote ("PRENHEZ", "ASPIRAÇÃO", "EMBRIÕES") e preenche o objeto. A extração ganha `objeto` e os campos de doadora, touro e previsão.
- **Compra particular** (fora de leilão) usa o mesmo formulário sem os campos do leilão, como o condomínio já prevê.

## Onde aparece

- **Leilões → Genética** (novo item):
  - abas **Prenhezes**, **Aspirações** e **Embriões**, com contagem, cada uma com situação, doadora × touro, local, nossa parte e sócios;
  - ações por cartão: **Registrar nascimento**, **Registrar resultado**, **Transferir** e **Registrar perda**.
- **Nascimentos previstos:** prenhezes pendentes, as atrasadas em destaque (previsão + 15 dias, configurável), e a receptora quando está conosco.
- **Ficha do animal:** "Origem": prenhez comprada, embrião do lote X ou aspiração Y. Mais "Dono": a composição herdada, com link para a mãe ou o ativo.
- **Condomínios:** passa a listar ativos de genética junto com os animais, com o tipo indicado.
- **Agenda reprodutiva:** previsões de parto das prenhezes compradas e datas de aspiração.

## Permissões

As mesmas do condomínio: área `leiloes` (e `pecuaria` para o parto no rebanho), `lancar` para registrar e `verValores` para os valores.

## Entregas

1. **Ativo, condomínio de ativo e Prenhez:** modelo, migration, "O que foi arrematado = Prenhez", Leilões → Genética (aba Prenhezes), Nascimentos previstos, Registrar nascimento e perda, e a herança da prenhez.
2. **Herança no parto do rebanho:** a seção "Quem é dono da cria" no parto de mãe em condomínio e de receptora com embrião de lote em condomínio.
3. **Aspiração e Embriões:** objetos no arremate, Registrar resultado, Transferir (receptoras nossas pela TE e de terceiros direto) e a herança em cadeia.
4. **Caixa de arremates** lendo o tipo do lote.

## Para confirmar com o cliente

- Na prenhez comprada, a receptora costuma vir para a fazenda do comprador ou fica com o vendedor até o nascimento ou o desmame? A receptora é devolvida depois?
- Num condomínio de doadora, os produtos (aspirações, embriões, crias) são sempre divididos pelos percentuais, ou existe rodízio ("cada sócio tem direito a X aspirações")? A herança padrão por percentual atende a maioria dos casos?
- O "livre acasalamento" na aspiração quer dizer que o comprador escolhe o touro depois? O sêmen é dele?
- Quanto tempo depois da previsão a prenhez é considerada atrasada?

## Para o construtor decidir

- Se "receber o lote de embriões no sítio" cria o material genético e a entrada no estoque automaticamente ou pede confirmação.
- O formato exato da busca e do cadastro rápido de doadora e touro externos (reaproveitar o `SeletorGenitor` do rebanho).
- Se a herança na cria fora (GenitorExterno) acontece no mesmo registro ou num passo seguinte.

## O que mudou na implementação (entregas 1 e 2)

- **Doadora e touro no arremate entram pelo nome e registro**, com cadastro rápido de genitor de fora e reaproveitamento por nome e sexo. O seletor de animais da Pecuária exige a área Pecuária; a busca no rebanho fica para a entrega 3.
- **Receptora que vem para o sítio** entra como animal comprado (papel RECEPTORA) e recebe uma `GestacaoAnimal` com origem `COMPRA_PRENHEZ`, sem tentativa. O parto dela usa a doadora e o touro da prenhez como pais.
- **Cria nascida fora que vem para o sítio** entra com origem COMPRADO (o rebanho só aceita NASCIDO com parto da matriz).
- **Cria que fica fora** sempre ganha condomínio, mesmo 100% nossa, para não sumir do sistema. Sem composição de origem, a composição é AJUSTE com motivo padrão.
- **Anular o parto** encerra os condomínios herdados e reabre a prenhez. A correção do parto não refaz a herança.
- A prévia da herança no formulário de parto vem de `GET /api/pecuaria/rebanho/reproducao/heranca-cria`.

## O que mudou na implementação (entrega 3)

- **Aspiração e lote de embriões** entram pelo "Registrar arremate". Aspiração com o touro em branco = livre acasalamento; o touro é informado no resultado e passa a constar no nome.
- **Registrar resultado** gera as prenhezes (frescos transferidos em receptoras de terceiros) e um lote vitrificado, todos com a composição herdada da aspiração.
- **Transferir** um lote gera prenhezes com quem está com as receptoras e baixa o disponível; ao zerar, o lote é concluído.
- Previsão de parto padrão: data da transferência + 283 dias.
- **Entrega 3b (feita):** ver a seção abaixo.
- Segurança: a prévia de herança no parto só mostra sócios e percentuais a quem tem a área Leilões; mudar os donos da cria no parto exige essa área; o ajuste aceita só sócios ativos; doadora ou touro do rebanho só valem no sítio de escrita.

## O que mudou na implementação (entrega 3b)

- **Receber no sítio:** o lote de embriões vira produto e material genético (EMBRIAO, com doadora e touro do lote) e entra no estoque do sítio.
  - A entrada é um ajuste de inventário **sem valor**, com referência ao arremate e evidência apontando a compra (OP-n). A nossa parte já está na compra; valorizar o estoque contaria o custo duas vezes.
  - O produto se chama "Embrião D × T (leilão, lote N)" e ganha um número se o nome já existir.
  - A chegada não pode ser antes do arremate.
- **Depois de recebido**, o lote só se movimenta pelo estoque: a TE em Pecuária consome o material, e o disponível do cartão é o saldo do estoque. Transferir para terceiros é recusado.
- **Herança na TE:** a ordem é lote → doadora → mãe.
  - Lote comprado só por nós não tem condomínio, e a cria não herda nada (nem da doadora).
  - Se o lote já estiver encerrado no parto, vale a última composição dele.
- **Lote esgotado:** continua pendente no banco, mas a tela e a contagem o tratam como encerrado. Concluí-lo na TE exigiria mexer na TE e no estorno de Pecuária.

## O que mudou na implementação (entrega 4)

- **A leitura do documento reconhece o tipo do lote** (animal, prenhez, aspiração ou embriões). Também lê a doadora e o touro com o registro, a previsão de parto, o sexo previsto, a quantidade, o estado, o laboratório e a data da aspiração.
- **Os obrigatórios dependem do tipo:** na genética, os dados do animal deixam de ser obrigatórios. Passam a ser obrigatórios a doadora; o touro na prenhez e nos embriões; a previsão na prenhez; a quantidade nos embriões.
- **Divergência entre documentos** no tipo do lote pede conferência.
- **Na conferência**, o "Registrar arremate" abre com o objeto lido e os campos de genética preenchidos, com a etiqueta de origem. A receptora da prenhez não vem do documento: o usuário a informa.
- **A caixa** mostra "Prenhez Doadora × Touro" no lugar do nome do animal.
- **Leituras e propostas gravadas antes** continuam valendo como animal.

