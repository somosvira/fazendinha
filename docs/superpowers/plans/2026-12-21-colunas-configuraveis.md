# Colunas configuráveis por tabela — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a fazenda escolhe, em cada tabela, quais colunas do catálogo aparecem e em que ordem. Começa pelo Rebanho › Animais e pela Reprodução › Filas de manejo.

**Architecture:** uma tabela `ConfiguracaoColunasTabela` (uma linha por tabela, já que o banco é de uma fazenda só) e rotas `GET/PUT/DELETE /api/colunas`. No cliente, um provider carrega todas as configurações uma vez. O hook `useColunasConfiguradas` recebe o catálogo da tela e devolve as colunas finais, o botão **Colunas** e a autoria. A janela `EditorColunas` usa `ModalTerrano`. `TabelaFinanceira` não muda.

**Tech Stack:** Hono + Zod + Prisma/Postgres (server), React + Vite + Vitest + Testing Library (client).

**Spec:** `docs/superpowers/specs/2026-12-21-colunas-configuraveis-design.md` (mockup: `client/mockups/colunas-tabela/`).

## Global Constraints

- Branch nova `claude/colunas-configuraveis` a partir de `origin/staging`, porque `ModalTerrano` só existe lá.
- **Não commitar nem dar push sem ordem do Rafael.** Os passos "Checkpoint" só rodam os testes. Se ele mandar commitar, usar `git add -- <arquivos>` por caminho.
- Migration SQL escrita à mão ou gerada por `prisma migrate diff --from-schema-datamodel <antigo> --to-schema-datamodel <novo> --script`. **Nunca** usar `--shadow-database-url` nem `db push --accept-data-loss` no banco local.
- Identificadores das tabelas: `rebanho.animais` e `reproducao.manejo`.
- Permissão de gravar: `exigePermissao("gerenciarAcessos")` (o dono passa por `temPermissao`). No cliente: `usuario.dono || usuario.flags.includes("gerenciarAcessos")`.
- Textos exatos: botão `Colunas`; título do modal `Colunas da tabela`, contexto `{nomeTabela} · vale para toda a equipe da fazenda`; seções `Na tabela` / `Disponíveis`; botões `Restaurar padrão`, `Cancelar`, `Salvar para a fazenda`; selo da fixa `Sempre visível`; autoria `Colunas definidas por {nome} · {dd/mm/aaaa}`; aviso `Colunas salvas para a fazenda`.
- DESIGN.md: controles de 40px, texto mínimo de 14px, nada centrado em checkbox, sem texto de regra de produto na tela.
- Testes: `cd server && npx vitest run <arquivo>` e `cd client && npx vitest run <arquivo>`. Tipos: `npx tsc --noEmit -p .` em cada pacote.

## Review Focus

1. **Configuração com chave que saiu do catálogo** (ex.: `gmd` removido no futuro): a tabela mostra as outras colunas sem erro. Teste em `aplicarColunas` (Task 3).
2. **Configuração sem a coluna fixa ou vazia:** `brinco` aparece na frente e a tabela nunca fica sem colunas. Teste na Task 3; o servidor também recusa lista vazia (Task 1).
3. **Falha ao carregar `/api/colunas`** (rede, 500): a tela fica no padrão de hoje, sem mensagem de erro. Teste no provider (Task 4).
4. **Vaqueiro chamando `PUT` direto pela API:** recebe 403 e nada é gravado. Teste de rota (Task 2).
5. **Rebanho sem permissão de lançar com configuração salva:** `selecionar` e `acoes` continuam ausentes. A configuração nunca as reintroduz. Teste na Task 6.

---

### Task 1: Modelo, migration e serviço

**Files:**
- Modify: `server/prisma/schema.prisma` (novo model perto de `ConfiguracaoEstoque`)
- Create: `server/prisma/migrations/20261221120000_configuracao_colunas/migration.sql`
- Create: `server/src/services/colunas/configuracao.ts`
- Test: `server/src/services/colunas/configuracao.test.ts`

