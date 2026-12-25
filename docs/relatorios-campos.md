# Campos do construtor de relatórios

Inventário dos [relatórios do Terrano](relatorios.md) para uma conta pessoal com todos os acessos. Cada linha de negócio pode ceder vários campos. A mesma medida em duas fontes conta uma vez em cada uma. O nome da coluna pode ser personalizado sem trocar o seu identificador.

Os 15 eixos reúnem 99 fontes e 1.402 pares de fonte e campo entre os dois modos financeiros. No modo Contas há 98 fontes e 1.387 campos. No modo Gastos há 97 fontes e 1.366 campos. As permissões individuais reduzem esses conjuntos. A referência definitiva de um perfil é a resposta autenticada a `GET /api/relatorios/catalogo`.

| Eixo | Fontes | Campos | Fontes com vínculo por animal |
|---|---:|---:|---:|
| Administração | 3 | 41 | 0 |
| Alertas | 1 | 16 | 1 |
| Bezerreiro | 10 | 110 | 6 |
| Custos | 2 | 56 | 2 |
| Estoque | 6 | 164 | 2 |
| Financeiro | 18 | 246 | 2 |
| Nutrição | 3 | 39 | 0 |
| Pessoas e Folha | 6 | 39 | 0 |
| Produção de carne | 2 | 15 | 0 |
| Produção de leite | 11 | 113 | 3 |
| Qualidade do leite | 1 | 19 | 1 |
| Rebanho | 11 | 223 | 7 |
| Reprodução | 15 | 193 | 8 |
| Sanidade | 7 | 84 | 5 |
| Visitas veterinárias | 3 | 44 | 1 |

## Administração

### Acessos personalizados

`adm-acessos` · conta de usuário · Tabela própria · Ambos os modos

Áreas e ações consideram as regras de acesso, inclusive o acesso integral da conta dona. As abas e a personalização mostram o cadastro. Contas inativas ou pendentes não têm acesso até a ativação.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Usuário | `nome` | Texto | — |
| Papel cadastrado | `papel` | Texto | — |
| Situação do acesso | `status` | Texto | — |
| Permissões personalizadas | `personalizado` | Sim ou não | — |
| Conta dona | `dono` | Sim ou não | — |
| Último acesso (UTC) | `ultimo` | Texto | — |
| Área Financeiro | `financeiro` | Sim ou não | — |
| Área Pecuária | `pecuaria` | Sim ou não | — |
| Abas configuradas | `abas` | Texto | — |
| Gerencia acessos | `gerenciarAcessos` | Sim ou não | — |
| Pode exportar | `exportar` | Sim ou não | — |
| Pode lançar | `lancar` | Sim ou não | — |
| Vê valores | `verValores` | Sim ou não | — |
| Permite análise salarial | `verSalarios` | Sim ou não | — |
| Pecuária somente para consulta | `pecuariaSomenteLeitura` | Sim ou não | — |
| Restringe gestão | `restringirGestao` | Sim ou não | — |
| Envia aplicações pelo tablet | `enviarAplicacoesTablet` | Sim ou não | — |
| Revisa aplicações do tablet | `revisarAplicacoesTablet` | Sim ou não | — |
| Gerencia modelos do tablet | `gerenciarTemplatesTablet` | Sim ou não | — |

### Cadastro do sítio

`adm-sitio` · sítio · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Sítio | `nome` | Texto | — |
| Apelido histórico | `apelido` | Texto | — |
| Cidade | `cidade` | Texto | — |
| UF | `uf` | Texto | — |
| Sítio principal | `principal` | Sim ou não | — |
| Sítio ativo | `ativo` | Sim ou não | — |
| Modo financeiro | `modo` | Texto | — |

### Papéis e permissões padrão

`adm-papeis` · papel · Tabela própria · Ambos os modos

As permissões individuais podem ser diferentes do padrão de cada papel. Consulte Acessos personalizados para conferir as exceções.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Papel padrão | `papel` | Texto | — |
| Descrição | `descricao` | Texto | — |
| Área Financeiro | `financeiro` | Sim ou não | — |
| Área Pecuária | `pecuaria` | Sim ou não | — |
| Abas configuradas | `abas` | Texto | — |
| Gerencia acessos | `gerenciarAcessos` | Sim ou não | — |
| Pode exportar | `exportar` | Sim ou não | — |
| Pode lançar | `lancar` | Sim ou não | — |
| Vê valores | `verValores` | Sim ou não | — |
| Permite análise salarial | `verSalarios` | Sim ou não | — |
| Pecuária somente para consulta | `pecuariaSomenteLeitura` | Sim ou não | — |
| Restringe gestão | `restringirGestao` | Sim ou não | — |
| Envia aplicações pelo tablet | `enviarAplicacoesTablet` | Sim ou não | — |
| Revisa aplicações do tablet | `revisarAplicacoesTablet` | Sim ou não | — |
| Gerencia modelos do tablet | `gerenciarTemplatesTablet` | Sim ou não | — |


## Alertas

### Alertas da Pecuária

`alertas` · Uma necessidade visível por linha · Vínculo por animal · Ambos os modos

Posição atual, incluindo o histórico e os alertas sem data. O sítio e o lote do animal são os atuais. A data de atenção não confirma atendimento.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Nome do animal | `nome` | Texto | — |
| Lote atual | `lote` | Texto | — |
| Área do cuidado | `area` | Texto | — |
| Tipo de cuidado | `tipo` | Texto | — |
| Cuidado | `titulo` | Texto | — |
| Motivo do alerta | `motivo` | Texto | — |
| Produto indicado | `produto` | Texto | — |
| Grupo de alertas | `disposicao` | Texto | — |
| Situação atual | `situacao` | Texto | — |
| Ciclo do alerta | `ciclo` | Texto | — |
| Data de referência | `referencia` | Data | — |
| Data de atenção | `atencao` | Data | — |
| Prazo | `prazo` | Data | — |
| Visível desde | `visivelDesde` | Data | — |
| Revisão do alerta | `revisao` | Número | — |


## Bezerreiro

### Banco de colostro

`bez-banco` · unidade do banco · Tabela própria · Ambos os modos

Unidades congeladas no período com a situação atual.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Código da unidade | `codigo` | Texto | — |
| Congelamento | `congelamento` | Data | — |
| Volume | `litros` | Número | L |
| Situação | `status` | Texto | — |
| Retirada | `retirada` | Data | — |
| Data e hora da retirada | `retiradoEm` | Data | — |

### Coleta de colostro

`bez-coletas` · lote de colostro da matriz · Vínculo por animal · Ambos os modos

A ligação individual é com a matriz. Inclui as situações registradas. Filtre a situação antes de somar quantidades.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Nome da matriz | `nome` | Texto | — |
| Data | `data` | Data | — |
| Quantidade | `litros` | Número | L |
| Primeira retirada | `primeira` | Sim ou não | — |
| Situação | `status` | Texto | — |
| Data e hora | `ocorridoEm` | Data | — |
| Horário estimado | `horarioEstimado` | Sim ou não | — |
| Responsável | `responsavel` | Texto | — |
| Observação | `observacao` | Texto | — |
| Data do estorno | `estornadoEm` | Data | — |
| Motivo do estorno | `motivoEstorno` | Texto | — |

### Destinações de colostro

`bez-destinos` · destinação · Tabela própria · Ambos os modos

Inclui as situações registradas. Filtre a situação antes de somar quantidades.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data | `data` | Data | — |
| Situação | `status` | Texto | — |
| Responsável | `responsavel` | Texto | — |
| Unidades do banco vinculadas | `unidades` | Número | — |
| Alocações vinculadas | `alocacoes` | Número | — |
| Observação | `observacao` | Texto | — |
| Data e hora | `ocorridoEm` | Data | — |
| Horário estimado | `horarioEstimado` | Sim ou não | — |
| Data do estorno | `estornadoEm` | Data | — |
| Motivo do estorno | `motivoEstorno` | Texto | — |

### Exames de imunidade da cria

`bez-imunidade` · exame vinculado à colostragem · Vínculo por animal · Ambos os modos

Resultados de exames com vínculo explícito. Compare apenas medições da mesma unidade e método.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Nome do animal | `nome` | Texto | — |
| Data | `data` | Data | — |
| Exame | `exame` | Texto | — |
| Método | `metodo` | Texto | — |
| Situação | `status` | Texto | — |
| Material | `material` | Texto | — |
| Instrumento | `instrumento` | Texto | — |
| Laboratório | `laboratorio` | Texto | — |
| Resultado numérico | `resultadoNumero` | Número | — |
| Resultado textual | `resultadoTexto` | Texto | — |
| Opção de resultado | `resultadoOpcao` | Texto | — |
| Unidade do tipo de exame | `unidade` | Texto | — |
| Responsável | `responsavel` | Texto | — |
| Observação | `observacao` | Texto | — |
| Data e hora | `ocorridoEm` | Data | — |

### Fases de aleitamento

`bez-fases` · período na fase · Vínculo por animal · Ambos os modos

Exibe a fase registrada em cada intervalo. O volume é o previsto por animal.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Nome do animal | `nome` | Texto | — |
| Lote | `lote` | Texto | — |
| Fase | `fase` | Texto | — |
| Início da fase | `desde` | Data | — |
| Fim da fase | `ate` | Data | — |
| Coleira | `coleira` | Texto | — |
| Cor atual da coleira | `cor` | Texto | — |
| Volume diário previsto | `litrosDia` | Número | L |
| Motivo | `motivo` | Texto | — |
| Versão da fase | `versao` | Número | — |

### Fornecimentos de colostro

`bez-fornecimentos` · fornecimento à cria · Vínculo por animal · Ambos os modos

O cruzamento individual exige uma cria identificada. Inclui as situações registradas. Filtre a situação antes de somar quantidades.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Nome do animal | `nome` | Texto | — |
| Data | `data` | Data | — |
| Quantidade | `litros` | Número | L |
| Qualidade Brix | `brix` | Número | % |
| Situação | `status` | Texto | — |
| Unidade informada | `unidade` | Texto | — |
| Método de avaliação | `metodo` | Texto | — |
| Classificação da qualidade | `qualidade` | Texto | — |
| Tipo | `tipo` | Texto | — |
| Forma de fornecimento | `forma` | Texto | — |
| Data e hora | `ocorridoEm` | Data | — |
| Horário estimado | `horarioEstimado` | Sim ou não | — |
| Responsável | `responsavel` | Texto | — |
| Observação | `observacao` | Texto | — |
| Anulação | `anuladoEm` | Data | — |
| Motivo da anulação | `motivoAnulacao` | Texto | — |
| Justificativa da exceção | `excecao` | Texto | — |

### Metas de colostragem

`bez-acompanhamento` · acompanhamento da cria · Vínculo por animal · Ambos os modos

Metas cadastradas e quantidades de vínculos atuais, inclusive registros posteriormente anulados.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Nome do animal | `nome` | Texto | — |
| Peso de referência | `peso` | Número | kg |
| Meta de colostro | `meta` | Número | L |
| Exames vinculados | `exames` | Número | — |
| Fornecimentos vinculados | `fornecimentos` | Número | — |

### Ofertas de leite por grupo

`bez-ofertas` · grupo da oferta · Tabela própria · Ambos os modos

