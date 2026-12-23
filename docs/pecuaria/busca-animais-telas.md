# Busca de animais nas telas da Pecuária

Este roteiro registra a revisão das integrações do buscador avançado do rebanho e os cenários para homologação. A referência é a árvore de staging com o porte isolado da busca. As consultas operacionais conservam seus endpoints, filtros, regras de escrita e critérios de elegibilidade próprios. As recomendações de ampliação abaixo exigem avaliação do contrato de cada fluxo.

## Matriz de integrações e homologação

| Tela e ação | Aplicação da busca | Restrições e resultado esperado |
| --- | --- | --- |
| Cabeçalho, **Buscar animal** e Ctrl/⌘ Shift K | Consulta geral | Somente consulta, respeitando sítio e permissões. Uma ficha pode ser aberta pelo identificador e sítio autorizados. |
| Rebanho → Lotes → **Movimentar animais** (`ListaLotes`) | Seletor múltiplo compartilhado | Animais ativos no escopo da consulta. Selecionar em páginas diferentes ou usar **Selecionar os N encontrados** (até 1.000 no conjunto) e confirmar abre o formulário de movimentação com os IDs escolhidos. Cancelar preserva a página. |
| Rebanho → Lotes → ficha → **Trazer animais** (`DetalheLote`) | Seletor múltiplo compartilhado | Excluir o lote de destino da pesquisa e da revalidação. A seleção de todos os resultados conserva esse recorte. O destino fixo continua sendo o sítio/lote da ficha. A movimentação exige confirmação própria. |
| Sanidade → Agenda → **Novo ciclo** (`FormRodada`) | Seletor múltiplo compartilhado | Sítio e data do ciclo, ativos, ambos os sexos e até 100 animais. O calendário continua sendo conferido pelo servidor. A seleção não executa o protocolo. |
| Sanidade → Agenda → ciclo → **Adicionar participantes** (`FormRodada`) | Seletor múltiplo compartilhado | Até 100 animais ativos no escopo atual do sítio do ciclo. A adição admite início individual diferente, inclusive animal que entrou depois do começo do ciclo. O servidor deve conferir o sítio na data de cada participante. |
| Reprodução → Protocolos → Programar → Animais (página guiada) | **Buscar no rebanho** ao lado de **Selecionar animais** (`SelecaoAnimaisProgramacao`) | Fêmeas ativas no sítio e data informados, até 100. Ao aplicar, a prévia do planner recebe somente os IDs escolhidos, conserva sua ordem e retorna identidade/avisos de aptidão para a programação. Rejeição por ID ausente conserva o grupo anterior. |
| Reprodução → Protocolos → **Selecionar animais** | Seletor clínico existente | Conserva os critérios do planner, filtros salvos, datas e avisos de aptidão. A alternativa de busca de rebanho conserva seus critérios. |
| Reprodução → protocolos no modal legado, inclusive adicionar participantes e indicação pós-DG | Lista operacional própria (`Iatf`) | Preserva a população já carregada e a pesquisa local. A adição tem limite de 100 e a preparação inicial oriunda do DG pode conservar grupo maior. |
| Ficha animal → Filiação → Animal da fazenda (`FormFiliacao` / `CampoGenitor`) | Busca rápida e opção avançada de seleção única | Mãe/fêmea, pai/macho; animais baixados podem ser genitores. Excluir o próprio animal. O formulário continua exigindo seleção explícita ou genitor desconhecido. |
| Novo animal e Material genético → mãe, pai, touro, doadora (`CadastroAnimal` / `FormMaterialGenetico` / `SeletorGenitor`) | Seletor compacto de genitor | Preservado o seletor compacto com fonte de animais da fazenda ou genitores externos, sexo, sítio, baixados, confirmação única e retorno de foco. O cadastro já pode estar num diálogo elevado, inclusive na compra de animais em Financeiro. A integração avançada adicional exigiria substituir o seletor e garantir a camada/foco dos diálogos envolvidos. |

