# Ativos de genética, entregas 1 e 2: plano de implementação

> Execução: superpowers:executing-plans (inline, preferência do usuário), com TDD em cada tarefa.

**Objetivo:** registrar uma **prenhez comprada** como ativo, com condomínio, até o nascimento. Inclui:
- a receptora que vem para o sítio (gestação no rebanho) ou que fica com terceiros ("Registrar nascimento" em Leilões → Genética);
- a **herança da participação** na cria, tanto no nascimento da prenhez quanto no parto do rebanho (mãe em condomínio, ou TE com embrião de doadora em condomínio).

**Arquitetura:**
- Nova entidade `AtivoGenetico` no schema `pecuaria`. O condomínio passa a aceitar um ativo como alvo, e a composição ganha a origem `HERANCA`.
- A herança é uma função pura que monta as cotas da cria a partir da composição vigente da origem. O serviço aplica essa função no nascimento da prenhez e dentro de `criarPartoTx`.
- O arremate ganha o campo `ativo`, alternativo a `animal`, e reaproveita rateio, plano de parcelas e compra no Financeiro.

**Stack:** Hono + Zod + Prisma/PostgreSQL, React + Vite + Tailwind, Vitest.

**Spec:** [ativos-geneticos.md](ativos-geneticos.md). **Mockup aprovado:** [mockup-v1](../../design/ativos-geneticos/mockup-v1/README.md).

