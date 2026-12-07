# Produtos: catálogo do sistema e produtos da fazenda

Contrato do catálogo e dos produtos da fazenda.

O Fazendinha traz um **catálogo de produtos** pronto, igual para todas as instalações. O usuário busca e usa os itens do catálogo sem cadastrá-los. Um **produto da fazenda** (`Produto`) só é criado quando o item é usado numa operação salva, ou quando o usuário cadastra um produto que não está no catálogo. Só o produto da fazenda tem estoque, custo, fornecedores, perfis e demais funções operacionais.

Fonte inicial: lista pública de produtos, extraída do arquivo `DADOS000.FDB` (IDEAGRI) por já trazê-la estruturada. Uso liberado em 09/11/2026.

## Duas camadas

| | Catálogo (`ProdutoCatalogo`) | Produto da fazenda (`Produto`) |
|---|---|---|
| Origem | Migration de dados versionada | Adoção de item do catálogo ou cadastro manual |
| Conteúdo | Nome, apresentação, fabricante, classificação técnica, princípios ativos, unidade e uso sugeridos | Todos os campos atuais: categoria financeira, unidade, centros de custo, estoque mínimo, fornecedores, partidas, perfis sanitário e nutricional, situação |
| Escrita pela aplicação | Nenhuma | Fluxos atuais de cadastro e operação |
| Aparece em | Busca dos seletores de produto | Busca, estoque, operações, relatórios |

O catálogo não tem saldo, custo, categoria financeira, centro de custo, estoque mínimo, fornecedor, carência ou dose. Esses dados existem apenas no `Produto`.

## Modelo de dados

Tabelas do catálogo em `public`. A aplicação só as lê: não há rota nem serviço de escrita; a escrita vem apenas das migrations de dados. (O projeto não separa papéis de banco hoje, então não há `GRANT` específico.) Novos itens usam UUIDs determinísticos da fonte; correspondências já instaladas conservam seus IDs e vínculos, que podem diferir entre ambientes.

| Entidade | Campos |
|---|---|
| `ProdutoCatalogo` | `id`, `codigoOrigem` (único por `fonte`), `fonte` (ex.: `IDEAGRI_DADOS000`), `nome`, `nomeNormalizado`, `apresentacao?`, `fabricanteId?`, `classificacaoTecnicaId?`, `unidadeSugerida` (`UnidadeMedida`), `usoSanitario`, `usoNutricional`, `usoGenetico`, `ativo`, `versaoCatalogo`, `atualizadoEm` |
| `FabricanteProduto` | `id`, `codigoOrigem`, `nome`, `nomeNormalizado` único, `ativo` |
| `ClassificacaoTecnicaProduto` | `id`, `codigoOrigem`, `nome`, `nomeNormalizado` único, `ativo` |
| `PrincipioAtivo` | `id`, `codigoOrigem`, `nome`, `nomeNormalizado` único, `ativo` |
| `ProdutoCatalogo.servico` | Identifica referência de serviço para operação financeira sem movimentação de estoque |
| `ProdutoCatalogoPrincipioAtivo` | `produtoCatalogoId`, `principioAtivoId`, `ordem`. Lista simples, sem concentração e sem versão |

Acréscimos em `Produto`:

| Campo | Regra |
|---|---|
| `produtoCatalogoId?` | FK `RESTRICT`, **único**: no máximo um produto da fazenda por item do catálogo |
| `nome` | Continua obrigatório e único. Na adoção recebe o nome do catálogo (ver Herança) |
| `apresentacao?`, `fabricanteId?`, `classificacaoTecnicaId?` | Null em produto adotado = herda do catálogo. Preenchido = alterado pela fazenda |
| `codigoReferencia?`, `observacao?`, `conservacao?` | Só da fazenda; não herdam |

Item inativo no catálogo continua legível pelos produtos que o adotaram, mas deixa de aparecer na busca.

## Herança

