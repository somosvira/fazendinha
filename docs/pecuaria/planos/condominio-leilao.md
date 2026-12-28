# Especificação — condomínio de animais comprados em leilão

Status: implementado na branch `claude/leiloes-condominio`, sem commit, em 01/12/2026. Os mockups foram aprovados ([mockup-v1](../../design/condominio/mockup-v1/README.md)) e o plano de execução está em [condominio-leilao-implementacao.md](condominio-leilao-implementacao.md). Diferenças em relação a esta proposta estão em [O que mudou na implementação](#o-que-mudou-na-implementação). A interface segue o [fluxo de alterações visuais](../../../AGENTS.md#fluxo-de-alterações-visuais): esta especificação define dados e regras, e o mockup vem antes do código de tela.

## Por que

Criadores grandes compram animais de alto valor em leilão junto com outros criadores. Um animal arrematado por R$ 1 milhão é dividido entre três, quatro ou cinco sócios, cada um com seu percentual. Hoje, quem lança a compra no Fazendinha precisa escolher entre registrar a nota cheia, o que infla custo e patrimônio, ou fazer a conta da própria parte por fora, perdendo quem são os sócios e de onde veio o valor.

O cliente quer que a nota do leilão entre no sistema e que cada um fique só com a sua parte: R$ 1 milhão dividido por três dá R$ 333.333,33 para cada sócio. O condomínio é também a base da [parceria](#fora-desta-entrega): quem compra junto passa a ter direito de aspirar a doadora e receber embriões. Esta especificação cobre só o condomínio.

## Área Leilões

Leilões vira uma área própria na barra lateral, ao lado de Financeiro e Pecuária, porque há quem use o sistema só para isso. Decisão do usuário em 01/12/2026.

- **Barra lateral**: grupo "Leilões" em `AREAS_TRABALHO` ([AppSidebar.tsx](../../../client/src/components/AppSidebar.tsx)), com **Arremates e vendas** e **Condomínios**. Parcerias, agenda de doadoras e embriões entram ali depois, nas próximas especificações.
- **Acesso**: nova área `leiloes` em `AREAS_IDS` ([papeis.ts](../../../server/src/services/auth/papeis.ts) e o espelho em `client/src/data/acessos.ts`). Quem só tem `leiloes` registra arremates e vê as próprias parcelas e condomínios sem abrir o Financeiro nem o Rebanho. As rotas de Leilões gravam a operação financeira e o animal pelos serviços existentes, autorizadas pela área `leiloes` com a flag `lancar`. O dono e quem tem as três áreas continuam vendo a compra também em Financeiro → Operações e o animal no Rebanho.
- **Tela própria**: "Registrar arremate" fala a língua do leilão: leilão, lote, leiloeira, lance por parcela × número de parcelas e comissão. Por baixo grava a mesma `Operacao COMPRA_ANIMAIS`. A Compra de animais do Financeiro continua existindo para compras fora de leilão.

## Objetivos

1. Lançar uma compra de leilão informando a nota cheia, os sócios e o percentual de cada um. O Financeiro registra só a nossa parte: valor, parcelas e comissão.
2. Guardar quem são os sócios e os percentuais de cada animal em condomínio, com histórico das mudanças.
3. Mostrar o condomínio na ficha do animal e listar os condomínios do sítio, inclusive os animais que ficam na fazenda de outro sócio.
4. Permitir conferir a nota cheia e a parte de cada sócio depois do lançamento.

## Fora do objetivo

- **Parceria**: direito de aspirar, cessão de embriões e agenda de visitas. Fica para a próxima especificação, que vai usar este condomínio como base.
- **Estoque de embriões e agenda de doadoras.** É outra especificação. Laboratório e FIV continuam fora do escopo do sistema ([AGENTS.md](../../../AGENTS.md#escopo-dos-domínios)).
- **Leitura automática da nota (OCR ou IA).** Na v1 a nota é anexada como documento e os valores são digitados.
- **Contas dos outros sócios no Fazendinha.** O sistema é de uma operação só. Os sócios são contatos cadastrados, não usuários com acesso.
- **Rateio de despesas de manutenção** do animal entre sócios, como diária, sanidade e nutrição. Ver as [perguntas ao cliente](#para-confirmar-com-o-cliente).

## O que não pode acontecer

- O Financeiro registrar a nota cheia como se fosse só nossa.
- A soma das partes dos sócios diferir da nota em um centavo que seja.
- Mudar um percentual e apagar como era antes.
- Um animal que fica na fazenda de outro sócio entrar na contagem do nosso rebanho, no consumo ou na sanidade.

## Como funciona hoje

- **Compra de animais** ([compra-animais.ts](../../../server/src/services/financeiro/compra-animais.ts)): uma `Operacao` do tipo `COMPRA_ANIMAIS` cadastra o animal no rebanho, com origem `COMPRADO`, dentro da mesma transação. O vínculo é `ItemOperacao.animalId`. Correção, devolução e estorno já estão resolvidos. O lote é dividido por igual entre as cabeças com `ratearValorLote`.
- **Sócios**: o cadastro `Parceiro` (contraparte financeira, com papéis `CLIENTE`, `FORNECEDOR`, `PROPRIETARIO` e outros) já guarda pessoas e empresas com documento.
- **Animal de fora**: `GenitorExterno` representa uma doadora ou um touro que não estão no rebanho. `MaterialGenetico` já aceita `doadoraExternaId`.
- **Leilão**: o piloto lê catálogos públicos e tem a conferência simulada de arremate ([leiloes.md](../leiloes.md)), mas não grava arremates.
- **Não existe**: condomínio, cotas ou percentual de posse.

Cuidado com os nomes: no código, `Parceiro` já quer dizer contraparte financeira. A futura "parceria" dos áudios é outra coisa. Na interface, os participantes do condomínio se chamam **sócios**.

## Abordagens consideradas

| | Abordagem | Custo | Problema |
|---|---|---|---|
| A | Só no Financeiro: a compra guarda os sócios num campo JSON e lança a nossa parte | Baixo | Sem histórico, sem ficha, sem base para a parceria. Venda de cota vira gambiarra. |
| **B** | **Entidade própria de condomínio na Pecuária, ligada ao animal ou à doadora externa, com composição versionada. A compra de leilão grava a operação e o condomínio na mesma transação.** | Médio | Mais tabelas e telas. |
| C | Animal compartilhado entre contas de sócios diferentes no Fazendinha | Muito alto | Exige multiempresa, e o sistema é de uma operação só. |

**Escolha: B.** Atende os quatro objetivos, preserva o histórico e serve de base direta para a parceria. A não guarda percentuais com histórico. C muda a arquitetura inteira.

## Modelo de dados (schema `pecuaria`)

```
CondominioAnimal
  id
  propriedadeId          sítio que administra o registro (escopo de acesso)
  animalId?              animal do nosso rebanho
  genitorExternoId?      animal que fica na fazenda de outro sócio
                         (CHECK: exatamente um dos dois)
  identificacao          snapshot: nome, registro (ABCZ RGD/RGN) e brinco do catálogo
  encerradoEm?           data em que deixamos de ter parte
  criadoEm, criadoPorId

ComposicaoCondominio     uma linha por versão dos percentuais
  id, condominioId
  vigenteDesde           data do fato (arremate, venda de cota…)
  vigenteAte?            fechada quando outra versão entra
  origem                 COMPRA_LEILAO | COMPRA_PARTICULAR | VENDA_COTA | COMPRA_COTA | AJUSTE
  operacaoId?            operação financeira que originou a versão
  notaCheia              JSON: valor do lance, número e valor das parcelas, comissão %,
                         leilão (evento e lote, se identificados no piloto), número da nota
  motivo?                obrigatório em AJUSTE
  criadoEm, criadoPorId

CotaCondominio
  id, composicaoId
  propria                boolean: a nossa parte
  parceiroId?            sócio (Parceiro); nulo quando propria = true
  percentual             Decimal(13,10). A tela mostra até 4 casas. "Dividir igualmente"
                         grava 100/n com 10 casas, e a divisão em centavos sai igual para todos.
                         Com 4 casas, 3 × 33,3333% deixaria quase R$ 1 de diferença num lance de R$ 1 milhão.
  @@unique(composicaoId, parceiroId)
```

Regras garantidas no banco (migration):

- Na mesma composição, a soma dos percentuais é exatamente 100,0000. Trigger diferido, verificado no fim da transação.
- Cada percentual é maior que 0 e no máximo 100. Há no máximo uma cota `propria` por composição. Composições de origem `COMPRA_*` exigem a cota própria e pelo menos dois sócios. Quando a nossa cota é vendida inteira, o condomínio é encerrado na data da venda.
- Só uma composição vigente por condomínio (`vigenteAte IS NULL`), com índice parcial.
- Um animal tem no máximo um condomínio ativo (`encerradoEm IS NULL`), com índice parcial.
- `ItemOperacao.condominioId?`: novo vínculo do item de compra com o condomínio. Ele também cobre a compra de animal que não entra no rebanho, quando o `animalId` fica nulo.

O papel `SOCIO_CONDOMINIO` entra em `PapelParceiro`, para filtrar sócios no seletor. Um sócio pode ter outros papéis ao mesmo tempo.

## Rateio do valor

Uma função pura, `ratearPorPercentual(total, cotas)`, fica junto de `compra-animais.calc.ts`:

1. Para cada cota, calcula `total × percentual / 100`, arredondado para baixo no centavo.
2. Distribui os centavos que sobraram pelo maior resto. Em caso de empate, a nossa cota vem primeiro, depois a ordem de cadastro. A soma bate exatamente com a nota.
3. **Rateio acumulado das parcelas.** Na ordem de vencimento (comissão, parcela 1, parcela 2…), aplica-se a função ao **acumulado** da nota até aquela parcela. A parte do sócio na parcela é a diferença para o acumulado anterior. Cada parcela fecha com o boleto, e o total de cada sócio é o rateio da nota inteira. Ratear cada parcela isoladamente faria o centavo que sobra cair sempre nos mesmos sócios: no teste do mockup, isso deu R$ 336.000,10 / 336.000,10 / 335.999,80.

Exemplo, conferido no mockup: lance de R$ 32.000,00 por parcela × 30, mais 5% de comissão, dá uma nota cheia de R$ 1.008.000,00. Com três sócios em partes iguais, a nossa comissão é R$ 16.000,00 e as nossas parcelas alternam entre R$ 10.666,67 e R$ 10.666,66. Cada sócio fica com R$ 336.000,00 exatos.

Testes do rateio: dois a cinco sócios, percentuais desiguais (50/25/25, 40/30/20/10), dízima (3 × 1/3), 30 e 60 parcelas, parcela de 1 centavo, cota mínima. Invariantes: cada parcela fecha com a nota, o total de cada sócio é igual ao rateio da nota inteira e nenhuma parte é negativa.

## Fluxo de lançamento

O ponto de entrada é **Leilões → Arremates e vendas → Registrar arremate**. A tela segue o [mockup v1](../../design/condominio/mockup-v1/README.md), com as seções nesta ordem:

1. **Leilão**: nome, data, lote, leiloeira e vendedor. Tem o atalho "Buscar na agenda de leilões" (piloto).
2. **Animal**: identificação. Quando o animal vem para o sítio, há um link para completar o cadastro no rebanho (brinco, lote, peso de entrada).
3. **Valor do arremate**: lance por parcela × número de parcelas, mais comissão %. Mostra a nota cheia calculada.
4. **Quem comprou**: "Só nós" ou "Condomínio com outros sócios". No condomínio aparecem a tabela de sócios (percentual e parte na nota), "Dividir igualmente", a soma e "Onde o animal vai ficar". A faixa "Nota cheia → Nossa parte" separa o que é da nota do que é nosso.
5. **Pagamento**: forma, vencimento da comissão, 1ª parcela e frequência. A tabela mostra as colunas "Na nota" e "Nossa parte".
6. **Nota do leilão**: anexo.

Na lateral, "O que será registrado" resume o condomínio, o valor a pagar e o efeito no rebanho. Se os percentuais não fecham 100%, o aviso aparece ali e o botão "Registrar arremate" fica desabilitado.

O que acontece ao confirmar, numa transação só:

1. Se o animal fica no nosso sítio, é cadastrado como hoje. Se fica com um sócio, é criado ou reaproveitado um `GenitorExterno`, e o animal **não** entra no rebanho.
2. É gravada uma `Operacao COMPRA_ANIMAIS` só com a nossa parte: item do animal, item da comissão e compromissos por parcela. O fornecedor é o vendedor ou a leiloeira, como já acontece hoje.
3. São gravados o `CondominioAnimal`, a primeira `ComposicaoCondominio` (origem `COMPRA_LEILAO`, com `notaCheia`) e as cotas.
4. A nota é anexada como `DocumentoFinanceiro` da operação.

Lote com mais de um animal (por exemplo, duas novilhas no mesmo lance): cada animal ganha o próprio condomínio, com a mesma composição. O valor é dividido entre as cabeças por `ratearValorLote` antes do rateio entre os sócios.

Na opção "Fora, com", o local é sempre um `Parceiro`: o sócio que mantém o animal ou um terceiro, como a central ou o vendedor.

Correção, estorno e período:

- **Correção** da compra: gera uma nova composição de origem `AJUSTE`, ligada à operação de correção. A versão anterior fica no histórico.
- **Estorno** da compra: encerra o condomínio com a data do estorno e mantém o registro. O animal no rebanho tem o tratamento que já existe (`COMPRA_ESTORNADA`).
- **Período fechado** do Financeiro: bloqueia a compra e a correção, como hoje. Mudança de composição sem efeito financeiro (`AJUSTE` manual) não depende do período.

Atalho: quando o piloto de leilão identifica o lote, como na conferência simulada atual, o animal e o leilão vêm preenchidos.

## Onde o condomínio aparece

- **Ficha do animal**, aba Geral: bloco "Condomínio" com a nossa parte, os sócios e seus percentuais, a data desde quando e o histórico de versões. Tem um link para a compra de origem.
- **Leilões → Condomínios** ([mockup](../../design/condominio/mockup-v1/condominios.html)):
  - **Lista**:
    - Destaques no topo: total, no nosso sítio e com sócios ou terceiros. Os dois últimos filtram a tabela. Com `verValores`, aparecem também a nossa parte investida e o valor a pagar.
    - Busca por animal, registro ou sócio, mais filtros de sócio e situação (ativos, encerrados).
    - Tabela com animal, nossa parte (percentual e barra de composição), sócios, onde fica, investido e a pagar. No celular, cada linha vira um cartão.
    - Lista vazia: um convite para registrar o primeiro arremate.
  - **Detalhe**, ao clicar na linha:
    - Painéis de composição atual (barra e legenda), nossas parcelas (pagas, a pagar e as próximas 3), origem (leilão, lote, leiloeira e nota anexada) e histórico de versões, com a vigente marcada, o motivo e o autor.
    - Links para a ficha do animal (só quando ele está no nosso rebanho) e para a compra no Financeiro (só para quem tem acesso ao Financeiro).
    - Sem `verValores`, o painel de parcelas mostra apenas a contagem de pagas.
  - **Ajustar percentuais**: diálogo centralizado que cria uma composição `AJUSTE`, com data de vigência e motivo obrigatórios. Serve para acertos entre os outros sócios, como uma cota que trocou de dono. **A nossa parte não muda nesse ajuste**: mudar a nossa parte tem efeito financeiro e vai pela venda ou compra de cota (entrega 4). O botão "Salvar" só habilita com a soma em 100%, alguma mudança, todos os sócios escolhidos e o motivo preenchido.
  - Animais que ficam fora aparecem **só** aqui, nunca nas contagens do rebanho.
- **Lista de animais**: filtro "Em condomínio".
- **Busca global**: condomínios por nome ou registro do animal e por sócio, abrindo a ficha ou a linha da lista. Atualizar o [contrato da busca](../../busca-global.md).

## Permissões

- Registrar arremate exige a área `leiloes` (ou o Financeiro, pela Compra de animais) e a flag `lancar`.
- Percentuais e sócios ficam visíveis para quem tem `leiloes` ou lê a Pecuária no sítio.
- Valores (nota cheia, parte em R$, parcelas) respeitam `verValores` nos DTOs e nos relatórios.
- Ajuste manual de composição exige escrita na Pecuária e motivo. Fica registrado em `AuditoriaPecuaria`.

## Entregas

1. **Base**: migration, função de rateio com testes, serviço de condomínio e compra em condomínio no backend, com integração na transação da operação.
2. **Área Leilões**: área de acesso `leiloes`, grupo na barra lateral e tela "Registrar arremate", conforme o mockup aprovado.
3. **Leitura**: Arremates e vendas (lista), Condomínios, bloco na ficha do animal, filtro na lista de animais e busca global.
4. **Depois**: venda do animal inteiro (nossa receita = nosso percentual, com baixa `VENDA`), compra e venda de cota entre sócios (nova composição mais operação financeira) e transição de "fica com o sócio" para "veio para o nosso sítio".

## Para confirmar com o cliente

Até haver resposta, vale a decisão de cada item.

1. **Quem paga a nota?** Decisão: cada sócio paga a própria parte direto ao leilão, e nós lançamos só a nossa. Se for comum um sócio pagar tudo e cobrar dos outros, entram contas a receber por sócio.
2. **A comissão do leiloeiro é rateada pelo mesmo percentual?** Decisão: sim.
3. **O sócio que mantém o animal cobra diária ou despesas dos outros?** Decisão: fora da v1. Se for prática, vira o "rateio de despesas" depois da parceria.
4. **Compra-se percentual de prenhez ou de embrião em condomínio**, e não só de animal? Decisão: v1 cobre só o animal.

## Para o construtor decidir

- Nomes exatos de rotas e componentes, seguindo `services/pecuaria/` e o formulário de compra existente.
- Se o JSON `notaCheia` vira colunas: só se algum relatório precisar filtrar por ele.
- Como reaproveitar o `GenitorExterno` quando o mesmo animal já existe como doadora externa (por registro ABCZ).

## O que mudou na implementação

- **A nota cheia fica em `ArremateLeilao`** (leilão, data, lote, leiloeira, vendedor, lance por parcela, parcelas, comissão %, nota cheia), e não num JSON da composição. Assim, os arremates "só nós" também aparecem em Arremates e vendas. `CondominioAnimal.arremateId` aponta o arremate.
- **Registro ABCZ:** quando o animal fica no nosso sítio, o registro informado vai para a observação do animal ("Registro informado no arremate: …"). Quando fica fora, vai para o código do `GenitorExterno`.
- **Arredondamento da tela:** a tela mostra 4 casas e o banco guarda 10. Uma diferença de até 0,0001% na soma digitada é absorvida pelo último sócio antes de enviar. O servidor continua exigindo 100% exato.
- **Ajuste manual:** a nossa parte fica travada e algo precisa mudar. A data não pode ser anterior à composição vigente.
- **Estorno da compra no Financeiro** encerra o condomínio e fecha a composição vigente. **A correção** de uma compra de arremate é recusada no Financeiro, com a orientação de estornar e registrar de novo.
- **Valores em Leilões** dependem só da permissão `verValores`, e não da área Financeiro.
- **Ficaram para depois:** o anexo da nota pela tela de arremate (hoje ele é anexado na operação do Financeiro), o bloco "Condomínio" na ficha do animal, o filtro "Em condomínio" no rebanho, a família de registros na busca global e a venda ou compra de cota.