**Base:** branch `claude/leiloes-ativos-geneticos`, empilhada sobre `claude/leiloes-caixa-arremates` (PR #465), que por sua vez está sobre o PR #461.

**Fora deste plano:** aspiração e lote de embriões (entrega 3) e a caixa de arremates lendo o tipo do lote (entrega 4) ganham um plano próprio logo em seguida, na mesma branch. Neste plano, "O que foi arrematado" oferece Animal e Prenhez.

## Restrições globais

- Postgres local `fazendinha_seedatev3`, mudanças só por migration nova, **sem `db push`**. A migration é aplicada localmente com `prisma migrate deploy`.
- Nada de commit ou push sem ordem do usuário. Não commitar `client/vite.config.ts` nem `docs/design/simulacao-erural/`.
- **Herança não gera lançamento financeiro.** Ela cria condomínio e composição com origem `HERANCA` e mais nada.
- Pais genéticos vêm da doadora e do touro do ativo ou do material. A receptora nunca é registrada como mãe.
- Uma composição herdada só vira condomínio se tiver pelo menos um sócio além de nós. Se o resultado for "só nós", nenhum condomínio é criado.
- Permissões: área `leiloes` e `lancar` para as ações de Leilões; o parto continua com as permissões de Pecuária; valores só com `verValores`.
- Textos em português, no tom das telas atuais.

## Review Focus

1. **Gêmeos:** um parto com duas crias vivas aplica a herança em cada uma, com um condomínio por cria.
2. **Anulação ou correção de parto:** encerra os condomínios herdados das crias e reabre a prenhez concluída por esse parto.
3. **Composição da origem que mudou depois da data do parto:** usa a composição vigente **na data do parto**, não a de hoje.
4. **Prenhez de outro sítio:** "Registrar nascimento" ou "perda" num ativo de outra propriedade responde 404.
5. **Estorno da compra da prenhez:** encerra o condomínio do ativo e cancela o ativo, sem apagar o histórico.

## Tarefas

### Tarefa 1: schema e migration

**Arquivos:** `server/prisma/schema.prisma` e `server/prisma/migrations/20261202090000_ativos_geneticos/migration.sql`.

**Enums novos (schema `pecuaria`):**
- `TipoAtivoGenetico`: PRENHEZ, ASPIRACAO, EMBRIOES;
- `SituacaoAtivoGenetico`: PENDENTE, CONCLUIDO, PERDIDO, CANCELADO;
- `EstadoEmbrioes`: VITRIFICADO, FRESCO;
- `ObjetoArremate`: ANIMAL, PRENHEZ, ASPIRACAO, EMBRIOES.

**`OrigemComposicaoCondominio`** ganha HERANCA.

**Modelo `AtivoGenetico`:** os campos da spec, mais:
- `materialId` (único, opcional), para a entrega 3;
- `gestacaoId` (único);
- `receptoraId`, apontando para `Animal`;
- `criaAnimalId` e `criaGenitorExternoId`;
- `origemAtivoId`, com autorrelação.

**Mudanças em modelos existentes:**
- `CondominioAnimal.ativoGeneticoId`;
- `ComposicaoCondominio.herdadaDeId`, autorrelação para a composição de origem;
- `ItemOperacao.ativoGeneticoId`;
- `ArremateLeilao.objeto`, com padrão ANIMAL.

**CHECKs e índices:**
- exatamente um alvo no condomínio: `num_nonnulls(animalId, genitorExternoId, ativoGeneticoId) = 1`, substituindo o CHECK atual;
- índice único parcial de condomínio ativo por `ativoGeneticoId`;
- no ativo, no máximo um entre `doadoraId` e `doadoraExternaId`, e no máximo um entre `touroId` e `touroExternoId`;
- `quantidade >= 1` e `0 <= disponivel <= quantidade`;
- PRENHEZ concluída exige cria: `situacao <> 'CONCLUIDO' OR tipo <> 'PRENHEZ' OR criaAnimalId IS NOT NULL OR criaGenitorExternoId IS NOT NULL`;
- PERDIDO ou CANCELADO exige `motivoEncerramento` com 3 ou mais caracteres;
- origem HERANCA exige `herdadaDeId`.

**Teste:** ensaio em SQL dentro de transação revertida no banco local. Rodar `prisma validate`, `prisma generate` e `tsc`.

### Tarefa 2: cálculo puro da herança e da situação

**Arquivos:** `server/src/services/leiloes/heranca.calc.ts` e o teste.

**Interfaces:**
- `cotasHerdadas(vigente: CotaRateio-like[], decisao: { modo: "HERDAR" | "NOS" | "AJUSTAR"; cotas?: CotaInput[]; motivo?: string }): CotaInput[] | null`
  - devolve `null` para "só nós";
  - HERDAR copia os percentuais da origem;
  - AJUSTAR valida a soma em 100% com `validarCotas` e exige motivo de 5 ou mais caracteres;
  - se o resultado tiver só a cota própria, devolve `null`.
- `situacaoPrenhez(previsao: string | null, hoje: string, toleranciaDias = 15): { atrasada: boolean; diasAtraso: number; diasParaParto: number | null }`

**Testes:**
- herdar 33,33/33,33/33,34;
- "só nós" → null;
- ajuste que não soma 100% → erro;
- ajuste sem motivo → erro;
- herdar de origem só nossa → null;
- atraso de 17 dias com tolerância 15: atrasada;
- previsão nula.

### Tarefa 3: arremate de prenhez (servidor)

**Arquivos:**
- `server/src/services/leiloes/schemas.ts`: `ativoArremateSchema`, com PRENHEZ por enquanto;
- `server/src/services/leiloes/arremates.ts`: ramo do ativo em `gravarArremateTx`;
- `server/src/services/leiloes/genitor-ref.ts`: resolver doadora e touro;
- testes em `arremates.test.ts`.

**Schema:**
- `registrarArremateSchema` aceita `ativo` em vez de `animal`, com exatamente um dos dois (superRefine).
- `GenitorRef` = `{ animalId } | { genitorExternoId } | { novo: { nome; registro? } }`.
- Prenhez:
  - `{ tipo: "PRENHEZ", doadora: GenitorRef(F), touro: GenitorRef(M), previsaoParto, sexoPrevisto?, receptora }`;
  - `receptora` é `{ onde: "FORA", custodianteId }` ou `{ onde: "SITIO", dados: animalCompraSchema }`.
- Regras: receptora FORA exige `custodianteId`; prenhez sem condomínio é permitida.

**Gravação (`gravarArremateTx`, ramo do ativo):**
- `resolverGenitorTx` cria o `GenitorExterno` quando o genitor é novo, com dedupe por nome e sexo, como faz `genitorDoAnimalDeFora`.
- A operação COMPRA_ANIMAIS fica com o item "Prenhez D × T (nossa parte…)".
  - Com receptora SITIO, o item da receptora entra **no lugar** do item do ativo, com `animal` (papel RECEPTORA), para o animal ser criado pela compra. O valor é o mesmo.
  - Comissão como hoje.
- `ArremateLeilao.objeto` = PRENHEZ.
- `AtivoGenetico` PENDENTE, ligado ao arremate.
- Condomínio com `ativoGeneticoId`, quando há cotas.
- `itemOperacao.updateMany` para gravar `ativoGeneticoId`.
- Com receptora SITIO:
  - `gestacaoAnimal.create` com `origem: "COMPRA_PRENHEZ"`, `confirmadaEm = data do leilão`, `previsaoParto` e `animalId` = a receptora criada;
  - o ativo guarda `receptoraId` e `gestacaoId`.

**Testes (tx falso, como os atuais):**
- prenhez com receptora FORA em condomínio 50/50: compra só com a nossa parte, ativo PENDENTE, condomínio do ativo, item sem animal;
- receptora SITIO: item com animal RECEPTORA e gestação criada;
- doadora nova vira `GenitorExterno`;
- `animal` e `ativo` juntos → 422.

### Tarefa 4: serviço e rotas dos ativos

**Arquivos:**
- `server/src/services/leiloes/ativos.ts` e o teste;
- `server/src/routes/leiloes.ts` e `leiloes.test.ts`.

**Interfaces:**
- `listarAtivos(propriedadeId | null, filtro: { tipo; situacao: "pendentes" | "concluidos" | "todos" }, verValores, hoje)`. Cada item traz:
  - descrição, doadora e touro, origem (leilão e lote, ou ativo de origem);
  - local: SITIO com o brinco da receptora, ou FORA com o custodiante;
  - previsão e `situacaoPrenhez`;
  - nossa parte e sócios;
  - investido (com `verValores`);
  - os passos do ciclo.
- `contagemAtivos(...)` para as abas: total e atrasadas.
- `registrarNascimentoPrenhez(id, input, propriedadeId, usuarioId)`, só para receptora FORA.
  - Entrada: `{ data, sexo, nome?, destino: { onde: "SITIO", brinco, registro? } | { onde: "FORA", custodianteId }, dono: decisão }`.
  - Destino SITIO: `cadastrarTx` (rebanho) com pai e mãe genéticos e origem NASCIMENTO. Se o enum não aceitar NASCIMENTO para animal sem parto, vira um ruling no diário.
  - Destino FORA: cria `GenitorExterno`.
  - Aplica a herança pela Tarefa 2 e cria o condomínio com origem HERANCA e `herdadaDeId`.
  - Conclui o ativo e encerra o condomínio do ativo na data.
- `registrarPerdaAtivo(id, { data, motivo, observacao? }, ...)`:
  - marca PERDIDO e encerra o condomínio;
  - com receptora SITIO, encerra a gestação com o tipo "PERDA".
- Rotas, todas com `exigeArea("leiloes")`:
  - `GET /leiloes/ativos?tipo&situacao`;
  - `POST /leiloes/ativos/:id/nascimento`, com `lancar`;
  - `POST /leiloes/ativos/:id/perda`, com `lancar`.
- `operacoes.ts`: o estorno da compra também cancela os ativos ligados ao arremate (Review Focus 5).

**Testes:**
- nascimento FORA herda 50/50;
- nascimento com "só nós" não cria condomínio;
- ativo de outro sítio → 404;
- perda exige motivo;
- estorno cancela o ativo;
- rota exige `lancar`;
- sem `verValores`, os valores somem.

### Tarefa 5: herança no parto do rebanho

**Arquivos:**
- `server/src/services/leiloes/heranca.ts`, com `origemHerancaTx` e `aplicarHerancaCriasTx`, e o teste;
- `server/src/services/pecuaria/reproducao/registros.ts`, onde `criarPartoTx` chama a herança;
- `partos.schemas.ts`: `donoCria` opcional;
- rota de prévia.

**Interfaces:**
- `origemHerancaTx(tx, { animalId, data, gestacaoId?, tentativa? })` devolve `{ tipo: "PRENHEZ" | "DOADORA" | "MAE", condominioId, composicaoId, descricao, cotas } | null`, nesta ordem:
  1. ativo PRENHEZ com esse `gestacaoId`;
  2. TE: condomínio ativo da doadora do material (`material.doadoraId`) na data;
  3. condomínio ativo da mãe na data.
- `aplicarHerancaCriasTx(tx, { origem, criasIds, data, decisao, propriedadeId, usuarioId })`: um condomínio por cria viva.
- `criarPartoTx`:
  - se a gestação está ligada a um ativo PRENHEZ, usa doadora e touro do ativo como filiação genética, no lugar da mãe desconhecida;
  - depois das crias, chama a herança;
  - conclui o ativo com `criaAnimalId` (primeira cria viva).
- Anulação ou correção do parto encerra os condomínios herdados e reabre o ativo (Review Focus 2).
- `partoAmpliadoSchema.donoCria?: decisão`. Sem o campo, a regra é HERDAR.
- `GET /pecuaria/reproducao/heranca-cria?animalId&data&gestacaoId`, com o gate de Pecuária: devolve a origem e as cotas para o formulário.

**Testes:**
- parto de mãe em condomínio: cria com 33,33/33,33/33,34 (origem HERANCA);
- gêmeos: dois condomínios;
- mãe 100% nossa: sem condomínio;
- receptora com prenhez comprada: pais genéticos do ativo e ativo concluído;
- composição alterada depois do parto: usa a da data;
- `donoCria` "só nós": sem condomínio.

### Tarefa 6: condomínios e arremates mostram ativos

**Arquivos:** `server/src/services/leiloes/condominios.ts` e testes; `client/src/leiloes/Condominios.tsx` e `api.ts`.

- O DTO do condomínio passa a ter `alvo: { tipo: "ANIMAL" | "PRENHEZ" | "ASPIRACAO" | "EMBRIOES", nome }`. O nome de um ativo é "Prenhez D × T".
- `onde` de ativo: SITIO quando a receptora é nossa, FORA quando está com o custodiante.
- `listarArremates` mostra o objeto: "Prenhez D × T".
- O histórico mostra "Herdado de …" na composição com origem HERANCA.
- A lista de condomínios mostra a etiqueta do tipo.

**Testes:** DTO de ativo e lista de arremates com prenhez.

### Tarefa 7: telas

**Arquivos:**
- `client/src/router.ts`, `Shell.tsx`, `AppSidebar.tsx`, `App.tsx`, `lib/searchIndex.ts` e `lib/areas.ts`: `lei-genetica` em `/leiloes/genetica`, seguindo `lei-condominios`;
- `client/src/leiloes/Genetica.tsx`, com abas, cartões, linha do ciclo e os diálogos `RegistrarNascimentoDialog` e `RegistrarPerdaDialog`, mais os testes;
- `client/src/leiloes/DonoCria.tsx`: o bloco "Quem é dono da cria", reaproveitado no nascimento e no parto, com teste;
- `client/src/leiloes/RegistrarArremate.tsx`: "O que foi arrematado" (Animal e Prenhez), os campos da prenhez, a frase de herança e a prévia;
- `client/src/pecuaria/rebanho/reproducao/FormReproducao.tsx`: no parto, busca a prévia de herança e mostra `DonoCria` quando houver origem, enviando `donoCria`;
- `client/src/leiloes/leiloes.css`.

**Comportamento:** segue o mockup. Abas com contagem e o aviso de atrasadas. Prenhez com receptora nossa mostra "Ver receptora" no lugar de "Registrar nascimento". "Ajustar" exige motivo.

**Testes:**
- `DonoCria`: herdar, só nós, ajustar com motivo;
- `Genetica`: abas e prenhez atrasada destacada;
- RegistrarArremate envia `ativo` para a prenhez;
- parto envia `donoCria`;
- router `lei-genetica`.

### Tarefa 8: verificação

- Suítes inteiras e `tsc` dos dois lados, e `vite build`.
- Teste manual no navegador, no banco local:
  1. arrematar uma prenhez em condomínio com receptora fora;
  2. registrar o nascimento com destino sítio;
  3. conferir a cria, o condomínio herdado e o ativo concluído;
  4. arrematar uma prenhez com receptora para o sítio e registrar o parto em Pecuária, com herança e pais genéticos;
  5. parto de mãe em condomínio;
  6. olhar no celular.
- Revisão própria do diff (subagente só a pedido do usuário). Atualizar o diário, a spec ("O que mudou na implementação") e a memória.
- Perguntar ao usuário sobre o commit.