- **Valor efetivo** de `apresentacao`, `fabricante` e `classificacaoTecnica`: valor do `Produto` se não nulo, senão o do item do catálogo. Calculado no serviço (DTO), nunca gravado como cópia.
- **Nome**: por causa da unicidade atual de `Produto.nome`, a adoção grava no `Produto` o nome completo do item, `"<nome> (<apresentação>)"` quando houver apresentação. Na fonte, 703 nomes se repetem com apresentações diferentes (ex.: "Biomox 20% PS" em sachês de tamanhos distintos), então o nome sozinho colidiria. A flag `nomeAlterado` (default false) indica se o usuário mudou o nome; a carga de cadastros padrão preserva o nome e os demais dados já existentes no produto da fazenda.
- **Princípios ativos**: sempre do catálogo, sem edição pela fazenda nesta entrega. Produto manual não tem princípios ativos.
- **Restaurar** um campo grava null (ou `nomeAlterado = false` e o nome do catálogo) e volta a herdar.
- A ficha indica a origem dos campos herdáveis. O formulário identifica os campos alterados pela fazenda e oferece **Restaurar**. A ajuda do campo explica a volta à herança ao salvar apresentação, fabricante ou classificação vazios.

Produto manual (sem `produtoCatalogoId`) não herda nada; `fabricanteId` e `classificacaoTecnicaId` podem apontar para os cadastros do catálogo, opcionalmente.

## Adoção

1. O seletor devolve itens de dois grupos: **Meus produtos** (`Produto` ativos) e **Catálogo** (itens ativos ainda não adotados). Itens já adotados aparecem só como Meus produtos.
2. A operação (compra, aplicação sanitária, movimento de estoque etc.) envia `produtoId` **ou** `produtoCatalogoId`, nunca os dois.
3. Ao salvar com `produtoCatalogoId`, o serviço chama `adotarProdutoCatalogoTx(tx, produtoCatalogoId, sugestoes)` dentro da transação da operação:
   - `INSERT … ON CONFLICT (produtoCatalogoId) DO NOTHING`, depois lê o `Produto` vinculado. Duas operações simultâneas resolvem para o mesmo produto.
   - Campos gravados: `nome`, `unidade` (sugerida pelo catálogo ou escolhida na linha), `categoriaId`, usos sanitário/nutricional/genético do catálogo, `produtoCatalogoId`. Herdáveis ficam null.
   - Se `nome` colidir com outro `Produto` sem vínculo, a operação falha com conflito que identifica o produto existente; a interface oferece usá-lo. Não há fusão automática.
4. Operação cancelada ou com erro não cria produto (mesma transação).
5. O catálogo pode ser usado em compra de estoque, inventário inicial, bonificação, movimento manual de estoque, aplicação sanitária com origem **Incluso no serviço** fora de fluxos de tarefa e planejamento de aplicação ou inserção no **cadastro de modelos reprodutivos**. Para o modelo, `planoAplicacao` recebe um ID de produto da fazenda ou do catálogo. O salvamento resolve o catálogo dentro da transação da versão, valida o uso sanitário, a categoria ativa e a unidade da dose, e guarda o ID de Produto na estrutura publicada. Consultas e estimativas do modelo são leituras. Tarefas, visitas e atendimento de protocolos continuam aceitando apenas Meus produtos. A aplicação sanitária e o cadastro reprodutivo exigem categoria ativa quando o catálogo não oferece sugestão. Uma adoção concorrente pode retornar 409 para nova tentativa.

### Categoria financeira sugerida

A linha da operação mostra a categoria antes de salvar:

- Categorias ativas com a mesma flag de uso do item (`usoSanitario`, `usoNutricional`, `usoGenetico`). Exatamente uma → preenchida. Zero ou várias → campo vazio, obrigatório como hoje.
- Item com mais de um uso: interseção das flags; mesma regra.
- A escolha do usuário na linha vale para a adoção e não é memorizada no catálogo.

## Carga e atualização do catálogo

A migration `20261124170100_cadastros_padrao` provisiona em transação as 2.583 referências finais e seus fabricantes, classificações, princípios e curadorias documentais. As fontes versionadas permanecem em `scripts/catalogo-produtos/` e no histórico do repositório; o arquivo FDB não integra o repositório. A carga reutiliza identidades existentes sem alterar seus campos, status, IDs ou vínculos e não cria produtos operacionais. Conflitos de identidade interrompem a transação. Uma nova execução direta não deve alterar registros já instalados; testes de CI verificam a reaplicação e os conflitos.