Volumes do grupo. Não há medição individual de ingestão. Inclui as situações registradas. Filtre a situação antes de somar quantidades.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data | `data` | Data | — |
| Lote | `lote` | Texto | — |
| Coleira | `coleira` | Texto | — |
| Volume previsto | `previsto` | Número | L |
| Quantidade | `litros` | Número | L |
| Situação | `status` | Texto | — |
| Oferecido menos previsto | `diferenca` | Número | L |
| Justificativa | `justificativa` | Texto | — |
| Cor atual da coleira | `cor` | Texto | — |
| Data e hora | `ocorridoEm` | Data | — |
| Horário estimado | `horarioEstimado` | Sim ou não | — |
| Responsável | `responsavel` | Texto | — |
| Observação | `observacao` | Texto | — |
| Data do estorno | `estornadoEm` | Data | — |
| Motivo do estorno | `motivoEstorno` | Texto | — |

### Participação no bezerreiro

`bez-participacoes` · permanência no bezerreiro · Vínculo por animal · Ambos os modos

Inclui permanências com pelo menos um dia no período. A saída encerra a permanência no início do dia.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Nome do animal | `nome` | Texto | — |
| Lote | `lote` | Texto | — |
| Entrada | `desde` | Data | — |
| Saída | `ate` | Data | — |
| Motivo da entrada | `motivoEntrada` | Texto | — |
| Motivo da saída | `motivoSaida` | Texto | — |
| Nascimento | `nascimento` | Data | — |
| Sexo | `sexo` | Texto | — |

### Preparos de colostro

`bez-preparos` · preparo · Tabela própria · Ambos os modos

Inclui as situações registradas. Filtre a situação antes de somar quantidades.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data | `data` | Data | — |
| Volume final | `volume` | Número | L |
| Situação | `status` | Texto | — |
| Responsável | `responsavel` | Texto | — |
| Observação | `observacao` | Texto | — |
| Data e hora | `ocorridoEm` | Data | — |
| Estorno | `estornadoEm` | Data | — |


## Custos

### Componentes de custos diretos

`custos` · Um componente de custo direto registrado por linha · Vínculo por animal · Ambos os modos

Animal e sítio histórico autorizados, pela data do fato. Nutrição usa o fim do fechamento.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Identidade do componente | `id` | Texto | — |
| ID do fato | `fonteId` | Texto | — |
| Tipo de fato | `tipo` | Texto | — |
| ID do animal | `animalId` | Texto | — |
| ID do sítio histórico | `sitio` | Número | — |
| Data do fato | `data` | Data | — |
| Descrição | `descricao` | Texto | — |
| Situação do fato | `situacao` | Texto | — |
| ID da participação | `participacaoId` | Texto | — |
| Finalidade | `finalidade` | Texto | — |
| Natureza | `natureza` | Texto | — |
| Estado do custo | `estado` | Texto | — |
| Valor do componente | `valor` | Número | R$ |
| ID da origem | `origemId` | Texto | — |
| Visibilidade dos valores | `visibilidade` | Texto | — |
| Início do consumo nutricional | `inicio` | Data | — |
| Fim do consumo nutricional | `fim` | Data | — |
| Brinco | `animal` | Texto | — |

### Custos diretos identificados

`cus-consumos` · consumo · Vínculo por animal · Ambos os modos

Custos diretos de consumos com destino e valor documentados. Sem depreciação ou rateio indireto. Devoluções do consumo diário reduzem a quantidade e o custo. Movimentos vigentes no sítio do fato. Estornos e baixas manuais da fazenda sem sítio ficam fora do recorte.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Dia do consumo | `data` | Data | — |
| Centro de destino | `centro` | Texto | — |
| Item consumido | `produto` | Texto | — |
| Unidade | `unidade` | Texto | — |
| Quantidade | `quantidade` | Número | — |
| Custo identificado | `custo` | Número | R$ |
| Cobertura de custo | `cobertura` | Texto | — |
| Nº do movimento | `numero` | Texto | — |
| Tipo de movimento | `tipo` | Texto | — |
| Origem do movimento | `origem` | Texto | — |
| Categoria do produto | `categoria` | Texto | — |
| Código do produto | `codigo` | Texto | — |
| Estoque único | `unico` | Sim ou não | — |
| Lotes do produto | `lotes` | Texto | — |
| Códigos das partidas | `partidas` | Texto | — |
| Validades registradas | `validades` | Texto | — |
| Partidas utilizadas | `totalLotes` | Número | — |
| Registrado por | `registradoPor` | Texto | — |
| Registro (UTC) | `registro` | Texto | — |
| Pessoa vinculada à baixa | `pessoa` | Texto | — |
| Motivo da perda | `motivo` | Texto | — |
| Embalagem de retirada | `embalagem` | Texto | — |
| Quantidade informada na baixa | `informada` | Número | — |
| Unidade informada na baixa | `unidadeBaixa` | Texto | — |
| Caixas retiradas | `caixas` | Número | — |
| Conteúdo da embalagem | `fator` | Número | — |
| Saldo após a retirada | `saldoApos` | Número | — |
| Nº da operação financeira | `operacao` | Texto | — |
| Fornecedor da entrada | `fornecedor` | Texto | — |
| Método de valorização | `metodo` | Texto | — |
| Custo unitário registrado | `unitario` | Número | R$ |
| Valor do movimento | `valor` | Número | R$ |
| Vínculo com a Pecuária | `vinculo` | Texto | — |
| Brinco vinculado | `brinco` | Texto | — |
| Lote do consumo nutricional | `loteAnimal` | Texto | — |
| Dia da dieta | `diaConsumo` | Data | — |
| Motivo do ajuste de consumo | `motivoCorrecao` | Texto | — |
| Observação do movimento | `observacao` | Texto | — |


## Estoque

### Baixas manuais do estoque único

`est-baixas-fazenda` · baixa manual da fazenda · Tabela própria · Ambos os modos

Retiradas sem sítio do fato no estoque único. A lista pertence à fazenda inteira e fica fora do custo de cada sítio.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da baixa | `data` | Data | — |
| Nº do movimento | `numero` | Texto | — |
| Produto | `produto` | Texto | — |
| Origem da baixa | `origem` | Texto | — |
| Centro de destino | `centro` | Texto | — |
| Pessoa vinculada | `pessoa` | Texto | — |
| Motivo da perda | `motivo` | Texto | — |
| Registrado por | `autor` | Texto | — |
| Quantidade baixada | `quantidade` | Número | — |
| Unidade de estoque | `unidade` | Texto | — |
| Quantidade informada | `informada` | Número | — |
| Unidade informada | `unidadeBaixa` | Texto | — |
| Embalagem de retirada | `embalagem` | Texto | — |
| Conteúdo da embalagem | `conteudo` | Número | — |
| Saldo após a baixa | `saldoApos` | Número | — |
| Códigos das partidas | `partidas` | Texto | — |
| Custo unitário | `unitario` | Número | R$ |
| Valor da baixa | `valor` | Número | R$ |

### Lotes e validades

`est-lotes` · lote do produto · Tabela própria · Ambos os modos

Posição até o último dia do período. Códigos agrupados pela mesma partida contam uma única vez. No estoque único o saldo pertence à fazenda inteira. Não some a mesma posição entre sítios.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Produto | `produto` | Texto | — |
| Unidade | `unidade` | Texto | — |
| Código do lote | `codigo` | Texto | — |
| Nome do lote | `nome` | Texto | — |
| Outros códigos do lote | `aliases` | Texto | — |
| Validade | `validade` | Data | — |
| Vencido na data de referência | `vencido` | Sim ou não | — |
| Saldo do lote | `saldo` | Número | — |
| Fabricante do lote | `fabricante` | Texto | — |
| Origem do rastreio | `origem` | Texto | — |
| Quantidade com lastro de valor | `valorizado` | Número | — |

### Movimentos de estoque

`est-movimentos` · movimento · Vínculo por animal · Ambos os modos

Movimentos vigentes no sítio do fato. Estornos e baixas manuais da fazenda sem sítio ficam fora do recorte.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data do movimento | `data` | Data | — |
| Centro de destino | `centro` | Texto | — |
| Produto movimentado | `produto` | Texto | — |
| Unidade | `unidade` | Texto | — |
| Quantidade | `quantidade` | Número | — |
| Nº do movimento | `numero` | Texto | — |
| Tipo de movimento | `tipo` | Texto | — |
| Origem do movimento | `origem` | Texto | — |
| Categoria do produto | `categoria` | Texto | — |
| Código do produto | `codigo` | Texto | — |
| Estoque único | `unico` | Sim ou não | — |
| Lotes do produto | `lotes` | Texto | — |
| Códigos das partidas | `partidas` | Texto | — |
| Validades registradas | `validades` | Texto | — |
| Partidas utilizadas | `totalLotes` | Número | — |
| Registrado por | `registradoPor` | Texto | — |
| Registro (UTC) | `registro` | Texto | — |
| Pessoa vinculada à baixa | `pessoa` | Texto | — |
| Motivo da perda | `motivo` | Texto | — |
| Embalagem de retirada | `embalagem` | Texto | — |
| Quantidade informada na baixa | `informada` | Número | — |
| Unidade informada na baixa | `unidadeBaixa` | Texto | — |
| Caixas retiradas | `caixas` | Número | — |
| Conteúdo da embalagem | `fator` | Número | — |
| Saldo após a retirada | `saldoApos` | Número | — |
| Nº da operação financeira | `operacao` | Texto | — |
| Fornecedor da entrada | `fornecedor` | Texto | — |
| Método de valorização | `metodo` | Texto | — |
| Custo unitário registrado | `unitario` | Número | R$ |
| Valor do movimento | `valor` | Número | R$ |
| Vínculo com a Pecuária | `vinculo` | Texto | — |
| Brinco vinculado | `brinco` | Texto | — |
| Lote do consumo nutricional | `loteAnimal` | Texto | — |
| Dia da dieta | `diaConsumo` | Data | — |
| Motivo do ajuste de consumo | `motivoCorrecao` | Texto | — |
| Observação do movimento | `observacao` | Texto | — |

### Movimentos por lote de produto

`est-alocacoes` · partida de um movimento · Vínculo por animal · Ambos os modos

Quantidade efetivamente alocada a cada partida, sem repetir o total do movimento. Movimentos vigentes no sítio do fato. Estornos e baixas manuais da fazenda sem sítio ficam fora do recorte.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data do movimento | `data` | Data | — |
| Nº do movimento | `numero` | Texto | — |
| Produto | `produto` | Texto | — |
| Tipo de movimento | `tipo` | Texto | — |
| Origem do movimento | `origem` | Texto | — |
| Centro de destino | `centro` | Texto | — |
| Lote do produto | `lote` | Texto | — |
| Código da partida | `partida` | Texto | — |
| Validade da partida | `validade` | Data | — |
| Quantidade da partida | `quantidade` | Número | — |
| Unidade | `unidade` | Texto | — |

### Produtos e serviços

`est-produtos` · cadastro de produto ou serviço · Tabela própria · Ambos os modos

