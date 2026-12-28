# Busca global

A busca global (`Ctrl/⌘ K` ou botão Buscar no Terrano no cabeçalho) reúne registros reais, páginas e atalhos dos domínios ativos. Os filtros Tudo, Registros, Páginas e Ações conservam o termo digitado. Quando os registros encontrados são de mais de uma família, uma segunda linha de mini abas (Todos, Animais, Reprodução, Sanidade, Leite, Nutrição, Financeiro, Estoque, Cadastros, Administração) mostra a contagem de cada família e restringe a lista a ela, sem páginas nem ações. Os registros aparecem agrupados nessa ordem, então o animal vem antes dos fatos e documentos ligados a ele. A família vem do `tipo` em `client/src/lib/searchIndex.ts`; programações seguem a aba de destino. Mudar o termo ou o filtro volta para Todos. O desenho aprovado está em `client/mockups/busca-global/index.html`; seus dados são ilustrativos e não provam disponibilidade.

## Avisos gerenciais

A busca por “avisos” oferece as páginas autorizadas do perfil. **Avisos gerais** abre `/avisos`. **Avisos de estoque**, **Avisos financeiros** e **Avisos da pecuária** abrem `/estoque/avisos`, `/financeiro/avisos` e `/pecuaria/avisos`. Ao trocar entre essas páginas, a navegação conserva sítio, visualização e data. A busca e os filtros da página anterior ficam para trás.

O acesso geral depende de pelo menos uma fonte disponível. Estoque admite quem tem acesso ao Financeiro ou à Pecuária. A consulta financeira exige Compromissos e visualização de valores. A folha depende também das permissões salariais na origem. A página de Pecuária exige acesso a esse eixo. No aplicativo de celular, apenas Estoque e Financeiro podem integrar a consulta geral, conforme as permissões.

Os cartões são condições calculadas que dependem do sítio, da data e das permissões da consulta. Por isso o índice global inclui as páginas e deixa a pesquisa de ocorrências dentro de Avisos. A Central de Alertas da Pecuária mantém sua navegação própria.

## Relatórios

**Relatórios** abre **Modelos** em `/relatorios`. O atalho **Criar relatório do zero** abre `/relatorios/novo`. A busca e a barra lateral oferecem a central no navegador para contas pessoais ativas com acesso a Pecuária, Financeiro ou administração de acessos. O perfil sem valores pode consultar as fontes permitidas, inclusive Estoque. O servidor confere cada fonte, campo e modelo. O app instalado mantém o recorte de consulta financeira.

As buscas por Excel, XLSX, PDF e gráficos também encontram a central. O nome de um modelo ou de um campo é pesquisado em **Buscar modelo ou campo** dentro da central. Os modelos do sistema, os compartilhados e os particulares ficam fora do índice global porque sua disponibilidade depende do catálogo autorizado para a conta e o sítio. Um endereço como `/relatorios/modelos/1004` só abre o modelo se ele estiver nesse catálogo. As emissões da central são privadas e exigem nova verificação de acesso. Títulos, filtros, gráficos e resultados dessas emissões também ficam fora da busca global. **Gráfico** e **Gerar relatório** são ações dentro da central e dependem das colunas escolhidas. A geração exige permissão de exportação e um sítio selecionado.

Os atalhos **Relatórios financeiros em PDF** e **Relatórios da Pecuária** abrem os históricos especializados em `/financeiro/relatorios` e `/pecuaria/relatorios?tipo=partos`. Os PDFs exigem a área Financeiro, a aba `relatorio` e a permissão de ver valores. Criar ou baixar um PDF exige também a permissão de exportar. As consultas pecuárias exigem a área Pecuária. A busca de registros preserva os destinos exatos dos PDFs financeiros e das emissões de leite. Os links do editor pecuário anterior com `tipo=builder` levam ao editor comum.

## Gastos e pagamentos por sítio

O destino **Modo de operação financeira** abre a configuração do Financeiro. Cada compra continua acessível pela operação, e cada parcela, inclusive a entrada quitada, pelo compromisso. Pagamentos e recebimentos avulsos registrados sem conta abrem em Operações pela transação exata. O servidor filtra as contas bancárias pelo modo atual da propriedade também no consolidado. Os nomes opcionais de bancos são referências da configuração do sítio e podem ser consultados no pagamento correspondente.