A migration `20261207190000_expansao_catalogo_publico` completa a fonte pública com 7.544 chaves, sendo 7.543 de classes fora do recorte anterior e o serviço Agenda macro (código 11123). A instalação padrão passa a ter 10.120 referências do DADOS000 e conserva as sete referências históricas já instaladas do DADOS777. As referências entram por `(fonte, codigoOrigem)`, inclusive quando o nome se repete. Na expansão, os códigos 1093 e 1094 de fabricante têm o mesmo nome “Buckman Laboratórios Ltda.” e apontam para o cadastro único 1093. As apresentações disponíveis vêm do nome na origem. A unidade sugerida é UN segundo o cadastro de origem. Os vínculos com princípios ativos preservam a ordem da origem. Essas referências entram sem perfil sanitário, nutricional ou genético. O serviço tem `servico = true` e é usado como item não estocável. A expansão preserva dados e vínculos já instalados, incluindo bulas, apresentações e produtos adotados.

Para reproduzir o SQL a partir do DADOS000.FDB conferido, execute a extração em cópia de leitura e gere o arquivo de migration:

```sh
node scripts/extract-ideagri-products.mjs /caminho/DADOS000.FDB /caminho/extracao
node scripts/catalogo-produtos/gerar-expansao-publica.mjs /caminho/extracao/ideagri-produtos.json /caminho/migration.sql
```

O SHA-256 do FDB é `f58ea3cd3e4e4a8bfb7d686a51c0123b9def9cc8ae39d3545f8cddcbb0f249b7`. O gerador verifica a fonte e as contagens antes de gravar. A equivalência da baseline no CI cobre a expansão e a repetição sobre um banco de ensaio.

Evoluções futuras do catálogo exigem migration própria, revisão das referências e preservação dos produtos adotados e fatos históricos. A aplicação só consulta o catálogo. A adoção operacional continua pelo fluxo da fazenda.

## Interface

- **Seletor de produto**: um campo abre modal centralizado com abas "Meus produtos" e "Catálogo" quando o fluxo aceita ambas. A lista reúne nome, apresentação e fabricante na mesma linha conforme o espaço. A seleção requer confirmação e o resumo também mostra a classificação quando disponível. A busca permanece ao trocar de aba. Cancelar preserva o valor anterior. O modal tem altura estável e a lista de resultados rola em uma área própria. A paginação exibe a faixa de resultados e fica visível ao carregar outra página. Em telas estreitas, as setas ficam ao lado da posição atual. O catálogo inclui somente referências ativas ainda não adotadas. Os fluxos que aceitam apenas Produtos usam a mesma apresentação sobre suas próprias listas ou consultas, sem ampliar os itens elegíveis. No tablet sanitário a multisseleção usa a fonte própria, mantém os IDs de referência e só aplica a escolha ao confirmar.
- **Cadastrar produto**: o formulário `FormProduto` aceita referência opcional ainda não adotada ou cadastro manual. Escolher referência não escreve; ao salvar, complementos e perfis são validados e gravados atomicamente, com auditoria. Referência já adotada ou adoção concorrente produz conflito sem sobrescrever o produto existente.
- **Ficha do produto adotado**: campos herdáveis com indicação de origem e ação Restaurar; princípios ativos somente leitura; campos da fazenda editáveis como hoje.
- **Tela de Produtos (Estoque)**: lista só Meus produtos. Busca no catálogo apenas pelo seletor e pela aba única de consulta "Catálogo" (`/estoque?aba=catalogo`), somente leitura, com produto, fabricante, classificação, uso e situação na fazenda. Fabricantes, classificações e princípios ativos não têm abas próprias; seguem como filtros de Produtos. Links antigos `?aba=fabricantes|classificacoes-tecnicas|principios-ativos` abrem o Catálogo.
- Estados: carregando, erro com Tentar novamente, busca sem resultado, conflito de nome na adoção, item do catálogo inativo já adotado. Fluxos com cadastro avulso oferecem **Cadastrar produto** na busca vazia. No cadastro de modelos reprodutivos, o seletor permite escolher produtos existentes ou itens do catálogo para adoção na gravação da versão.

## API

