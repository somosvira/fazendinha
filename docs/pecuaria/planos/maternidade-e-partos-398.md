# Plano de implementação da maternidade informada e do vínculo com a tentativa

**Entrega** · Issue #398, HOM-26 e HOM-33. Mockup de interface aprovado. As estruturas de persistência e a divisão em PRs abaixo são propostas de implementação. Base conferida em 27/11/2026, em `origin/staging` no commit `df61467d`. [Issue #398](https://github.com/somosvira/fazendinha/issues/398) · [Manual de Reprodução](../../guia/05-pecuaria-reproducao.md)

## Previsão de parto e gestação

**Proposta de 01/12/2026 para a próxima etapa.** O PR #458 já vincula diagnóstico, gestação, tentativa e parto, preserva a genética e permite consultar e revisar uma previsão informada. O cálculo automático, os parâmetros por sítio e os avisos abaixo são o escopo proposto. As seções seguintes preservam o plano original de 27/11. [PR #458](https://github.com/somosvira/fazendinha/pull/458) · [Transições da situação reprodutiva](../estados-animal.md#reprodução-transições-por-fatos) · [Manual de Reprodução](../../guia/05-pecuaria-reproducao.md#gestação-perda-aborto-e-parto)

### Configuração por sítio

Acrescentar **Previsão de parto** em **Configurações → Pecuária → Reprodução**. O usuário define o prazo após a TE e a idade de referência do embrião para aquele sítio. A duração da IA é fixa. Ao confirmar o diagnóstico positivo, o sistema usa os valores salvos pelo usuário ou, se ele ainda não os ajustou, os padrões abaixo.

| Parâmetro | Padrão proposto | Uso |
|---|---:|---|
| Duração da gestação por IA (fixa) | 283 dias | Na IA, somar à data da inseminação vinculada ao diagnóstico positivo. |
| Prazo após a TE | 276 dias | Configurável por sítio para a idade de referência. |
| Idade de referência do embrião na transferência | 7 dias (D7) | Na TE, somar à data da transferência os dias restantes da gestação. Com esses valores, restam 276 dias. |