**Balanço** abre a consulta financeira de pagamentos e recebimentos no modo Gastos, com a permissão da aba de contas e de visualização de valores. No consolidado, esse destino aparece quando todos os sítios ativos usam Gastos. O banco de referência pode ser localizado no filtro do Balanço. Ele é um texto associado à baixa, sem uma ficha bancária própria na busca global.

## Busca exclusiva de animais

O botão **Buscar animal** do cabeçalho e `Ctrl/⌘ Shift K` abrem o modal sobre a tela atual. A consulta começa com os ativos, 20 por página, em ordem crescente de brinco. Limpar a situação inclui os baixados. A busca global por `Ctrl/⌘ K` continua usando o catálogo e o endpoint anteriores.

A pesquisa aceita brinco, nome, RFID, SISBOV e registro genealógico. Para encontrar uma lista exata, selecione **Brinco** e **Lista de identificações**. A lista aceita até 500 valores e preserva letras e zeros à esquerda. Após 200 ms sem digitação, a busca consulta a primeira página. A troca de critérios cancela consultas pendentes e descarta respostas antigas.

Situação, sexo, categoria, lote e situação reprodutiva abrem listas junto aos campos e aplicam a escolha imediatamente. Categoria e lote aceitam pesquisa. Idade, DEL e dias pós-parto abrem o intervalo junto ao campo. Os oito atalhos compartilham o estado com **Filtros avançados**.

**Filtros avançados** abre um único diálogo de tamanho fixo sobre a busca. Os seis eixos ficam na barra lateral fixa. Só a lista do eixo selecionado rola à direita. Em telas estreitas, os eixos ficam em duas linhas no topo. A pesquisa mostra a quantidade de campos encontrados por eixo e seleciona o primeiro com resultados se o eixo atual não tiver nenhum. A prévia considera também os critérios dos demais eixos. Os menus de seleção se abrem sobre a lista sem deslocar os campos. Nos menus de múltipla escolha, **Todos** limpa o campo. **Personalizar** exibe um botão de visibilidade ao lado de cada filtro. **Aplicar filtros** confirma as mudanças em conjunto e devolve cada critério à busca como um chip editável. Esc fecha primeiro o menu aberto. Com os menus fechados, Esc, Cancelar ou fechar o diálogo descartam o rascunho. A tabela mantém a largura durante a filtragem. Há 68 campos em 17 grupos distribuídos entre Rebanho (16), Reprodução (18), Produção (11), Sanidade (8), Manejo (11) e Genealogia (4). A prévia mostra a contagem antes de aplicar. Intervalos incluem os extremos. Critérios de campos diferentes se acumulam. No mesmo campo de múltipla escolha, basta uma das opções. O dia do parto e o do início da lactação contam como dia zero em seus respectivos indicadores. Dados ausentes permanecem sem informação.

A coluna Animal acompanha até seis colunas escolhidas pelo usuário. O resumo permite conferir o animal e voltar à lista. No modo de consulta, é possível seguir para a ficha no sítio correspondente. As setas percorrem os resultados, Enter aciona o resultado e Esc volta à lista a partir dos filtros ou do resumo. Em **Filtros avançados**, a ação **Personalizar** permite ocultar e restaurar campos e eixos. As preferências e até oito buscas salvas ficam no navegador por usuário e sítio, sem armazenar resultados. Reabrir inicia uma consulta nova.

O modal usa `POST /api/pecuaria/rebanho/animais/consulta` para leitura, sob as permissões de consulta do rebanho. O servidor respeita a sessão e o escopo do sítio, filtra e ordena antes de paginar. O sítio do contexto é enviado no cabeçalho `X-Propriedade-Id` quando informado. Em Consolidado, é possível restringir o sítio e a troca limpa o lote. Os seletores também podem fixar data, sexo, situação e exclusões. A consulta e o resumo usam a mesma data de referência.

Lotes e rodadas permitem seleção múltipla entre páginas. Na programação reprodutiva, **Buscar no rebanho** preserva o sítio e a data e devolve até 100 fêmeas à prévia de aptidão. Na escolha de genitor, a busca ampliada permite confirmar um único animal. Cancelar mantém o formulário como estava. Confirmar a seleção não executa o manejo.

## Comportamento