| Operação | Contrato |
|---|---|
| `GET /api/estoque/produtos/busca?q=&uso=&limite=` | `{ meus, catalogo }`, cada grupo até `limite` (padrão 10, máximo 50). `meus`: produtos ativos no formato do cadastro, com a mesma busca por nome de `GET /estoque/produtos`. `catalogo`: itens ativos não adotados, por nome normalizado ou fabricante, com `nomeCompleto`, `apresentacao`, `fabricante`, `unidadeSugerida` e `categoriaSugeridaId` |
| `GET /api/estoque/produtos/busca?origem=meus\|catalogo&q=&uso=&pagina=&porPagina=` | Consulta paginada por origem, com total; preserva os filtros de uso e somente referências não adotadas. |
| `GET /api/estoque/catalogo?busca=&pagina=&porPagina=` | Consulta paginada (padrão 20, máximo 50) dos itens ativos; cada item indica o `produtoId` que o adotou |
| `GET /api/estoque/catalogo/:id` | Item, ativo ou não, com fabricante, classificação e princípios ativos em ordem |
| Operações que recebem `produtoCatalogoId` | Item de operação financeira (categoria da própria linha; unidade da linha quando reconhecida), aplicação sanitária (individual e coletiva) e ajuste manual de estoque. Aplicação e ajuste aceitam `categoriaId` opcional, só junto de `produtoCatalogoId`, para a categoria do Produto adotado. Nunca `produtoId` e `produtoCatalogoId` juntos; o retorno traz o `produtoId` efetivo. Conflito de nome responde 409 com `produtoExistente: { id, nome }`. Os demais fluxos recebem só `produtoId` |
| `PATCH /api/estoque/produtos/:id` | `restaurarApresentacao: true` volta à apresentação do catálogo e retira o conteúdo local. `null` desfaz um texto local já preenchido e conserva conteúdo estruturado quando o texto já estava vazio. Fabricante e classificação voltam ao catálogo com `null`. Mudar `nome` marca `nomeAlterado` e `restaurarNome: true` volta ao nome do catálogo (409 se colidir). |

O DTO do produto traz os valores efetivos de `apresentacao`, `fabricante` e `classificacaoTecnica`, além de `produtoCatalogoId`, `nomeAlterado`, `origemCampos` (`catalogo` ou `fazenda` por campo), `catalogo` (`nomeCompleto`, `ativo`) e os `principiosAtivos` do item. A adoção usa `INSERT … ON CONFLICT DO NOTHING` sem alvo, que cobre as unicidades de `produtoCatalogoId` e `nome` sem abortar a transação; a releitura distingue adoção concorrente (mesmo produto) de nome já usado (conflito).

Leitura do catálogo exige sessão com acesso a Estoque (Financeiro ou Pecuária). Adoção acontece com a permissão da operação que a dispara.

## Fora desta entrega

Composição com concentração, versionamento de composição, perfil nutricional versionado, snapshot de composição na aplicação sanitária, catálogo de nutrientes, importação por fazenda com aceites, sinônimos de princípios ativos, edição do catálogo pela interface e sugestão de vínculo para produtos já cadastrados (fase posterior).

## Conteúdo da embalagem e consumo sanitário

O catálogo estrutura apresentações completas e simples em `conteudoEmbalagem`,
`rotuloEmbalagem` e `unidadeSugerida`. Volume é normalizado para mL, massa para g
e apresentações declaradas em doses para DOSE. Kits, concentrações, apresentações
compostas e textos incompletos continuam sem conversão de embalagem. Não se
calcula conteúdo a partir da concentração do princípio ativo.

A compra de estoque e o inventário inicial aceitam quantidades na unidade de controle ou em embalagens inteiras quando existe um fator de conversão compatível. Cinco frascos de 500 mL entram como 2.500 mL e cinco pacotes de 500 g entram como 2.500 g em produtos controlados nessas unidades. O valor informado por embalagem multiplica a quantidade de embalagens. O item conserva a unidade comercial e seu valor. O movimento recebe a quantidade física convertida e o mesmo valor total. O fator registrado na operação permite conferir o lançamento depois de uma mudança na apresentação.

Uma alteração na embalagem afeta os próximos lançamentos. A regularização de um cadastro antigo exige comprovar a unidade em que o estoque foi contado. Uma concentração como “10 mg/mL” e a capacidade de um equipamento, como uma seringa vazia de 60 mL, não determinam o conteúdo de uma embalagem. Quantidades em massa e volume são tratadas separadamente.

### Regularização de cadastros existentes

