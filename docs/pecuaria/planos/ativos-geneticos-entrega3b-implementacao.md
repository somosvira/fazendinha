# Ativos de genética, entrega 3b (receber o lote no sítio): plano de implementação

> Execução: superpowers:executing-plans (inline), com TDD. Continua a [entrega 3](ativos-geneticos-entrega3-implementacao.md), na mesma branch e com as mesmas restrições.

**Objetivo:** levar um lote de embriões comprado para o estoque do sítio e usá-lo na TE em receptoras nossas, pelo fluxo de Pecuária, sem perder os sócios. A cria de uma TE com embrião do lote herda a composição do lote.

## Decisões

- **"Receber no sítio" cria o material genético (EMBRIAO, com doadora e touro do lote) e o produto, e dá entrada no estoque** pela regra de ajuste do Estoque, com referência e evidência documentadas.
- **A entrada vai com valor zero.** A nossa parte do lote já está na compra do arremate (item não estocável, COMPRA_ANIMAIS). Valorizar o estoque faria o custo do embrião contar duas vezes, na compra e no consumo pela TE.
  - O que se perde: o custo do embrião não aparece no custo da cria.
  - A evidência da entrada aponta a compra (OP-n) como origem do valor.
- **Depois de recebido, o lote se movimenta só pelo estoque.** A TE em Pecuária consome o material, e o disponível do cartão passa a ser o saldo do estoque no sítio. "Transferir para terceiros" deixa de valer para esse lote.
- **O lote recebido segue pendente enquanto houver saldo.** O condomínio do lote continua ativo, porque é dele que as crias herdam.
- **Herança:** na TE, a origem passa a ser, nesta ordem:
  1. o lote ligado ao material (`AtivoGenetico.materialId`), tipo LOTE;
  2. o condomínio da doadora;
  3. o da mãe.

## Tarefas

1. **Estoque:** exportar a gravação do ajuste (`registrarAjusteEstoqueTx`) para uso dentro de outra transação, sem mudar a regra.
2. **Receber no sítio (servidor):**
   - `receberLoteNoSitio(id, { data, categoriaId }, propriedadeId, usuarioId)`:
     - só para lote pendente e ainda não recebido;
     - cria produto e material com o nome "Embrião D × T";
     - dá entrada do disponível com valor zero;
     - grava `materialId` e o local "Estoque do sítio".
   - Rota `POST /leiloes/ativos/:id/recebimento`, com `lancar`.
   - Transferir um lote já recebido é recusado.
   - Na listagem, o disponível do lote recebido vem do saldo do estoque, e o DTO ganha `material`.
3. **Herança pelo lote (servidor):** `origemHerancaTx` tipo LOTE, testado ao lado de DOADORA e MAE.
4. **Telas:**
   - "Receber no sítio" no cartão do lote, com um diálogo de data e categoria e a explicação do valor zero.
   - O cartão do lote recebido mostra "No estoque do sítio" e explica como fazer a TE.
   - O parto mostra "Herdado do lote".
5. **Verificação:** suítes, `tsc`, build e teste no banco local:
   1. receber um lote;
   2. conferir o saldo;
   3. TE em receptora nossa;
   4. conferir a herança pela prévia do parto e pelo parto, com DG e parto pela API se a tela for longa.