Em consultas com escrita posterior, conferir se o animal selecionado permanece correto após filtrar por nome, categoria ou situação, mudar página, ajustar sítio/data, fechar com Esc e confirmar novamente. A autorização de registro pertence ao formulário e ao servidor. Uma busca não deve registrar fatos automaticamente.

## Outras telas com busca ou seleção de animais

O inventário inclui os consumidores de `BuscaAnimal`, `SeletorAnimais`, `DialogoBuscaAnimais` e as consultas independentes a animais e candidatos no módulo. Há seletores com contratos que representam uma população operacional específica e consultas de registros vinculados a um animal.

| Tela / componente | Avaliação |
| --- | --- |
| Rebanho → Animais (`ListaAnimais`) | A lista pesquisa, filtra, ordena e mantém seleção para movimentação, pesagem e sanidade. Manter os filtros aplicados, a URL e a seleção da própria página. A incorporação futura de novos critérios exige contrato de paginação e seleção coletiva. |
| Ficha do lote → aba de animais ativos/baixados | Preservar o recorte da ficha e suas ações. A ação de trazer de outro lote já usa o compartilhado. |
| Pesagem coletiva; aplicações, exames e protocolos coletivos acionados em Animais | O grupo vem da seleção explicitamente aplicada na lista. A pesagem e os formulários trabalham com esses IDs. A busca de rebanho é pertinente na escolha inicial do grupo. |
| Sanidade → ocorrência, exame ou protocolo individual (`FormFatoSanitario`) e aplicação individual (`FormAplicacaoAnimal`) | Candidatos a uma opção avançada de seleção única, com a data do fato e o sítio histórico compatíveis e preservação do animal fixo. Atualmente a busca simples seleciona um animal e a ficha confere seu contexto. |
| Sanidade → Tarefas, Rodadas, Cuidados, Ocorrências, Exames, Protocolos e Carências (`Sanidade`, `AgendaCuidados`, `AgendaRodadas`) | A busca filtra fatos e ciclos, podendo envolver localizações históricas. Os endpoints e a seleção de contexto são próprios da Sanidade. |
| Sanidade → procedimentos de serviço (`GerenciarProcedimentosServico`); aplicação de serviço | A consulta localiza registros e animais vinculados ao serviço. Preservar elegibilidade e vínculos; a identificação de animais já selecionados segue no formulário de aplicação. |
| Reprodução → Animais e acompanhamentos / histórico / filas / agenda (`Reproducao`, `ManejoReprodutivo`, `AcompanhamentoReprodutivo`) | Consultas com estados reprodutivos, fila, data e escopo próprios. O filtro de identidade conserva seu endpoint e URL. A pesquisa geral é adequada para localizar fichas. |
| Reprodução → Partos previstos, pós-parto e indicadores (`PartosPrevistos`, `PartosPosParto`, `DetalhesIndicadoresVisuais`) | Consultas de matrizes/partos e da base analítica em certo período. Preservar recorte de origem; um animal pode pertencer ao histórico mesmo após mudança de sítio ou baixa. |
| Reprodução → Parto / identificar cria existente (`IdentificarParto`, `SeletorCria`) | Seleção de cria com impedimentos de duplicidade, nascimento/data estimada e identidade da matriz. Manter o seletor que aplica as restrições específicas. |
| Reprodução → registrar parto (`RegistrarPartoConferido`) | Seleção da matriz no painel de candidatos de parto. A lista possui contexto de gestação. |
| Reprodução → monta natural / exposições (`Exposicoes`, `FormReproducao`) | Seleção de touro e genitores com sexo e disponibilidade no período, incluindo histórico e/ou origem externa. Manter os contratos de origem; a busca avançada pode complementar a identificação de touro interno quando reconciliada com a data da operação. |
| Visitas → seleção livre, modelos, inclusão manual e revisão (`SelecaoLivreVisita`, `FormAtividadeVisita`, `PlannerVisita`, `ListaAnimaisVisita`) | A seleção usa a data e o sítio da visita, critérios lógicos, atividades compatíveis, exclusões e inclusões manuais. A consulta forma grupos com prévia de procedimentos/motivos. Priorizar o fluxo clínico; uma extensão avançada deveria produzir IDs que retornam à prévia da visita. |
| Protocolos → participante, fila ou execução (`ParticipacoesProgramacao`, `EditorExecucaoClinica`, `EditorExecucaoManejo`, `ExecutarEtapa`, `ProtocolosAnimal`) | Operam sobre participantes/tarefas existentes ou animal fixo. A busca local mantém o recorte da programação em vez de ampliar a população. |
| Bezerreiro → Regularizar participação (`RegularizarParticipacao`) | Somente animais ativos e localizados no lote do perfil, sítio e início comprovados no histórico. Preservar o recorte e a conferência da localização. |
| Bezerreiro → Colostragem / selecionar matriz ou cria (`SelecaoColostro`) | Candidatos conferidos por parto/cria, data e origem de colostro. Manter o seletor e a verificação de vínculo. |
| Produção → Ordenhas gerais, controle individual, secagem e confirmação de grupos (`Leite`, `ControleIndividualConsolidado`, `ConfirmacaoGruposLeite`) | A busca localiza animais/medições no contexto de ordenha, grupo, sítio e período. A seleção do conjunto permanece no domínio do leite. |
| Produção → Qualidade / amostra e destinos individuais (`QualidadeLeite`, `UIDestinosLeite`) | Usam candidatos a partir da origem de produção e do saldo na data. A seleção depende da elegibilidade operacional. |
| Relatórios → contexto por animal (`ContextoRelatorio`, `RelatoriosComplementares`) | Lista escopada ao sítio da consulta, incluindo histórico quando requerido, e pesquisa dos dados retornados pelo relatório. Uma pesquisa avançada requer preservar o acesso histórico definido pelo relatório. |
| Alertas → participantes; ficha animal, edição de peso, lactação, sanidade e demais registros com animal fixo | As ações já identificam um registro ou animal. As buscas locais eventualmente existentes consultam registros vinculados. |

