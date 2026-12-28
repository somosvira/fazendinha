# Central de relatórios

A central abre em `/relatorios`. **Modelos** reúne os relatórios do sistema por eixo. Clique em um modelo para consultar o resultado no sítio ativo. **Personalizar** abre o mesmo editor de **Criar do zero**. A edição recolhe o menu principal temporariamente. No celular, **Campos** abre o seletor em tela cheia.

O [inventário de campos](relatorios-campos.md) organiza as 99 fontes por eixo nos dois modos financeiros. A central oferece até 1.387 campos em 98 fontes no modo Contas e até 1.366 em 97 fontes no modo Gastos. A unidade da contagem é o par de fonte e campo. O conjunto dos dois modos reúne 1.402 pares. Há 15 eixos disponíveis para criação, inclusive os que ainda não têm um modelo do sistema.

A busca também aceita o nome ou número de uma variação. Por exemplo, **Baixas por abate** abre com o filtro de abate. A estrela e o link guardam a variação escolhida. Em **Meus relatórios**, **Compartilhados**, **Favoritos** e **Emissões** a busca considera as páginas já carregadas. Use o botão no fim da lista para incluir a próxima página. Os links diretos continuam disponíveis para itens mais antigos, conforme a autorização atual.

## Como montar um relatório

1. Comece por **Rebanho**, **Animais ativos na data de corte**, **Brinco**. Cada linha representa um animal ativo no corte. O menu de informação de um campo indica a fonte, a unidade e as restrições conhecidas.
2. Busque **Leite por dia medido**, escolha o volume em litros e abra o cabeçalho da coluna. Escolha **Média** para considerar apenas os dias com medição. Outros resumos disponíveis são último valor informado, quantidade de valores preenchidos, soma, mínimo e máximo, conforme o tipo. O último valor é determinado por campo. Dois campos podem ter sido preenchidos em dias diferentes. Na ausência de uma data de referência, o motor usa o primeiro valor informado na ordem da fonte.
3. Adicione o valor de um componente de custo, quando autorizado. Confira a origem e o que está incluído no período. Para uma linha por evento, use **Ajustar linhas**. Um total por animal pode aparecer em mais de uma linha de evento. Nas colunas com **Soma**, o total abaixo da tabela conta cada animal uma vez em todas as páginas filtradas. O mesmo total acompanha o CSV e a impressão.
4. Selecione **Saldo em estoque**. Como o saldo é por produto, o editor oferece uma segunda tabela. A mesma regra vale para uma despesa geral sem alocação individual. A seleção de seção permite continuar editando qualquer tabela.
5. Arraste os cabeçalhos ou use as setas em **Selecionados** para reorganizar. Ajuste título, ordenação, filtros e período. Os filtros da mesma seção são cumulativos. Critérios de um histórico agregado se aplicam ao valor já resumido. O período relativo acompanha o dia da reabertura. Datas digitadas são fixas. Fontes de posição atual aparecem identificadas e não recebem o recorte de período. A igualdade de texto diferencia identificadores como `001` e `1`. Os filtros de data usam o dia civil exibido em São Paulo, preservando o instante para ordenar registros do mesmo dia.
6. **Salvar modelo** guarda a definição por usuário e sítio. A opção inicial é **Somente eu**. Compartilhar inclui o nome, a finalidade e os filtros. Apenas o autor altera o original e pode retirar o compartilhamento. Outro leitor pode salvar uma cópia própria.
7. Para incluir um gráfico, use **+ Gráfico** na tabela. Escolha o tipo, o campo do eixo horizontal, o cálculo e até quatro campos em **Valores**. Clique em **Aplicar gráfico** para ver a prévia acima da tabela. **Editar** permite ajustar ou remover esse gráfico. Se quiser reutilizar a configuração, salve o modelo novamente.
8. Em **Gerar relatório**, escolha **Excel editável**, **PDF** ou **CSV**. Para baixar em outro momento, use **Guardar em Emissões**. As quatro opções guardam o resultado completo para o autor. Reabrir um modelo consulta os dados atuais. Reabrir uma emissão recupera os números e os pontos do gráfico na data da execução. Cada novo download de uma emissão verifica novamente as permissões.

### Precisão dos valores e área do sítio