A rotina `server/src/scripts/regularizar-embalagens.ts` diagnostica os cadastros em bloco e aplica a evidência conferida por produto. Quando a unidade física já é adequada, grava só a apresentação de compra. Um saco de 50 kg de ração controlada em kg acrescenta o fator 50 kg à compra e conserva o estoque em kg. Para um cadastro em unidades de embalagem que ainda não tem histórico nem dependências operacionais, a unidade pode passar a mL ou g com o mesmo ID.

Um cadastro com histórico conserva o ID, a unidade e os fatos originais. A regularização cria um sucessor e reconcilia fisicamente o saldo entre os dois na data do corte. A saída do cadastro anterior e as entradas do sucessor pertencem à mesma transação, com os valores de cada base de custo e as quantidades e validades dos lotes com saldo. A ficha de cada cadastro abre a ficha correspondente pelo vínculo de reclassificação. Quando há referência de catálogo, a adoção ativa passa ao sucessor e o cadastro anterior conserva a referência como origem histórica. A operação não cria despesa nem movimento de conta. Uma compra de quatro frascos de 100 mL por R$ 408,00, com todo o saldo ainda em estoque, gera saída de quatro unidades e entrada de 400 mL pelo mesmo valor de estoque. A nota e a entrada original ficam no cadastro anterior.

Após o corte, estornos físicos do cadastro anterior exigem conciliação com o saldo do sucessor. O bloqueio também vale para o cancelamento financeiro que geraria um desses estornos. A documentação de valor da reclassificação permanece na evidência e na auditoria.

Com o ambiente autorizado carregado e a migration publicada, execute os comandos da raiz do repositório:

```sh
pnpm --filter rionovo-server exec tsx src/scripts/regularizar-embalagens.ts --diagnosticar
pnpm --filter rionovo-server exec tsx src/scripts/regularizar-embalagens.ts --prever /caminho/manifesto.json
pnpm --filter rionovo-server exec tsx src/scripts/regularizar-embalagens.ts --aplicar /caminho/manifesto-revisado.json
```

O manifesto é uma lista JSON. Cada item informa `produtoId`, `unidadeAnterior`, `conteudo` em texto decimal, `unidadeConteudo`, `rotulo` opcional, `referencia`, `evidencia`, `data` e `usuarioId`. Uma execução de manutenção pode registrar `usuarioId: null` com `autorTecnico: { execucao, origem }`. Para um sucessor, informe `nomeSucessor` e todos os saldos positivos conferidos em `saldos: [{ propriedadeId, quantidade, valor, lotes }]`. Um produto com rastreio requer os lotes raiz e suas quantidades em `lotes: [{ partidaId, quantidade }]`. Em estoque único, liste o saldo uma vez e informe o sítio de registro do novo fato. Exporte o array `manifestoAplicavel` da prévia ao arquivo revisado. Cada `revisaoEsperada` vincula a conferência ao banco e ao estado apresentado. Um reenvio idêntico devolve a conciliação já registrada.

Produtos sem evidência suficiente, com saldo ou custo divergente, corte anterior a movimentos já registrados ou vínculos ativos que exigem revisão aparecem como pendência. Confira a abertura da valorização e os lotes antes de reapresentar a contagem. Resolva rascunhos e envios pendentes e revise receitas, protocolos, templates e programações pelo fluxo de cada domínio antes de mudar um cadastro usado neles. Aplicações já registradas preservam a unidade e os vínculos na data do fato. Serviços, materiais genéticos e insumos vazios cuja medida indica capacidade ficam com sua unidade original.

### Regularizar embalagens de produtos já cadastrados

O diagnóstico percorre também produtos com apresentação desconhecida. A comprovação vem do catálogo vinculado ou de documento de contagem que identifica o produto, o conteúdo e a unidade. Para a manutenção, execute em ambiente identificado `pnpm --filter rionovo-server exec tsx src/scripts/regularizar-embalagens.ts --diagnosticar`. Use `--prever manifesto.json` para confrontar a evidência com as referências operacionais, as quantidades e a valorização. A saída informa as pendências de cada produto e fornece o `manifestoAplicavel` com as revisões conferidas. O comando `--aplicar manifesto-revisado.json` lê esse conjunto e reconfere o estado do mesmo banco antes de gravar. Revise também as pendências quando houver sucesso parcial.