## Cenários transversais para revisão manual

1. Com permissão de leitura, consultar animais do sítio ativo e em Consolidado. Confirmar a abertura da ficha esperada e os caminhos permitidos. Repetir com usuário sem escrita, com os comandos de registro indisponíveis.
2. Em cada seletor múltiplo, selecionar dois animais em páginas diferentes, refinar os filtros, conferir os escolhidos no rodapé, remover apenas um, cancelar e reabrir. Usar **Selecionar os N encontrados** com várias páginas e conferir que o conjunto anterior é conservado, sem duplicar animais. A operação deve bloquear o limite do formulário, falhar sem adicionar uma seleção incompleta e descartar respostas da consulta anterior. A aplicação explícita deve devolver o conjunto mostrado.
3. Em Lotes, selecionar por uma lista de brincos exatos com zeros à esquerda, testar exclusão do destino em **Trazer animais** e só confirmar o movimento após conferir o destino.
4. Na programação reprodutiva, tentar selecionar macho e animal inapto. O escopo só aceita fêmeas elegíveis à seleção na data, e a prévia comunica as restrições clínicas. Inclua grupo oriundo do DG e confira os IDs preservados; animais ausentes ou movidos após a consulta devem exigir revisão.
5. No ciclo sanitário, conferir sítio, data, limite e participantes. Adicionar indivíduo com data de início diferente e informar a justificativa exigida. O calendário tem de refletir as datas individuais.
6. Em genitores, consultar um animal ativo e outro baixado, respeitar o sexo, excluir o próprio animal da filiação e confirmar somente a identidade selecionada. Trocar para genitor externo e cancelar sem gravar.
7. Simular falhas de consulta, prévia e revalidação. Verificar erro visível, nova tentativa, ausência de alterações no formulário e descarte de respostas anteriores depois de trocar o sítio ou a data.
8. Conferir os mesmos fluxos em desktop e celular, incluindo teclado, foco ao fechar e sobreposição de diálogos.