Cadastro compartilhado pela fazenda. A situação exibida é a atual.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Produto | `produto` | Texto | — |
| Código de referência | `codigo` | Texto | — |
| Produto ativo | `ativo` | Sim ou não | — |
| É serviço | `servico` | Sim ou não | — |
| Unidade | `unidade` | Texto | — |
| Categoria do produto | `categoria` | Texto | — |
| Centros de custo vinculados | `centros` | Texto | — |
| Fabricante | `fabricante` | Texto | — |
| Classificação técnica | `classe` | Texto | — |
| Princípios ativos | `principios` | Texto | — |
| Conservação | `conservacao` | Texto | — |
| Observação do produto | `observacao` | Texto | — |
| Nome no catálogo | `catalogo` | Texto | — |
| Fonte do catálogo | `origem` | Texto | — |
| Código no catálogo | `codigoCatalogo` | Texto | — |
| Versão do catálogo | `versao` | Número | — |
| Produto anterior à mudança de embalagem | `anterior` | Texto | — |
| Sucessor de embalagem | `sucessor` | Texto | — |
| Uso genético | `genetico` | Sim ou não | — |
| Uso sanitário | `sanitario` | Sim ou não | — |
| Uso nutricional | `nutricional` | Sim ou não | — |
| Rastreia lotes | `partidas` | Sim ou não | — |
| Estoque mínimo | `minimo` | Número | — |
| Aviso de reposição | `aviso` | Número | — |
| Apresentação | `apresentacao` | Texto | — |
| Rótulo da embalagem | `rotulo` | Texto | — |
| Conteúdo na unidade de estoque | `conteudo` | Número | — |
| Unidade de apresentação | `unidadeApresentacao` | Texto | — |
| Conteúdo da apresentação | `conteudoApresentacao` | Número | — |
| Origem da embalagem | `origemEmbalagem` | Texto | — |
| Controle por caixa | `caixa` | Sim ou não | — |
| Fator da caixa | `fatorCaixa` | Número | — |
| Rótulo da retirada | `rotuloRetirada` | Texto | — |
| Unidade principal | `unidadePrincipal` | Texto | — |
| Permite fracionamento | `fracionamento` | Sim ou não | — |
| Unidade de contagem | `unidadeContagem` | Texto | — |
| Fornecedores usuais | `fornecedores` | Texto | — |
| Material genético | `material` | Texto | — |
| Tipo de material | `tipoMaterial` | Texto | — |
| Tipo de sêmen | `semen` | Texto | — |
| Matéria seca | `materiaSeca` | Número | % |
| Carência padrão para leite | `carenciaLeite` | Número | h |
| Carência padrão para carne | `carenciaCarne` | Número | h |
| Via padrão | `via` | Texto | — |
| Orientação de uso | `orientacao` | Texto | — |
| Referência técnica | `referencia` | Texto | — |
| Tipo de aplicação padrão | `aplicacao` | Texto | — |

### Saldos de estoque

`est-saldos` · produto · Tabela própria · Ambos os modos

Posição física de hoje dos produtos ativos. No estoque único o saldo pertence à fazenda inteira. Não some a mesma posição entre sítios.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Produto | `produto` | Texto | — |
| Unidade | `unidade` | Texto | — |
| Saldo em estoque | `saldo` | Número | — |
| Saldo disponível | `disponivel` | Número | — |
| Saldo vencido | `vencido` | Número | — |
| Saldo sem validade informada | `semValidade` | Número | — |
| Saldo com ciência da validade desconhecida | `comCiencia` | Número | — |
| Saldo para contagem | `paraContagem` | Número | — |
| Consumo previsto | `previsto` | Número | — |
| Saldo projetado | `projetado` | Número | — |
| Situação da reposição | `reposicao` | Texto | — |
| Repor agora | `repor` | Sim ou não | — |
| Consumo operacional em 30 dias | `consumo30Dias` | Número | — |
| Dias de cobertura | `coberturaDias` | Número | dias |
| Abaixo do mínimo | `abaixo` | Sim ou não | — |
| Com movimentação | `movimentado` | Sim ou não | — |
| Embalagens disponíveis | `embalagens` | Número | — |
| Embalagens com ciência da validade desconhecida | `embalagensComCiencia` | Número | — |
| Categoria do produto | `categoria` | Texto | — |
| Centros de custo vinculados | `centros` | Texto | — |
| Uso genético | `genetico` | Sim ou não | — |
| Uso sanitário | `sanitario` | Sim ou não | — |
| Uso nutricional | `nutricional` | Sim ou não | — |
| Rastreia lotes | `partidas` | Sim ou não | — |
| Estoque mínimo | `minimo` | Número | — |
| Aviso de reposição | `aviso` | Número | — |
| Apresentação | `apresentacao` | Texto | — |
| Rótulo da embalagem | `rotulo` | Texto | — |
| Conteúdo na unidade de estoque | `conteudo` | Número | — |
| Unidade de apresentação | `unidadeApresentacao` | Texto | — |
| Conteúdo da apresentação | `conteudoApresentacao` | Número | — |
| Origem da embalagem | `origemEmbalagem` | Texto | — |
| Controle por caixa | `caixa` | Sim ou não | — |
| Fator da caixa | `fatorCaixa` | Número | — |
| Rótulo da retirada | `rotuloRetirada` | Texto | — |
| Unidade principal | `unidadePrincipal` | Texto | — |
| Permite fracionamento | `fracionamento` | Sim ou não | — |
| Unidade de contagem | `unidadeContagem` | Texto | — |
| Custo médio | `medio` | Número | R$ |
| Valor em estoque | `valor` | Número | R$ |
| Ajuste positivo com lastro | `lastro` | Sim ou não | — |


## Financeiro

### Balanço do modo Gastos

`fin-balanco` · lançamento do balanço · Tabela própria · Gastos

No modo Gastos o banco é uma referência textual. Estornos reduzem a natureza original na data do estorno.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da realização | `data` | Data | — |
| Nº da transação | `transacao` | Texto | — |
| Nº da operação | `operacao` | Texto | — |
| Tipo da transação | `tipo` | Texto | — |
| Natureza do lançamento | `natureza` | Texto | — |
| Situação da transação | `situacao` | Texto | — |
| Descrição | `descricao` | Texto | — |
| Parceiro | `parceiro` | Texto | — |
| Banco de referência | `bancoReferencia` | Texto | — |
| Parcelas vinculadas | `parcelas` | Número | — |
| Números das parcelas | `numeros` | Texto | — |
| É estorno | `estorno` | Sim ou não | — |
| Valor realizado | `valor` | Número | R$ |
| Efeito no caixa | `resultado` | Número | R$ |
| Operações da folha | `folhas` | Texto | — |

### Caixa realizado por categoria

`fin-caixa` · parcela classificada do movimento · Tabela própria · Ambos os modos

Estornos reduzem a natureza original na data da reversão. Transferências próprias ficam fora do resultado.

O campo `conta` está disponível apenas no modo Contas.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data de realização | `data` | Data | — |
| Nº da operação | `operacao` | Texto | — |
| Nº da transação | `numero` | Texto | — |
| Tipo da transação | `tipo` | Texto | — |
| Natureza do caixa | `natureza` | Texto | — |
| Descrição da transação | `descricao` | Texto | — |
| Parceiro | `parceiro` | Texto | — |
| Categoria da parcela | `categoria` | Texto | — |
| Centro da parcela | `centro` | Texto | — |
| Forma de pagamento | `forma` | Texto | — |
| Valor realizado | `valor` | Número | R$ |
| Efeito no caixa | `resultado` | Número | R$ |
| É estorno | `estorno` | Sim ou não | — |
| Números dos documentos | `documentos` | Texto | — |
| Conta do movimento | `conta` | Texto | — |

### Categorias financeiras

`fin-categorias` · categoria · Tabela própria · Ambos os modos

Cadastro compartilhado pela fazenda. A situação exibida é a atual.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Categoria | `nome` | Texto | — |
| Grupo de categorias | `grupo` | Texto | — |
| Grupo ativo | `grupoAtivo` | Sim ou não | — |
| Categoria ativa | `ativa` | Sim ou não | — |
| Produtos vinculados | `produtos` | Número | — |
| Ordem de apresentação | `ordem` | Número | — |
| Uso genético | `genetico` | Sim ou não | — |
| Uso sanitário | `sanitario` | Sim ou não | — |
| Uso nutricional | `nutricional` | Sim ou não | — |

### Centros de custo

`fin-centros` · centro de custo · Tabela própria · Ambos os modos

Cadastro compartilhado pela fazenda. A situação exibida é a atual.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Centro de custo | `centro` | Texto | — |
| Situação do centro | `situacao` | Texto | — |
| Produtos vinculados | `produtos` | Número | produtos |
| Ordem de apresentação | `ordem` | Número | — |

### Compromissos a pagar e a receber

`fin-compromissos` · compromisso · Tabela própria · Ambos os modos

Vencimentos no período. Os saldos atuais descontam liquidações confirmadas e excluem cancelamentos.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Nº do compromisso | `numero` | Texto | — |
| Vencimento | `vencimento` | Data | — |
| Nº da operação | `operacao` | Texto | — |
| Data da operação | `contratado` | Data | — |
| Descrição | `descricao` | Texto | — |
| Parceiro | `parceiro` | Texto | — |
| Tipo de compromisso | `tipo` | Texto | — |
| Situação do compromisso | `situacao` | Texto | — |
| Vencido | `vencido` | Sim ou não | — |
| Nº da parcela | `parcela` | Número | — |
| Total de parcelas | `parcelas` | Número | — |
| Parcela imediata | `imediata` | Sim ou não | — |
| Valor original | `original` | Número | R$ |
| Valor liquidado | `liquidado` | Número | R$ |
| Saldo exigível | `saldo` | Número | R$ |
| Última liquidação | `ultima` | Data | — |
| Liquidações confirmadas | `baixas` | Número | — |

### Contas e caixas

`fin-contas` · conta financeira · Tabela própria · Contas

Posição atual por conta. O saldo inclui os movimentos contabilizados e suas reversões.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Nome da conta | `nome` | Texto | — |
| Tipo da conta | `tipo` | Texto | — |
| Instituição | `instituicao` | Texto | — |
| Tipo bancário | `tipoBanco` | Texto | — |
| Situação da conta | `situacao` | Texto | — |
| Data do saldo de abertura | `abertura` | Data | — |
| Saldo de abertura | `inicial` | Número | R$ |
| Saldo atual | `atual` | Número | R$ |
| Compõe o saldo geral | `incluir` | Sim ou não | — |
| Possui movimentos | `movimentada` | Sim ou não | — |
| Data do último movimento visível | `ultima` | Data | — |
| Última operação visível | `ultimaOperacao` | Texto | — |
| ISPB | `ispb` | Texto | — |
| Identificação | `identificacao` | Texto | — |
| Agência | `agencia` | Texto | — |
| Número da conta | `numero` | Texto | — |
| Dígito | `digito` | Texto | — |
| Titular | `titular` | Texto | — |
| Local do caixa | `local` | Texto | — |
| Responsável pelo caixa | `responsavel` | Texto | — |

### Curva ABC de despesas

`fin-abc` · produto ou serviço · Tabela própria · Ambos os modos

Valores contratados, independentemente do pagamento. Serviços sem item aparecem uma vez. A folha tem consulta própria.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Produto ou serviço | `item` | Texto | — |
| Gasto | `gasto` | Número | R$ |
| Parcela | `parcela` | Número | % |
| Acumulado | `acumulado` | Número | % |
| Classe | `classe` | Texto | — |
| Posição na curva | `posicao` | Número | — |
| Itens de compra | `quantidade` | Número | itens |

### Documentos de operações

`fin-documentos` · documento anexado · Tabela própria · Ambos os modos

Documentos de operações confirmadas no período. Apenas os dados de identificação são exibidos.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da operação | `data` | Data | — |
| Nº da operação | `operacao` | Texto | — |
| Tipo do documento | `tipo` | Texto | — |
| Número do documento | `numero` | Texto | — |
| Nome do arquivo | `arquivo` | Texto | — |
| Formato | `formato` | Texto | — |
| Tamanho do arquivo | `tamanho` | Número | bytes |
| Data de inclusão (UTC) | `anexado` | Texto | — |

### Gastos por categoria

`fin-compras` · item de compra · Vínculo por animal · Ambos os modos