Páginas e ações vêm de um catálogo local e aparecem imediatamente. Registros são consultados em `GET /api/busca?q=`, após 200 ms sem digitação. São necessárias duas letras, ou um único dígito para identificadores curtos. A consulta aceita até 60 caracteres, ignora diferenças de caixa e acentos e exige todas as palavras. Caracteres `%`, `_` e `!` são tratados literalmente. Identificadores técnicos são encontrados pela igualdade completa; não entram como fragmentos que produziriam resultados aleatórios numa busca numérica.

A busca cobre nomes, identificações operacionais e referências declaradas por cada fonte: brinco, nome, identificação provisória, eletrônico, SISBOV e referência IDEAGRI nos animais; nome/documento/nome fantasia/contato nos parceiros comerciais; número/referência e descrição nas operações; códigos de lotes de produtos; códigos de genitores e siglas raciais, além dos nomes dos cadastros. Não procura indiscriminadamente em todo JSON, anexos ou valores monetários.

Também se compara a forma compacta, só com letras e dígitos: “dev001” encontra “DEV-001” e “DEV 001”. Essa comparação só entra em termos que misturam letras e dígitos, para não ampliar buscas de palavras.

Cada fonte devolve até seis registros; o conjunto tem limite de 120. Igualdade e prefixo têm prioridade sobre correspondência parcial, com desempate estável. Conta como igualdade o identificador do rótulo (o trecho antes de “ — ”) ser igual ao termo, também na forma compacta; num termo só de dígitos, vale o número sem zeros à esquerda, então “35” iguala “DEV-035” e “OP-0035”. No mesmo nível de correspondência, animais vêm antes de lotes, e lotes antes das demais fontes. A interface informa a limitação e permite refinar o termo. A busca não carrega tabelas completas no cliente nem cria índice persistido, sincronização ou dependência de IA.

Ao mudar o termo, fechar a busca ou trocar sítio/usuário, respostas obsoletas são descartadas e requisições pendentes são canceladas. Registros antigos não ficam selecionáveis enquanto outro termo é consultado. A primeira linha de registro passa a ser a seleção de teclado quando os dados chegam, evitando que páginas recebam prioridade por terem carregado antes. Setas selecionam, Enter abre, Escape fecha; foco e bloqueio do fundo usam o diálogo compartilhado. Falha de rede/HTTP/formato inválido oferece nova tentativa e não é apresentada como ausência; páginas locais continuam disponíveis.

## Cobertura e destinos

| Família | Resultados e navegação |
|---|---|
| Rebanho e genética | Animais e lotes abrem fichas. Categorias do rebanho, raças e genitores abrem os cadastros filtrados. A busca de materiais inclui identidades sem produto e aceita os nomes dos genitores e dos produtos vinculados. O resultado abre o material pelo ID. |
| Financeiro | Operações e contas visíveis no modo atual do sítio abrem detalhes; parceiros abrem ficha de leitura; compromissos abrem o detalhe na listagem sem restringir tipo/situação; categorias, grupos e centros abrem consultas filtradas; relatórios financeiros abrem a emissão |
| Estoque | Produto abre ficha; lote de produto abre movimentos filtrados por partida; movimento abre a rastreabilidade do fato |
| Sanidade e reprodução | Ocorrências, aplicações e exames abrem o detalhe existente; tentativas abrem o histórico do animal; partos e visitas abrem fichas; programações abrem o núcleo sanitário ou reprodutivo correspondente; modelos e tipos abrem os cadastros filtrados |
| Nutrição | Receitas abrem a versão em leitura; fechamentos abrem o detalhe preservado |
| Leite | Produção diária abre a folha individual na data operacional; qualidade abre a amostra por ID, independentemente da página da lista; coleta abre consulta pela data física e referência; venda abre a operação comercial; emissão abre o snapshot; tanque abre o equipamento vigente |
| Administração | Sítios abrem a consulta filtrada, incluindo inativos; usuários abrem a ficha por ID |

O seletor de ciclo da ficha animal agrupa registros já consultáveis por animal e sítio. Por ser um recorte do histórico, fica fora do índice de registros da busca global. Tentativas, partos e protocolos conservam seus destinos por identificador.

Páginas e subconsultas também são encontradas por vocabulário de uso, incluindo relatórios, reprodução, ordenhas, qualidade, destinos, configurações e cadastros. Atalhos de criação somente aparecem com permissão de lançamento e levam ao formulário real, sem executar uma gravação.

