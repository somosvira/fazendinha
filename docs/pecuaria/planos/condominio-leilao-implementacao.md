# Leilões e condomínio — plano de implementação

> **Para agentes:** execute tarefa por tarefa (skill `superpowers:executing-plans`). Os passos usam `- [ ]`.

**Objetivo:** criar a área Leilões, com Registrar arremate (inclusive em condomínio) e Condomínios (lista, detalhe e ajuste de percentuais). O Financeiro recebe só a nossa parte.

**Arquitetura:** um módulo `leiloes` no servidor, com cálculo puro, serviço e rotas `/api/leiloes`, e no cliente, com páginas na nova área de acesso `leiloes`. O arremate grava, numa transação da Pecuária, a `Operacao COMPRA_ANIMAIS` existente (via `confirmarRascunhoOperacao`), o animal (pelo cadastro da compra) e as novas tabelas `ArremateLeilao`, `CondominioAnimal`, `ComposicaoCondominio` e `CotaCondominio`.

**Stack:** Hono + Zod + Prisma/PostgreSQL (schema `pecuaria`), React + Vite, Vitest.

**Spec:** [condominio-leilao.md](condominio-leilao.md). **Mockups aprovados em 01/12/2026:** [mockup-v1](../../design/condominio/mockup-v1/README.md).

## Restrições globais

- Dinheiro em `Prisma.Decimal` no servidor e em centavos inteiros no cálculo. Percentual em `Decimal(13,10)`. A tela mostra até 4 casas.
- Rateio pelo maior resto. Em caso de empate, a nossa cota vem primeiro, depois a ordem de cadastro. Nas parcelas, o rateio é **acumulado**.
- A soma das cotas de cada composição é exatamente 100. Cada cota é maior que 0. Há no máximo uma cota própria. Uma composição de compra tem a cota própria e pelo menos 2 cotas.
- O ajuste manual não muda a nossa parte, exige motivo (mínimo de 5 caracteres) e cria nova versão, sem apagar a anterior.
- Animal que fica com sócio ou terceiro vira `GenitorExterno` e não entra no rebanho.
- Área `leiloes` com a flag `lancar` para escrever. Valores em R$ respeitam `verValores`.
- Mudanças de banco só por migration nova, ensaiada no PostgreSQL local `fazendinha_seedatev3`. Sem `db push`.
- Identificadores e mensagens em português. Imports relativos do backend com `.js`. Commits no formato `tipo(escopo): descrição`. Commit e push só quando o usuário mandar.

## Foco da revisão

1. **Percentuais digitados com 4 casas** (3 × 33,3333) não fecham 100: a tela avisa "faltam 0,0001%", e o servidor recusa com `VALIDACAO` no campo `cotas`. Teste na Tarefa 1 (`somaCotas`) e na Tarefa 4 (schema).
2. **Estorno da compra no Financeiro** encerra o condomínio e mantém o histórico. Teste na Tarefa 5.
3. **Correção da compra de um arremate** pelo Financeiro é recusada com uma mensagem que aponta o caminho certo. Teste na Tarefa 5.
4. **Usuário sem `verValores`** recebe DTOs sem R$ (investido, a pagar, parcelas, nota cheia) e continua vendo os percentuais. Teste na Tarefa 6.
5. **Sócio repetido** na mesma composição é recusado (índice único e validação do schema). Teste na Tarefa 4.

---

### Tarefa 1: cálculo do rateio

**Arquivos:** criar `server/src/services/leiloes/rateio.calc.ts` e `rateio.calc.test.ts`. Espelho no cliente: `client/src/leiloes/lib/rateio.ts` e `rateio.test.ts`, com a mesma suíte reduzida (padrão do `compra-animais` do Financeiro).

**Produz:**
- `type CotaRateio = { percentual: string; propria: boolean }`
- `percentualEmUnidades(p: string): bigint`: 10 casas. Aceita vírgula ou ponto. Lança `RateioError` se for inválido.
- `somaCotas(cotas): bigint` e `UM_INTEIRO = 100n * 10n**10n`
- `ratear(centavos: number, cotas: CotaRateio[]): number[]`: maior resto, com empate favorecendo a nossa cota e depois a ordem
- `ratearParcelasAcumulado(parcelasCentavos: number[], cotas): number[][]`: retorna `[parcela][cota]`
- `dividirIgualmente(n: number): string[]`: strings com 10 casas, sobra na primeira