**Interfaces:**
- Produces:
  - `configuracaoColunasSchema = z.object({ colunas: z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/)).min(1).max(40) }).strict()` com refinamento de chaves únicas (mensagem `Coluna repetida`)
  - `tabelaColunasValida(tabela: string): boolean`, com regex `/^[a-z0-9-]+\.[a-z0-9-]+$/`
  - `type ConfiguracaoColunasDTO = { tabela: string; colunas: string[]; alteradoPorNome: string; alteradoEm: string }`
  - `listarConfiguracoesColunas(): Promise<ConfiguracaoColunasDTO[]>`
  - `salvarConfiguracaoColunas(tabela: string, colunas: string[], autor: { id: number | null; nome: string }): Promise<ConfiguracaoColunasDTO>` faz upsert
  - `restaurarConfiguracaoColunas(tabela: string): Promise<void>` faz deleteMany

Model:
```prisma
model ConfiguracaoColunasTabela {
  tabela          String   @id
  colunas         String[]
  alteradoPorId   Int?
  alteradoPorNome String
  alteradoEm      DateTime @default(now()) @updatedAt

  @@schema("public")
}
```

- [ ] **Step 1: Testes que falham** em `configuracao.test.ts`, seguindo o mock de prisma usado em `server/src/routes/estoque.test.ts`:
  - `aceita lista válida`: `configuracaoColunasSchema.safeParse({ colunas: ["brinco","lote"] }).success === true`
  - `recusa lista vazia, repetida, chave inválida e campo extra`: `{colunas:[]}`, `{colunas:["lote","lote"]}`, `{colunas:["a b"]}`, `{colunas:["a"],x:1}` dão `success === false`
  - `tabelaColunasValida`: `"rebanho.animais"` dá true; `"Rebanho"`, `"rebanho"` e `"a.b.c"` dão false
  - `salvar faz upsert com autor e devolve alteradoEm em ISO`
- [ ] **Step 2:** `cd server && npx vitest run src/services/colunas/configuracao.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 3:** Adicionar o model e escrever `migration.sql` (`CREATE TABLE public."ConfiguracaoColunasTabela" (...)` com PK em `tabela`, `colunas TEXT[] NOT NULL`, `"alteradoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP`). Rodar `npx prisma generate` e implementar o serviço.
- [ ] **Step 4:** Repetir o vitest → PASS. Rodar `npx prisma validate` → ok.
- [ ] **Step 5: Checkpoint**, sem commit.

### Task 2: Rotas `/api/colunas`