O atalho do Rebanho também reconhece “Geral”, “histórico do animal” e “auditoria do animal” e abre a consulta existente do Rebanho. Esses termos não criam um novo destino pesquisável: a ficha resolve aliases de seção legados na própria URL e continua respeitando o escopo e as permissões da consulta.

Não são fontes autônomas: logs/auditoria, sessões/tokens, rascunhos privados, componentes internos de protocolos, medições/alocações individuais internas, anexos binários ou campos livres dentro de snapshots. Esses dados permanecem acessíveis pelos contextos autorizados dos registros principais. Manejos/pesagens e emissões reprodutivas ainda não têm fonte autônoma nesta busca: seus destinos precisam receber um fato/emissão histórico exato, e abrir apenas a ficha geral não satisfaz esse contrato. Documentos financeiros são encontrados quando ligados diretamente a uma operação, abrindo o contexto dessa operação; anexos exclusivamente de outros contextos ainda não são fontes. Versões históricas/futuras de tanque ficam fora da busca, pois o destino atual mostra o equipamento vigente na data de referência. São limites explícitos, não promessa de cobertura de cada tabela técnica.

## Autorização e sítio

O servidor resolve sessão e sítio antes da consulta e seleciona somente fontes autorizadas por área, aba, visibilidade de valores e gestão de acessos. Estoque é compartilhado entre Financeiro e Pecuária. Contas aceitam a equivalência existente da aba de cadastros. Consultas monetárias e documentos/relatórios financeiros exigem área Financeiro e `verValores`; dados administrativos exigem `gerenciarAcessos` ou dono. Não se retorna dinheiro, e-mail de usuário, snapshot ou conteúdo de laudo no DTO da busca. A pesquisa de e-mail administrativo serve à localização da ficha, sem expor esse campo no resultado.

O atalho “Estoque da fazenda” abre a configuração de estoque na aba Modo de operação. A busca por movimentações usa o sítio do fato. Baixas manuais lançadas no estoque único e seus estornos aparecem como **Estoque único** em todos os sítios. O resultado abre o movimento exato. As ações de baixa e estorno ficam junto ao produto ou ao movimento correspondente, que fornecem o contexto para confirmar o lançamento.

Registros operacionais usam o sítio persistido no fato. Animais usam a localização de referência da ficha (aberta ou última conhecida); não são buscados em qualquer sítio por terem passado por ele. Cadastros compartilhados não recebem um filtro de saldo que ocultaria produtos sem estoque. Fatos sem sítio conhecido não são atribuídos ao sítio selecionado: só podem aparecer no consolidado. O texto de contexto identifica o sítio e, quando pertinente, a data.

Resultados trazem `caminho` completo, além de tipo, ID, rótulo, contexto, grupo e aba. A navegação conserva query/fragmento e passa pela guarda de alterações pendentes. Ao abrir um fato a partir do consolidado, o sítio do registro é selecionado dentro da mesma ação protegida, antes da montagem do destino. Recusar a guarda conserva sítio e URL anteriores. Consultas que recebem links atualizam o filtro/alvo também quando já estão abertas; voltar/avançar restaura o contexto. Essas conveniências não substituem a autorização dos endpoints de destino.

## Implementação e manutenção

Na Agenda de Reprodução, os retornos de avaliações acessam o mesmo detalhe da ficha da matriz por `fatoId` ou `demandaId`, mantendo o sítio e o endereço de retorno. São referências ao exame ou acompanhamento já existente. A busca global conserva suas fontes e permissões, sem indexar o retorno como registro separado.

Na Pecuária, **Previsão de parto** abre a configuração de Reprodução para editar os parâmetros do sítio. A previsão individual e as revisões dependem da matriz, da gestação e da data consultada. Por isso, a busca do animal abre sua ficha e a revisão fica disponível na aba Reprodução.

`client/src/lib/searchIndex.ts` é o catálogo de páginas/ações; `CommandPalette.tsx` apresenta a consulta e `App.tsx` integra a navegação protegida. As fontes de registros estão em `server/src/services/busca.consulta.ts`; `busca.ts` executa a leitura e monta os DTOs; a rota valida a entrada com Zod e resolve o escopo. SQL parametrizado normaliza texto no PostgreSQL e aplica os limites no servidor. Identificadores SQL dinâmicos vêm somente de constantes do catálogo, nunca da request. Não há mudança de schema, migration ou escrita de domínio nesta entrega.