Valores contratados, independentemente do pagamento. Serviços sem item aparecem uma vez. A folha tem consulta própria.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da compra | `data` | Data | — |
| Grupo | `grupo` | Texto | — |
| Categoria financeira | `categoria` | Texto | — |
| Centro do item | `centro` | Texto | — |
| Item comprado | `item` | Texto | — |
| Valor contratado | `valor` | Número | R$ |
| Nº da operação | `operacao` | Texto | — |
| Tipo da compra | `tipo` | Texto | — |
| Descrição da compra | `descricao` | Texto | — |
| Fornecedor | `fornecedor` | Texto | — |
| Produto cadastrado | `produto` | Texto | — |
| Código do produto | `codigo` | Texto | — |
| Posição do item | `ordem` | Número | — |
| Quantidade comprada | `quantidade` | Número | — |
| Unidade de compra | `unidade` | Texto | — |
| Preço unitário | `unitario` | Número | R$ |
| Movimenta estoque | `estoque` | Sim ou não | — |
| Embalagem da compra | `embalagem` | Texto | — |
| Quantidade convertida | `volume` | Número | — |
| Unidade de estoque | `unidadeEstoque` | Texto | — |
| Valor bruto do item | `bruto` | Número | R$ |
| Desconto do item | `desconto` | Número | R$ |
| Elegível para desconto | `elegivel` | Sim ou não | — |
| Item de logística | `logistica` | Sim ou não | — |
| Modalidade do preço de animais | `precoAnimais` | Texto | — |
| Animal identificado | `vinculado` | Sim ou não | — |

### Grupos de categorias

`fin-grupos` · grupo · Tabela própria · Ambos os modos

Cadastro compartilhado pela fazenda. A situação exibida é a atual.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Grupo | `nome` | Texto | — |
| Grupo ativo | `ativo` | Sim ou não | — |
| Ordem de apresentação | `ordem` | Número | — |
| Categorias vinculadas | `categorias` | Número | — |

### Itens das operações

`fin-itens` · item de operação · Vínculo por animal · Ambos os modos

Itens vigentes de compras, vendas e demais operações. Os valores de venda, devolução e inventário têm naturezas distintas.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da operação | `data` | Data | — |
| Nº da operação | `operacao` | Texto | — |
| Tipo de operação | `tipo` | Texto | — |
| Parceiro | `parceiro` | Texto | — |
| Descrição do item | `descricao` | Texto | — |
| Produto ou serviço | `produto` | Texto | — |
| Categoria do item | `categoria` | Texto | — |
| Grupo da categoria | `grupo` | Texto | — |
| Centro efetivo | `centro` | Texto | — |
| Ordem na operação | `ordem` | Número | — |
| Quantidade do item | `quantidade` | Número | — |
| Unidade do item | `unidade` | Texto | — |
| Preço unitário | `unitario` | Número | R$ |
| Valor líquido do item | `valor` | Número | R$ |
| Valor bruto do item | `bruto` | Número | R$ |
| Desconto do item | `desconto` | Número | R$ |
| Elegível para desconto | `elegivel` | Sim ou não | — |
| Item de logística | `logistica` | Sim ou não | — |
| Item estocável | `estocavel` | Sim ou não | — |
| Brinco do animal vinculado | `brinco` | Texto | — |

### Liquidações de compromissos

`fin-liquidacoes` · liquidação vigente · Tabela própria · Ambos os modos

O valor liquidado corresponde apenas à parte do pagamento ou recebimento destinada à parcela.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da liquidação | `data` | Data | — |
| Vencimento original | `vencimento` | Data | — |
| Nº da operação | `operacao` | Texto | — |
| Parceiro | `parceiro` | Texto | — |
| Nº da transação | `transacao` | Texto | — |
| Nº do compromisso | `parcela` | Texto | — |
| Tipo de compromisso | `tipo` | Texto | — |
| Forma de pagamento | `forma` | Texto | — |
| Valor liquidado | `valor` | Número | R$ |
| Colaborador da obrigação | `colaborador` | Texto | — |
| Débito de folha conciliado | `conciliado` | Sim ou não | — |

### Movimentos de conta

`fin-extrato` · movimento bancário · Tabela própria · Contas

O extrato conserva o original e a reversão. Transferências podem gerar uma linha de saída e outra de entrada.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da transação | `data` | Data | — |
| Conta | `conta` | Texto | — |
| Instituição | `instituicao` | Texto | — |
| Nº do movimento | `numero` | Texto | — |
| Nº da transação | `transacao` | Texto | — |
| Nº da operação | `operacao` | Texto | — |
| Tipo de transação | `tipo` | Texto | — |
| Direção | `direcao` | Texto | — |
| Situação da transação | `situacao` | Texto | — |
| Descrição | `descricao` | Texto | — |
| Parceiro | `parceiro` | Texto | — |
| Forma de pagamento | `forma` | Texto | — |
| Crédito | `entrada` | Número | R$ |
| Débito | `saida` | Número | R$ |
| Variação do saldo | `liquido` | Número | R$ |

### Operações canceladas

`fin-cancelamentos` · operação cancelada · Tabela própria · Ambos os modos

Data e valores originais das operações canceladas. Estes valores ficam fora das compras e do saldo vigente.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da operação | `data` | Data | — |
| Nº da operação | `operacao` | Texto | — |
| Tipo de operação | `tipo` | Texto | — |
| Descrição | `descricao` | Texto | — |
| Parceiro | `parceiro` | Texto | — |
| Situação da operação | `situacao` | Texto | — |
| Valor cancelado | `valor` | Número | R$ |
| Desconto comercial | `desconto` | Número | R$ |
| Valor da logística | `logistica` | Número | R$ |
| Descrição da logística | `descricaoLogistica` | Texto | — |
| Centro da operação | `centro` | Texto | — |
| Categoria da operação | `categoria` | Texto | — |
| Grupo da categoria | `grupo` | Texto | — |
| Quantidade de itens | `itens` | Número | — |
| Compromissos cancelados | `parcelas` | Número | — |
| Documentos da operação | `documentos` | Número | — |
| Registrado por | `autor` | Texto | — |
| Modalidade da compra de animais | `modalidade` | Texto | — |

### Operações financeiras

`fin-operacoes` · operação confirmada · Tabela própria · Ambos os modos

Cada operação aparece uma vez, mesmo com várias parcelas. Operações de naturezas diferentes não formam um saldo de caixa.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da operação | `data` | Data | — |
| Nº da operação | `operacao` | Texto | — |
| Tipo de operação | `tipo` | Texto | — |
| Descrição | `descricao` | Texto | — |
| Parceiro | `parceiro` | Texto | — |
| Situação da operação | `situacao` | Texto | — |
| Valor da operação | `valor` | Número | R$ |
| Desconto comercial | `desconto` | Número | R$ |
| Valor da logística | `logistica` | Número | R$ |
| Descrição da logística | `descricaoLogistica` | Texto | — |
| Centro da operação | `centro` | Texto | — |
| Categoria da operação | `categoria` | Texto | — |
| Grupo da categoria | `grupo` | Texto | — |
| Quantidade de itens | `itens` | Número | — |
| Compromissos vigentes | `parcelas` | Número | — |
| Documentos da operação | `documentos` | Número | — |
| Registrado por | `autor` | Texto | — |
| Modalidade da compra de animais | `modalidade` | Texto | — |

### Parceiros comerciais

`fin-parceiros` · parceiro · Tabela própria · Ambos os modos

Cadastro compartilhado pela fazenda. A situação exibida é a atual.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Nome ou razão social | `nome` | Texto | — |
| Nome fantasia | `fantasia` | Texto | — |
| Papéis comerciais | `papeis` | Texto | — |
| Cidade | `cidade` | Texto | — |
| UF | `uf` | Texto | — |
| Parceiro ativo | `ativo` | Sim ou não | — |
| Forma de pagamento preferida | `forma` | Texto | — |
| Condição preferida | `condicao` | Texto | — |
| Intervalo entre pagamentos | `intervalo` | Número | dias |
| Prazos em dias | `prazos` | Texto | — |
| Produtos fornecidos | `produtos` | Número | — |
| CPF ou CNPJ | `documento` | Texto | — |
| Telefone | `telefone` | Texto | — |
| Telefone com WhatsApp | `whatsapp` | Sim ou não | — |
| E-mail | `email` | Texto | — |
| Pessoa de contato | `contato` | Texto | — |
| CEP | `cep` | Texto | — |
| Logradouro | `logradouro` | Texto | — |
| Número do endereço | `numero` | Texto | — |
| Complemento | `complemento` | Texto | — |
| Bairro | `bairro` | Texto | — |
| Referência | `referencia` | Texto | — |

### Períodos financeiros

`fin-periodos` · período cadastrado · Tabela própria · Ambos os modos

Somente meses com registro no sítio, sem criar situações para meses ausentes.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Competência | `mes` | Data | — |
| Situação do período | `status` | Texto | — |
| Fechamento (UTC) | `fechado` | Texto | — |
| Fechado por | `autor` | Texto | — |
| Observação do fechamento | `observacao` | Texto | — |

### Transações financeiras

`fin-transacoes` · transação · Tabela própria · Ambos os modos

Pagamentos e recebimentos confirmados. Consulte Caixa realizado para conferir o efeito líquido dos estornos.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da transação | `data` | Data | — |
| Nº da transação | `transacao` | Texto | — |
| Nº da operação | `operacao` | Texto | — |
| Parceiro | `parceiro` | Texto | — |
| Tipo da transação | `tipo` | Texto | — |
| Descrição | `descricao` | Texto | — |
| Forma de pagamento | `forma` | Texto | — |
| Valor da transação | `valor` | Número | R$ |
| Registrado por | `responsavel` | Texto | — |
| Data de registro (UTC) | `registro` | Texto | — |
| Documentos vinculados | `documentos` | Número | — |
| Liquidações vigentes | `liquidacoes` | Número | — |


## Nutrição

### Atribuições de dietas

`vigencias` · Uma atribuição de dieta a lote por linha · Tabela própria · Ambos os modos

Vigências sobrepostas ao período, com fim exclusivo. Atribuição não comprova consumo.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID da vigência | `id` | Texto | — |
| ID do lote | `loteId` | Texto | — |
| Lote | `lote` | Texto | — |
| ID do sítio | `sitio` | Número | — |
| ID da dieta | `dietaId` | Texto | — |
| Dieta | `dieta` | Texto | — |
| Versão | `versao` | Número | — |
| Início da vigência | `inicio` | Data | — |
| Fim exclusivo | `fim` | Data | — |
| Registrada em | `registradaEm` | Data | — |

### Composição das dietas

`dietas` · Um ingrediente de uma versão de dieta por linha · Tabela própria · Ambos os modos

Catálogo compartilhado de receitas e versões. O cadastro não comprova atribuição ou consumo.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do ingrediente na versão | `id` | Texto | — |
| ID da dieta | `dietaId` | Texto | — |
| Dieta | `dieta` | Texto | — |
| Versão | `versao` | Número | — |
| Ativa | `ativa` | Sim ou não | — |
| Situação da versão | `situacao` | Texto | — |
| Publicada em | `publicadaEm` | Data | — |
| ID do produto | `produtoId` | Texto | — |
| Ingrediente | `ingrediente` | Texto | — |
| Quantidade por cabeça/dia | `quantidade` | Número | — |
| Unidade do ingrediente | `unidade` | Texto | — |
| Matéria seca preservada | `materiaSeca` | Número | % |
| Observação | `observacao` | Texto | — |

### Fechamentos de consumo

`consumos` · Um fechamento de consumo por linha · Tabela própria · Ambos os modos