**Files:**
- Create: `server/src/routes/colunas.ts`
- Modify: `server/src/app.ts` (`app.route("/api", colunasRouter)` junto das rotas privadas, depois de `authPrivadoRouter`)
- Test: `server/src/routes/colunas.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `GET /api/colunas` → `200 ConfiguracaoColunasDTO[]` para qualquer usuário autenticado, com `Cache-Control: no-store`
  - `PUT /api/colunas/:tabela`, body `{ colunas }` → `200 ConfiguracaoColunasDTO`
  - `DELETE /api/colunas/:tabela` → `204`
  - PUT e DELETE usam `exigePermissao("gerenciarAcessos")`; `:tabela` inválida → `400 { error: "Tabela inválida" }`; o autor vem de `getUsuario(c)` (`id`, `nome`)

- [ ] **Step 1: Testes que falham**, no padrão `appCom(usuario)` de `estoque.test.ts`:
  - `GET devolve as configurações para consulta (papel sem flags)` → 200
  - `PUT por usuário sem gerenciarAcessos → 403 e serviço não chamado`
  - `PUT por dono grava com autor {id, nome}` → 200, serviço chamado com `("rebanho.animais", ["brinco","lote"], {id:1, nome:"Rafael"})`
  - `PUT com tabela "Rebanho" → 400`; `PUT com colunas [] → 400`
  - `DELETE por usuário com flag → 204`
- [ ] **Step 2:** `npx vitest run src/routes/colunas.test.ts` → FAIL.
- [ ] **Step 3:** Implementar o router e registrá-lo em `app.ts`.
- [ ] **Step 4:** Rodar o vitest → PASS. Rodar `npx tsc --noEmit -p .` → sem erros.
- [ ] **Step 5: Checkpoint**.

### Task 3: Regra pura de aplicação das colunas

**Files:**
- Create: `client/src/components/colunas/aplicarColunas.ts`
- Test: `client/src/components/colunas/aplicarColunas.test.ts`

**Interfaces:**
- Produces:
```ts
export type CatalogoColunas = {
  tabela: string;              // "rebanho.animais"
  nome: string;                // "Rebanho › Animais"
  padrao: string[];            // ordem de hoje, sem as automáticas
  fixa: string;                // "brinco" | "animal"
  automaticasInicio?: string[];// ["selecionar"]
  automaticasFim?: string[];   // ["acoes"]
  grupos: Record<string, string>; // chave → "Identificação" | "Localização" | ...
};
export function chavesVisiveis(catalogo: CatalogoColunas, disponiveis: string[], salvas: string[] | null): string[];
export function aplicarColunas<T>(catalogo: CatalogoColunas, colunas: ColunaTabela<T>[], salvas: string[] | null): ColunaTabela<T>[];
```
`disponiveis` são as chaves que a tela entregou neste render (ela já tirou `selecionar`/`acoes` quando falta `podeLancar`). `aplicarColunas` = automáticasInício presentes + `chavesVisiveis` mapeadas + automáticasFim presentes.

- [ ] **Step 1: Testes que falham**:
  - `sem configuração usa o padrão filtrado pelo que existe`: padrao `["brinco","categoria","sitio","lote"]`, disponíveis sem `sitio` → `["brinco","categoria","lote"]`
  - `usa a ordem salva`: salvas `["lote","brinco","idade"]` → `["lote","brinco","idade"]`
  - `ignora chave desconhecida`: salvas `["brinco","gmd_antigo","lote"]` → `["brinco","lote"]`
  - `fixa ausente entra na frente`: salvas `["lote"]` → `["brinco","lote"]`
  - `coluna nova do catálogo não entra em configuração salva`: disponíveis com `"novo"`, salvas `["brinco"]` → `["brinco"]`
  - `automáticas ficam nas pontas e só se a tela as entregou`: `aplicarColunas` com `selecionar`/`acoes` presentes → primeira `selecionar`, última `acoes`; sem elas nas colunas → nenhuma das duas
  - `salvas não reintroduz automática`: salvas `["acoes","brinco"]` e colunas sem `acoes` → sem `acoes`
- [ ] **Step 2:** `cd client && npx vitest run src/components/colunas/aplicarColunas.test.ts` → FAIL.
- [ ] **Step 3:** Implementar. As chaves automáticas são sempre removidas de `salvas` antes de aplicar.
- [ ] **Step 4:** Rodar o vitest → PASS.
- [ ] **Step 5: Checkpoint**.

### Task 4: API do cliente, provider e hook

**Files:**
- Create: `client/src/components/colunas/api.ts`
- Create: `client/src/components/colunas/ColunasProvider.tsx`
- Create: `client/src/components/colunas/useColunasConfiguradas.tsx`
- Modify: `client/src/App.tsx` (envolver a área autenticada com `<ColunasProvider>`)
- Test: `client/src/components/colunas/ColunasProvider.test.tsx`

**Interfaces:**
- Consumes: Task 2 (rotas), Task 3 (`aplicarColunas`, `CatalogoColunas`).
- Produces:
  - `api.ts`: `listarColunas(signal?)`, `salvarColunas(tabela, colunas)` e `restaurarColunas(tabela)`, usando o mesmo `req` de `estoque/api.ts` com escopo `null` (sem `X-Propriedade-Id`). O tipo `ConfiguracaoColunasDTO` espelha o do servidor.
  - `ColunasProvider`: carrega uma vez e expõe pelo contexto `{ porTabela: Map<string, ConfiguracaoColunasDTO>; gravar(dto); remover(tabela) }`. **Uma falha de leitura deixa o mapa vazio, sem erro visível.**
  - `useColunasConfiguradas<T>(catalogo: CatalogoColunas, colunas: ColunaTabela<T>[]): { colunas: ColunaTabela<T>[]; botao: ReactNode | null; autoria: string | null }`. `botao` só aparece com permissão (`getUsuario()` de `lib/auth`) e abre o `EditorColunas` (Task 5). `autoria` = `Colunas definidas por {nome} · {dd/mm/aaaa}` ou `null`. Sem provider no contexto (testes de tela antigos), o hook se comporta como "sem configuração".

- [ ] **Step 1: Testes que falham**:
  - `fetch rejeitado → hook devolve o padrão e autoria null`
  - `configuração carregada → hook devolve na ordem salva e autoria "Colunas definidas por Rafael · 21/12/2026"`
  - `usuário sem flag e não dono → botao null`; `dono → botão "Colunas" presente`
  - `sem provider → padrão, sem lançar erro`
- [ ] **Step 2:** `npx vitest run src/components/colunas/ColunasProvider.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar. Por enquanto o botão abre um stub, que a Task 5 troca pelo editor.
- [ ] **Step 4:** Rodar o vitest → PASS.
- [ ] **Step 5: Checkpoint**.