## Validação executada

A revisão automatizada usa Vitest com DOM simulado e respostas de API controladas. Todos os 244 casos distintos dos 22 arquivos abaixo passaram, considerando a repetição do cenário que excedeu o timeout de 5 s em execução concorrente. Os nove casos de `Iatf.indicacao` passaram com `--testTimeout=20000` na repetição. As baterias usaram até dois workers e não acessaram o banco.

| Arquivos de testes executados | Casos aprovados |
| --- | ---: |
| `ListaLotes`, `DetalheLote` | 35 |
| `ListaAnimais`, `NovoAnimal` | 57 |
| `Rodadas`, `Sanidade` | 29 |
| `SelecaoAnimaisProgramacao` | 8 |
| `Iatf.indicacao`, `Iatf.navegacao`, `Iatf.estados`, `Iatf.escopo`, `Iatf.previa`, `Iatf.bloqueio`, `Iatf.fila`, `Iatf.paginacao`, `Iatf.cadastro`, `Iatf` | 50 |
| `FormFiliacao`, `FormMaterialGenetico`, `SeletorGenitor` | 17 |
| `SeletorAnimais` (6 legados, 7 integração e revalidação, 5 seleção em lote) | 18 |
| `FormOperacao.compraAnimais` | 30 |

Os testes da integração verificam a revalidação de IDs, a exclusão do lote de destino, o retorno ao formulário de movimento, o escopo e limite do ciclo sanitário, o descarte de consulta obsoleta, a identificação dos animais pelo planner e a conservação da seleção após falha. Os testes de seleção em lote cobrem paginação acima de 200 animais, adição ao grupo anterior, ambos os caminhos de limite, resultados alterados durante a paginação e mudança de critérios durante a operação. Os demais testes verificam regressões nas telas que reutilizam os formulários e nas rotinas IATF.

Os resultados abaixo complementam essa bateria com navegação automatizada e leitura do banco local.

## Decisões após a revisão

1. Corrigir a consulta e a seleção compartilhada primeiro. Isso cobre os consumidores de uma só vez e mantém as regras de data e autorização no servidor.
2. Conservar seletores clínicos e históricos nos fluxos com regras próprias. Integrar o seletor de rebanho na programação guiada antes da conferência de aptidão.
3. Revalidar os IDs na confirmação e descartar consultas obsoletas. Ao trocar de sítio, manter texto e critérios compatíveis, retirar o lote, limpar a seleção anterior e recomeçar na primeira página.
4. Conferir sobreposição e retorno do foco na filiação. O formulário de origem deve continuar aberto e a confirmação deve devolver o teclado ao controle do genitor escolhido.

## Prova da consulta e do modal em ambiente local

A versão isolada a partir de `origin/staging` foi exercitada com o PostgreSQL local em modo de leitura. A base de teste tinha 73 animais ativos, 53 em um dos sítios. O teste usa o roteador Hono real, o middleware de permissão e uma sessão de teste. Para repetir, em `server`, com `DATABASE_URL` apontando para a base local `fazendinha_seedatev3`, executar `node --import tsx scripts/homologar-busca-animais.mjs`. O script recusa outro destino, exige transação somente leitura e informa as contagens sem nomes e identificadores de animais.