Sempre que mudar páginas, registros, fluxos, URLs/filtros ou permissões, revisar a busca na mesma alteração, conforme AGENTS.md: catálogo, fontes, destino exato, gates e testes. Cada fonte nova precisa demonstrar que o resultado pode ser aberto pelo perfil e sítio que o encontrou; exclusões precisam de motivo documentado. Aceitar um parâmetro sem consumi-lo no destino não conta como integração. Abrir um relatório existente não adiciona variáveis ao builder; qualquer ampliação do próprio relatório continua sujeita ao seu contrato.

## Validação

Testes de servidor cobrem entrada, seleção prévia de fontes autorizadas, parâmetros SQL, escopo e contrato dos destinos. Testes de cliente cobrem catálogo, busca assíncrona, filtro de tipo, seleção por teclado, falha/repetição, restauração por URL, recepção de links e guarda de navegação. Consultas locais de conferência são somente de leitura no `fazendinha_seedatev3`, sem habilitar flags de integração, criar fixtures, aplicar migrations ou alterar o manifesto da seed. Validação no navegador e testes automatizados são evidências distintas; nenhuma marca de homologação de domínio é aprovada por esta mudança.

A revisão visual de Animais/ficha/ordenhas/filas mantém o catálogo, os gates e os destinos existentes. O registro geral de ordenha continua consumindo `leiteModo=registro`, `registroId`, data operacional e ordenha; sua apresentação é modal, sem perder o período da consulta no retorno. Em Animais, a linha abre a ficha exata. O contexto adicional da lista pertence à leitura da consulta e não cria outra fonte de busca.

O acabamento operacional geral conserva os destinos da busca. A seleção por `usuario` em Acessos abre o editor em modal. Receitas, operações nutricionais e protocolos consomem os parâmetros de suas URLs. O resultado **Modelos de protocolos reprodutivos** abre a consulta de Configurações; a rota dedicada do builder conserva parâmetros de edição, derivação e retorno em todas as fases. Procedimentos continuam sendo acessados pela versão do modelo. Filtros e parâmetros persistentes ficam cobertos pelos testes de navegação.

Os prazos opcionais de DG e reconfirmação aparecem no contexto da versão do protocolo e, após a adesão, da participação e do acompanhamento. A busca localiza a versão e os registros principais. Esses destinos apresentam a referência factual e o prazo conforme as permissões e o sítio da consulta.

A reformulação da composição operacional preserva as URLs, fontes e gates da busca. Cabeçalhos integrados do Leite, agrupamento das visitas, seleção superior dos relatórios e cartões de Sítios são apresentações dos mesmos destinos. O histórico dos cadastros é consultado em modal sob demanda; não há novo tipo de registro pesquisável introduzido por essa apresentação.

A composição das consultas operacionais mantém os destinos existentes de políticas, exames, estoque e relatórios. A ação de resultado completo no cartão de exame abre o mesmo registro pelo handler de detalhe, sem criar uma nova entidade pesquisável. Formulários de nova versão em modal preservam a página de configuração alcançada pela busca. Alterações de espaçamento e resumo visual não modificam catálogo, fontes, gates ou parâmetros de navegação.

A navegação a partir da busca conserva catálogo, fontes, gates e destinos exatos. Abrir a ficha usa a identidade do animal e preserva o contexto de retorno. A apresentação responsiva da lista mantém os campos pesquisáveis.

A integração automática do Bezerreiro conserva a identidade do animal e os destinos de sua ficha. Participação é um intervalo contextual, não um segundo cadastro pesquisável; a regularização exige conferir lote e localização e não é executada pela busca. A página Bezerreiro permanece no catálogo sob o gate de Pecuária.

O cancelamento de programação do Bezerreiro é uma ação contextual ao período na ficha exata do animal, acessível pelo destino já indexado. Não ganha comando global: exige conferir a fase, o intervalo e a versão da participação antes de escrever. Mantém os gates de Pecuária, lançamento e sítio; não altera URLs ou fontes de registros.