Fechamentos sobrepostos ao período, sem rateio por dias. Estornos identificados como histórico.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do fechamento | `id` | Texto | — |
| ID do lote | `loteId` | Texto | — |
| Lote histórico | `lote` | Texto | — |
| ID do sítio histórico | `sitio` | Número | — |
| Dieta | `dieta` | Texto | — |
| Versão | `versao` | Número | — |
| Início do consumo | `inicio` | Data | — |
| Fim do consumo | `fim` | Data | — |
| Situação | `situacao` | Texto | — |
| Animal-dias | `animalDias` | Número | — |
| Participantes | `participantes` | Número | — |
| Custo conhecido | `custoConhecido` | Número | R$ |
| Cobertura monetária | `cobertura` | Texto | — |
| Confirmado em | `confirmadoEm` | Data | — |
| Estornado em | `estornadoEm` | Data | — |
| Motivo do estorno | `motivoEstorno` | Texto | — |


## Pessoas e Folha

### Folha de pagamento

`fin-folha` · colaborador por competência · Tabela própria · Ambos os modos

Inclui competências que tocam o período. A situação de cada item considera somente liquidações vigentes.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Colaborador | `nome` | Texto | — |
| Função | `funcao` | Texto | — |
| Competência | `competencia` | Data | — |
| Vencimento | `vencimento` | Data | — |
| Situação do item | `situacao` | Texto | — |
| Valor devido | `devido` | Número | R$ |
| Valor pago | `pago` | Número | R$ |
| Em aberto | `aberto` | Número | R$ |
| Último pagamento | `ultimoPagamento` | Data | — |
| Obrigação anterior vinculada | `adotado` | Sim ou não | — |
| Operação da folha | `operacao` | Texto | — |
| Nº do compromisso | `parcela` | Texto | — |

### Pendências da folha

`fin-pendencias-folha` · pendência de recorrência · Tabela própria · Ambos os modos

Competências do período ainda sem item na folha, com recorrência do sítio e adesão do colaborador ativas hoje.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Colaborador | `nome` | Texto | — |
| Função | `funcao` | Texto | — |
| Competência | `competencia` | Data | — |
| Vencimento | `vencimento` | Data | — |
| Motivo da pendência | `motivo` | Texto | — |

### Pessoas e vínculos

`fin-pessoas` · vínculo · Tabela própria · Ambos os modos

Inclui vínculos vigentes em pelo menos um dia do intervalo. A situação é a do último dia selecionado.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Colaborador | `nome` | Texto | — |
| Função | `funcao` | Texto | — |
| Admissão | `admissao` | Data | — |
| Saída | `saida` | Data | — |
| Vigente no fim do período | `ativo` | Sim ou não | — |
| Possui parceiro vinculado | `parceiro` | Sim ou não | — |

### Programação da folha

`fin-configuracao-folha` · configuração do sítio · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Recorrência ativa | `ativa` | Sim ou não | — |
| Dia de vencimento | `dia` | Número | — |
| Antecedência | `antecedencia` | Número | dias |
| Competência inicial | `inicio` | Data | — |
| Próxima competência | `proxima` | Data | — |

### Recorrências da folha

`fin-recorrencias` · versão de adesão à folha · Tabela própria · Ambos os modos

Alterações de adesão que iniciaram no período. A adesão não confirma pagamento.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Colaborador | `nome` | Texto | — |
| Função | `funcao` | Texto | — |
| Início da adesão | `vigencia` | Data | — |
| Adesão habilitada | `habilitada` | Sim ou não | — |
| Líquido confirmado | `liquido` | Número | R$ |

### Remunerações

`fin-remuneracoes` · vigência de remuneração · Tabela própria · Ambos os modos

Versões de remuneração vigentes em algum dia do período. O salário-base pode diferir do valor pago.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Colaborador | `nome` | Texto | — |
| Função | `funcao` | Texto | — |
| Início da vigência | `inicio` | Data | — |
| Fim da vigência | `fim` | Data | — |
| Salário-base | `valor` | Número | R$ |
| Unidade da remuneração | `unidade` | Texto | — |


## Produção de carne

### Produção de arrobas e desfrute

`arrobas` · Uma categoria produtiva por linha · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Categoria produtiva | `categoria` | Texto | — |
| Produção | `producao` | Número | @ |
| Área | `area` | Número | ha |
| Produção por hectare | `porHa` | Número | @/ha |
| Desfrute | `desfrute` | Número | % |
| Incluídos | `incluidos` | Número | — |
| Excluídos | `excluidos` | Número | — |
| Estoque inicial | `inicial` | Número | @ |
| Estoque final | `final` | Número | @ |
| Compras | `compras` | Número | @ |
| Vendas e abates | `vendas` | Número | @ |

### Rebanho por faixa de peso

`faixasPeso` · Uma faixa por sexo · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Faixa de peso | `faixa` | Texto | — |
| Sexo | `sexo` | Texto | — |
| Cabeças | `cabecas` | Número | — |
| Peso vivo | `arrobas` | Número | @ |


## Produção de leite

### Coletas de leite

`coletas` · Uma retirada física por linha, inclusive com preço pendente · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Identificador | `id` | Texto | — |
| Data do fato | `data` | Data | — |
| Comprador | `comprador` | Texto | — |
| Produto | `produto` | Texto | — |
| Volume | `litros` | Número | L |
| Situação | `situacao` | Texto | — |
| Referência | `referencia` | Texto | — |
| Ponto de coleta | `pontoColeta` | Texto | — |
| Horário da coleta | `horario` | Texto | — |
| Início comercial | `inicio` | Data | — |
| Fim comercial | `fim` | Data | — |

### Controles históricos de leite

`controlesHistoricos` · Um controle registrado no sítio · Vínculo por animal · Ambos os modos

O agregado mensal coletivo não é distribuído por animal nem por dia.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Início | `inicio` | Data | — |
| Fim | `fim` | Data | — |
| Tipo de controle | `tipo` | Texto | — |
| Quantidade declarada | `total` | Número | — |
| Unidade | `unidade` | Texto | — |
| Referência da unidade | `referenciaUnidade` | Texto | — |
| Origem coletiva | `origemColetiva` | Texto | — |
| ID da lactação | `lactacaoId` | Texto | — |
| Referência histórica | `referencia` | Texto | — |
| Versão | `versao` | Número | — |

### Descartes físicos de leite

`descartes` · Um descarte físico por linha, com estornos preservados · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Identificador | `id` | Texto | — |
| Data do fato | `data` | Data | — |
| Origem confirmada | `entradaId` | Texto | — |
| Volume | `litros` | Número | L |
| Motivo | `motivo` | Texto | — |
| Situação | `situacao` | Texto | — |
| Versão | `versao` | Número | — |

### Estoque de leite

`estoque` · Uma posição atual por produto com lastro nas origens confirmadas · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Produto | `produto` | Texto | — |
| Identificador do produto | `produtoId` | Texto | — |
| Volume | `litros` | Número | L |
| Lastro confiável | `confiavel` | Sim ou não | — |
| Motivo de saldo não aferível | `motivo` | Texto | — |
| Comercial | `comercial` | Número | L |
| Não comercial | `naoComercial` | Número | L |
| Colostro | `colostro` | Número | L |
| Classificação pendente | `classificacaoPendente` | Número | L |
| Custo pendente | `custoPendente` | Número | L |
| Estado do valor | `estadoValor` | Texto | — |
| Valor | `valor` | Número | R$ |

### Fornecimentos de leite

`destinos` · Um fornecimento por linha, sem multiplicar pelos destinatários · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Identificador | `id` | Texto | — |
| Data do fato | `data` | Data | — |
| Origem confirmada | `entradaId` | Texto | — |
| Natureza | `natureza` | Texto | — |
| Declaração da origem | `declaracao` | Texto | — |
| Volume | `litros` | Número | L |
| Situação | `situacao` | Texto | — |
| Responsável | `responsavel` | Texto | — |
| Observação | `observacao` | Texto | — |
| Versão | `versao` | Número | — |

### Lactações registradas

`lactacoes` · Uma lactação por linha · Vínculo por animal · Ambos os modos

Início no período e sítio registrado. A lactação não comprova volume produzido.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do registro | `id` | Texto | — |
| ID do animal | `animalId` | Texto | — |
| Brinco | `animal` | Texto | — |
| Nome | `nome` | Texto | — |
| Sítio da lactação | `sitio` | Texto | — |
| Início | `inicio` | Data | — |
| Encerramento | `encerramento` | Data | — |
| Motivo do encerramento | `motivoEncerramento` | Texto | — |
| Origem | `origem` | Texto | — |
| ID do parto | `partoId` | Texto | — |
| Versão | `versao` | Número | — |
| Referência externa | `referenciaExterna` | Texto | — |
| Registrado em | `registradoEm` | Data | — |
| ID do lançador | `lancador` | Número | — |
| Nº da lactação registrada no sítio | `ordem` | Número | — |
| Duração até o corte | `duracao` | Número | dias |
| Pico observado | `pico` | Número | L/dia |
| Data do pico | `dataPico` | Data | — |
| Dias com controle válido | `controles` | Número | — |
| Persistência | `persistencia` | Número | % |
| Pares usados na persistência | `pares` | Número | — |
| Origem dos controles | `fonteControles` | Texto | — |

### Leite · ordenhas

`ordenhas` · Uma ordenha por linha · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data operacional | `data` | Data | — |
| Ordenha | `turno` | Texto | — |
| Situação | `situacao` | Texto | — |
| Fonte da produção | `fonte` | Texto | — |
| Leite comercial | `comercial` | Número | L |
| Leite não comercial | `naocomercial` | Número | L |
| Colostro | `colostro` | Número | L |
| A classificar | `aclassificar` | Número | L |
| Volume total | `total` | Número | L |

### Leite por dia medido

`controles` · Um controle por animal e dia · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Data do controle | `data` | Data | — |
| Leite | `litros` | Número | L/dia |
| Origem do controle | `origem` | Texto | — |
| ID da lactação | `lactacaoId` | Texto | — |
| Medições | `medicoes` | Número | — |

### Projeção de vacas em leite

`projecaoLeite` · Um mês projetado após o corte · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Mês projetado | `mes` | Texto | — |
| Em leite no início | `inicio` | Número | — |
| Entradas previstas | `entradas` | Número | — |
| Secagens previstas | `secagens` | Número | — |
| Em leite no fim | `fim` | Número | — |

### Retiradas para casa e funcionários

`retiradas` · Uma retirada interna por linha em registro separado de alimentação e descarte · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Identificador | `id` | Texto | — |
| Data do fato | `data` | Data | — |
| Origem confirmada | `entradaId` | Texto | — |
| Destino | `destino` | Texto | — |
| Volume | `litros` | Número | L |
| Responsável | `responsavel` | Texto | — |
| Motivo | `motivo` | Texto | — |
| Situação | `situacao` | Texto | — |
| Versão | `versao` | Número | — |

### Vendas de leite

`vendas` · Uma venda vigente avulsa ou por período, inclusive com preço pendente · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Identificador | `id` | Texto | — |
| Data do fato | `data` | Data | — |
| Início comercial | `inicio` | Data | — |
| Fim comercial | `fim` | Data | — |
| Modalidade | `modalidade` | Texto | — |
| Comprador | `comprador` | Texto | — |
| Referência | `referencia` | Texto | — |
| Volume | `litros` | Número | L |
| Valor | `valor` | Número | R$ |
| Situação | `situacao` | Texto | — |
| Versão | `versao` | Número | — |


## Qualidade do leite

### Qualidade do leite