Um produto controlado em kg pode receber a apresentação “Saco de 50 kg” e conservar seu saldo em kg. Um produto contado em embalagens, com conteúdo comprovado e sem histórico dependente, pode passar para mL ou g no mesmo cadastro. Quando há histórico físico, a reclassificação transfere o saldo valorizado para um cadastro ativo com a nova unidade e vincula as duas fichas. Por exemplo, quatro frascos de 100 mL, avaliados em R$ 408 no total, originam 400 mL com o mesmo valor. O documento de abertura continua mostrando quatro frascos. A manutenção conserva os lotes e as camadas de custo e registra a evidência usada na conferência.

### Uso no tablet

O tablet oferece todas as apresentações sanitárias ativas do catálogo, além dos produtos locais. Selecionar ou enviar uma referência ainda não adotada não cria Produto, saldo ou custo: o envio conserva a identidade do catálogo, apresentação e unidade. A entrada normal de compra/estoque adota o produto; a aprovação resolve esse vínculo, confere a unidade histórica e exige saldo pelo consumo sanitário existente. Sem produto adotado ou saldo suficiente, o envio permanece pendente. Templates aceitam referências do catálogo e produtos locais; vínculos antigos continuam disponíveis sem duplicar apresentações. A busca global dos envios mantém o nome congelado nos itens e o destino da conferência, com os mesmos gates e escopo.

O tablet aceita a unidade real do Produto e até três casas decimais, conservando
a unidade no envio. UN, CX e SC exigem quantidades inteiras. Envios anteriores
sem unidade mantêm a interpretação histórica UN. A aprovação verifica se a
unidade do Produto ainda corresponde ao envio e usa o consumo sanitário
existente para converter unidades compatíveis e atribuir custo proporcional.

### Informações do medicamento

O tablet abre as informações em modal centralizado, com apresentação,
fabricante, classificação, princípios ativos, conservação e orientação técnica
já registrada na fazenda. Prazos desconhecidos continuam desconhecidos.
`orientacaoBula` no catálogo comporta referência documental com fonte HTTPS,
data de consulta, espécie, concentração, dosagem, via e cuidados. O vínculo
exige conferir a formulação e fabricante exatos. Sem referência conferida, a
tela informa a ausência. O catálogo atual não oferece cobertura de dosagem
validada para todos os medicamentos.

A orientação é de consulta e não preenche quantidade, carência ou diagnóstico
automaticamente. Conversão de embalagem é física e independente da dose clínica.

### Curadoria das referências oficiais

As referências conferidas ficam versionadas em
`scripts/catalogo-produtos/bulas/referencias-conferidas.json`; as pendências
investigadas ficam em `pendencias.json`. Cada vínculo identifica IDs,
fabricante e apresentações exatas. A carga por migration valida essa identidade
antes de escrever. O gerador `gerar-migration.ts` valida o contrato Zod
`orientacaoBulaSchema`; migrations já aplicadas permanecem imutáveis.

A versão 2 da orientação guarda o tipo de fonte (bula ou ficha técnica oficial),
URL, data de consulta, SHA-256 do documento, espécie, formulação e referências
por campo com seção e página quando disponível. O documento completo é acessado
na fonte, enquanto o catálogo armazena um resumo. Relações por peso conservam
faixas, unidades e condições. Uma dose por quarto, faixa etária ou indicação
não é convertida em dose universal por kg.

Quando uma ficha é complementada por catálogo técnico, imagem de tabela ou
prova oficial de sucessão do fabricante, `documentosComplementares` guarda
também URL, SHA-256, seção e página desses documentos. A referência por campo
aponta ao documento que sustenta o valor, sem preencher lacunas por analogia.
O lote `referencias-lote-ampliado.json` segue essa regra e é aplicado por
carga de cadastros padrão. Uma referência publicada pode continuar com campos
explicitamente não informados; publicação da fonte não significa ficha clínica
completa nem confirmação das demais apresentações do mesmo nome.

Carências têm estado próprio PRAZO, PROIBIDO ou NAO_INFORMADO. PRAZO aceita
zero somente quando expresso na fonte. Proibição e informação ausente usam
horas nulas. A indicação de prazo mantém a espécie, via e demais condições;
carências diferentes por via não são fundidas. Formulações divergentes, bulas
incompatíveis e apresentações não confirmadas ficam pendentes. Fabricantes
antigos não são substituídos por empresas atuais por semelhança de marca.