| Verificação | Resultado desta execução |
| --- | --- |
| Contrato, serviço, permissões e programação reprodutiva | 139 testes em cinco arquivos do servidor. |
| Matriz dos 68 campos | 387 requisições, 328 pares distintos de campo e operador, nenhuma divergência de IDs, ordem ou total. Inclui consultas sem permissão, filtros inválidos e paginação. |
| Referência independente | Cadastros, localização, baixas, datas de nascimento, partos válidos e lactações vigentes conferidos diretamente no banco. Nove animais tinham DEL, oito tinham dias pós-parto e quatro tinham os dois indicadores. |
| Cobertura dos demais filtros | A referência foi a projeção sem filtros, com as condições aplicadas de forma independente pelo script. Essa comparação verifica a filtragem, não a exatidão clínica de cada dado de origem. |
| Modal no Chromium | Os 68 campos foram aplicados individualmente no sítio com 53 animais. Cada prévia e total foram comparados com a referência. A verificação incluiu número de linhas, primeiro animal ou estado vazio, conforme o resultado. |
| Cabeçalho no Chromium | Aplicar Sexo → Fêmea reduziu o resultado de 73 para 71. Foram visitados os 27 caminhos do mapa de abas e os caminhos de animais e lotes. Em 23 endereços o teste ficou na tela de origem. Os outros seis abriram o Financeiro por redirecionamento do app e só foram validados no destino. |
| Seleção e layout | Resumo e retorno, seleção em duas páginas, seleção dos 53 animais do sítio, confirmação única em 390 px, menus flutuantes, múltiplas opções e edição pelo chip. Oito campos em uma, duas ou quatro linhas conforme a largura, de 320 a 1440 px em 11 medidas. |

Dos 68 campos, 51 tinham ao menos um valor preenchido na consulta local. Para os outros 17, a consulta confirmou o comportamento na ausência de informação. Casos controlados de `busca.test.ts` também exercitam a correspondência positiva, a exclusão de animais sem dado e a filtragem anterior à paginação.

- Rebanho inclui RFID, registro, tipo, data e motivo da baixa.
- Reprodução inclui intervalo entre partos.
- Produção inclui proteína.
- Sanidade inclui a ocorrência e sua data, a vacina e sua data.
- Manejo inclui movimentação, dieta, ganho médio diário, ECC, data e peso do desmame.

O perfil de teste do cabeçalho redirecionou `/gestao/pessoas`, `/financeiro/gastos-recorrentes`, `/metas`, `/assistente`, `/financeiro/configuracoes/categorias` e `/ia` para `/financeiro`. As rotas de rascunho financeiro e alertas exigem uma identidade individual, indisponível na sessão compartilhada de teste. A busca foi verificada separadamente das funções próprias dessas páginas. Nenhum registro operacional foi confirmado. A prova local não cobre publicação em staging, dispositivo físico ou homologação pelos usuários da fazenda.

### Fluxos de seleção no navegador

| Entrada | Antes do filtro | Com DEL informado | Conferência após a escolha |
| --- | ---: | ---: | --- |
| Movimentar animais | 53 | 9 | Um animal devolvido ao formulário. |
| Trazer animais | 50 | 9 | Lote de destino excluído da consulta. Nenhum participante da página pertencia ao lote de destino. |
| Novo ciclo sanitário | 53 | 9 | Sítio e data de início do formulário preservados. Um participante no rascunho. |
| Programação guiada | 51 | 9 | Somente fêmeas. Ao aplicar uma, a prévia de aptidão retornou exatamente um animal. |

Na ficha de uma matriz, a filiação encontrou 50 candidatas a mãe e dois candidatos a pai. A consulta excluiu o próprio animal. A confirmação individual devolveu o genitor ao formulário aberto. Os ensaios incluíram o menu de opções dentro de filtros avançados, retorno por Escape e foco na ação de troca.

Na sessão descartável do navegador, as colunas persistiram após recarregar a página e respeitaram o limite de seis escolhas. A busca salva reaplicou o filtro e pôde ser excluída. A personalização ocultou um critério, persistiu após recarregar e permitiu exibi-lo novamente.