`qualidade` · Uma observação por campo e sujeito, com formato e unidade próprios · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Identificador | `id` | Texto | — |
| Data do fato | `data` | Data | — |
| Sujeito | `sujeito` | Texto | — |
| Animal | `animal` | Texto | — |
| Origem coletiva | `origemColetiva` | Texto | — |
| Origem confirmada | `entradaId` | Texto | — |
| Formato | `formato` | Texto | — |
| Versão do formato | `versaoFormato` | Número | — |
| Código do campo | `campo` | Texto | — |
| Parâmetro | `parametro` | Texto | — |
| Resultado | `resultado` | Texto | — |
| Unidade | `unidade` | Texto | — |
| Situação do resultado | `situacaoResultado` | Texto | — |
| Realização | `realizacao` | Texto | — |
| Situação | `situacao` | Texto | — |
| Versão | `versao` | Número | — |
| Responsável | `responsavel` | Texto | — |
| Resultado laboratorial | `dataLaboratorio` | Data | — |
| Recebimento do laudo | `dataLaudo` | Data | — |


## Rebanho

### Animais ativos na data de corte

`animais` · Um animal ativo por linha · Vínculo por animal · Ambos os modos

Animais ativos no sítio ao fim do período. A identificação corresponde ao cadastro atual.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do registro | `id` | Texto | — |
| ID do animal | `animalId` | Texto | — |
| Brinco | `animal` | Texto | — |
| Nome | `nome` | Texto | — |
| Sítio | `sitio` | Texto | — |
| Lote | `lote` | Texto | — |
| Situação | `situacao` | Texto | — |
| Categoria | `categoria` | Texto | — |
| Origem da categoria | `categoriaOrigem` | Texto | — |
| Sexo | `sexo` | Texto | — |
| Nascimento | `nascimento` | Data | — |
| Nascimento estimado | `nascimentoEstimado` | Sim ou não | — |
| Idade ao corte | `idadeMeses` | Número | meses |
| Na localização desde | `noLocalDesde` | Data | — |
| Entrada | `entrada` | Data | — |
| Origem | `origem` | Texto | — |
| Finalidade | `finalidade` | Texto | — |
| Papel reprodutivo | `papel` | Texto | — |
| Conhecimento do papel | `estadoPapel` | Texto | — |
| Composição racial | `composicao` | Texto | — |
| Mãe genética | `mae` | Texto | — |
| Pai genético | `pai` | Texto | — |
| ID da mãe | `maeId` | Texto | — |
| ID do pai | `paiId` | Texto | — |
| Brinco eletrônico | `brincoEletronico` | Texto | — |
| SISBOV | `sisbov` | Texto | — |
| Identificação provisória | `identificacaoProvisoria` | Sim ou não | — |
| Código provisório | `codigoProvisorio` | Texto | — |
| Partos antes da entrada | `partosAntesEntrada` | Número | — |
| Último peso | `peso` | Número | kg |
| Data do último peso | `dataPeso` | Data | — |
| GMD recente | `gmd` | Número | kg/dia |
| GMD em 30 dias | `gmd30` | Número | kg/dia |
| GMD de todo o histórico | `gmdDesdeEntrada` | Número | kg/dia |
| Pesagens em 30 dias | `pesagens30` | Número | — |
| Observação | `observacao` | Texto | — |
| Registrado em | `registradoEm` | Data | — |
| ID do lançador | `lancador` | Número | — |
| SISBOV ou registro genealógico | `registros` | Texto | — |
| Raça na composição | `racas` | Texto | — |
| Situação reprodutiva | `situacaoReprodutiva` | Texto | — |
| Dias de gestação | `diasGestacao` | Número | dias |
| Previsão de parto | `previsaoParto` | Data | — |
| Último diagnóstico | `diagnostico` | Texto | — |
| Data do diagnóstico | `dataDiagnostico` | Data | — |
| Última tentativa no ciclo | `ultimaTentativa` | Data | — |
| Dias desde a tentativa | `diasTentativa` | Número | dias |
| Técnica da tentativa | `tecnica` | Texto | — |
| Serviços no ciclo | `tentativasCiclo` | Número | — |
| Touro da tentativa | `touro` | Texto | — |
| Protocolo reprodutivo | `protocolo` | Texto | — |
| Dias pós-parto | `diasPosParto` | Número | dias |
| Último parto | `ultimoParto` | Data | — |
| Número de partos | `partos` | Número | — |
| Tipo do último parto | `tipoParto` | Texto | — |
| Sexo da última cria | `sexoCria` | Texto | — |
| Intervalo entre partos | `iep` | Número | dias |
| Situação produtiva | `situacaoProdutiva` | Texto | — |
| DEL | `del` | Número | dias |
| Início da lactação | `inicioLactacao` | Data | — |
| Secagem prevista | `secagemPrevista` | Data | — |
| Última secagem | `ultimaSecagem` | Data | — |
| Última aferição | `ultimaAfericao` | Número | L |
| Data da aferição | `dataAfericao` | Data | — |
| Média por dia medido (30 dias) | `media30` | Número | L/dia |
| CCS | `ccs` | Número | mil cél./mL |
| Gordura | `gordura` | Número | % |
| Proteína | `proteina` | Número | % |
| Última ocorrência registrada | `ocorrencia` | Texto | — |
| Data da ocorrência | `dataOcorrencia` | Data | — |
| Último exame | `exame` | Texto | — |
| Data do exame | `dataExame` | Data | — |
| Última vacina | `vacina` | Texto | — |
| Data da vacinação | `dataVacina` | Data | — |
| Carência de leite | `carenciaLeite` | Texto | — |
| Carência de carne | `carenciaCarne` | Texto | — |
| Última movimentação | `movimentacao` | Data | — |
| Dieta do lote | `dieta` | Texto | — |
| Dias desde a pesagem | `diasPesagem` | Número | dias |
| Escore corporal (ECC) | `ecc` | Número | pontos |
| Peso ao nascer | `pesoNascimento` | Número | kg |
| Data do desmame | `desmame` | Data | — |
| Peso ao desmame | `pesoDesmame` | Número | kg |
| Doadora | `doadora` | Texto | — |
| Receptora | `receptora` | Texto | — |
| Último controle da lactação atual | `dataControleAtual` | Data | — |
| Leite no último controle | `litrosControleAtual` | Número | L/dia |
| Última IA no ciclo | `ultimaIa` | Data | — |
| Serviço fértil confirmado | `servicoFertil` | Data | — |
| Período de serviço | `diasServico` | Número | dias |
| Situação do período de serviço | `estadoServico` | Texto | — |
| Anotação 1 | `anotacao1` | Texto | — |
| Anotação 2 | `anotacao2` | Texto | — |
| Anotação 3 | `anotacao3` | Texto | — |
| Anotação 4 | `anotacao4` | Texto | — |
| Anotação 5 | `anotacao5` | Texto | — |
| Anotação 6 | `anotacao6` | Texto | — |

### Baixas do rebanho

`baixas` · Uma baixa por linha · Vínculo por animal · Ambos os modos

Data da baixa e sítio da localização fechada vinculada. Inclui estornos preservados. Exige localização documentada.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do registro | `id` | Texto | — |
| ID do animal | `animalId` | Texto | — |
| Brinco | `animal` | Texto | — |
| Nome | `nome` | Texto | — |
| Sítio | `sitio` | Texto | — |
| Lote | `lote` | Texto | — |
| Data da baixa | `data` | Data | — |
| Tipo da baixa | `tipo` | Texto | — |
| Motivo | `motivo` | Texto | — |
| Classe do motivo | `classe` | Texto | — |
| Situação | `situacao` | Texto | — |
| Estornada em | `estornadaEm` | Data | — |
| Motivo do estorno | `motivoEstorno` | Texto | — |
| Observação | `observacao` | Texto | — |
| Registrado em | `registradoEm` | Data | — |
| ID do lançador | `lancador` | Número | — |
| Sexo | `sexo` | Texto | — |
| Peso na data da baixa | `peso` | Número | kg |

### Desmamas documentadas

`desmamasDocumentais` · Uma data arquivada por animal e documento · Vínculo por animal · Ambos os modos

Fonte documental do IDEAGRI. A data arquivada não confirma um manejo. Apenas documentos com sítio e animal vinculados.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Desmama informada | `data` | Data | — |
| Idade na desmama | `idade` | Número | dias |
| Peso na desmama | `peso` | Número | kg |
| Origem da data | `origem` | Texto | — |
| Conferência | `conferencia` | Texto | — |
| Nascimento | `nascimento` | Data | — |
| Data de entrada | `entrada` | Data | — |
| ID do documento | `documento` | Texto | — |

### Genitores externos

`genitores` · Um genitor externo por linha · Tabela própria · Ambos os modos

Cadastro compartilhado, incluindo inativos. Não representa efetivo, descendência do sítio ou posição histórica.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do genitor | `id` | Texto | — |
| Nome | `nome` | Texto | — |
| Sexo | `sexo` | Texto | — |
| Código | `codigo` | Texto | — |
| Fornecedor | `fornecedor` | Texto | — |
| ID do fornecedor | `fornecedorId` | Texto | — |
| Ativo | `ativo` | Sim ou não | — |
| Composição racial | `composicao` | Texto | — |
| Observação | `observacao` | Texto | — |
| Registrado em | `registradoEm` | Data | — |
| ID do lançador | `lancador` | Número | — |

### Histórico de pesagens

`pesagens` · Uma pesagem por linha · Vínculo por animal · Ambos os modos

Data da pesagem e localização histórica única comprovada. Sem localização comprovada, o fato não é atribuído ao sítio.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do registro | `id` | Texto | — |
| ID do animal | `animalId` | Texto | — |
| Brinco | `animal` | Texto | — |
| Nome | `nome` | Texto | — |
| Sítio | `sitio` | Texto | — |
| Lote | `lote` | Texto | — |
| Data da pesagem | `data` | Data | — |
| Peso | `peso` | Número | kg |
| Tipo | `tipo` | Texto | — |
| Origem | `origem` | Texto | — |
| Observação | `observacao` | Texto | — |
| Registrado em | `registradoEm` | Data | — |
| ID do lançador | `lancador` | Número | — |
| Idade ao pesar | `idadeMeses` | Número | meses |
| Nascimento estimado | `nascimentoEstimado` | Sim ou não | — |
| Precisão | `precisao` | Texto | — |
| Contexto histórico | `contextoHistorico` | Texto | — |
| Data da pesagem anterior | `dataAnterior` | Data | — |
| Peso anterior | `pesoAnterior` | Número | kg |
| Ganho médio diário | `gmd` | Número | kg/dia |

### Lotes e efetivo atual

`lotes` · Um lote por linha · Tabela própria · Ambos os modos

Cadastro do sítio, incluindo lotes inativos. O efetivo considera animais ativos na localização atual.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do lote | `id` | Texto | — |
| Sítio | `sitio` | Texto | — |
| Lote | `lote` | Texto | — |
| Ativo | `ativo` | Sim ou não | — |
| Animais ativos | `efetivo` | Número | — |
| ID do centro de custo | `centroCusto` | Texto | — |
| Observação | `observacao` | Texto | — |

### Materiais genéticos

`materiais` · Um material cadastrado por linha · Tabela própria · Ambos os modos

Cadastro compartilhado de identidade genética, incluindo produtos inativos. O cadastro não comprova saldo nem posição histórica.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do material | `id` | Texto | — |
| Material | `nome` | Texto | — |
| Produtos vinculados | `produtos` | Texto | — |
| IDs dos produtos vinculados | `produtoIds` | Texto | — |
| Tipo do material | `tipo` | Texto | — |
| Tipo de sêmen | `tipoSemen` | Texto | — |
| ID do produto | `produtoId` | Texto | — |
| Unidade do produto | `unidade` | Texto | — |
| Material ativo | `ativo` | Sim ou não | — |
| Touro | `touro` | Texto | — |
| ID do touro | `touroId` | Texto | — |
| Doadora genética | `doadora` | Texto | — |
| ID da doadora | `doadoraId` | Texto | — |
| Observação | `observacao` | Texto | — |
| Registrado em | `registradoEm` | Data | — |
| ID do lançador | `lancador` | Número | — |