O Catálogo do Estoque abre as referências conferidas pelo nome do produto.
A URL `/estoque?aba=catalogo&referenciaCatalogo=ID&buscaCatalogo=NOME` permite
abrir a referência exata, inclusive pela busca global. A leitura exige as
permissões existentes de Estoque. O tablet reutiliza a mesma apresentação de
fontes, doses e carências. O conteúdo documental não altera os perfis técnicos
da fazenda ou o histórico sanitário, nem preenche automaticamente aplicações.
A cobertura é parcial e depende da confirmação individual das fontes.

O complemento conferido fica em `scripts/catalogo-produtos/bulas/referencias-complementares.json`, incluído na carga de cadastros padrão. `pendencias.json` registra os motivos das divergências examinadas; `cobertura-pendente.json` conserva o levantamento inicial, sem representar a cobertura atual após novas rodadas. Esses arquivos não representam ausência comprovada de bula no mercado. A situação operacional vigente vem do catálogo no banco.

A rodada `referencias-prioridade-estoque.json` prioriza nomes encontrados no saldo local. Itens sintéticos/demonstrativos e produtos sem fabricante/apresentação/vínculo não recebem referência por aproximação e não são vinculados automaticamente. A identidade entre fabricante histórico e grupo atual exige evidência oficial guardada na curadoria, além da conferência de nome, princípio ativo e apresentação. Tabelas oficiais publicadas como imagem mantêm URL e SHA-256 adicionais; doses em UI ou por indicação não viram relações por kg. A leitura de saldo considera apenas movimentos confirmados: entradas e ajustes com seu sinal, saídas com sinal invertido.

### Referências históricas do DADOS777

Cadastros próprios da fazenda que não existem no catálogo comercial podem ser incorporados sob a fonte distinta `IDEAGRI_DADOS777`, conservando o código original e a evidência da extração. A carga de cadastros padrão inclui Banamine (11268), Catosal B12 (11269) e Kinetomax (11357), a partir do arquivo de SHA-256 `65eada38680c2c71e8ff72f1676924eeda4c5d88c3552ec311e99a0877ded56a`. A unidade mL vem das anotações explícitas de aplicação; o frasco de Kinetomax de 100 mL vem do nome cadastrado na origem. Banamine e Catosal permanecem sem apresentação ou fator de embalagem. Esses cadastros não conferem fabricante, formulação, via, dose, bula ou carência; desconhecimento não é zero. Compra por embalagem exige identificar seu conteúdo antes da conversão. A incorporação cria apenas referências, sem adotar Produto, gerar saldo ou custo.

Templates do tablet podem reutilizar composições documentadas, com autoria e auditoria contendo a origem, SHA-256, identificadores dos fatos e critério de seleção. São pré-seleções editáveis. Quantidades padrão por vaca podem ser explicitamente configuradas por medicamento, com unidade congelada, autoria e auditoria; não são inferidas do histórico nem calculadas por peso. A unidade divergente impede salvar e uma mudança posterior de unidade retira o preenchimento automático até revisão. Valores já digitados pelo operador são preservados ao reaplicar o template. Templates anteriores continuam sem quantidade configurada. Intervalos e carências não são preenchidos automaticamente; variações históricas não são unidas num tratamento único. Tamanho de embalagem escolhido entre referências comerciais existentes não comprova o tamanho utilizado no fato histórico. A conferência local e as alternativas pendentes ficam em `.backups/ideagri-tratamentos-20261118/`, fora do versionamento de dados privados.

A conferência das doenças efetivamente registradas no DADOS777 usa `DOENCAANIMAL` e, para mamites, `MAMITE`/`TRATAMENTOBASE`; nomes do catálogo sem ocorrências não comprovam uso. Os nomes resumidos são preservados inclusive para categorias como Grumo, CCS e Mancando, sem convertê-las em diagnósticos. Cada template histórico representa uma composição identificável de um atendimento, não a união dos medicamentos de todos os animais. Observações abreviadas ou formulações ambíguas permanecem pendentes; Outros não recebe composição automática porque agrega problemas distintos. Um item isolado nas observações não comprova tratamento completo. Templates já configurados são preservados.