A duração de 283 dias é uma referência geral para planejamento. Em rebanhos leiteiros, a média observada varia por raça e categoria. D7 corresponde a uma prática frequente de transferência. A idade documentada do embrião prevalece sobre o padrão do sítio. Se a equipe conhecer apenas o padrão, exibir na previsão o valor usado e sua origem. Por exemplo, se o usuário configurar 272 dias após a transferência e D8 para o embrião, a previsão de TE será de 272 dias após a transferência e indicará **“D8 estimado pelo sítio”**. O pedigree e a ficha do embrião conservam apenas os dados documentados. [Calendário de partos da Mississippi State University](https://extension.msstate.edu/publications/calving-season-selection-considerations) · [Transferência de embriões na Mississippi State University](https://extension.msstate.edu/publications/embryo-transfer-the-beef-herd) · [Estudo de duração da gestação em raças leiteiras](https://www.journalofdairyscience.org/article/S0022-0302%2809%2970542-9/fulltext)

### Da tentativa ao parto

| Fato | Situação da matriz e ação proposta |
|---|---|
| IA ou TE realizada | A matriz passa a **Aguardando diagnóstico**. A tentativa guarda data, técnica, material efetivamente usado, genitores e, se houver consumo de estoque, produto e partida. |
| Diagnóstico positivo | A matriz passa a **Gestante**. Na mesma confirmação, vincular a tentativa comprovada e gravar previsão, data-base, duração usada e, na TE, idade embrionária e origem. Uma IA em 01/03/2026 e uma TE D7 em 08/03/2026 dão a mesma previsão em 09/12/2026. Com D8 documentado na mesma TE, a previsão é 08/12/2026. |
| Diagnóstico negativo ou inconclusivo | Um negativo conclusivo da tentativa deixa a matriz **Vazia**. O inconclusivo mantém o acompanhamento pendente. Uma gestação vigente exige a conferência de perda ou correção antes de qualquer encerramento. |
| Gestação confirmada sem tentativa conhecida | Permitir previsão informada pelo veterinário ou **Previsão pendente**, conservando a gestação e a origem desconhecida. O dia do diagnóstico, isoladamente, não determina a idade gestacional. |
| Reconfirmação, revisão ou mudança de configuração | A reconfirmação acompanha a mesma gestação. Mudanças na configuração valem para novos cálculos. Previsões já gravadas, inclusive manuais e de animais transferidos de sítio, conservam sua base. A revisão individual registra autor, data, motivo e valores anterior e novo. |
| Parto com tentativa vinculada | Na ficha e na lista **Partos previstos**, **Registrar parto** abre a conferência da gestação e da tentativa que a originou. Confirmar a origem antes de preencher o formulário aprovado de **Parto e crias** e **Pós-parto**. Revalidar o vínculo na data efetiva ao salvar. |
| Parto avulso observado | Permitir o registro do fato com tentativa desconhecida. Uma gestação aberta compatível participa do encerramento mesmo que sua origem seja desconhecida. A filiação usa apenas evidência disponível. |
| Parto ou perda registrados | O parto encerra a gestação vinculada, sai das previsões e inicia novo ciclo. Gêmeos contam como um parto. Perda gestacional registrada encerra a previsão segundo suas regras próprias. O início de lactação depende do registro correspondente. |

Para uma cria que ficou na fazenda de origem, usar **Informar parto anterior** no histórico da matriz. A declaração preserva a informação disponível e o saldo anterior sem criar uma ficha de animal local ou encerrar uma gestação atual. [Maternidade informada e tentativa vinculada](../../guia/05-pecuaria-reproducao.md#maternidade-informada-e-tentativa-vinculada)

### Data observada e genética da cria

Na agenda, comparar a previsão com **hoje**. Se a previsão era 09/12 e hoje é 12/12, mostrar **“Previsão passou há 3 dias · sem parto registrado”**. A situação permanece **Gestante** até o registro do desfecho. No formulário, comparar com a **data efetiva**. Se a vaca pariu em 08/12, mostrar **“1 dia antes da previsão”**, mesmo com lançamento em 12/12. Em diferenças relevantes, pedir **“Confirmar a data do parto?”**, com as duas datas. A faixa para pedir confirmação adicional fica para validação com a fazenda.

Na IA, a matriz inseminada é a mãe genética e o sêmen identifica o pai quando documentado. Na TE, a receptora aparece como a vaca que pariu e os genitores vêm do embrião usado. O parto usa a genética registrada na tentativa. Alterações posteriores no catálogo preservam a filiação histórica das crias. Se uma cria já cadastrada tiver filiação conflitante, encaminhar para conferência. [Tentativas, materiais e filiação](../../guia/05-pecuaria-reproducao.md#tentativas-materiais-e-filiação)

**Aceite da próxima etapa.** Conferir IA, TE com D7 do sítio, TE com idade documentada diferente, gestação sem tentativa, revisão veterinária, mudança de parâmetro com gestação em aberto, parto avulso e lançamento retroativo. Verificar em cada caso a previsão exibida, a origem do cálculo, a situação da matriz e a filiação das crias.

### Execução da proposta revisada da ficha

**Implementação na branch da issue, 01/12/2026.** O DG positivo de uma IA ou TE vinculada grava a previsão inicial e os parâmetros usados. A ficha exibe a data, a base de cálculo e as revisões históricas em modo de consulta. A configuração por sítio, a busca pelo comando **Previsão de parto**, a comparação com a data observada e a conferência da genética estão disponíveis na branch. No PostgreSQL local, a integração conferiu uma TE D8, a rejeição da previsão desatualizada e a criação da cria com doadora e pai do embrião, encerrando a gestação da receptora. Os dados do ensaio foram revertidos. A homologação pela fazenda permanece pendente.

Base conferida em 01/12/2026 no commit `32a196e3` do PR #458, aberto para `staging`. O serviço já cria a gestação no DG positivo, aceita previsão informada, mantém histórico de revisão e confere o vínculo ao registrar o parto. A previsão inicial ainda pode ficar nula mesmo com IA ou TE conhecida. Recomenda-se preparar a evolução sobre a mesma base e revisá-la em duas entregas dependentes.

| Ordem | Entrega e dependência | Critério para concluir | Modelo sugerido |
|---|---|---|---|
| 1 | **Dados e regra de cálculo.** Estender a configuração reprodutiva por sítio e o registro da TE para aceitar idade documentada. Versionar por nova migration os dados usados na previsão inicial da gestação: origem, tentativa, data-base, duração aplicada, idade embrionária e fonte, quando cabíveis. | O cálculo puro usa dias de calendário. Aceita os padrões 283/D7, respeita idade documentada e rejeita parâmetros incompatíveis. Gestações antigas conservam a data e a informação de origem disponíveis. | GPT-6.2 Sol para contratos, migration e testes de cálculo. |
| 2 | **DG e leitura da previsão.** Integrar a regra ao serviço comum de registro de avaliação. A prévia exibida no diagnóstico e a confirmação usam o mesmo cálculo. Gravar o resultado na transação da gestação. Priorizar o cálculo na IA e na TE. A previsão explicitamente informada só se aplica quando a tentativa não permite cálculo. Expor a base do cálculo e as revisões na leitura por animal, data e sítio. | Repetir o envio, reconfirmar prenhez, alterar o catálogo ou mudar os parâmetros do sítio conserva o cálculo histórico. Sem tentativa comprovada, o DG positivo admite previsão informada ou pendente. Conferir o caminho via visita. | GPT-6.2 Astra para vínculos temporais, idempotência e concorrência. Fecha a primeira entrega com a etapa 1. |
| 3 | **Configurações e ficha.** Implementar os dois campos somente em Configurações → Pecuária → Reprodução. No consolidado, selecionar o sítio para editar. Em Reprodução da ficha, alinhar rótulo, valor e detalhe e tornar a data da gestação acionável. O modal individual mostra a origem, a tentativa e o histórico de revisões em modo de consulta. | Os oito cenários do protótipo ficam navegáveis. Registrar tentativa pertence a Tentativas reprodutivas, registrar DG a Aptidão e avaliações, registrar parto ao Histórico de partos. A ficha indica a previsão pendente quando não há base para calculá-la. | GPT-6.2 Sol com os contratos da etapa 2. |
| 4 | **Conferência do parto.** Ampliar a conferência existente com previsão vigente, data observada, diferença em dias e genética da tentativa. Em parto avulso, mostrar a origem conhecida e conferir eventual gestação aberta. Depois da confirmação, abrir o formulário de parto e pós-parto aprovado. | Trocar a data solicita nova conferência quando o contexto muda e preserva o preenchimento. Salvar revalida sítio, cronologia, gestação, tentativa e origem genética. O histórico mostra origem, previsão vigente à época e data observada. A agenda retira a previsão após o desfecho. | GPT-6.2 Sol para interface e integração. GPT-6.2 Astra para revisão das escritas e dos casos de conflito. |
| 5 | **Regressão e homologação.** Testar os casos abaixo, conferir agenda, relatórios e destinos da busca afetados e atualizar o manual com o comportamento entregue. Percorrer cadastro da matriz, ficha, parto e pós-parto em desktop e celular. | Anexar evidências da revisão manual à segunda entrega e registrar a homologação da fazenda separadamente. | GPT-6.2 Sol para automação. Equipe da fazenda para o aceite operacional. |

**Casos de aceite**

- Registrar IA em 01/03/2026 e TE em 08/03/2026 em duas matrizes. Com DG positivo e os padrões propostos, ambas passam a Gestante com previsão em 09/12/2026. D8 documentado antecipa a previsão da TE para 08/12. O modal identifica a fonte usada.
- Verificar os cenários Desconhecida, Vazia, Aguardando diagnóstico, Gestante por IA, Gestante por TE, Gestante com previsão pendente, Gestante com previsão ultrapassada e Após parto. DG inconclusivo mantém o acompanhamento e DG negativo de uma tentativa sem gestação vigente deixa a matriz vazia.
- Alterar o parâmetro de um sítio e conferir outra fazenda, uma gestação já calculada e o próximo DG. Consultar uma previsão com revisão histórica e conferir data anterior, nova data, motivo e autor. Uma consulta retroativa deve respeitar a revisão vigente na data.
- Conferir um parto antes da previsão, no dia e depois, inclusive lançamento retroativo. A diferença é sempre visível. No protótipo, qualquer diferença pede conferência no mesmo passo. A necessidade de um alerta adicional por faixa de dias permanece para homologação.
- Em TE, conferir receptora, doadora e pai do embrião após alteração do catálogo. Em IA, conferir a matriz e o sêmen efetivamente aplicado. Testar tentativa comprovada sem DG prévio, parto avulso, perda, gêmeos e maternidade anterior com cria fora do sítio. Conferir contagem, filiação e encerramento apenas dos fatos correspondentes.
- Repetir envio e simular lançamentos concorrentes para a mesma gestação. Verificar um único parto válido, correção e anulação, tentativa de outro animal ou fora do escopo e usuário somente leitura. Incluir ao menos uma gestação legada com previsão informada e outra com previsão ausente.

## Resultado para a fazenda

| O que a pessoa conhece | Onde registra | O que passa a existir |
|---|---|---|
| Amora teve dois partos antes da compra. Só se conhece Lua. | Em **Novo animal → Datas**, informa 2, escolhe Lua e usa **Incluir parto**. | Um dos dois partos fica identificado. A data de nascimento de Lua é uma referência com sua precisão original. A maternidade genética exige informação própria. |
| Sabe-se de um parto, mas a cria ficou na fazenda de origem. | Pelo mesmo identificador ou por **Informar parto anterior**, no histórico. | Declaração com a referência disponível, inclusive apenas ano, mês ou data desconhecida. O histórico mostra **Cria não cadastrada**. |
| A matriz pariu e existe uma tentativa que explica a gestação. | Em **Registrar parto**, confirma a tentativa e depois preenche **Parto** e **Pós-parto**. | Parto clínico com origem rastreável, previsão e genética disponíveis no preenchimento. Os efeitos operacionais ocorrem ao salvar. |
| A fazenda acompanhou o parto na entrada, mas a tentativa é desconhecida. | Usa **Registrar parto** no cadastro da matriz e preenche o formulário clínico aprovado. | Parto observado com sua data efetiva e com os efeitos clínicos aplicáveis. A origem da tentativa e o material desconhecidos ficam explícitos. Um conflito com gestação aberta exige conferência. |
| Só se conhece a mãe genética da cria. | No cadastro ou na edição da filiação da cria. | Filiação com origem manual. O usuário pode conferir um parto compatível e vincular a cria se também conhece a maternidade gestacional. |

O quarto cenário usa o fato clínico existente. A declaração histórica tem efeitos próprios e pode ser feita antes de existir cadastro da matriz no sistema. A data de entrada de hoje é compatível com um relato sobre a fazenda de origem anos antes.

## Base a reaproveitar

- O formulário compartilhado contém `partosAntesDaEntrada`. O Rebanho salva o animal diretamente. A compra usa `cadastrarTx` ao confirmar a operação. Estender o rascunho dos dois fluxos e manter compatibilidade com os rascunhos já gravados. A #396 está encerrada. [Cadastro compartilhado](https://github.com/somosvira/fazendinha/blob/df61467d/client/src/pecuaria/rebanho/forms/CadastroAnimal.tsx) · [Compra de animais](https://github.com/somosvira/fazendinha/blob/df61467d/server/src/services/financeiro/compra-animais.ts)
- `PartoAnimal` exige data e tipo. Já tem `incluidoSaldoAnterior` e uma relação única com a gestação. `CriaParto.animalId` é único e uma mesma gestação pode apontar para uma tentativa. O serviço obtém a genética de `TentativaReprodutiva.geneticaSnapshot`, verifica o papel da matriz na data e cria as fichas das crias vivas. O contrato de criação recebe `gestacaoId`, mas ainda precisa representar uma tentativa confirmada diretamente e uma cria existente. [Schema](https://github.com/somosvira/fazendinha/blob/df61467d/server/prisma/schema.prisma) · [Serviço de registro](https://github.com/somosvira/fazendinha/blob/df61467d/server/src/services/pecuaria/reproducao/registros.ts) · [Contrato do parto](https://github.com/somosvira/fazendinha/blob/df61467d/server/src/services/pecuaria/reproducao/partos.schemas.ts)
- O histórico, a seção de filiação da ficha geral e o formulário clínico são os destinos da entrega. A #397, ainda aberta, trata da evolução do material genético. Usar as referências já gravadas na tentativa, aceitando cobertura parcial. As issues #409 e #410 estão encerradas e seus controles de parto e pós-parto compõem a referência visual. [#397](https://github.com/somosvira/fazendinha/issues/397) · [#409](https://github.com/somosvira/fazendinha/issues/409) · [#410](https://github.com/somosvira/fazendinha/issues/410)

## Sequência de implementação

A divisão em quatro PRs organiza revisão e dependências. Para disponibilizar a escrita ao usuário, entregar primeiro a leitura do histórico, a proteção contra duplicidade e a conciliação. Durante a integração, os leitores devem aceitar tanto o contrato legado quanto os novos vínculos.

### PR 1 — Persistir a declaração e centralizar a contagem

1. Acrescentar ao schema `pecuaria` uma declaração de parto por matriz, com identidade estável, vínculos opcionais com crias e referência opcional ao parto clínico conciliado. Modelar as crias como relação de um para muitos para que gêmeos identifiquem um único parto. Guardar sítio do registro, origem da informação, precisão da data, observação, autoria, versão e histórico de correções. Quando a data vier da cria, guardar a origem e o caráter estimado. Uma mudança posterior na ficha deve permitir conferir uma divergência.
2. Registrar a relação do evento com o saldo anterior como **incluído**, **adicional** ou **a conferir**. No cadastro da matriz, identificar um dos partos anteriores consome uma unidade do saldo informado. No histórico posterior, tornar explícita essa decisão quando houver dúvida.
3. Centralizar a leitura do total e separar o cálculo operacional de ciclo. Para a ficha, partir do saldo anterior, somar os eventos válidos adicionais e contar cada parto conciliado uma vez. Exibir à parte as contagens a conferir. Para o saldo sem detalhe, descontar os eventos distintos que já o identificam, inclusive os partos clínicos legados marcados com `incluidoSaldoAnterior`. Uma declaração isolada não alimenta indicadores de sucesso de tentativa, último parto clínico, pós-parto, intervalos clínicos ou abertura de lactação.
4. Fazer migration aditiva. Preservar os vínculos comprovados e as marcações de saldo atuais. Uma ficha com saldo 2 e nenhum evento continua com total 2 e duas parcelas sem detalhe. Não criar eventos a partir de um número nem filiação a partir de coincidências. Conferir os contadores por data, ficha, painel, relatórios e consumidores de categoria antes de integrar.
5. Implementar serviço transacional comum para declarar, vincular cria, revisar e conciliar. Validar matriz e cria distintas, cronologia possível, vínculos vigentes, genealogia sem ciclos quando aplicável e escopo de acesso. Distinguir o sítio onde se registra o relato do local histórico do parto, que pode ser desconhecido. Conflitos com outra matriz ou com a genética existente voltam para conferência. Travar matriz e crias em ordem estável, aplicar unicidade nos vínculos ativos e revalidar as duas fontes, inclusive `CriaParto`, dentro da transação. Proteger repetição de envio e edição concorrente.

**Saída verificável** · Identificar Lua leva o saldo sem detalhe de dois para um. O total permanece dois. Uma segunda sessão vinculando Lua não cria outro evento. Gêmeos acrescentam uma unidade ao total quando o parto for adicional.

### PR 2 — Usar o identificador no cadastro e na ficha

1. Inserir o identificador aprovado em **Datas**, junto a **Partos antes da entrada**. Reusar o seletor de animais e seus controles de acesso. A escolha começa vazia. Exibir a data e a precisão vindas da cria. Oferecer o caminho sem cria cadastrada, filiação genética explícita quando aplicável e fonte opcional.
2. **Incluir parto** confirma a declaração e a coloca no rascunho. Mostrar junto à ação que é um relato histórico e que será salvo com o animal. Permitir rever ou remover. **Salvar animal** grava matriz e declarações na mesma transação. Na compra, **Adicionar animal** guarda o rascunho e só a confirmação da operação efetiva a criação. Cancelamento ou falha no último vínculo desfaz o conjunto. Versionar a leitura do cache com lista vazia para rascunhos antigos.
3. Na ficha existente, usar **Informar parto anterior**, o **Histórico de partos** e a área de filiação/crias. Mostrar a origem da data e abrir tanto a cria correta quanto o registro que comprova a relação. Diferenciar a matriz que pariu da mãe genética nas duas fichas. No sentido inverso, ao cadastrar uma cria e selecionar uma mãe ativa, buscar partos compatíveis. Se houver um candidato, pedir conferência. Se a evidência for insuficiente, permitir salvar apenas a filiação manual.
4. Validar no servidor as permissões de cada escrita, inclusive quando a entrada vier do Financeiro. A consulta de candidatas deve respeitar o acesso ao animal. Retornar erro no campo ou item correspondente preservando os demais dados do rascunho.

**Dependência** · PR 1. **Saída verificável** · O mesmo vínculo e a mesma contagem aparecem depois de salvar pelo Rebanho ou confirmar uma compra. O cancelamento da compra deixa matriz, crias e maternidades como estavam.

### PR 3 — Confirmar a tentativa antes do formulário clínico

1. Criar a consulta de contexto por matriz, sítio e data de referência. Pela ficha, fixar a matriz. Na entrada geral, selecionar a matriz primeiro. A consulta deve retornar situação reprodutiva naquela data, gestação conhecida, tentativas válidas compatíveis com o ciclo, previsão disponível e sua origem, tipo de procedimento, protocolo, produto/material, partida e genitores conhecidos. Priorizar a previsão vigente da gestação na data de referência. Se houver apenas a tentativa, apresentar uma estimativa identificada como tal quando a regra de previsão do sistema suportar o caso. Caso contrário, exibir **Previsão não informada**. Conhecer uma data prevista não determina a data efetiva do parto.
2. Mostrar a tentativa para confirmação mesmo com uma única candidata. Com várias, exigir escolha fundamentada. Com nenhuma, oferecer o registro declarado e, para parto de fato acompanhado, o caminho clínico sem tentativa. A confirmação é uma etapa de leitura. Só depois dela abrir o **mesmo formulário de Parto e Pós-parto**, com o contexto confirmado no espaço aprovado. Se a data efetiva mudar e invalidar a escolha, preservar o preenchimento e pedir nova conferência.
3. Estender a escrita clínica com a referência explícita à tentativa confirmada, consistente com `gestacaoId` quando ele existir. Permitir vínculo comprovado com tentativa mesmo sem diagnóstico gestacional registrado. Para dados legados, manter a leitura pela gestação existente. Um índice de unicidade para vínculo clínico válido, aliado à revalidação do caminho legado, deve impedir a reutilização de tentativa. Conferir também anulações e correções.
4. Ao salvar, revalidar situação, cronologia, identidade da matriz, versão dos fatos e disponibilidade da tentativa na transação. Resolver a genética pelo registro do procedimento. Em TE, a matriz gestante é a receptora e a mãe genética vem da doadora do embrião. Em IA ou cobertura, usar os genitores documentados. Produto planejado no protocolo não substitui o material efetivamente utilizado. Dado desconhecido permanece desconhecido.
5. Reusar a rotina clínica e seus efeitos de ciclo, encerramento de gestação vinculada, lactação quando solicitada e elegível, pesagens, ECC e pós-parto. Para o parto observado durante o cadastro, manter os dados em rascunho até existir a matriz na mesma transação. Confirmar o vínculo do parto acompanhado à cria já existente pelo ID quando houver conciliação. Evitar recriar a cria, seu nascimento ou movimentos de estoque do material. Uma gestação em aberto incompatível exige resolução explícita.
6. Conferir todos os chamadores do serviço, inclusive visitas e registros anteriores à mudança. Preservar seus contratos quando já trazem uma origem comprovada. Quando a origem faltar, aplicar a modalidade apropriada. O histórico deve permitir abrir a tentativa salva, respeitando permissões.

**Dependência** · PR 1 para vínculos e contagem. A consulta e a confirmação visual podem ser desenvolvidas em paralelo ao PR 2. O parto acompanhado dentro do cadastro depende da integração dos dois fluxos.

### PR 4 — Conciliar e homologar o percurso completo

- Ao encontrar um relato que pode corresponder ao parto detalhado, apresentar as duas fontes, a cria, a precisão das datas e o efeito na contagem. Coincidência de mês ou ano só sugere candidatos. A confirmação reaproveita a identidade da cria, reúne os registros em um único parto na linha do tempo e preserva a declaração original, autor e data da conciliação. Conflito de doadora exige revisão. Correção ou anulação do parto clínico deve recompor a leitura a partir das evidências ainda válidas.
- Conferir ficha geral, histórico, painel de Reprodução e relatórios contra os mesmos casos. Conferir destinos da busca global, gates e catálogo do builder quando houver variável de relatório afetada. Atualizar o manual e as decisões efetivamente adotadas após a verificação. Anexar as evidências **Depois** ao roteiro de homologação.
- Concentrar a revisão técnica de maior profundidade na migration, nos efeitos clínicos, na conciliação e na concorrência. Os adaptadores, os controles que reproduzem o mockup e os testes de apresentação podem ser executados separadamente após estabilizar os contratos.

## Aceite e testes de regressão

| Cenário | Resultado esperado |
|---|---|
| Dois partos anteriores, só Lua conhecida | **1 de 2 identificados**, total 2. O nascimento estimado de Lua mantém essa qualificação. |
| Parto sem cria, referência anual, mensal ou desconhecida | Histórico mostra a precisão disponível e **Cria não cadastrada**. Nenhum nascimento, baixa, mudança de gestação ou lactação por relato. |
| Compra em rascunho, falha ao confirmar e reenvio | Nenhuma escrita parcial. Após confirmação bem-sucedida, uma matriz e um conjunto de vínculos. |
| Filiação isolada, receptora de TE e gêmeos | A área genética mostra os genitores sustentados por evidência. A receptora continua acessível no histórico. Duas crias do mesmo parto contam uma vez. |
| Ficha da matriz, entrada geral e alteração da data efetiva | Matriz fixa pela ficha e selecionável pela entrada geral. Outra matriz, tentativa anulada, já usada ou incompatível é recusada. A troca de data conserva o rascunho para reconferência. |
| Tentativa única, várias, nenhuma e ausência de DG | Escolha explícita, sem seleção pela mera proximidade temporal. Não se fabrica DG. A falta de previsão ou genitor fica visível. |
| Registro com tentativa e registro observado na entrada | A previsão não substitui a data efetiva. Testar nascimento, aborto e natimorto, efeitos de ciclo e lactação, ECC e pesagens pelas regras vigentes. Cancelar antes de salvar preserva o estado anterior. |
| Declaração seguida de parto detalhado, inclusive conciliação com saldo anterior | Uma linha lógica e uma contagem, mesmo animal, ambas as origens consultáveis. Correção, anulação, repetição da requisição e duas sessões gravando o mesmo vínculo não duplicam o fato. |
| Animal de outro sítio, perfil sem permissão e legado | Servidor recusa acesso indevido. Animal antigo, saldo sem detalhe e parto ligado só por gestação continuam legíveis. |

Testar regras puras, contratos da API, transações e interação do formulário. Repetir o roteiro manual em desktop e celular com as entradas do Rebanho, da compra e da Reprodução. Usar a base local autorizada e fixtures isoladas para as integrações cabíveis. A conclusão da issue depende de comparar os resultados e efeitos no sistema real com o mockup e o roteiro de aceite.


## Verificação da implementação local

A migration foi ensaiada no PostgreSQL local com reversão da transação. A declaração e o reenvio conservaram o saldo de entrada. A conciliação de um parto por TE reutilizou a cria, aplicou a genética da doadora e encerrou a gestação vinculada. O roteiro visual verificou cadastro e parto no desktop e no celular com respostas simuladas da API.