- [ ] **Passo 1: testes**
  - `ratear(100000000, 3 iguais)` → `[33333334, 33333333, 33333333]`
  - `ratearParcelasAcumulado([4800000, ...30×3200000], dividirIgualmente(3))`:
    - cada linha soma a parcela;
    - os totais por cota são `[33600000, 33600000, 33600000]`;
    - a nossa coluna da parcela 1 é `1066667`, e há parcelas com `1066666`.
  - 40/30/20/10 sobre 1.000.000 centavos.
  - Parcela de 1 centavo.
  - `somaCotas(["33,3333"×3]) !== UM_INTEIRO`.
  - Percentual `"abc"` lança `RateioError`.
- [ ] **Passo 2:** `cd server && npx vitest run src/services/leiloes/rateio.calc.test.ts` deve falhar.
- [ ] **Passo 3:** implementar com BigInt, como no `app.js` do mockup.
- [ ] **Passo 4:** os testes do servidor e do cliente passam.

### Tarefa 2: schema e migration

**Arquivos:**
- Modificar `server/prisma/schema.prisma`.
- Criar `server/prisma/migrations/20261201120000_leiloes_condominio/migration.sql`.

**Produz** (schema `pecuaria`, salvo indicação):
- `enum OrigemComposicaoCondominio { COMPRA_LEILAO COMPRA_PARTICULAR VENDA_COTA COMPRA_COTA AJUSTE }`
- `ArremateLeilao`:
  - `id`, `propriedadeId Int`, `operacaoId String @unique`, `leilao String`, `data Date`, `lote String`
  - `leiloeiraId String` (Parceiro), `vendedorId String?`
  - `lanceParcela Decimal(14,2)`, `parcelas Int`, `comissaoPct Decimal(5,2)`, `notaCheia Decimal(14,2)`, `numeroNota String?`
  - `criadoEm`, `criadoPorId`
- `CondominioAnimal`:
  - `id`, `propriedadeId`, `animalId String?`, `genitorExternoId String?`, `custodianteId String?` (Parceiro, quando fora)
  - `arremateId String?`, `encerradoEm Date?`, `criadoEm`, `criadoPorId`
- `ComposicaoCondominio`:
  - `id`, `condominioId`, `vigenteDesde Date`, `vigenteAte Date?`, `origem`, `operacaoId String?`
  - `motivo String?`, `criadoEm`, `criadoPorId`
- `CotaCondominio`: `id`, `composicaoId`, `propria Boolean`, `parceiroId String?`, `percentual Decimal(13,10)`, `ordem Int`
- `public.ItemOperacao.condominioId String?`
- `public.PapelParceiro` ganha `SOCIO_CONDOMINIO`

SQL (além do DDL gerado):
- `CHECK` para exatamente um entre `animalId` e `genitorExternoId`.
- `CHECK (percentual > 0 AND percentual <= 100)`.
- `CHECK ((propria AND "parceiroId" IS NULL) OR (NOT propria AND "parceiroId" IS NOT NULL))`.
- Índices únicos parciais:
  - `CondominioAnimal(animalId) WHERE encerradoEm IS NULL`
  - `ComposicaoCondominio(condominioId) WHERE vigenteAte IS NULL`
  - `CotaCondominio(composicaoId) WHERE propria`
  - `CotaCondominio(composicaoId, parceiroId)`
- Trigger de constraint `DEFERRABLE INITIALLY DEFERRED` em `CotaCondominio`, que confere `sum(percentual) = 100` da composição.