Em **Análise de resultados**, a igualdade aceita ponto ou vírgula em medições numéricas. Por exemplo, `7,1254` encontra a mesma medição que `7.1254`. As opções de texto preservam os zeros à esquerda. Custos médios e valores unitários exibem até quatro casas decimais. Totais em reais usam centavos.

Em **Produção de arrobas e desfrute**, selecione um sítio e informe a área total em hectares no período da consulta. **Todos os sítios** mostra a produção de cada sítio e deixa em branco a área e a produção por hectare.

### Exemplo de produção de leite

Em **Leite · ordenhas**, inclua **Data operacional** e **Volume total (L)**. Para acompanhar o volume diário, selecione **Linha**, use a data no eixo, agrupe por **Dia** e escolha **Soma** do volume total. Cada ponto soma as ordenhas com volume registrado naquele dia. Para comparar o volume com o leite comercial, selecione também **Leite comercial (L)**. Use **Mês** para ver a evolução mensal. A média é calculada sobre os valores preenchidos da tabela, por exemplo, litros por ordenha.

Quando a fonte da ordenha é geral, o total usa a medição geral. Se ela estiver ausente, o volume fica em branco mesmo que existam controles individuais. Para acompanhar esses controles, escolha **Leite por dia medido**, **Data do controle** e **Leite (L/dia)**. Essa série considera os animais com medição elegível e lactação comprovada. Ela pode cobrir apenas parte da produção do dia.

Cada tabela aceita até quatro gráficos de linha, colunas ou área. O gráfico reúne todas as páginas com os filtros aplicados. Cada eixo usa uma coluna da própria tabela e cada série pode vir de qualquer fonte vinculada nessa tabela. Dados de tabelas independentes têm gráficos separados. O servidor valida os campos pelo catálogo autorizado. Uma mudança de posição mantém o vínculo entre a coluna e o gráfico. Edite ou remova os gráficos que usam uma coluna antes de excluí-la ou mudar como ela resume um histórico.

- Datas aceitam dia, mês ou ano em ordem cronológica. Uma linha sem valor no eixo fica fora dos grupos e aparece na contagem de ausências.
- Soma, média, mínimo e máximo aceitam números e preservam o zero. Contagem aceita qualquer tipo e considera valores preenchidos, inclusive o próprio campo do eixo. Uma medida de histórico vinculado entra uma vez por animal em cada grupo.
- O limite é de 500 grupos por gráfico. Se o recorte ultrapassar esse limite, ajuste o período, os filtros ou o intervalo entre pontos.

### Arquivos da emissão

- O **Excel** contém uma aba editável por tabela, filtros e cabeçalhos fixos. Datas e números mantêm seus tipos. Quando há gráficos, a aba **Gráficos** contém gráficos nativos ligados aos resumos editáveis logo abaixo deles. A edição das linhas nas abas de dados é independente. Os totais e resumos refletem os critérios da emissão, incluindo a contagem de históricos por animal.
- O **PDF** inclui período, critérios, gráficos, tabelas e notas em A4. Para controlar o uso de memória do navegador, cada PDF aceita até 500 páginas. Se ultrapassar o limite, a emissão permanece salva e permite baixar o Excel completo. O navegador também permite imprimir a emissão. O PDF e a impressão do navegador dividem tabelas largas em blocos e repetem o número da linha e a primeira coluna.
- O **CSV** contém os dados das tabelas. Se houver falha ao criar um arquivo, baixe a emissão já salva sem criar outra.

A visão de todos os sítios separa as operações por origem. Cada cadastro global, incluindo genitores, materiais, dietas, etapas e tipos de exame, aparece uma única vez. A mesma regra vale para as posições do estoque único. Se os sítios mudarem de ordem ou a sessão mudar de titular com a tela aberta, a central pede uma nova abertura antes de consultar ou gravar. Escolha um sítio para salvar, compartilhar ou emitir. Os favoritos e modelos do antigo editor de Pecuária dependem do navegador e da combinação de pessoa e sítio. Para migrar um modelo local, abra-o e salve a sua versão na central. O aplicativo instalado mantém o recorte de Financeiro e Estoque e a consulta financeira anterior. A central completa é acessível pelo navegador, inclusive no celular. Os links anteriores de edição apontam para o novo editor. Quando algum filtro especializado não tem tradução, a consulta aguarda revisão explícita. As consultas especializadas e os PDFs anteriores continuam disponíveis.