A operação reprodutiva reconhece “automação”, “etapas” e “atendimento coletivo” no destino existente de Programações. Jobs e reversões são ações contextuais à participação e ao momento, não comandos globais de escrita: exigem conferir animal, fatos e efeitos antes de confirmar. As programações continuam abrindo seu registro exato; o novo layout e os modais não alteram os parâmetros desse destino.


Necessidades, decisões reprodutivas de atenção e regras versionadas de impacto de procedimento não são fontes autônomas de registros na busca global: são projeções por tarefa/demanda/fato, com revisões que exigem revalidação no detalhe da central. Permanecem acessíveis pela ficha exata do animal e pela central comum filtrada por produtor/animal/sítio.

As configurações de Reprodução incluem destinos pesquisáveis para política e acompanhamento, itens/condutas da avaliação, alertas operacionais e regras sanitárias/impactos. O resultado abre a página administrativa correspondente, sob os gates de Configurações/Pecuária; seleção de sítio e escritas continuam validadas no servidor. Versões de política, catálogo e regras não ganham fonte autônoma de registros: são configurações preservadas consultadas no contexto do sítio, sem ficha individual navegável. Publicação e revisão retroativa não são comandos globais, pois exigem conferência contextual de seleção, versão e efeitos.

A conferência de impactos sanitários, as decisões no detalhe de alerta e o registro de retirada física são ações contextuais dos registros já acessíveis. Não criam páginas autônomas na busca: abrir o alerta exato ou a ficha do animal conserva o sítio e apresenta somente as capacidades autorizadas pelo servidor.

A situação sanitária de **Registrar tentativa** é calculada na ficha a partir do animal, da data e do procedimento. O seletor de touros internos usa o sítio da matriz na data da tentativa. Essas consultas ficam fora das fontes da busca por dependerem do contexto do formulário e da permissão de lançamento. As ocorrências, aplicações e fichas dos animais conservam seus destinos existentes.

### Assistente Terrano

Conversas privadas e propostas temporárias de pesagem não são indexadas na busca global: pertencem ao usuário e ao recorte de permissões da conversa, não a uma página pública de registros. São retomadas pelo Histórico do próprio assistente. A busca oculta IA Terrano (`/assistente`), Radar (`/assistente?aba=radar`) e Metas (`/metas`) para todos os perfis enquanto `ACESSO_IA_METAS_ATIVO` estiver desligada. O catálogo mantém as entradas para reativação futura. `/ia` e o legado continuam desativados. O antigo atalho `/assistente?aba=metas` é normalizado para `/metas`. A pesagem confirmada pertence à ficha exata do animal (`/pecuaria/rebanho/animais/:id`), que já é pesquisável por identificação e sítio. Pesagens individuais ainda não têm fonte específica na busca: o resultado do animal abre sua ficha e o histórico de peso, sem prometer localizar uma pesagem pelo texto do chat.


Metas individuais e medições ainda não têm fonte de registros na busca: a projeção versionada e os gates conservadores por indicador precisam de integração própria antes de indexar títulos com segurança. Nesta versão, a busca abre a página Metas, onde a lista é filtrada no servidor; não promete abrir uma meta exata a partir de seu título. Snapshots privados do Radar também não são indexados. Fontes do Radar e das medições automáticas abrem as consultas operacionais já filtradas, respeitando sítio e guarda de navegação.

Filtros salvos da seleção de participantes são critérios reutilizáveis por sítio. Eles são consultados pelo seletor da programação, que fornece o contexto de sítio e data necessário para aplicar a prévia.

Eventos, lotes externos e vínculos do [piloto de leilões](pecuaria/leiloes.md) ficam fora da busca global enquanto o fluxo é interno e não possui destino navegável.

A área Leilões entra na busca como páginas e ação: **Arremates e vendas**, **Condomínios** e **Registrar arremate**. Essas entradas exigem a área `leiloes`, e a ação exige também a permissão de lançar. Os registros de arremate e de condomínio ainda não têm família própria na busca de registros: indexá-los por animal ou por sócio exige uma fonte nova no servidor, com escopo de sítio e máscara de valores. Até lá, o animal que entra no rebanho pelo arremate continua encontrável pela ficha, e a compra pela operação no Financeiro.

A conferência simulada de arremate é exclusiva do desenvolvimento local. A compra e a ficha, depois de confirmadas, seguem os destinos de Operações e Rebanho já indexados.

