# Conciliação rápida de estoque — análise, proposta e prompt

> Status: **proposta (etapa 2 do fluxo de alterações visuais)**. Falta o mockup e a aprovação antes de implementar.
> Origem: anotações da conciliação feita no celular e no PC em 21/12/2026.

## 1. Anotações destrinchadas

| # | Anotação | O que acontece hoje (código) | Problema real |
|---|---|---|---|
| A | "Feature de ajuste mais fácil, apenas adicionar" | Ajuste só aceita **quantidade contada** (`ajusteContagemSchema`: `quantidadeContada` + `saldoEsperado`). Para somar 3 frascos a pessoa precisa olhar o saldo, somar de cabeça e digitar o total. | Falta o modo **"+ / −" (delta)**. Também falta lote: cada produto é uma ida ao Financeiro. |
| B | "UI/UX no celular tá porca" | O ajuste é a seção `secaoAjuste` do `FormOperacao` (formulário genérico de operação financeira, ~1.400 linhas). No celular: teclado `type="number"` sem `inputMode="decimal"` (abre teclado de símbolos, ver print); resumo lateral vira um colapsável "Campos pendentes" que **fica vazio quando fechado** e convive com o botão "Confirmar ajuste" já verde; a linha "30 mL" sob o campo não diz o que é (equivalência da embalagem); a tela abre rolada sem o cabeçalho/produto à vista. | Fluxo de 1 campo está dentro de um formulário pensado para compras. |
| C | "Ajuste de quantidade deveria ter valor; conferir prod" | O servidor **já valoriza** pelo custo médio (`registrarMovimentoTx`: entrada usa média das bases, saída usa `planejarSaidaTx`). O formulário **não mostra o R$** antes de confirmar — só "Diferença de estoque". Ajuste positivo de produto **sem base de valor** é recusado (`SEM_LASTRO`) e o `ajusteContagemSchema` nem aceita `custoUnitario`. | Valor existe mas é invisível; produto novo sem histórico não consegue entrar por ajuste. |
| D | "Ajustar quantidade vai para operação e o voltar não pega no estoque" | `abrirAjusteEstoque` → `abrirRotaNovaOperacao` monta `/financeiro/operacoes/nova?tipo=AJUSTE_ESTOQUE&produto=…` **sem `returnTo`**. Depois de salvar, `abrirDetalhe` usa `retorno = null` → "Voltar" vai para `/financeiro/operacoes`. O rótulo "Voltar ao Estoque" já existe em `OperacoesFinanceiras.tsx:206`, mas nunca é acionado por esse caminho. | Perde o contexto (produto, filtros, rolagem) a cada ajuste. |
| E | "Cache de ida e volta não está bom, muito loading" | Não há cache: `useSaldos`, `listarMovimentos`, `obterProdutoEstoque` (`cache: "no-store"`) e `obterConfiguracoesFinanceiras(..., "cadastro")` refazem tudo a cada montagem; `EstoqueContent` e `ProdutoEstoqueDetalhe` são desmontados ao trocar de aba (`App.tsx:709`). Cada ida e volta = página inteira de "Carregando…". | Ida/volta caro por desenho, não por lentidão do servidor. |

## 2. Auditoria em produção (branch Neon `producao`, somente leitura, 21/12/2026)

23 ajustes (`origem = AJUSTE_INVENTARIO`) feitos hoje no sítio 2 — os primeiros ajustes da história desse sítio.

- **Todos valorizados pelo custo médio.** Em todos os 23, `custoUnitario` do ajuste = custo médio do produto antes do ajuste, e o custo médio depois ficou **idêntico** (o ajuste não distorce a média).
- **Parcelas de valorização conferem**: para cada ajuste, `Σ ParcelaValorizacaoEstoque.quantidade/valorTotal` = quantidade/valor do movimento (1 parcela cada).
- **Operação financeira gerada** (`AJUSTE_ESTOQUE`, OP-3723 a OP-3745) com `valorTotal` = |valor do movimento|.
- **Impacto líquido:** entradas **+R$ 2.734,05**, saídas **−R$ 928,33** → **+R$ 1.805,72**. Valor do estoque do sítio foi de R$ 153.946,07 (antes de hoje) para R$ 155.713,09 agora (a diferença de −R$ 38,70 vem de outros movimentos do dia).
- **Ponto de atenção:** "Glicoton B12 · frasco-ampola acompanhante de 5 mL" saiu −15 com **R$ 0,00** — a base desse item acompanhante tem valor zero (o custo está no produto principal). Coerente com o modelo, mas vale exibir "sem valor próprio" para não parecer erro.
- **Ponto de atenção 2:** unidades de custo heterogêneas (Catosal R$ 102,00/frasco; Borgal R$ 1,436/mL). Correto pelo cadastro, mas a tela de ajuste deveria mostrar o custo na unidade que a pessoa está contando.