### Task 5: Janela `EditorColunas`

**Files:**
- Create: `client/src/components/colunas/EditorColunas.tsx`
- Create: `client/src/components/colunas/editor-colunas.css`
- Modify: `client/src/components/colunas/useColunasConfiguradas.tsx` (trocar o stub)
- Test: `client/src/components/colunas/EditorColunas.test.tsx`

**Interfaces:**
- Consumes: `ModalTerrano` (`icone={Columns3}`, `largura="ampla"`, `bloqueado` enquanto grava), Task 4 (`salvarColunas`, `restaurarColunas`, `gravar`, `remover`).
- Produces: `EditorColunas({ catalogo, titulos, atuais, onFechar }: { catalogo: CatalogoColunas; titulos: Record<string,string>; atuais: string[]; onFechar(): void })`. `titulos` vem de `coluna.titulo` das colunas entregues pela tela.

Comportamento (igual ao mockup):
- Prévia: chips com os títulos na ordem atual do rascunho.
- "Na tabela": item com alça de arrastar (HTML5 drag), botões `Subir {titulo}` / `Descer {titulo}` / `Tirar {titulo}` (aria-label). A fixa mostra `Sempre visível` e não tem "Tirar".
- "Disponíveis": campo `Buscar coluna`, itens agrupados por `catalogo.grupos` (sem grupo → `Outras`), botão `Pôr {titulo}`.
- `Salvar para a fazenda` fica desabilitado enquanto o rascunho for igual a `atuais`. Ao salvar: PUT, `gravar(dto)`, toast `Colunas salvas para a fazenda` e fecha. Erro: mensagem no rodapé e o modal continua aberto.
- `Restaurar padrão`: DELETE, `remover(tabela)` e fecha. Só aparece quando existe configuração salva.

- [ ] **Step 1: Testes que falham**:
  - `abre com prévia na ordem atual`
  - `Pôr Idade adiciona ao fim e habilita Salvar`
  - `Tirar Brinco não existe (fixa)`
  - `Descer Categoria troca a ordem na prévia`
  - `Salvar chama salvarColunas("rebanho.animais", [...]) e fecha`
  - `erro ao salvar mostra a mensagem e mantém aberto`
  - `busca "ida" mostra só Idade em Disponíveis`
