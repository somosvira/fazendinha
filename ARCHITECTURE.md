# Arquitetura

O [system design](docs/system-design.md) complementa este documento com fronteiras, relações e fluxos transacionais até a V5; o [manual por eixos](docs/guia/README.md) explica seu uso.

## Organização

Monorepo pnpm com `client` (React 18, Vite 6, TypeScript) e `server` (Hono, Prisma 6, Zod, TypeScript). Node 24+. As versões exatas estão nos manifests e no `pnpm-lock.yaml`.

| Responsabilidade | Fonte no repositório |
|---|---|
| Shell e navegação por URL | `client/src/App.tsx`, `client/src/router.ts`, `client/src/components/AppSidebar.tsx` |
| Sessão e sítio nas requests | `client/src/propriedadeScope.ts`, `client/src/api/auth.ts` |
| Central de relatórios | `client/src/relatorios/`, `server/src/routes/relatorios.ts`, `server/src/services/relatorios/` |
| Interface financeira | `client/src/financeiro/` |
| Interface pecuária | `client/src/pecuaria/rebanho/` |
| App HTTP e gates | `server/src/app.ts`, `server/src/middleware/` |
| Rotas e regras de negócio | `server/src/routes/`, `server/src/services/` |
| Dados e integridade SQL | `server/prisma/schema.prisma`, `server/prisma/migrations/` |
| Configuração e armazenamento | `server/src/env.ts`, `server/src/lib/storage.ts`, `server/src/lib/uploads.ts` |

Rotas validam entradas e coordenam serviços; serviços orquestram banco e regras. Funções `*.calc.ts` isolam cálculos puros. DTOs/mappers devem conservar distinções como `null`, zero, pendente e desconhecido. O cliente usa Tailwind v4, primitivas Radix/shadcn-style e Recharts 3; componentes e estilos existentes descrevem a implementação, sem fixar uma direção visual futura.

## Runtimes e banco

O deploy usa exclusivamente Cloudflare Workers: interface e API compartilham o mesmo Worker, com Neon para banco e R2 para arquivos. `server/src/app.ts` constrói o Hono compartilhado. `index.ts` atende o desenvolvimento local em Node; `worker.ts` é o entrypoint de produção com assets do Vite definidos em `wrangler.jsonc`. O frontend usa `/api` relativo; o Vite faz proxy para 41873 em desenvolvimento.

`db.ts` usa `PrismaPg` em Node, compatível com PostgreSQL local ou Neon, e `PrismaNeon` no Worker. Em Node o client é reutilizado; no Worker o primeiro middleware envolve as rotas em `comPrismaPorRequisicao()`. `AsyncLocalStorage` isola o cliente de cada requisição, inclusive após `await` e durante transações concorrentes. O cliente é criado no primeiro acesso e desconectado ao concluir a requisição, também em erro. Acesso fora desse contexto falha explicitamente, sem criar um singleton de fallback. Preserve essa ordem e o isolamento de I/O; uma variável global de requisição atual não isola chamadas sobrepostas.

O schema usa `public` para Financeiro/Estoque/Auth/Sítios e `pecuaria` para os fatos pecuários. IDs e relações seguem o schema, sem inferir um tipo global único de identificador. SQL das migrations acrescenta constraints, índices parciais e catálogos que o Prisma não representa integralmente. `migrate deploy` aplica a cadeia; `db push` não é equivalente.