Conclusão: **a regra de valor está certa em prod.** O que falta é mostrar o valor e permitir entrada de produto sem base.

## 3. Proposta

### 3.1 Princípio
O ajuste é um fato **do Estoque**. Ele continua gerando a operação `AJUSTE_ESTOQUE` (auditoria/financeiro intactos), mas é **registrado sem sair do Estoque**. O formulário do Financeiro deixa de ser o caminho do atalho.

### 3.2 "Conferência rápida" dentro do Estoque
- **Entrada:** botão "Conferir estoque" no topo da lista de saldos (desktop) / barra fixa no rodapé (celular). Também "Ajustar" por linha e no detalhe do produto.
- **Por linha, modo conferência:** cada produto ganha um controle `[−] [ qtd ] [+]` com dois modos alternáveis num segmentado:
  - **Somar/Retirar** (delta) — padrão novo, atende "apenas adicionar": digita `3` com `+` → `+3 frascos`.
  - **Contei** (quantidade contada) — comportamento atual.
- **Prévia ao vivo por linha:** `Saldo 3 → 6 frascos · +R$ 165,00 (R$ 55,00/frasco)`. Sem base de valor: a linha pede **"Valor unitário"** + referência (nota/inventário) inline — resolve o `SEM_LASTRO` para o controle inicial.
- **Lote:** alterações ficam pendentes na tela; rodapé fixo mostra `5 produtos · +R$ 1.805,72 · [Revisar e confirmar]`. Uma justificativa única para o lote (pré-preenchida "Conferência 21/12 — <usuário>"), editável por item.
- **Confirmação:** folha (bottom sheet no celular, `ModalTerrano` no desktop) com a lista de diferenças e o total em R$. Cada item vira um `POST /estoque/ajustes` próprio (idempotente, com `saldoEsperado`), para que um conflito em um produto não derrube os outros; o resultado mostra ✓/erro por linha e permite tentar de novo só os que falharam.
- **Lotes/partidas:** produto com `rastrearPartidas` abre a `SelecaoPartidas` na própria linha (expansível), não bloqueia o lote inteiro.

### 3.3 Celular
- `inputMode="decimal"` + `enterKeyHint="next"` em todo campo de quantidade/valor (teclado numérico).
- Linha em cartão (não tabela) com alvo de toque ≥ 44px nos `−/+`; unidade ao lado do número; equivalência explícita ("= 30 mL").
- Rodapé fixo com o total do lote, respeitando `safe-area-inset-bottom` e acima do teclado (`visualViewport`).
- Nada de colapsável "Campos pendentes" vazio: pendência aparece na própria linha.

### 3.4 Navegação Estoque ↔ Operação
- Todo link Estoque → Financeiro leva `returnTo` (URL atual com filtros). Corrigir `abrirAjusteEstoque` / `abrirRotaNovaOperacao` para aceitar e propagar `returnTo`; `OperacoesFinanceiras` já sabe exibir "Voltar ao Estoque".
- Na operação de ajuste (OP-xxxx) aberta a partir do Estoque, o "Voltar" restaura a lista com filtros e rolagem.
- Links "ver operação" no histórico do produto (`destinoDoMovimento`) também passam `returnTo`.

### 3.5 Cache de ida e volta
- Cache em memória (stale-while-revalidate) por `(rota, sítio, filtros)` para saldos, movimentos, produto e configuração do estoque: ao voltar, mostra o último dado na hora e revalida em segundo plano (indicador discreto, sem página de loading).
- Invalidação explícita após qualquer escrita de estoque (ajuste, baixa, transferência, operação com itens estocáveis) e ao trocar de sítio.
- `obterConfiguracoesFinanceiras(…, "cadastro")` memorizado por sessão+sítio.
- Manter `no-store` no HTTP; o cache é do cliente e respeita `verValores` (não guardar valores quando o perfil não vê valores).

### 3.6 Servidor (mínimo necessário)
- `ajusteContagemSchema` aceitar **`delta`** (alternativo a `quantidadeContada`, exatamente um dos dois) e, para produto sem base, `custoUnitario` + `referenciaValor` + `evidenciaValor` (reaproveita a validação que `registrarMovimentoTx` já tem).
- Rota de **prévia** `POST /estoque/ajustes/previa` (ou campo `simular: true`) que devolve `{ saldoAnterior, saldoNovo, custoUnitario, valorTotal, semBase }` usando a mesma função de valorização — a tela nunca calcula R$ sozinha.
- `idempotencyKey` por item do lote.
- Respeitar `verValores` no DTO da prévia.