- [ ] **Step 2:** `npx vitest run src/components/colunas/EditorColunas.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar o componente e o CSS (alvos de 40px, texto ≥14px, layout em duas colunas que vira uma coluna abaixo de 640px).
- [ ] **Step 4:** Rodar o vitest → PASS.
- [ ] **Step 5: Checkpoint**.

### Task 6: Adotar no Rebanho › Animais

**Files:**
- Modify: `client/src/pecuaria/rebanho/telas/ListaAnimais.tsx`
- Test: `client/src/pecuaria/rebanho/telas/ListaAnimais.colunas.test.tsx` (novo; usar os mocks de testes existentes da lista, se houver)

**Interfaces:**
- Consumes: Task 4 (`useColunasConfiguradas`), Task 3 (`CatalogoColunas`).
- Catálogo: `{ tabela: "rebanho.animais", nome: "Rebanho › Animais", fixa: "brinco", automaticasInicio: ["selecionar"], automaticasFim: ["acoes"], padrao: ["brinco","categoria",...comSitio,"lote","situacao"], grupos: { brinco:"Identificação", categoria:"Identificação", idade:"Identificação", aptidao:"Identificação", sitio:"Localização", lote:"Localização", papel:"Reprodução", reproducao:"Reprodução", del:"Leite", peso:"Desempenho", gmd:"Desempenho", situacao:"Identificação" } }`.

Mudanças:
- Remover `mostrarColunasAdicionais` (estado, rascunho, `aplicar` e o checkbox da linha ~511).
- Fora do modo `pesagem`: `COLUNAS` = `useColunasConfiguradas(catalogo, colunasComPermissao).colunas`, onde `colunasComPermissao` = `COLUNAS_TODAS` sem `selecionar`/`acoes` quando falta `podeLancar`. O hook é chamado sempre, sem condicional; no modo pesagem o resultado dele é ignorado e vale a lógica atual de `principais`.
- `botao` entra na `BarraConsulta` ao lado de Filtros. `autoria` aparece na linha de contagem da tabela.

- [ ] **Step 1: Testes que falham**:
  - `diálogo Filtros não tem "Mostrar todas as colunas"`
  - `com configuração ["lote","brinco","idade"] o cabeçalho é Lote, Brinco / nome, Idade (+ automáticas se podeLancar)`
  - `sem podeLancar e com configuração, não há coluna de seleção nem Ações`
  - `modo pesagem ignora a configuração`
  - `vaqueiro não vê o botão Colunas`
- [ ] **Step 2:** `npx vitest run src/pecuaria/rebanho/telas/ListaAnimais.colunas.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar esse teste e os testes existentes do Rebanho com `npx vitest run src/pecuaria/rebanho/telas` → PASS.
- [ ] **Step 5: Checkpoint**.

### Task 7: Adotar na Reprodução › Filas de manejo

**Files:**
- Modify: `client/src/pecuaria/rebanho/reproducao/ManejoReprodutivo.tsx` (array de colunas da `TabelaFinanceira`, por volta da linha 143)
- Test: `client/src/pecuaria/rebanho/reproducao/ManejoReprodutivo.test.tsx` (acrescentar casos)

**Interfaces:**
- Catálogo: `{ tabela: "reproducao.manejo", nome: "Reprodução › Filas de manejo", fixa: "animal", automaticasFim: ["acao"], padrao: ["animal",...(consolidado?["sitio"]:[]),"lote","data","situacao","situacaoReprodutiva","aptidao","motivo"], grupos: { animal:"Identificação", aptidao:"Identificação", sitio:"Localização", lote:"Localização", data:"Reprodução", situacao:"Reprodução", situacaoReprodutiva:"Reprodução", motivo:"Reprodução" } }`.
- O botão entra na `BarraConsulta` da linha 137. A autoria aparece abaixo do título "Filas de manejo".

- [ ] **Step 1: Testes que falham**: `configuração ["animal","motivo"] mostra só Animal, Acompanhamento e pendências e Ação`; `sem configuração mantém as colunas atuais`.
- [ ] **Step 2:** Rodar o teste → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npx vitest run src/pecuaria/rebanho/reproducao` → PASS.
- [ ] **Step 5: Checkpoint**.

### Task 8: Verificação completa e revisão manual

- [ ] `cd server && npx vitest run && npx tsc --noEmit -p .` → verde.
- [ ] `cd client && npx vitest run && npx tsc --noEmit -p .` → verde.
- [ ] Aplicar a migration no banco local com `npx prisma migrate deploy` (sem shadow) e subir o backend à parte e o client. Seguir a memória "Smoke no Browser pane".
- [ ] No Browser pane, como dono: abrir Colunas no Rebanho, pôr Idade, reordenar, salvar, recarregar e conferir que persistiu e que a autoria aparece. Em seguida, em 375px, conferir os cartões na ordem escolhida.
- [ ] Como usuário sem `gerenciarAcessos`: o botão não aparece e `PUT /api/colunas/rebanho.animais` devolve 403.
- [ ] Restaurar padrão: a tabela volta ao padrão e a autoria some.
- [ ] Repetir o essencial na Reprodução › Filas de manejo.
- [ ] Mostrar ao Rafael e esperar a ordem dele para commit/PR.

## Fases seguintes (planos à parte)

- **Fase 3:** adotar nas demais tabelas operacionais (Sanidade, Leite, Estoque), uma tela por vez, com o mesmo hook.
- **Fase 4:** colunas que dependem de dado novo no backend (ex.: última produção, dias para parir), cada uma com sua própria entrega.