### Medidas dos animais

`escores` · Uma medição de escore por animal ativo · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Data do exame | `data` | Data | — |
| Tipo de exame | `exame` | Texto | — |
| Escore corporal | `escore` | Número | pontos |
| Escala documentada | `escala` | Texto | — |
| Mínimo da escala | `minimo` | Número | — |
| Máximo da escala | `maximo` | Número | — |
| Responsável | `responsavel` | Texto | — |

### Movimentações de animais

`movimentos` · Um animal por movimentação por linha · Vínculo por animal · Ambos os modos

O período considera a data de cada movimentação com origem ou destino no sítio. Não repete quantidade do cabeçalho.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do registro | `id` | Texto | — |
| ID do animal | `animalId` | Texto | — |
| Brinco | `animal` | Texto | — |
| Nome | `nome` | Texto | — |
| ID da movimentação | `movimentacaoId` | Texto | — |
| Data | `data` | Data | — |
| Sítio de origem | `sitioOrigem` | Texto | — |
| Lote de origem | `loteOrigem` | Texto | — |
| Sítio de destino | `sitioDestino` | Texto | — |
| Lote de destino | `loteDestino` | Texto | — |
| Motivo | `motivo` | Texto | — |
| Situação | `situacao` | Texto | — |
| Desfeito em | `desfeitoEm` | Data | — |
| Motivo do desfazimento | `motivoDesfazer` | Texto | — |
| Registrado em | `registradoEm` | Data | — |
| ID do lançador | `lancador` | Número | — |

### Sobrevivência por idade

`sobrevivencia` · Uma faixa etária por linha · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Idade | `faixa` | Texto | — |
| Acompanhados | `acompanhados` | Número | — |
| Mortes | `mortes` | Número | — |
| Sobrevivência | `sobrevivencia` | Número | % |
| Saídas desconhecidas | `desconhecidas` | Número | — |
| Saídas voluntárias | `voluntarias` | Número | — |
| Seguimento incompleto | `incompletos` | Número | — |

### Último peso e GMD

`peso` · Um animal ativo por linha · Vínculo por animal · Ambos os modos

Animais ativos no sítio ao fim do período. A identificação corresponde ao cadastro atual.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do registro | `id` | Texto | — |
| ID do animal | `animalId` | Texto | — |
| Brinco | `animal` | Texto | — |
| Nome | `nome` | Texto | — |
| Sítio | `sitio` | Texto | — |
| Lote | `lote` | Texto | — |
| Situação | `situacao` | Texto | — |
| Categoria | `categoria` | Texto | — |
| Último peso | `peso` | Número | kg |
| Data do último peso | `dataPeso` | Data | — |
| GMD recente | `gmd` | Número | kg/dia |
| GMD em 30 dias | `gmd30` | Número | kg/dia |
| GMD de todo o histórico | `gmdDesdeEntrada` | Número | kg/dia |
| Pesagens em 30 dias | `pesagens30` | Número | — |


## Reprodução

### Agenda de IATF e TETF

`agendaIatf` · Uma atividade por data, horário, programação e situação · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Dia da tarefa | `data` | Data | — |
| Hora | `hora` | Texto | — |
| Programação | `programa` | Texto | — |
| Atividade | `atividade` | Texto | — |
| Participantes | `participantes` | Número | — |
| Situação da tarefa | `situacao` | Texto | — |
| Protocolo | `protocolo` | Texto | — |
| Procedimento | `procedimento` | Texto | — |

### Agenda de protocolos

`protocolos` · Uma tarefa por participação por linha · Vínculo por animal · Ambos os modos

No período previsto, as etapas por dia usam o calendário UTC e as etapas por hora usam a data civil de São Paulo. A regra vale para Sanidade e Reprodução. Situação atual e vínculos preservados. Sítio identifica a participação de origem e a autorização considera os fatos ligados.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do registro | `id` | Texto | — |
| ID do animal | `animalId` | Texto | — |
| Brinco | `animal` | Texto | — |
| Nome | `nome` | Texto | — |
| Sítio de origem da participação | `sitio` | Texto | — |
| ID da participação | `participacaoId` | Texto | — |
| Protocolo | `protocolo` | Texto | — |
| Versão | `versao` | Número | — |
| Tipo do protocolo | `tipo` | Texto | — |
| Procedimento | `etapa` | Texto | — |
| ID do procedimento | `etapaId` | Texto | — |
| Tipo do procedimento | `procedimento` | Texto | — |
| Previsão | `previsao` | Data | — |
| Precisão temporal | `precisao` | Texto | — |
| Realização registrada | `realizacao` | Data | — |
| Dispensa | `dispensa` | Data | — |
| Motivo da dispensa | `motivoDispensa` | Texto | — |
| Situação operacional atual | `situacao` | Texto | — |
| Regularização pendente | `regularizacaoPendente` | Sim ou não | — |
| ID da programação | `programacaoId` | Texto | — |
| Vínculos de fatos preservados | `vinculos` | Texto | — |

### Concepção após o parto

`concepcaoPosParto` · Uma faixa de dias pós-parto por linha · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Dias pós-parto | `faixa` | Texto | — |
| Concepções | `concepcoes` | Número | — |
| Vazias | `vazias` | Número | — |
| Pendentes | `pendentes` | Número | — |

### Concepção por protocolo e touro

`concepcaoProtocolo` · Um protocolo e reprodutor por linha · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Protocolo | `protocolo` | Texto | — |
| Reprodutor | `touro` | Texto | — |
| Positivas | `positivas` | Número | — |
| Negativas | `negativas` | Número | — |
| Em aberto | `abertas` | Número | — |
| Concepção | `taxa` | Número | % |
| Tentativas conclusivas | `denominador` | Número | — |

### Espera até o primeiro serviço

`espera` · Um ciclo iniciado no período por linha · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Animal | `animal` | Texto | — |
| Identificador do animal | `animalId` | Texto | — |
| Início do ciclo | `inicioCiclo` | Data | — |
| Primeira liberação | `liberacao` | Data | — |
| Primeiro serviço | `servico` | Data | — |
| Tipo do serviço | `tipoServico` | Texto | — |
| Liberação → serviço | `diasLiberacaoServico` | Número | dias |
| Parto → serviço | `diasPartoServico` | Número | dias |
| Fim PEV → serviço | `diasFimPevServico` | Número | dias |
| Espera observada | `esperaObservada` | Número | dias |
| Referência da espera | `esperaAte` | Data | — |
| Repetições | `repeticoes` | Número | — |
| Data de saída | `saida` | Data | — |
| ID do ciclo | `cicloId` | Texto | — |
| ID do serviço | `servicoId` | Texto | — |
| Restrições intermediárias | `restricoes` | Texto | — |
| Antecipações registradas | `antecipacoes` | Texto | — |
| Pendências | `pendencias` | Texto | — |

### Execução de IATF e TETF

`execucaoIatf` · Uma programação por linha · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Programação | `programa` | Texto | — |
| Incluídos | `incluidos` | Número | — |
| Preparo concluído | `preparo` | Número | — |
| Com tentativa vinculada | `vinculados` | Número | — |
| Sem vínculo | `semVinculo` | Número | — |
| Protocolo | `protocolo` | Texto | — |
| Início de referência | `inicio` | Data | — |

### Ficha de protocolo IATF

`etapas` · Uma etapa por versão do protocolo · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Protocolo | `protocolo` | Texto | — |
| Etapa | `etapa` | Texto | — |
| Intervalo previsto | `intervalo` | Número | — |
| Unidade do intervalo | `unidade` | Texto | — |
| Procedimento | `procedimento` | Texto | — |
| Instrução cadastrada | `instrucao` | Texto | — |
| Publicado | `publicado` | Sim ou não | — |
| Versão | `versao` | Número | — |
| Ordem | `ordem` | Número | — |
| Produto | `produto` | Texto | — |
| Dose | `dose` | Número | — |
| Unidade da dose | `unidadeDose` | Texto | — |
| Via | `via` | Texto | — |
| Finalidade | `finalidade` | Texto | — |

### Gestações registradas

`gestacoes` · Uma gestação por linha · Vínculo por animal · Ambos os modos

Confirmação no período e sítio registrado da gestação. O encerramento e a situação refletem o registro atual.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| ID do registro | `id` | Texto | — |
| ID do animal | `animalId` | Texto | — |
| Brinco | `animal` | Texto | — |
| Nome | `nome` | Texto | — |
| Sítio da gestação | `sitio` | Texto | — |
| Início da gestação | `inicio` | Data | — |
| Confirmação | `confirmacao` | Data | — |
| Previsão do parto | `previsaoParto` | Data | — |
| Origem da previsão inicial | `origemPrevisaoInicial` | Texto | — |
| Data-base da previsão inicial | `dataBasePrevisao` | Data | — |
| Duração usada na previsão (dias) | `duracaoGestacaoDias` | Número | — |
| Idade embrionária usada (dias) | `idadeEmbriaoDias` | Número | — |
| Fonte da idade embrionária | `fonteIdadeEmbriao` | Texto | — |
| Sexo fetal | `sexoFetal` | Texto | — |
| Encerramento | `encerramento` | Data | — |
| Tipo de encerramento | `tipoEncerramento` | Texto | — |
| Motivo do encerramento | `motivoEncerramento` | Texto | — |
| Causa clínica e evidências | `causaClinica` | Texto | — |
| ID da tentativa | `tentativaId` | Texto | — |
| Validade do fato | `status` | Texto | — |
| Origem | `origem` | Texto | — |
| Referência externa | `referenciaExterna` | Texto | — |
| Registrado em | `registradoEm` | Data | — |
| ID do lançador | `lancador` | Número | — |

### Indicadores reprodutivos

`indicadores` · Uma janela de 21 dias por linha · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Início da janela | `inicio` | Data | — |
| Fim da janela | `fim` | Data | — |
| Taxa de serviço | `servico` | Número | % |
| Taxa de concepção | `concepcao` | Número | % |
| Taxa de prenhez | `prenhez` | Número | % |
| Elegíveis ponderadas | `elegiveis` | Número | — |
| Matrizes servidas | `servidas` | Número | — |
| Tentativas | `tentativas` | Número | — |
| Positivas | `positivas` | Número | — |
| Negativas | `negativas` | Número | — |
| Abertas | `abertas` | Número | — |
| Tentativas com resultado | `denominador` | Número | — |
| Pendências | `pendencias` | Texto | — |

### Intervalo entre partos

`iep` · Um par de partos por linha · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Animal | `animal` | Texto | — |
| Identificador do animal | `animalId` | Texto | — |
| Parto anterior | `partoAnterior` | Data | — |
| Parto atual | `partoAtual` | Data | — |
| Intervalo | `intervalo` | Número | dias |
| Abortos intermediários | `abortos` | Número | — |
| ID do parto anterior | `anteriorId` | Texto | — |
| ID do parto atual | `atualId` | Texto | — |
| Abortos: datas e referências | `abortosDetalhes` | Texto | — |

### Partos e pós-parto