A estrutura versionada parte da baseline `20261124170000_base_unificada`, consolidada na V5. A cadeia anterior permanece no Git; nomes de migrations antigas em evidências são proveniência histórica, não arquivos a executar nesta árvore. Uma instalação com dados da cadeia anterior precisa de reconciliação própria, conforme [deploy](DEPLOY.md#banco-e-bootstrap). Evoluções usam migrations incrementais, sem reescrever a baseline aplicada. `RegistroChuva` não integra o modelo atual.

Nenhum entrypoint executa automaticamente os bootstraps de propriedade/dono. São comandos explícitos em `server/src/scripts/`. Aplicação de migrations em dev vem do script `dev` do servidor, não de `app.ts`.

## Domínios e integrações

Financeiro separa operação, compromisso, transação, movimento de conta e efeito físico. Estoque é compartilhado com Pecuária; consumo operacional não cria uma segunda despesa. Confira [o serviço de operações](server/src/services/financeiro/operacoes.ts).

Pecuária V1–V5 reúne rebanho, genética, sanidade, peso/manejo, nutrição e reprodução, com auditoria e localização histórica. Reprodução usa fatos individuais, gestação, parto/crias, visitas com atividades e programações IATF; consumo de material e nascimento de crias são transacionais. Consulte também o [serviço de Reprodução](server/src/services/pecuaria/reproducao). Confira [o serviço de Rebanho](server/src/services/pecuaria/rebanho). Agricultura/Cultivo/Equipe não têm módulos operacionais atuais. Centros/categorias e origens físicas de atividades retiradas podem existir no histórico financeiro.

Produção V5 separa aferição geral/individual, confirmação no estoque, natureza, destinos, qualidade, coletas e fechamento comercial. Medição não cria saldo antes da confirmação; retirada com preço pendente não cria receita; fechamento usa o motor financeiro sem repetir a saída. `LEITE_FIFO_V1` admite custo pendente somente nas origens/alocações lácteas comprovadas. Veja [produção de leite](server/src/services/pecuaria/leite) e [seus fluxos integrados](docs/system-design.md#caminho-leiteiro-e-ausência-de-duplicação).

O [assistente de consulta](docs/assistente-consulta.md) usa OpenAI para interpretar perguntas e um registro de ferramentas autorizadas para formatar respostas com dados dos serviços financeiros e artigos de ajuda revisados. O backend não envia resultados financeiros ao modelo de interpretação; na conversa por voz, envia somente a resposta já autorizada à síntese de voz OpenAI, conforme aviso antes de iniciar. O canal `/api/assistente/*` é separado, exige usuário real ativo e pode ser desativado com `ASSISTENTE_CONSULTA_ENABLED=false`. Guias e consultas rápidas funcionam sem chave de IA. Os agregados exigem as flags de valores e salários até haver mascaramento granular confiável.

IA Terrano tem abas Conversa/Radar; Radar guarda snapshots privados por usuário, sítio, permissões e dia, com rotina diária no Worker e síntese opcional de fatos autorizados. A pesagem exige proposta assinada e confirmação explícita; conversas textuais têm persistência privada com revisão otimista. [Metas](docs/metas.md) usa `/api/metas`, autenticação própria e diário imutável de definições/medições, sem depender da flag ou chave da IA.

O painel demonstrativo anterior foi retirado do cliente. O endereço antigo `/ia` continua levando à página padrão. O servidor mantém o bot anterior, o motor estruturado legado e o WhatsApp suspensos por `ASSISTENTE_ATIVO=false` e devolve `FEATURE_DISABLED`/503 para bot/WhatsApp. A configuração de credenciais não os reativa.

## Alertas persistidos e processamento temporal

`services/alertas/` contém contratos, registro e publicação transacional/eventos. A fachada SQL de consulta agrupada pertence a `services/pecuaria/sanidade/alertas/consulta-alertas.ts`, sem dependência clínica no núcleo comum. `Alerta`/`EventoAlerta` no schema `public` conservam identidade por proprietário estável + produtor + tipo + ocorrência, revisão, autoria e snapshot inicial. O sítio operacional é um escopo mutável separado dessa identidade. Sanidade mantém regras/necessidades e programação no schema `pecuaria`; o núcleo não executa suas condições durante GET. O ledger de atendimento protege a exclusividade de aplicação/exame entre necessidades. Detalhe na origem revalida contexto; resumos registrados não incluem custos. Veja o [serviço de alertas sanitários](server/src/services/pecuaria/sanidade/alertas).

`worker.ts` mantém `fetch` do Hono e implementa `scheduled` com Prisma Client próprio da invocação, encerrado ao final. O avaliador sanitário usa lotes, trava/lease e checkpoint confirmado com as publicações, expondo cobertura e falha nas consultas. `wrangler.jsonc` declara o cron geral a cada minuto e um cron específico de staging às 09h00, 09h15, 10h00 e 10h15 UTC. A configuração efetiva depende do ambiente publicado e das flags de cada rotina. `ALERTAS_CRON_ENABLED=false` é o padrão. Inativações de destinos sinalizam cobertura desatualizada para reconciliação em lotes. Cadastro/decisões têm endpoints, mas as interfaces de gestão e a liberação operacional mantêm seus gates próprios.

Quando habilitado, o vigia de avisos reserva os fatos e grava todas as caixas na mesma transação. Só depois envia os avisos aos aparelhos. O estoque mínimo acompanha o saldo disponível e reavalia os lotes na virada do dia após a validade. Os links individuais e agrupados mantêm o sítio de origem quando o saldo ou a operação pertence a um sítio específico.

## Sessão, permissões e sítio

Login, recuperação e definição de senha bloqueiam submissões concorrentes por instância e preservam campos após falhas. Convite/reset aguardam a validação do link antes de oferecer senha: HTTP 404 significa inválido/expirado; rede ou outras falhas oferecem nova tentativa sem afirmar que o token é inválido. O cliente de autenticação conserva o status HTTP no erro. Respostas de validação ou de criação de sessão de um link anterior são ignoradas quando o contexto muda ou desmonta. Essa proteção visual não substitui os gates nem a validade/uso único garantidos pelo servidor.

`app.ts` monta health, WhatsApp e auth pública antes de `authMiddleware`; WhatsApp tem validação própria e também está sujeito à suspensão do assistente. Rotas protegidas conferem sessão, validade, usuário e permissões no banco em cada requisição. A gravação de último uso e a renovação deslizante têm granularidade de 30 segundos, com renovação antecipada perto do vencimento. As áreas são `financeiro`, `pecuaria` e `leiloes`. Estoque exige Financeiro ou Pecuária. Flags e presets ficam em `services/auth/papeis.ts`.

Pessoas e Folha de pagamento são parte da área Financeiro para contas pessoais ativas. A aba legada `pessoas` e a aba Compromissos não condicionam o acesso. A consulta sem `verValores` expõe apenas a situação dos itens da folha. Lançamentos monetários exigem também `lancar`. As análises do painel gerencial, do assistente e das metas mantêm as permissões próprias, inclusive `verSalarios`.

`SHARED_ACCESS_TOKEN` mantém um dono sintético de transição. Sem usuários e sem esse token, o middleware permite acesso com dono sintético somente fora de produção. Em `NODE_ENV=production`, esse caso responde 503 por bootstrap incompleto; quando há usuários e nenhuma sessão válida, responde 401.

`comPropriedade()` inclui sessão e `X-Propriedade-Id`. A seleção visual/consolidada não autoriza escrita global: use os resolvedores existentes de escopo e, em fatos pecuários, o sítio na data do evento. Permissões precisam ser conferidas também nos links de retorno, DTOs, agregados e exportações.

O acesso à IA Terrano, Radar e Metas está temporariamente suspenso para todos, inclusive donos e administradores. A chave `ACESSO_IA_METAS_ATIVO` em `client/src/featureFlags.ts` e `server/src/featureFlags.ts` controla a navegação e as APIs nos dois ambientes. A suspensão preserva os históricos e as rotinas agendadas.

A opção **Pecuária somente para consulta** (`pecuariaSomenteLeitura`) exige a área Pecuária para leitura e bloqueia as escritas mesmo com `lancar`. O Financeiro e o Estoque mantêm seus lançamentos. Compras, devoluções e estornos que alteram animais exigem permissão de escrita na Pecuária. As prévias de seleção de visitas e de protocolos permanecem disponíveis para consulta.

A opção **Restringir gestão** (`restringirGestao`) bloqueia o Painel administrativo, IA Terrano, Radar, Metas e Configurações gerais para usuários sem administração de acessos. A barra lateral, a busca e os links diretos usam a mesma autorização. As APIs do assistente e de metas conferem a restrição na sessão e o Radar ignora essas contas na atualização agendada. Para ocultar também Configurações financeiras, retire a aba `cadastros`. Os dados de referência usados nos lançamentos continuam disponíveis.

A seleção de sítio é uma preferência em `sessionStorage`, separada por usuário e aba, restaurada após recarregar a interface. Consolidado remove essa preferência; troca de conta não reutiliza o escopo da conta anterior. Sem armazenamento disponível, a seleção funciona em memória. A preferência não substitui a autorização do servidor nem o sítio histórico do fato.

Operações financeiras usam contratos explícitos de DTO para ocultar valores em todos os tipos e respostas de escrita, mantendo quantidades e rastreabilidade. Consultas monetárias agregadas, relatórios/documentos e revisão de fatos financeiros exigem `verValores` no servidor. Rascunhos não são devolvidos como formulários mascarados: suas rotas exigem a permissão para impedir autosave destrutivo de campos ocultos. Sem valores, novas operações usam envio direto com preços manuais; confira o [controle de acesso do Financeiro](server/src/routes/financeiro.ts).

## Armazenamento e configuração

`env.ts` valida configuração no carregamento. R2 é o armazenamento atual obrigatório: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NOTAS` e `STORAGE_NAMESPACE` (`dev`, `staging`, `prod`, `test`). Não existe seleção atual por `STORAGE_DRIVER` nem fallback de disco local.

Novos objetos são segregados por namespace; a leitura usa as chaves persistidas, incluindo arquivos anteriores. Preserve esses caminhos. Anexos e relatórios são objetos privados acessados pelos fluxos autorizados do servidor. Credenciais ficam fora do Git. `JWT_SECRET` também assina os intents de upload direto; as sessões de usuário são persistidas no banco, não JWTs. O exemplo completo está em `server/.env.example`.

## Testes

Vitest em ambos os workspaces; teste perto do código. O servidor inclui `src/**/*.test.ts`, `prisma/seed/**/*.test.ts` e os helpers históricos testados em `seedatev3`, `seedatev4` e `seedatev5`. Seu setup fornece R2 inerte, sem acesso ao bucket; para unitários basta uma `DATABASE_URL` inerte. Testes de transformação IDEAGRI usam `node --test scripts/*.test.mjs`. O planejamento da manutenção local dos sítios usa `node --test server/scripts/consolidacao-sitios-local/modelo.test.mjs`, sem acesso ao banco.

As flags `AUTH_DB_INTEGRATION=1`, `PECUARIA_DB_INTEGRATION=1` e `FINANCE_DB_INTEGRATION=1` habilitam casos com PostgreSQL real. No desenvolvimento local, use somente `fazendinha_seedatev3`, com todas as migrations, após revisar se a suíte cria/remove apenas fixtures próprias. Não crie clones nem bancos auxiliares. `test:financeiro:integration` e os testes que recriam estrutura ficam restritos ao CI externo; não execute essa bateria no ambiente local. Seus tipos podem ser conferidos por `tsc -p server/tsconfig.financeiro.json`.

Quando qualquer flag de integração está habilitada, o Vitest do servidor executa os arquivos em sequência: compartilham o banco e transações Serializable de cenários independentes podem conflitar mesmo com fixtures distintas. Os testes de concorrência mantêm suas operações simultâneas dentro de cada caso. Sem as flags, os arquivos unitários continuam paralelos. O cenário sanitário com 101 participantes tem limite próprio de 30 segundos para criar e consultar os fatos reais; os demais conservam o limite padrão.

`.github/workflows/staging.yml` compila os dois workspaces, testa o transformador, a interface e o servidor com banco efêmero, além de executar a bateria financeira separada e conferir os contratos da carga V4 e da seed única. O job `seed-unificada` verifica baseline, interrupção/retomada e reexecução idempotente no PostgreSQL efêmero do CI. Testes unitários, integrações e homologação visual/manual são evidências distintas.

Após os três jobs de CI, pushes em `staging` publicam no STG e pushes em `main` publicam em produção, sujeitos aos gates dos environments. PRs e acionamentos manuais executam apenas CI. Configuração e promoção após homologação ficam em [DEPLOY.md](DEPLOY.md).

## Interface unificada

Consultas tabulares reutilizam `financeiro/BarraConsulta.tsx` e `PainelFiltros.tsx`: a composição visual não executa consultas nem mantém cópias dos filtros de domínio. Cada consumidor conserva valores, autorização, handlers, paginação e contratos de URL. `PainelFiltros` usa o Dialog compartilhado, centralizado, com corpo rolável e ações persistentes. A composição de campos e intervalos é compartilhada por `CampoFiltro`/`GrupoCamposFiltro`; o modal controla o foco inicial no título, e datas reutilizam `DatePicker`. Os consumidores fornecem os valores e handlers, sem redefinir medidas da estrutura. `useRascunhoConsulta.ts` mantém a cópia editável do modal; só a aplicação explícita entrega o conjunto ao domínio. Fechar ou cancelar descarta essa edição, e limpar no painel não executa a consulta. Estados de seleção única frequentes usam `SituacoesConsulta`; critérios adicionais têm identificação e remoção junto à tabela. O adaptador `BarraFiltros` da Pecuária delega à mesma composição. Em Operações, `FiltrosOperacoes.tsx` compõe os critérios das colunas e do modal com o mesmo rascunho; `ContextoOperacao.tsx` apresenta os vínculos de leitura de parceiro e impactos. `ColunaTabela.cabecalho` permite um controle no cabeçalho sem substituir o título textual dos cartões. O modo de cartões com links mantém botões de contexto fora do botão que abre o registro. Tabelas contextuais nativas usam `consulta-tabela` somente na apresentação em tela; a impressão não recebe essas regras.

Financeiro, Pecuária, Estoque e as demais telas autenticadas compartilham os tokens de `client/src/styles/cooperativa-theme.css`. Os [princípios de design](client/DESIGN.md) orientam novas propostas. Os componentes descritos aqui explicam a implementação atual. PageHeader, CabecalhoTabela, SubTabs e TabelaFinanceira compõem cabeçalhos, abas e listagens reutilizando as primitivas existentes. As larguras de referência das colunas determinam sua proporção em tela, com expansão explícita por `larguraFlexivel` quando necessária. O catálogo de protocolos fornece `visualizacao="tabela"` na escolha explícita para conservar colunas e rolagem no móvel; os consumidores automáticos mantêm sua adaptação existente. Comandos secundários usam DropdownMenu com as mesmas condições de domínio. `styles/tabelas-operacionais.css` unifica cabeçalhos, densidade e hover das consultas compartilhadas e contextuais, sem aplicar essas regras aos documentos de impressão. Seleção e persistência de temas não estão implementadas.

Consultas visuais reutilizam `components/VisualizacaoConsulta.tsx` para a preferência individual e a URL, e `ConsultaVisual.tsx` para cartões com navegação separada dos comandos e agrupamento cronológico. O agrupamento conserva a ordem recebida e não reúne registros separados pela ordenação. Os consumidores mantêm os dados, filtros, seleção, ações e paginação do domínio ao alternar a apresentação. Componentes sanitários adaptam resultados e prazos sem atribuir interpretação clínica; a cronologia do animal usa leituras existentes autorizadas e distingue data do fato da auditoria. O histórico de dietas usa os limites registrados das vigências, sem presumir consumo.

Os seletores de opção única usam o popup compartilhado `components/ui/select`, com busca por rótulo sem distinguir maiúsculas ou acentos, estado sem resultados e navegação por teclado. Digitar não troca o valor selecionado; fechar limpa a busca e devolve o foco ao gatilho. Itens filtrados continuam montados para conservar rótulo e valor nativo do formulário, mas não ficam visíveis nem recebem foco na navegação. `SelectCampo` adapta os filhos `option`/`optgroup`, preserva grupos, opções desativadas, valores numéricos e opções sem `value` explícito; vazio continua vazio para a validação de campos obrigatórios. A busca é local às opções já disponíveis, não amplia o escopo autorizado nem consulta outros registros no servidor. Menus de ações não são seletores e não recebem busca.

Acessos usa uma lista pesquisável por nome/e-mail e filtrável por situação, ao lado do editor no desktop e acima dele em telas estreitas. As contagens ficam no cabeçalho da lista. O editor apresenta áreas, permissão de registro e visibilidade de valores da pessoa selecionada, com estados pressionados acessíveis nos controles e revogação em seção própria. A busca é local aos usuários autorizados retornados pela API e não modifica permissões; alterações continuam usando os endpoints e a confirmação de revogação existentes.

Convites concorrentes para o mesmo e-mail são serializados. Desativar a conta invalida suas sessões e links pendentes na mesma transação. Reativá-la preserva a invalidação.

O editor de permissões aguarda a resposta do servidor antes de apresentar a alteração como salva, bloqueando novos comandos durante essa gravação. Falhas preservam o estado anterior. Copiar um convite só anuncia sucesso após a confirmação do clipboard; quando indisponível ou negado, oferece orientação de cópia manual. Convites e modais legados ativos usam a primitiva Radix compartilhada para foco protegido, Escape e devolução do foco ao acionador. Datas iniciais financeiras seguem o calendário local compartilhado, sem converter a data do usuário para UTC.

`DialogContent` e `SheetContent` também conservam o elemento que tinha foco antes da abertura quando o fluxo é controlado sem `Trigger` Radix. No fechamento, devolvem o foco a esse elemento se ainda estiver conectado/habilitado, respeitando um destino explícito do consumidor. Campos de texto e áreas de texto no conteúdo/diálogos usam 16px em larguras até 900px para leitura e prevenção de zoom de foco móvel; isso não substitui homologação em Safari/dispositivo físico.

A navegação de Pecuária inclui Rebanho, Alertas, Bezerreiro, Reprodução, Visitas, Sanidade, Nutrição e Leite. A pesagem coletiva é ação da seleção em Animais, e `/pecuaria/pesagem-manejo` permanece alias que conserva consulta e fragmento. Os resumos nutricionais usam o agregado de leitura `/api/pecuaria/rebanho/nutricao/resumo`: o banco soma o histórico confirmado por fechamento/lote e o servidor aplica escopo e mascaramento. O cliente não percorre mais páginas do histórico para montar o panorama; o histórico detalhado conserva paginação, com filtro de situação no servidor. As gravações de domínio não mudam; confira as [rotinas da Pecuária](server/src/services/pecuaria).

A entrada **Relatórios** abre Modelos em `/relatorios`. Os caminhos `/relatorios/novo` e `/relatorios/modelos/:id` pertencem à mesma central. Ela requer conta pessoal ativa com acesso a Financeiro, Pecuária ou administração de acessos. O servidor determina o catálogo por origem e permissão. A aba financeira `relatorio` conserva a autorização para os PDFs e rascunhos em `/financeiro/relatorios`. O app instalado mantém o recorte de consulta financeira. Veja o [contrato da busca global](docs/busca-global.md#relatórios).

O shell mantém tokens e navegação disponíveis durante o carregamento sob demanda de Financeiro, Rebanho, Sanidade, Nutrição, Estoque, Relatórios e Configurações. Os imports lazy ficam fora do componente App para conservar identidade; Suspense apresenta o carregamento sem mudar contratos de URL, gates ou a chave de remontagem por sítio.

Em navegadores com `scrollbar-gutter`, a raiz reserva espaço estável para a rolagem. Quando o Radix bloqueia a rolagem em um overlay, a margem compensatória adicional é neutralizada para não duplicar esse espaço; foco protegido e bloqueio da rolagem permanecem ativos. Navegadores sem suporte conservam a compensação original. Filtros das listagens usam superfície de formulário, distinta do cabeçalho tonalizado da tabela; números e ações mantêm alinhamento consistente. O skeleton do panorama nutricional representa o resumo e a tabela de lotes, sem reservar gráficos redundantes.

Na Nutrição, `ConteudoEstavel` conserva apenas a altura anterior enquanto o novo contexto anuncia carregamento (`aria-busy`). A reserva é liberada ao concluir ou falhar a consulta. Dados do contexto anterior não ficam visíveis nem são reutilizados para impedir a contração intermediária do layout; não há cache novo nem mudança no escopo das consultas.

## Base comum de Pecuária

Sanidade e Reprodução compartilham Protocolo, EtapaProtocolo, ProgramacaoProtocolo, ParticipacaoProtocolo e TarefaProtocolo. ExameAnimal reúne evidência e observações; InterpretacaoReprodutiva conserva os vínculos clínicos. PeriodoReprodutivoAnimal é a fonte do papel por data. Views de leitura preservam os contratos IATF anteriores sem escrita paralela. O [núcleo comum](server/src/services/pecuaria/protocolos) implementa identidade, versões, histórico, migração e retorno coordenado.

As consultas operacionais de partos e indicadores carregam períodos iniciais e reutilizam o seletor de datas. As emissões anteriores e os filtros especializados continuam em `/pecuaria/relatorios?tipo=partos` e `/pecuaria/relatorios?tipo=indicadores`. A seleção do sítio vem do cabeçalho. Os atalhos de personalização e os endereços antigos com `tipo=builder` abrem o editor da central. A política reprodutiva fica em Configurações da Pecuária. Veja o [roteamento da interface](client/src/router.ts).

No Rebanho, carregamentos de dados preservam cabeçalho e navegação da rota. A lista de animais prioriza busca/filtros/tabela; a ficha do lote usa abas com fragmentos `#lote-*`, conservando componentes e rascunhos montados. Na aba Geral da ficha animal, os quatro cabeçalhos de seção recolhem o conteúdo e preservam seu estado. Dimensões comuns ficam em `client/src/pecuaria/rebanho/rebanho-layout.css`; as regras de dados e navegação estão em [manual de uso](docs/guia/04-pecuaria-rebanho.md).

Modais comuns de `financeiro-ui.tsx` usam `data-fin-scroll="conteudo"` para conservar a rolagem vertical dentro da altura máxima. A decoração compartilhada de diálogos não pode cortar ações abaixo da dobra; formulários e detalhes auxiliares usam diálogos centrais com rolagem no corpo e ações acessíveis.


O shell compartilha gutters simétricos de 24/20/16px conforme a largura. Os itens de IA Terrano e Metas seguem ocultos durante a suspensão. A sidebar centraliza os controles no trilho recolhido; o seletor de sítio mantém um único fundo nesse estado. Rebanho → Animais usa tabela compacta no desktop e lista no celular. Peso/GMD, idade e datas permanecem disponíveis nos DTOs e nas consultas correspondentes. Essas alterações não modificam rotas, filtros, serviços ou persistência.

## Teclado nos checkboxes

O componente compartilhado `client/src/components/ui/checkbox.tsx` aceita Enter para alternar a seleção, além de Espaço. Enter não submete o formulário, não repete a alternância ao manter a tecla pressionada e respeita controles desabilitados e o cancelamento pelo consumidor.