## Catálogo, regras e permissões

- [Rotas da central](../server/src/routes/relatorios.ts) e [serviço de escopo](../server/src/services/relatorios/central.ts) exigem sessão pessoal ativa. O servidor resolve o sítio pelo mecanismo da aplicação e recalcula o catálogo a cada chamada. O navegador envia definições validadas por schema estrito. Alterar a URL ou a definição não habilita uma fonte.
- [Pecuária](../server/src/services/relatorios/pecuaria.ts) incorpora as 34 fontes do catálogo anterior e campos da busca de animais. A cópia estática de metadados tem teste de sincronismo. Para regenerar, em `server/`, execute `pnpm exec tsx --tsconfig ../client/tsconfig.json src/services/relatorios/pecuaria-gerar.mjs`. As demais fontes são declaradas nos provedores do servidor.
- [Outros módulos](../server/src/services/relatorios/modulos.ts) aplicam as áreas, abas e ações. Estoque físico pode ser consultado com Pecuária ou Financeiro. Valores de estoque dependem de Financeiro e `verValores`. Os vínculos com animais dependem de Pecuária. Administração depende de `gerenciarAcessos`.
- Os relatórios financeiros respeitam a aba `relatorio`, `verValores` e as permissões específicas de cada origem. Contas e extratos dependem de `caixinha` e do modo Contas. Os dados cadastrais bancários exigem também `cadastros`. Em Gastos, o banco de referência é o texto do lançamento no Balanço. No consolidado misto ficam indisponíveis as fontes específicas de cada modo. Fichas de pessoas e folha seguem a visibilidade individual. O uso de dados salariais em outras análises financeiras exige a permissão adicional de análise salarial.
- O [motor de consulta](../server/src/services/relatorios/consulta.ts) confere as fontes, colunas, funções, índices de ordenação e filtros antes da leitura. Modelos inacessíveis são omitidos por inteiro. As emissões exigem `exportar`, o mesmo autor, sítio e modo financeiro, os acessos originais e a disponibilidade atual dos campos. Uma revogação pode bloquear a emissão mesmo que a coluna ainda exista. Cada download e impressão volta ao servidor.
- Só entram variáveis de negócio declaradas com uma fonte e um significado. Credenciais, tokens, conteúdo de anexos, rascunhos internos, objetos JSON brutos e identificadores protegidos não viram colunas genéricas. Alguns identificadores de negócio são selecionáveis. Para incluir novas variáveis, publique os metadados e a projeção na fonte correspondente e teste tanto o acesso permitido como o revogado.
- A [migration da central](../server/prisma/migrations/20261223190000_central_relatorios/migration.sql) cria tabelas distintas para modelos versionados e emissões. A atualização verifica a versão, o autor e o sítio. O cliente envia uma chave de repetição para a criação de modelos e emissões. Uma nova tentativa da mesma criação recupera a versão inicial intacta do modelo ou a emissão já gravada. Reutilizar a mesma chave com outra definição retorna conflito.

## Alcance dos modelos

Dos 59 relatórios do sistema de origem, 35 têm modelo e 7 têm variação selecionável no resultado. Outros 17 permanecem pendentes. O modelo 1007 ficou disponível porque o cadastro atual distingue contas correntes, agência, instituição e número sob permissão. As análises históricas 1000 e 1029 continuam pendentes de validação das unidades. Os dados operacionais de qualidade já podem ser consultados no editor.

Os recortes adaptados preservam apenas a pergunta indicada pelo novo título. As [regras dos modelos documentais e calculados](pecuaria/relatorios-documentais.md) descrevem condições e limitações, incluindo a desmama documentada, o protocolo e touro, a persistência de lactação e o cálculo de arrobas. Conferir os parâmetros e os resultados com amostras da fazenda antes do aceite operacional. Uma fonte vazia significa que a consulta não encontrou registros elegíveis. Uma célula sem valor não equivale a zero.

## Desempenho e verificação