Os destinos Aplicações no tablet, Aprovação e Templates por doença respeitam
as permissões específicas do tablet. Envios localizados por animal, produto,
data ou autor abrem a conferência exata no sítio do registro e exigem permissão
de revisão. Templates usam a busca da própria página por doença e medicamento,
pois são configurações por sítio sem ficha individual. Envios devolvidos para
o autor aparecem no tablet.

Referências oficiais de medicamentos com informações confirmadas, inclusive parciais, são registros do catálogo
compartilhado, pesquisáveis por nome, apresentação e fabricante. O resultado
abre o modal exato em Estoque → Catálogo usando `referenciaCatalogo`, mantendo
a busca `buscaCatalogo` e o escopo ativo. O gate é o de Estoque (Financeiro ou
Pecuária). Produtos sem dados oficiais vinculados continuam disponíveis na consulta
do Catálogo e exibem o motivo da pendência. Não geram resultado do tipo referência oficial apenas por possuírem pesquisa pendente ou links a conferir. Referências parciais são identificadas como tais no contexto do resultado e abrem o modal exato com seus campos e pendências.

A busca global de produtos abre a ficha exata do Produto da fazenda. Referências de catálogo entram na fonte de medicamentos somente quando possuem orientação de bula; outras referências são consultáveis pelo seletor interno de produtos. O modal de seleção não possui rota própria.

Uma reclassificação de embalagem mantém o cadastro anterior consultável pelo nome e pelos movimentos originais. A busca abre a ficha de cada Produto pelo seu ID, e as fichas se ligam pelo vínculo da reclassificação. Os novos movimentos seguem a fonte e o sítio de fato já usados pela busca de movimentações de Estoque.

A carga de cadastros padrão não cria uma nova fonte de busca: referências oficiais continuam disponíveis pelo destino exato do catálogo descrito acima, raças são opções do filtro de animais, e doenças são opções nos fluxos de Sanidade, sem ficha individual pesquisável na busca global.

O exame de ECC do tipo de sistema responde ao nome original do catálogo e a “Escore de condição corporal (ECC)”; o resultado abre o exame exato, sob os gates e escopo existentes. No catálogo de tipos, `cadastroId` opcional limita a lista ao tipo encontrado; editar a busca remove esse filtro e URLs anteriores continuam válidas.

O ECC informado na entrada do animal fica disponível na busca de exames após o cadastro avulso ou a confirmação da compra. A busca encontra o exame pelo tipo e pelo animal. Rascunhos de compra ainda não geram exames nem resultados de busca.

Declarações de parto aparecem no histórico da ficha da matriz. A ficha da cria usa a identidade do registro para abrir o histórico correspondente. A busca global continua indexando o animal pelo cadastro e leva à ficha exata. Datas parciais, fontes e observações das declarações ficam na consulta da ficha, sob seu recorte de sítio.

O diálogo **Detalhar parto** e os cards no cadastro da matriz representam itens do rascunho e ficam fora do catálogo. A seleção de crias consulta animais cadastrados pelo sítio do formulário. Depois de salvar, o vínculo é consultado na ficha da matriz ou da cria.

### Pessoas e gastos recorrentes

A conta pessoal ativa com acesso ao Financeiro pode localizar funcionários e folhas, mesmo sem a aba Compromissos. A busca abre a ficha no sítio do vínculo ou a competência em Folha de pagamento. A permissão de ver valores controla os montantes no destino. A prévia do Excel depende de um arquivo e das decisões de identificação de cada linha. A baixa e a conciliação dependem dos saldos exibidos e da confirmação dentro do modal. A retirada depende da elegibilidade do item na competência e do motivo informado na folha. Essas ações ficam na tela de origem. Valores de salários e conteúdo dos arquivos ficam fora dos termos pesquisáveis.

A configuração da recorrência pertence à folha do sítio e a adesão pertence à ficha do vínculo. A busca mantém esses destinos e exclui os valores líquidos da recorrência dos termos pesquisáveis.

## Reposição e retirada de caixas

