# Ativos de genética, entrega 3 (aspiração e embriões): plano de implementação

> Execução: superpowers:executing-plans (inline), com TDD. Continua [o plano das entregas 1 e 2](ativos-geneticos-implementacao.md), na mesma branch e com as mesmas restrições globais.

**Objetivo:** arrematar **aspiração** e **lote de embriões** e acompanhar o ciclo.
- **Aspiração:** "Registrar resultado" gera prenhezes (frescos transferidos) e um lote de embriões (vitrificados).
- **Lote de embriões:** "Transferir" gera prenhezes.

Tudo o que é gerado herda a composição de onde veio. **Spec:** [ativos-geneticos.md](ativos-geneticos.md). **Mockup aprovado:** [mockup-v1](../../design/ativos-geneticos/mockup-v1/README.md).

## Decisão de escopo

Nesta entrega, a transferência cobre **receptoras de terceiros**, que geram prenhezes pendentes com quem está com as receptoras.

"Receber o lote no sítio", com material genético e estoque, e a TE em receptoras nossas pelo fluxo de Pecuária ficam para uma entrega 3b. Elas exigem uma entrada de estoque valorizada, e isso tem regras próprias do Estoque.

Enquanto isso, o diálogo explica que embriões para receptoras do sítio são cadastrados em Pecuária → Material genético. A herança pela doadora em condomínio já cobre esse caminho.

## Tarefas

1. **Arremate de aspiração e embriões (servidor)**
   - `ativoArremateSchema` ganha os tipos:
     - ASPIRACAO: `{ doadora, touro: GenitorRef | null, dataPrevista?, local? }`;
     - EMBRIOES: `{ doadora, touro, quantidade 1–500, estado: VITRIFICADO | FRESCO, local? }`.
   - `gravarAtivoTx` passa a valer para os três tipos: descrição, `quantidade` e `disponivel`, e `objeto` do arremate.
   - Testes: arremate de cada tipo, com condomínio e "livre acasalamento".
2. **Resultado da aspiração e transferência (servidor)**
   - `criarCondominioHerdadoTx` aceita ativo como alvo.
   - `registrarResultadoAspiracao(id, { data, touro?, viaveis, frescos?: { quantidade, custodianteId, previsaoParto? }, vitrificados?: { quantidade, local? } })`:
     - regra: frescos + vitrificados ≤ viáveis;
     - touro obrigatório quando a aspiração é "livre acasalamento" e há embriões;
     - gera as prenhezes (`origemAtivoId`) e o lote, cada um com a composição herdada;
     - conclui a aspiração e encerra o condomínio dela.
   - `transferirEmbrioes(id, { data, quantidade, custodianteId, previsaoParto? })`:
     - gera as prenhezes e baixa o `disponivel`;
     - com zero disponíveis, conclui o lote e encerra o condomínio.
   - Previsão de parto padrão: data da transferência + 283 dias.
   - Rotas: `POST /leiloes/ativos/:id/resultado` e `POST /leiloes/ativos/:id/transferencia`, com `lancar`.
   - Testes:
     - herança em cadeia (aspiração → prenhez e lote);
     - quantidades inválidas;
     - zero viáveis conclui sem gerar nada;
     - transferência total conclui o lote;
     - ativo de outro sítio → 404.
3. **Listagem:** o DTO ganha `quantidade`, `disponivel`, `estadoEmbrioes`, `local`, `dataPrevista` (aspiração) e `gerados`, que conta prenhezes e lotes gerados.
4. **Telas**
   - Registrar arremate: as opções Aspiração e Embriões.
   - Genética: cartões de aspiração e lote, com:
     - linha do ciclo;
     - **Registrar resultado**, com o resumo "Vai gerar";
     - **Transferir**;
     - **Cancelar aspiração**, que reaproveita a perda.
   - Testes de cada diálogo e do envio.
5. **Verificação:** suítes, `tsc`, build e teste no navegador com a cadeia aspiração → prenhezes e lote → transferência. Diário, spec e memória.