A interface cancela prévias obsoletas e aguarda uma pausa nas alterações. Alterar um título ou confirmar um período sem mudanças mantém a página e a prévia. A biblioteca carrega até 12 registros por vez de cada acervo e pode trazer um item adicional aberto por link. O histórico carrega as linhas apenas ao abrir a emissão. O servidor lê cada fonte uma vez por sítio e consulta, resume históricos por identificador de animal, filtra e ordena antes de projetar as colunas da página. As posições da fazenda são deduplicadas no consolidado. A conta de eventos considera valores preenchidos. Uma chave individual ausente fica sem vínculo.

Cada seção aceita até 200 colunas e 50 filtros. Uma definição comporta até 40 seções. A prévia aceita até 100 linhas por página. O limite por fonte é de até 100 mil registros, sujeito a restrições menores da consulta de origem. A entrada por sítio comporta até 2 milhões de células. A prévia e a emissão têm limites de 1 milhão de células de saída e 8 MB de tabelas serializadas por resposta. A estimativa de trabalho da consulta inteira é limitada a 10 milhões de operações. Inclui leituras por seção, filtros, somas, agrupamentos de gráficos, ordenação e histórico resumido. Cada ponto consome uma célula de eixo e uma por medida. O motor reaproveita até 200 mil resumos por sítio com a mesma fonte, campo, animal e cálculo. O filtro de período de custos é aplicado no banco, preservando todos os participantes dos rateios elegíveis. O servidor rejeita recortes incompletos ou acima dos limites. Algumas origens ainda carregam páginas em memória. A emissão é síncrona e usa o banco para preservar o resultado. O navegador monta o Excel e o PDF em um Web Worker e encerra a tarefa ao sair da emissão. O processamento em segundo plano no servidor para emissões maiores, uma leitura transacional única entre todas as origens e a medição de carga em ambiente equivalente ao publicado continuam pendentes.

Na revisão local, os três sítios de teste foram consultados de 01/01/2026 a 24/12/2026 com acesso amplo. Em cada sítio no modo Contas, foram executadas 42 combinações de modelos e variações e 98 consultas das fontes com todos os seus campos. Em Gastos, foram 41 e 97. As 418 chamadas validaram a resposta e a estrutura das tabelas. Houve dados em 55 das 125 execuções de modelos e em 108 das 293 consultas de fontes. O teste de cadastros globais com oito seções foi feito separadamente. A equivalência histórica das fórmulas exige conferência independente.

### Conferência de ponta a ponta em desenvolvimento

O [roteiro executável](../server/scripts/qa-central-relatorios.ts) usa a aplicação Hono, o middleware de sessão, o catálogo, as definições do cliente e os arquivos reais em memória. Exige a base local `fazendinha_seedatev3` em `127.0.0.1` com as migrations aplicadas, pelo menos dois sítios ativos e mais de um animal ativo no principal. Use as variáveis do servidor local com `NODE_ENV=test` e `DATABASE_URL` sem parâmetros. A partir da raiz, execute `pnpm --dir server exec tsx --tsconfig ../client/tsconfig.json scripts/qa-central-relatorios.ts 2026`.

O roteiro cria três contas de teste, sessões, um modelo e uma emissão. No final, inclusive em caso de asserção, remove somente os registros criados por essas contas. Confere privacidade, compartilhamento, versão concorrente, reenvio, restrições por permissão e sítio, gráficos paginados, históricos por animal e tabelas globais. Valida a estrutura de cada modelo e fonte de cada sítio e gera Excel e PDF em memória. A conferência visual no navegador e a validação dos indicadores pela fazenda são etapas separadas.

Para atualizar o inventário dos dois modos a partir dos provedores, execute `pnpm --dir server exec tsx src/services/relatorios/inventario.mjs` na raiz. Acrescente `--check` para verificar a sincronização sem regravar o documento.

Os testes estão em [serviços](../server/src/services/relatorios/), [rotas](../server/src/routes/relatorios.test.ts) e [interface](../client/src/relatorios/CentralRelatorios.test.tsx). Confira também a navegação, a busca global e as consultas anteriores ao alterar a central.

## Destino dos 59 relatórios do sistema de origem

A identificação preserva a correspondência com o catálogo do IDEAGRI. A central só mostra modelos e variações disponíveis para o perfil e o sítio. Os demais seguem aqui para orientar a validação. Não foram importados modelos pessoais do IDEAGRI.