A página **Reposição de estoque** abre `/estoque?aba=reposicao`, com o acesso de leitura do Estoque. Cada necessidade de reposição é calculada a partir da quantidade disponível por lote e sítio e dos limites do produto. Os atalhos de primeira entrada e a seleção do sítio de retirada dependem do produto aberto e ficam na própria tela de estoque. O resultado pesquisável é a ficha do produto. A retirada fica disponível na ficha conforme o modo de controle, o escopo e a permissão de lançamento. Retiradas em embalagem ou na unidade de estoque e seus estornos aparecem na busca de movimentos, com o sítio do fato e acesso ao movimento exato. O PDF é uma exportação da consulta corrente.

### Correções na ficha reprodutiva

A reversão de gestação e a definição de situação inicial dependem da matriz, do sítio, da autorização para lançar e dos fatos válidos atuais. A busca por animal continua levando à ficha. Essas ações ficam na aba Reprodução, sem atalhos globais para operações que podem estar indisponíveis ou depender de uma conferência.

## Pessoas e folha de pagamento

Colaboradores sem papel comercial aparecem apenas em Pessoas, pelo nome e no sítio autorizado. A busca global exclui seus documentos, contatos e endereços. Quem também é cliente ou fornecedor continua acessível pelo cadastro comercial. Configurar folha abre `/configuracoes/financeiro/folha` e exige acesso ao Financeiro, visualização de valores e permissão para lançar. O atalho de Contas financeiras segue a disponibilidade do modo Contas.

## Lactação e produção de leite

A busca por planilha, Excel e total diário leva a **Leite → Ordenhas**. É preciso selecionar o sítio para informar o total. A busca por aviso de secagem leva à configuração geral de alertas reprodutivos. As correções, reversões e aberturas exigem a ficha da matriz selecionada e o sítio autorizado na data. Por isso, ficam dentro da ficha em vez de serem ações avulsas na busca. Valores e motivos individuais não são indexados.

A busca pelo brinco ou nome leva à ficha do animal. Em **Produção**, a pessoa consulta aferições, qualidade e carência. O cadastro, a correção e a anulação de uma aferição dependem da matriz, da lactação, da data e da permissão de lançamento em Pecuária. Por isso essas ações, os volumes e os resultados de laboratório ficam fora do índice global. Os documentos anteriores continuam em **Geral → Histórico e auditoria → Consultar controles históricos de leite**.

### Indicadores da Reprodução ocultos

A aba Indicadores saiu temporariamente da página de Reprodução, e a entrada **Indicadores reprodutivos** saiu da busca. O endereço `?rotina=indicadores` abre a Visão geral. Os indicadores reprodutivos continuam acessíveis em **Relatórios da Pecuária**, cuja entrada na busca já reconhece "indicadores".

### Animais e acompanhamentos da Reprodução

A entrada de Reprodução abre Animais e acompanhamentos, com a seleção livre de fêmeas ativas. A busca oferece destinos para essa consulta, Visão geral, Histórico reprodutivo e Filas de manejo. O comando **Histórico reprodutivo** abre a aba Histórico em `/pecuaria/reproducao?rotina=historico`, respeitando o sítio e a permissão de leitura da Reprodução. Na lista, **Parto** e **Começar protocolo** exigem seleção explícita de animais, sítio escolhido e permissão de lançamento. A busca leva à consulta. O grupo selecionado, os avisos de data e o rascunho pertencem à sessão de edição. **Ver parto** abre o registro existente pelo identificador no sítio da matriz. As Filas de manejo continuam acessíveis pela busca e pelos endereços existentes. Os links anteriores de tentativas com `visao=historico` e `tentativaId` abrem o detalhe na mesma aba.

## Manejos coletivos de Leite e Sanidade

Com permissão de lançamento, **Medições e secagem em grupo** abre o Controle individual de Ordenhas e **Manejo sanitário em grupo** abre **Sanidade → Animais** em `/pecuaria/sanidade?aba=animais`. A busca conserva o sítio. Na aba Animais de Sanidade, a seleção libera **Aplicação**, **Coleta** e **Iniciar protocolo**. Em **Rebanho → Animais**, as ações coletivas são pesagem e movimentação. Seleções, rascunhos de planilha e revisões por animal ficam fora do índice de registros.

Em **Sanidade → Aplicações**, a regularização de uma administração avulsa em revisão fica no detalhe da aplicação anulada, com permissão de lançamento e acesso ao sítio do registro. A consulta de Sanidade continua sendo o destino da busca para essa tarefa.