## 4. Fora do escopo
Mudar a regra de custo médio; inventário com data retroativa; reconciliação com IDEAGRI.

## 5. Próximos passos (fluxo do AGENTS.md)
1. Mockups leves e separados (celular e desktop) da conferência rápida — um arquivo por tela.
2. Aprovação do usuário.
3. Implementação em fatias: (a) navegação `returnTo` + teclado numérico [pequena, pode ir antes]; (b) servidor delta/prévia/sem base; (c) tela de conferência rápida; (d) cache SWR.
4. Revisão manual no celular real e no desktop, com Postgres local.

---

## 6. Prompt para o agente de implementação

```text
Contexto: Fazendinha (Terrano). Leia AGENTS.md, client/PRODUCT.md, client/DESIGN.md e
docs/planos/estoque-conciliacao-rapida.md antes de qualquer coisa. Siga o fluxo de alterações
visuais: NÃO implemente tela nova sem mockup aprovado. Use apenas o Postgres local
fazendinha_seedatev3. Commits em PT-BR `tipo(escopo): descrição`; não faça push nem PR sem pedido.

Objetivo: permitir conciliar o estoque inteiro rapidamente, no celular e no PC, sem sair do
Estoque, com o valor (R$) de cada ajuste visível antes de confirmar. O controle inicial do estoque
começa em ~2 semanas sem operações que lastreiem os saldos.

Fatia 1 — Navegação e teclado (sem mockup, é correção):
- client/src/estoque/navegacao.ts `abrirAjusteEstoque` e client/src/router.ts `abrirRotaNovaOperacao`:
  aceitar `returnTo` e incluí-lo na URL; OperacoesFinanceiras já lê `returnTo` e mostra
  "Voltar ao Estoque". Garantir que após salvar o ajuste o detalhe da operação volte ao Estoque
  com os filtros da URL. Passar `returnTo` também nos links de `destinoDoMovimento`.
- FormOperacao (secaoAjuste) e demais campos de quantidade/valor do estoque: `inputMode="decimal"`.
- Corrigir o resumo colapsado "Campos pendentes" que aparece vazio no celular enquanto o botão
  de confirmar está habilitado.
- Testes: navegacao-v3.test.ts / OperacoesFinanceiras para o retorno; teste de inputMode.

Fatia 2 — Servidor:
- server/src/services/estoque/estoque.ts `ajusteContagemSchema`/`ajustarContagem`: aceitar `delta`
  OU `quantidadeContada` (exatamente um); para produto sem base de valor aceitar
  `custoUnitario` + `referenciaValor` + `evidenciaValor` (repassar a `registrarMovimentoTx`, que já valida).
- Nova prévia (simulação sem escrita) que devolve saldoAnterior, saldoNovo, custoUnitario,
  valorTotal e semBase usando a MESMA lógica de valorização (extrair função pura se preciso,
  sem duplicar regra). Respeitar `verValores`.
- Idempotência por item. Testes unitários + integração (conservação de valor: custo médio
  antes == depois; Σ parcelas == movimento), no padrão de valorizacao.*.test.ts.

Fatia 3 — Conferência rápida (após mockup aprovado):
- Modo conferência na lista de saldos (EstoqueContent) e atalho no ProdutoEstoqueDetalhe:
  por linha `[−][qtd][+]`, segmentado "Somar/Retirar" | "Contei", prévia ao vivo
  "saldo → novo · ±R$ (R$/un)", campo de valor unitário quando semBase, SelecaoPartidas
  inline para produtos rastreados.
- Rodapé fixo com contagem de itens e total R$; revisão em ModalTerrano/bottom sheet;
  envio item a item com resultado por linha e "tentar de novo" só nos que falharam.
- Celular: cartões, alvos ≥ 44px, safe-area, rodapé acima do teclado.
- Reutilizar componentes existentes (TabelaFinanceira, ModalTerrano, SelecaoPartidas,
  formatadores de moeda/quantidade). Atualizar busca global se surgir rota nova.

Fatia 4 — Cache:
- Cache SWR em memória para saldos, movimentos, produto e configuração do estoque, chaveado por
  sítio+filtros; ao voltar, renderizar o último dado e revalidar em segundo plano.
  Invalidar após qualquer escrita de estoque e troca de sítio. Não cachear valores para
  perfis sem verValores.

Validação: testes do client e server pertinentes; smoke manual no Browser pane em 375px e
desktop (memória "smoke-preview-porta-e-sessao-dev"); conferir que o valor total do estoque
varia exatamente Σ(valor dos ajustes).
```