| ID | Eixo de origem | Relatório original | Uso no Terrano ou condição para liberar |
|---:|---|---|---|
| 1001 | Rebanho | Lista p/ coleta de pesagens e medidas dos animais | **Modelo** · Ficha de coleta de peso |
| 1014 | Rebanho | Lista de medidas lançadas para os animais | **Modelo** · Medidas dos animais |
| 1017 | Rebanho | Lista de pesagens lançadas para os animais | **Modelo** · Histórico de pesagens |
| 64 | Rebanho | Acompanhamento do rebanho | **Modelo** · Acompanhamento do rebanho |
| 1051 | Rebanho | Acompanhamento da sobrevivência | **Modelo** · Sobrevivência por idade |
| 1004 | Rebanho | Lista completa de animais vivos | **Modelo** · Animais ativos |
| 1002 | Rebanho | Lista completa de animais baixados | **Modelo** · Animais baixados |
| 1003 | Rebanho | Lista completa de animais vendidos | **Variação** · Baixas por venda em Animais baixados |
| 1011 | Rebanho | Lista de grupos cadastrados | **Modelo** · Lotes por sítio |
| 63 | Rebanho | Análises avançadas de desmama | **Modelo** · Desmamas documentadas |
| 1033 | Rebanho | Acompanhamento de peso e crescimento | **Variação** · Peso observado por idade em Histórico de pesagens |
| 1040 | Rebanho | Consolidado do rebanho quantitativo | **Pendente** · Exigir saldos e movimentos por grupo sem identificação individual e conferir o saldo final após entradas, saídas e transferências. |
| 60 | Reprodução | Avaliação da situação reprodutiva | **Modelo** · Situação reprodutiva |
| 1046 | Reprodução | Agenda de atividades: programação IATF/TETF | **Modelo** · Agenda de IATF e TETF |
| 1153 | Reprodução | Ficha de protocolo IATF | **Modelo** · Ficha de protocolo IATF |
| 1028 | Reprodução | Perda de prenhez | **Modelo** · Perda de prenhez |
| 1031 | Reprodução | Acompanhamento individual de matrizes leiteiras | **Modelo** · Histórico da matriz leiteira |
| 1041 | Reprodução | Distribuição de concepção por dias pós parto | **Modelo** · Concepção após o parto |
| 1057 | Reprodução | Período de serviço | **Modelo** · Período de serviço |
| 1042 | Reprodução | Taxa de concepção concatenada | **Modelo** · Concepção por protocolo e touro |
| 1043 | Reprodução | Análise consolidada programação IATF/TETF | **Modelo** · Execução de IATF e TETF |
| 1038 | Reprodução | Avaliação FIV/TE | **Modelo** · Resultados das transferências |
| 1064 | Reprodução | Eficiência na produção de embriões | **Variação** · Desfechos das transferências em Resultados das transferências |
| 1052 | Reprodução | Lista de doadoras por pool | **Pendente** · Exigir identificação do grupo de coleta e listar todas as doadoras vinculadas ao grupo, sem deduzi-las de transferências isoladas. |
| 1008 | Sanidade | Lista de doenças lançadas para os animais | **Modelo** · Ocorrências sanitárias |
| 1010 | Sanidade | Lista de exames lançados para os animais | **Modelo** · Exames realizados |
| 65 | Sanidade | Análise de resultados de exames | **Modelo** · Análise de resultados |
| 61 | Sanidade | Prevalência de mastite clínica | **Variação** · Ocorrências de mastite em Ocorrências sanitárias |
| 1009 | Sanidade | Lista de exames cadastrados | **Modelo** · Catálogo de exames |
| 1013 | Sanidade | Lista de medicamentos aplicados nos animais | **Modelo** · Aplicações por animal |
| 1055 | Sanidade | Atestado de teste de Brucelose e Tuberculose | **Variação** · Conferência de testes em Exames realizados |
| 1012 | Produção de leite | Lista de lactações | **Modelo** · Lactações |
| 1034 | Produção de leite | Projeção de matrizes em lactação | **Modelo** · Projeção de vacas em leite |
| 1053 | Produção de leite | Persistência de lactação | **Modelo** · Persistência de lactação |
| 1039 | Produção de leite | Produção total de leite | **Pendente** · Liberar totais diários e mensais após registrar volumes da fazenda, distinguindo destinações e evitando substituir totais por controles individuais. |
| 1000 | Qualidade do leite | Lista de análises de leite | **Pendente** · Validar animal, data, parâmetros e unidades de cada análise arquivada, identificando a fonte documental e preservando valores ausentes em branco. |
| 1029 | Qualidade do leite | Historico individual - qualidade do leite | **Pendente** · Ordenar por vaca e data as análises históricas validadas e ocorrências documentadas, identificando cada fonte e separando unidades incompatíveis. |
| 1044 | Qualidade do leite | Impacto da CCS individual na CCS total | **Pendente** · Exigir CCS e volume documentados da mesma vaca na mesma data para calcular o impacto ponderado, informando as exclusões. |
| 1050 | Produção de carne | Estoque de rebanho por categoria de @ | **Modelo** · Rebanho por faixa de peso |
| 62 | Produção de carne | Produção de arrobas(@), taxa de desfrute e arrobas produzidas por hectare (ha) no período | **Modelo** · Produção de arrobas e desfrute |
| 1049 | Produção de carne | Fechamento de produção de @ | **Variação** · Baixas por abate em Animais baixados |
| 1027 | Financeiro | Curva ABC | **Modelo** · Curva ABC de despesas |
| 1006 | Financeiro | Lista de centros de custos cadastrados | **Modelo** · Centros de custo |
| 1026 | Financeiro | Movimentação financeira por conta gerencial | **Modelo** · Gastos por categoria |
| 1007 | Financeiro | Lista de contas correntes cadastradas | **Modelo** · Contas correntes cadastradas. Disponível no modo Contas com acesso a cadastros bancários. |
| 1045 | Financeiro | Posição consolidada por conta corrente | **Pendente** · Conferir a posição por conta na data escolhida com saldo inicial e movimentos registrados, distinguindo pagamento de compensação. |
| 1059 | Financeiro | Extrato bancário consolidado por documento | **Pendente** · Exigir vínculo entre movimento e documento principal e conferir o valor consolidado sem duplicações por anexos ou parcelas. |
| 1061 | Financeiro | Extrato bancário (múltiplas contas) | **Pendente** · Conferir saldos inicial, acumulado e final por conta selecionada, distinguindo pagamento de compensação e respeitando permissões de folha. |
| 1016 | Financeiro | Lista de patrimônios cadastrados | **Pendente** · Listar cada bem pelo número patrimonial após cadastro individual, distinguindo bens baixados e itens de estoque. |
| 1025 | Financeiro | Acompanhamento do planejamento financeiro | **Pendente** · Comparar orçamento de caixa e valores realizados no mesmo período após registrar o planejamento e as liquidações correspondentes. |
| 1036 | Financeiro | Acompanhamento do planejamento econômico | **Pendente** · Comparar metas econômicas e custos por atividade no período de competência, preservando a distinção entre competência e pagamento. |
| 1155 | Financeiro | Conferência do Livro Caixa (LCDPR) | **Pendente** · Conferir os vínculos entre imóvel, participante, documento e lançamento contra um exemplar validado do Livro Caixa antes de liberar a consulta. |
| 1030 | Custos | Apuração de custos | **Modelo** · Custos diretos identificados |
| 1063 | Custos | Análise econômica de apropriações de itens de custo | **Variação** · Consumos por item em Custos diretos identificados |
| 66 | Custos | Custo por animal | **Pendente** · Liberar custo por animal após vincular valores às atividades do período, identificando os lançamentos sem valor atribuído. |
| 1037 | Custos | Levantamento de custos | **Pendente** · Confirmar a finalidade em exemplar original e, se patrimonial, exigir vínculo entre bem, custo e conta gerencial antes da liberação. |
| 1032 | Estoque | Mapa de saídas diretas | **Pendente** · Exigir compras documentadas para uso direto sem entrada em estoque, separando materiais de serviços e excluindo consumos de saldo existente. |
| 1015 | Administração | Lista de níveis cadastrados | **Modelo** · Papéis e permissões padrão |
| 1047 | Clima | Acompanhamento de dados de clima | **Pendente** · Exigir medições por propriedade e data para conferir chuva acumulada, extremos e médias mensais, distinguindo ausência de medição de zero. |