`partos` · Um parto por linha · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Matriz | `matriz` | Texto | — |
| Sítio do parto | `sitio` | Número | — |
| Data do parto | `data` | Data | — |
| Desfecho | `desfecho` | Texto | — |
| Tipo de parto | `tipo` | Texto | — |
| Crias registradas | `crias` | Número | — |
| Crias vivas | `vivas` | Número | — |
| Crias sem vida | `semVida` | Número | — |
| Induzido | `induzido` | Sim ou não | — |
| Dificuldade | `dificuldade` | Texto | — |
| Assistência | `assistencia` | Texto | — |
| Retenção de placenta | `placenta` | Sim ou não | — |
| Grau de retenção | `grauPlacenta` | Número | — |
| Eventos de colostro | `colostro` | Número | — |
| Responsável | `responsavel` | Texto | — |
| Observação | `observacao` | Texto | — |
| Versão do registro | `versao` | Número | — |
| Lançador | `lancador` | Texto | — |

### Perda de prenhez

`perdasFase` · Uma fase por linha · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Fase da gestação | `fase` | Texto | — |
| Acompanhadas | `acompanhadas` | Número | — |
| Perdas | `perdas` | Número | — |
| Perda | `taxa` | Número | % |
| Sem seguimento completo | `incompletas` | Número | — |

### Perdas gestacionais

`perdas` · Uma gestação acompanhada por linha · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Animal | `animal` | Texto | — |
| Identificador do animal | `animalId` | Texto | — |
| Primeiro DG positivo | `primeiroDg` | Data | — |
| Seguimento | `situacao` | Texto | — |
| Fim da janela | `fimJanela` | Data | — |
| Desfecho registrado | `desfecho` | Texto | — |
| Data do desfecho | `dataDesfecho` | Data | — |
| Explicação do desfecho | `explicacao` | Texto | — |
| ID da gestação | `gestacaoId` | Texto | — |
| ID do diagnóstico | `dgId` | Texto | — |
| ID do desfecho | `desfechoId` | Texto | — |
| Evidências | `evidencias` | Texto | — |
| Lacunas de seguimento | `lacunas` | Texto | — |
| Pendências | `pendencias` | Texto | — |

### Reprodução · tentativas

`tentativas` · Uma tentativa por linha · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Animal | `animal` | Texto | — |
| Data da tentativa | `data` | Data | — |
| Tipo de tentativa | `tipo` | Texto | — |
| Situação | `situacao` | Texto | — |
| Ciclo registrado | `ciclo` | Número | — |
| Ordem registrada | `ordem` | Número | — |
| Origem | `origem` | Texto | — |
| Responsável | `responsavel` | Texto | — |
| Observação | `observacao` | Texto | — |
| Embrião | `embriao` | Texto | — |
| Doadora | `doadora` | Texto | — |
| Reprodutor | `touro` | Texto | — |
| Idade do embrião | `idadeEmbriao` | Número | dias |
| Desfecho documentado | `desfecho` | Texto | — |
| Resultado conclusivo | `conclusivo` | Sim ou não | — |
| Protocolo vinculado | `protocolo` | Texto | — |
| Partida | `partida` | Texto | — |
| Material genético | `material` | Texto | — |
| Quantidade de material | `quantidade` | Número | — |
| ID do movimento de estoque | `movimentoEstoqueId` | Texto | — |

### Tentativas por concepção

`concepcoes` · Uma concepção comprovada por linha · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Animal | `animal` | Texto | — |
| Identificador do animal | `animalId` | Texto | — |
| Serviço conceptivo | `servico` | Data | — |
| Confirmação | `confirmacao` | Data | — |
| Tentativas acumuladas | `tentativas` | Número | — |
| Tipos registrados | `tipos` | Texto | — |
| ID da concepção | `concepcaoId` | Texto | — |
| ID do serviço conceptivo | `tentativaId` | Texto | — |
| IDs das tentativas | `tentativaIds` | Texto | — |
| Evidências | `evidencias` | Texto | — |
| Pendências | `pendencias` | Texto | — |


## Sanidade

### Análise de resultados

`resultadosExames` · Uma resposta por parâmetro, formato e unidade · Tabela própria · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Tipo de exame | `exame` | Texto | — |
| Parâmetro | `parametro` | Texto | — |
| Resultado | `resultado` | Texto | — |
| Unidade | `unidade` | Texto | — |
| Exames | `quantidade` | Número | — |
| Participação | `percentual` | Número | % |
| Respostas válidas | `base` | Número | — |
| Versão do formato | `versao` | Número | — |
| Contexto | `contexto` | Texto | — |
| Tipo da resposta | `tipo` | Texto | — |

### Aplicações

`aplicacoes` · Uma aplicação por linha · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Identificador | `id` | Texto | — |
| Animal | `animal` | Texto | — |
| Data do fato | `data` | Data | — |
| Data e hora registrada | `aplicadaEm` | Data | — |
| Precisão temporal | `precisao` | Texto | — |
| Produto aplicado | `produto` | Texto | — |
| Tipo de aplicação | `tipo` | Texto | — |
| Dose | `dose` | Número | — |
| Unidade da dose | `unidade` | Texto | — |
| Via | `via` | Texto | — |
| Situação | `situacao` | Texto | — |
| Responsável | `responsavel` | Texto | — |
| Origem | `origem` | Texto | — |
| Consumo mantido | `consumoMantido` | Sim ou não | — |
| Administração mantida | `administracaoMantida` | Sim ou não | — |
| Partida aplicada | `partida` | Texto | — |
| Validade da partida | `validade` | Data | — |
| Origem do insumo | `origemInsumo` | Texto | — |
| Quantidade utilizada | `quantidadeUtilizada` | Número | — |
| ID da tarefa | `tarefaId` | Texto | — |
| ID do movimento de estoque | `movimentoEstoqueId` | Texto | — |
| Carência de leite | `horasLeite` | Número | h |
| Carência de carne | `horasCarne` | Número | h |

### Carências do animal

`carencias` · Um destino (leite ou carne) por linha na referência · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Animal | `animal` | Texto | — |
| Data do fato | `data` | Data | — |
| Destino | `destino` | Texto | — |
| Estado do prazo | `estado` | Texto | — |
| Término registrado | `ate` | Data | — |
| Prazo zero | `prazoZero` | Sim ou não | — |
| Término aproximado | `aproximado` | Sim ou não | — |
| Revisão de aplicabilidade do leite | `revisaoLeite` | Sim ou não | — |
| Revisão de administração | `revisaoAdministracao` | Sim ou não | — |

### Catálogo de exames

`tiposExame` · Um tipo de exame por versão · Tabela própria · Ambos os modos

Catálogo compartilhado de tipos de exame.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Tipo de exame | `exame` | Texto | — |
| Contexto | `contexto` | Texto | — |
| Formato da resposta | `formato` | Texto | — |
| Versão do formato | `versao` | Número | — |
| Unidade | `unidade` | Texto | — |
| Parâmetros e limites | `parametros` | Texto | — |
| Opções de resultado | `opcoes` | Texto | — |
| Ativo | `ativo` | Sim ou não | — |

### Exames e resultados

`exames` · Uma observação por campo e animal, inclusive coletas pendentes sem resultado · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Identificador | `id` | Texto | — |
| Animal | `animal` | Texto | — |
| Data do fato | `data` | Data | — |
| Formato | `formato` | Texto | — |
| Versão do formato | `versaoFormato` | Número | — |
| Código do campo | `campo` | Texto | — |
| Parâmetro | `parametro` | Texto | — |
| Resultado | `resultado` | Texto | — |
| Unidade | `unidade` | Texto | — |
| Situação do resultado | `situacaoResultado` | Texto | — |
| Realização | `realizacao` | Texto | — |
| Situação | `situacao` | Texto | — |
| Responsável | `responsavel` | Texto | — |
| Origem | `origem` | Texto | — |

### Exames realizados

`examesRealizados` · Um exame válido realizado, exceto escores · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Brinco | `animal` | Texto | — |
| Data do exame | `data` | Data | — |
| Tipo de exame | `exame` | Texto | — |
| Resultado | `resultado` | Texto | — |
| Contexto | `contexto` | Texto | — |
| Versão do formato | `versao` | Número | — |
| Responsável | `responsavel` | Texto | — |
| Origem | `origem` | Texto | — |
| Observação | `observacao` | Texto | — |
| Brucelose e tuberculose no mesmo exame | `conjunto` | Sim ou não | — |

### Ocorrências sanitárias

`ocorrencias` · Uma ocorrência por linha, pela abertura no período · Vínculo por animal · Ambos os modos

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Identificador | `id` | Texto | — |
| Animal | `animal` | Texto | — |
| Data do fato | `data` | Data | — |
| Doença | `doenca` | Texto | — |
| Situação | `situacao` | Texto | — |
| Encerramento | `fim` | Data | — |
| Desfecho | `desfecho` | Texto | — |
| Origem | `origem` | Texto | — |
| Observação | `observacao` | Texto | — |
| Ocorrência válida | `valida` | Sim ou não | — |


## Visitas veterinárias

### Atividades das visitas

`atividadesVisita` · Uma atividade por visita · Tabela própria · Ambos os modos

A data é a da visita. As contagens se referem aos participantes de cada atividade.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da visita | `data` | Data | — |
| Visita | `visita` | Texto | — |
| Responsável pela visita | `responsavel` | Texto | — |
| Situação da visita | `situacaoVisita` | Texto | — |
| Data de encerramento | `encerramento` | Data | — |
| Atividade | `atividade` | Texto | — |
| Tipo de atividade | `tipo` | Texto | — |
| Ordem da atividade | `ordem` | Número | — |
| Atividade extra | `extra` | Sim ou não | — |
| Participações | `participacoes` | Número | — |
| Confirmados | `confirmados` | Número | — |
| Pendentes | `pendentes` | Número | — |
| Não atendidos | `naoAtendidos` | Número | — |
| Adiados | `adiados` | Número | — |
| Regularizações pendentes | `regularizacoes` | Número | — |

### Participantes das visitas

`participantesVisita` · Um animal por atividade da visita · Vínculo por animal · Ambos os modos

Identificação atual do animal e situação registrada na visita. A participação por si só não confirma um procedimento.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da visita | `data` | Data | — |
| Visita | `visita` | Texto | — |
| Responsável pela visita | `responsavel` | Texto | — |
| Situação da visita | `situacaoVisita` | Texto | — |
| Data de encerramento | `encerramento` | Data | — |
| Atividade | `atividade` | Texto | — |
| Tipo de atividade | `tipo` | Texto | — |
| Ordem da atividade | `ordem` | Número | — |
| Atividade extra | `extra` | Sim ou não | — |
| Brinco | `animal` | Texto | — |
| Nome do animal | `nome` | Texto | — |
| Ordem do participante | `posicao` | Número | — |
| Situação da participação | `situacao` | Texto | — |
| Regularização pendente | `regularizacao` | Sim ou não | — |
| Tarefa vinculada | `tarefa` | Sim ou não | — |
| Tipo de registro vinculado | `fato` | Texto | — |

### Visitas veterinárias

`visitas` · Uma visita por linha · Tabela própria · Ambos os modos

Visitas pela data agendada, inclusive sem atividades. As contagens refletem a situação atual.

| Campo | Chave | Tipo | Unidade |
|---|---|---|---|
| Data da visita | `data` | Data | — |
| Visita | `visita` | Texto | — |
| Responsável pela visita | `responsavel` | Texto | — |
| Situação da visita | `situacaoVisita` | Texto | — |
| Data de encerramento | `encerramento` | Data | — |
| Atividades | `atividades` | Número | — |
| Animais distintos | `animais` | Número | — |
| Participações | `participacoes` | Número | — |
| Confirmados | `confirmados` | Número | — |
| Pendentes | `pendentes` | Número | — |
| Não atendidos | `naoAtendidos` | Número | — |
| Adiados | `adiados` | Número | — |
| Regularizações pendentes | `regularizacoes` | Número | — |