- [ ] **Passo 1:** editar o schema e gerar o SQL. Usar `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` com o banco local já migrado, e acrescentar as regras acima à mão.
- [ ] **Passo 2:** conferir no `server/.env` que `DATABASE_URL` aponta para `fazendinha_seedatev3`. Rodar `npx prisma migrate deploy` e `npx prisma generate`. Os dois devem terminar sem erro.
- [ ] **Passo 3:** ensaio SQL numa transação revertida: inserir uma composição com 3 × 33,3333 deve falhar no `COMMIT` (trigger); inserir uma com 3 × 33,3333333333 + 0,0000000001 deve passar. Rodar `npx tsc -p tsconfig.json --noEmit`.

### Tarefa 3: área de acesso `leiloes`

**Arquivos:**
- Servidor: `server/src/services/auth/papeis.ts`. Acrescentar `"leiloes"` a `AREAS_IDS`, de modo que proprietário e gestor ganhem a área via `[...AREAS_IDS]`.
- Cliente: `client/src/lib/areas.ts` (`TODAS_AREAS`, `areaDaTab` com prefixo `lei-`) e `client/src/data/acessos.ts` (`AREAS` com `{ id: "leiloes", label: "Leilões", desc: "Arremates, vendas e condomínios de animais" }` e os presets).
- Testes: `client/src/lib/areas.test.ts` e o teste de `papeis` do servidor, se existir.

- [ ] **Passo 1:** testes:
  - `areaDaTab("lei-condominios") === "leiloes"`;
  - `temAcessoArea(["leiloes"], "leiloes")`;
  - `temAcessoArea(["financeiro"], "leiloes") === false`;
  - `normalizarAreas(["leiloes"])` mantém a área.
- [ ] **Passo 2:** implementar e rodar as suítes de `areas` e `navegacaoAuth`.

### Tarefa 4: registrar arremate (serviço e rota)

**Arquivos:** criar `server/src/services/leiloes/schemas.ts`, `arremates.ts` e `arremates.test.ts` (com `tx` falso, no estilo de `compra-animais.efeitos.test.ts`), além de `server/src/routes/leiloes.ts`. Montar em `server/src/app.ts` com `app.route("/api", leiloesRouter)`.

**Consome:** `confirmarRascunhoOperacao(tx, input)` de `services/financeiro/operacoes.ts`, `transacaoPecuaria`, `criarGenitorTx`, `auditar` (Pecuária) e `ratearParcelasAcumulado`.

**Produz:**
- `registrarArremateSchema`:
  - `leilao { nome, data, lote, leiloeiraId, vendedorId?, numeroNota? }`
  - `animal`: `{ destino: "SITIO", dados: AnimalCompraInput mínimo }` ou `{ destino: "FORA", custodianteId, nome, sexo, codigo? }`
  - `lance { valorParcela, parcelas (1–120), comissaoPct (0–20) }`
  - `pagamento { comissaoVencimento?, primeiroVencimento, frequencia: "MENSAL" | "SEMANAL" }`
  - `cotas`: `null` (só nós) ou `[{ propria: true } | { parceiroId }, percentual: string][]`
  - `categoriaId?`, `centroCustoId?`, `propriedadeId?`, `chave?`
  - Refinos:
    - sócios sem repetição;
    - soma exata de 100, conferida por `somaCotas`;
    - `FORA` exige `cotas`.
- `registrarArremate(input, usuarioId): Promise<{ arremateId, operacaoId, condominioId | null }>`. Na mesma transação:
  1. calcula as parcelas da nota (comissão primeiro, quando há) e a nossa coluna com `ratearParcelasAcumulado`;
  2. monta o `OperacaoInput`:
     - `tipo: "COMPRA_ANIMAIS"`, `parceiroId` = leiloeira, `descricao: "<leilão> · lote <n>"`;
     - itens: (a) animal ou cota, com `unidade: "cab"`, quantidade 1 e valor = nossa parte do lance; com `animal` quando `SITIO` (`papelReprodutivo` e aptidão vêm do input); (b) "Comissão do leiloeiro", com valor = nossa parte da comissão, quando > 0;
     - `financeiro: { condicao: "A_PRAZO", parcelas }` com a nossa coluna e os vencimentos;
  3. `FORA`: cria o `GenitorExterno`, sem fornecedor;
  4. grava o `ArremateLeilao`;
  5. com cotas, grava `CondominioAnimal`, a composição `COMPRA_LEILAO` e as cotas, e atualiza `ItemOperacao.condominioId` do item 1;
  6. registra a auditoria.