A carga de cadastros padrão inclui as referências próprias ECP (11179), Flumax (11199), Pencivet Plus (11203) e Excede (11294). Pencivet Plus não é associado por suposição às variantes PPU, Forte ou Superforte. Somente Excede tem embalagem identificada pelo nome de origem (100 mL); os demais permanecem sem fator. O vínculo das composições com os fatos e as pendências fica na auditoria e na conferência privada local, sem importar novas aplicações, movimentar estoque ou atribuir custos. A disponibilidade no tablet é verificada pela consulta operacional de opções; isso não equivale à homologação pela interface. A busca global continua encontrando os cadastros de doenças; templates mantêm a busca interna por doença/medicamento, conforme seu contrato.

### Conferência parcial por campo

A referência pode conservar dados oficiais confirmados mesmo quando outros campos ainda dependem de conferência. `orientacaoBula` versão 2 preserva o contrato anterior; versão 3 admite espécie, composição quantitativa, dosagem, via e cuidados nulos, exigindo motivo para cada ausência e fonte para cada valor preenchido. Carências desconhecidas continuam `NAO_INFORMADO` com horas nulas e motivo explícito; zero exige declaração oficial. A versão parcial não completa dados por semelhança de nome, cálculo indireto ou bula de outro país. Cada documento conserva URL, data, hash e seção/página por campo.

Itens sem referência validada guardam `conferenciaBula`, com estado de pesquisa, conferência ou identidade pendente, motivos por campo e links que ainda precisam de conferência. Esses links não validam os dados clínicos. O tablet e o catálogo mostram os mesmos dados confirmados e a lista de pendências; campos pendentes não ocultam os demais. Cadastros demonstrativos e produtos sem vínculo recebem explicação específica. O Banamine histórico, sem apresentação ou forma farmacêutica, não herda automaticamente dados do Banamine Injetável, pois existe também a versão transdérmica.

A carga de cadastros padrão inclui a conferência ao catálogo sanitário vigente, incorpora cinco referências do arquivo `referencias-parciais.json` e aproveita os motivos já documentados em `pendencias.json`. Doses dos templates, perfis da fazenda, aplicações e carências operacionais não são preenchidos a partir desse conteúdo de consulta. O vínculo com a referência oficial e sua versão não renomeia produtos históricos nem gera estoque, custo ou aplicação. O catálogo é a fonte de consulta; a confirmação administrativa conserva as guardas do fluxo sanitário.

Lotes posteriores usam `gerar-migration-incremental.ts`: cada atualização exige identidade exata e referência ainda vazia, sem reinicializar pendências ou sobrescrever referências anteriores. `referencias-continuacao-msd.json` conserva também as tabelas oficiais de dosagem como documentos complementares. Condições dependentes do parto permanecem descritas por extenso e sem horas fixas após aplicação; redação oficial contraditória mantém o campo pendente. Nenhum desses dados preenche automaticamente os perfis operacionais ou as quantidades dos templates.

O lote `referencias-lote-multifabricantes.json` amplia a consulta com fichas parciais por campo e uma tabela oficial de diluição. `pendencias-lote-multifabricantes.json` registra os motivos específicos das apresentações examinadas que não receberam vínculo. Relações de diluição para pulverização ou higiene permanecem no texto da fonte, sem se tornarem dose por kg ou conversão de saldo; espécies não bovinas permanecem explícitas. Divergência interna de carência, dosagem ou esquema especial mantém a pendência correspondente sem ocultar os outros campos confirmados.

A revisão ampliada fica em `referencias-revisao-catalogo.json`. `pesquisa-catalogo.json` registra todos os itens sem referência no início da rodada, o método efetivamente utilizado, fontes consultadas e consultas agrupadas com hash da evidência. Leitura de índice e tentativa de busca não equivalem a conferência exaustiva nem comprovam inexistência de bula; resultados de busca não validam conteúdo clínico. Formulação, apresentação, carências e demais campos continuam pendentes até confirmação individual. Os motivos anteriores são preservados nos itens não publicados. `gerar-migration-pesquisa.ts` acrescenta à migration apenas os motivos pendentes, exigindo identidade e conferência anterior iguais ao snapshot; referências confirmadas são geradas pelo fluxo incremental já existente. As evidências completas de consulta e documentos ficam no diretório privado indicado no levantamento.