- Rotas, todas com `exigeArea("leiloes")`:
  - `POST /api/leiloes/arremates` (também com `exigePermissao("lancar")`), retorna 201;
  - `GET /api/leiloes/parceiros?papel=` e `POST /api/leiloes/parceiros` (`{ nome, papel: "SOCIO_CONDOMINIO" | "FORNECEDOR" }`), reaproveitando o serviço de parceiros.

- [ ] **Passo 1:** testes:
  - nota de 30 × 32.000 + 5% com 3 sócios iguais: 31 parcelas, a primeira de 16.000,00 e a soma de 336.000,00;
  - "só nós": operação com o total cheio e nenhum condomínio criado;
  - `FORA`: nenhum item com `animal`, `GenitorExterno` criado e `condominioId` gravado no item;
  - soma 99,9999: `VALIDACAO` no campo `cotas`;
  - sócio repetido: `VALIDACAO`.
- [ ] **Passo 2:** os testes falham. **Passo 3:** implementar. **Passo 4:** os testes passam, junto com `npx tsc --noEmit`.

### Tarefa 5: encaixe com o Financeiro (estorno e correção)

**Arquivos:**
- `server/src/services/financeiro/operacoes.ts`: em `estornarOperacao`, dentro da transação, chamar `encerrarCondominiosDaOperacaoTx(tx, operacaoId, data, usuarioId)`.
- No preparo da correção (`corrigeOperacaoId`): recusar quando a operação original tem `ArremateLeilao`, com a mensagem "Este arremate foi registrado em Leilões. Estorne a compra e registre o arremate de novo." (`CONFLITO`).
- Criar `server/src/services/leiloes/condominios.ts` com essa função.

- [ ] **Passo 1:** testes:
  - o estorno marca `encerradoEm` e fecha `vigenteAte` da composição vigente;
  - a correção de uma operação com arremate lança o `CONFLITO` acima.
- [ ] **Passo 2:** implementar e rodar as suítes de `operacoes` e `compra-animais` sem regressão.

### Tarefa 6: leitura e ajuste de condomínios

**Arquivos:** `server/src/services/leiloes/condominios.ts` (ampliar), `condominios.test.ts` e as rotas em `routes/leiloes.ts`.

**Produz:**
- `listarArremates(propriedadeId | null, verValores)`
- `listarCondominios(propriedadeId | null, { situacao: "ativos" | "encerrados" | "todos" }, verValores)`. DTO:
  - `{ id, animal: { nome, sub, animalId | null }, onde: { tipo: "SITIO" | "FORA", nome }, nossaParte: string, socios: { nome, percentual, propria }[], desde, encerradoEm }`
  - mais `investido`, `aPagar`, `pagas` e `totalParcelas`, que só saem com `verValores`
  - `investido` = soma dos itens da operação; `aPagar` = compromissos pendentes
- `detalheCondominio(id, propriedadeId, verValores)`: o item da lista mais `origem` (arremate), `composicoes[]` (histórico, da mais nova à mais antiga, com autor e motivo), `proximasParcelas` (3) e `operacao { id, numero }`.
- `ajustarComposicao(id, { vigenteDesde, motivo, cotas }, usuarioId)`:
  - recusa quando a cota própria muda (`VALIDACAO` "A nossa parte não muda neste ajuste…");
  - recusa quando não há mudança;
  - fecha a vigente com `vigenteAte = vigenteDesde` e cria uma composição `AJUSTE`.
- Rotas:
  - `GET /api/leiloes/arremates`
  - `GET /api/leiloes/condominios?situacao=`
  - `GET /api/leiloes/condominios/:id`
  - `POST /api/leiloes/condominios/:id/composicoes`, com `lancar`

- [ ] **Passo 1:** testes:
  - o DTO sem `verValores` não tem as chaves `investido`, `aPagar` nem `origem.notaCheia`;
  - um ajuste que muda a nossa parte é recusado;
  - um ajuste válido fecha a versão anterior e cria a nova.
- [ ] **Passo 2:** implementar. **Passo 3:** os testes passam, junto com `tsc`.

### Tarefa 7: navegação e páginas no cliente

**Arquivos:**
- Modificar:
  - `client/src/components/Shell.tsx`: tipo `Tab` com `"lei-arremates" | "lei-condominios"`;
  - `client/src/router.ts`: `/leiloes/arremates` e `/leiloes/condominios`, com `/leiloes` levando a arremates, `/leiloes/arremates/novo` e `/leiloes/condominios/:id`;
  - `client/src/components/AppSidebar.tsx`: `AREAS_TRABALHO` ganha `{ id: "leiloes", label: "Leilões", permissao: "leiloes", principais: [Arremates e vendas, Condomínios] }`, com ícone `Gavel` (lucide);
  - `client/src/App.tsx`: renderização;
  - `client/src/lib/searchIndex.ts`: entradas de página.
- Criar `client/src/leiloes/` com:
  - `api.ts` (`req` como o do Rebanho, base `/api/leiloes`) e `types.ts`;
  - `RegistrarArremate.tsx`, seguindo o mockup `index.html`: seções Leilão, Animal (campos mínimos e "Onde o animal vai ficar"), Valor do arremate, Quem comprou, Pagamento, Nota, mais a prévia lateral;
  - `ArrematesLista.tsx`, uma tabela simples com o botão "Registrar arremate";
  - `Condominios.tsx`, `CondominioDetalhe.tsx` e `AjustarPercentuaisDialog.tsx`, seguindo `condominios.html`;
  - `leiloes.css`, só para o que os componentes existentes não cobrem (barra de composição, faixa "Nota cheia → Nossa parte").
- Reutilizar `Destaques`, `Empty`, `Button`, `SelectCampo`, `DatePicker`, `Modal` e `ErrorBox` do Financeiro.

- [ ] **Passo 1:** testes:
  - `router.test.ts`: os caminhos novos e a ida e volta da tab;
  - `RegistrarArremate.test.tsx`:
    - a soma em 90% desabilita "Registrar arremate" e mostra "faltam 10%";
    - "Dividir igualmente" mostra R$ 336.000,00 para cada sócio;
    - "Só nós" esconde a tabela;
  - `Condominios.test.tsx`: o filtro "com sócios ou terceiros" e a ausência de colunas de valor sem `verValores`;
  - `AjustarPercentuaisDialog.test.tsx`: o campo "Nós" fica só para leitura e "Salvar" só habilita com 100% e motivo.
- [ ] **Passo 2:** implementar. **Passo 3:** `cd client && npx vitest run src/leiloes src/router.test.ts src/lib` passa, e `npx tsc -b` também.

### Tarefa 8: documentação e verificação final

- [ ] Atualizar:
  - [docs/pecuaria/leiloes.md](../leiloes.md): uma seção "Arremates e condomínios" no manual;
  - [docs/busca-global.md](../../busca-global.md): páginas novas indexadas; os registros de condomínio ficam fora da busca de registros nesta entrega, por exigirem uma família nova no servidor. A exclusão fica justificada;
  - a spec: `ArremateLeilao` passa a guardar a nota cheia.
- [ ] `cd server && npx vitest run` e `npx tsc -p tsconfig.json --noEmit` passam.
- [ ] `cd client && npx vitest run` e `npm run build` passam.
- [ ] Teste manual no Browser pane com o banco local (receita da memória do projeto):
  1. registrar um arremate em condomínio com 3 sócios;
  2. conferir a operação e os 31 compromissos no Financeiro;
  3. abrir em Condomínios, ajustar os percentuais e estornar a compra;
  4. ver o condomínio encerrado.
  - Repetir o teste no celular.

**Fora desta entrega (registrado na spec):** bloco "Condomínio" na ficha do animal, filtro "Em condomínio" na lista do rebanho, família de registros na busca global, venda e compra de cota, e transição de "fora" para "nosso sítio".
