# Plano da #403 · Situação sanitária ao registrar tentativa

Proposta para revisão · HOM-34 · [Issue #403](https://github.com/somosvira/fazendinha/issues/403)

## Situação atual

O registro de tentativa já passa por `conferirDisponibilidadeTx`, que consulta regras sanitárias por sítio e ação e ocorrências na data do fato. Bloqueios impedem o registro e avisos aplicáveis exigem `cienciaSanitaria`. O registro guarda a ciência na auditoria. A regra usa a configuração ativa na consulta, então a leitura retroativa precisa explicitar essa origem se a configuração histórica não puder ser reconstruída.

A Sanidade oferece leituras de ocorrências, aplicações e carência. A função de cálculo de carência aceita recorte por data, mas a rota individual existente autoriza pela localização mais recente. O caminho da tentativa deve autorizar pelo sítio do fato. O resumo de alertas da ficha atende a outra pergunta e sua contagem isolada não comprova cobertura sanitária na data selecionada.

## Proposta

- Apresentar no modal **Registrar tentativa** um resumo pela data do fato e pelo tipo IA, TE ou cobertura. Mostrar ocorrências pertinentes, aplicações registradas que contextualizam o recorte e carências de leite e carne, com prazo, precisão e pendências quando conhecidas.
- Distinguir ausência de registros no recorte avaliado, cobertura incompleta, prazo não informado, acesso restrito e falha de consulta. Mostrar avisos de ciência e bloqueios com texto e origem. Reaproveitar a interpretação do servidor e conservar a independência de aptidão, gestação, carência e regra sanitária.
- Invalidar a ciência ao mudar animal, sítio, data, tipo ou conjunto de avisos. Usar identificadores estáveis dos avisos ou uma referência opaca à conferência. Se os avisos mudarem antes de gravar, apresentar a atualização com o formulário preservado e pedir nova ciência quando aplicável.
- Usar o fluxo avulso da ficha como primeiro aceite. Conferir consumidores de `FormReproducao` em visitas e protocolos e o editor clínico próprio. Quando a tentativa passa por outro executor, reaproveitar a mesma regra de ciência sem duplicar a validação ou alterar o escopo de execução.

## Sequência proposta

1. Reproduzir na ficha com data atual, fato retroativo, mudança de sítio e histórico incompleto. Levantar as fontes de cobertura e como a leitura de Sanidade é autorizada. Preparar o mockup para aprovação com aviso, impedimento, informação parcial e falha.
2. Após o aceite, extrair uma leitura compartilhada dos avisos usados pela gravação. Compor a prévia com os serviços sanitários autorizados e resolução da localização na data do fato. Validar data e ação na rota. Limitar o DTO ao necessário e preservar os gates de Sanidade, Reprodução e `verValores`. Quando o perfil só puder lançar em Reprodução, apresentar a orientação operacional autorizada sem expor o detalhe sanitário restrito.
3. Revalidar ciência e bloqueios na transação que grava a tentativa, preservando autoria, idempotência e efeitos de estoque. Conferir atualização concorrente de uma ocorrência, de uma regra e da localização. A prévia é leitura e a falha da apresentação tem tratamento distinto da decisão da API ao gravar.
4. Integrar os estados ao modal com carregamento cancelável e rascunho preservado. Se oferecer links para registros sanitários, validar destino exato, sítio e permissão no fluxo e na busca global. Nos caminhos só informativos, manter as ações existentes.

## Validação prevista

- Serviço e API com IA, TE e cobertura, ocorrência ativa e encerrada, anulação, carência vigente e expirada, precisão de dia e hora, dado desconhecido e escopo histórico após transferência.
- Confirmar que aviso aplicável requer ciência, bloqueio permanece efetivo, edição retroativa recebe a política prevista, aviso modificado exige nova conferência e o reenvio idempotente não produz uma tentativa ou baixa extra.
- Navegador em desktop e celular com perfis autorizado e restrito. Alterar a data com o modal aberto, simular falha, reconsultar e verificar a auditoria da tentativa salva.

## Relações

- A [#387](https://github.com/somosvira/fazendinha/issues/387) e o [PR #440](https://github.com/somosvira/fazendinha/pull/440) alteram o modal e o serviço da tentativa. A [#397](https://github.com/somosvira/fazendinha/issues/397) trata material, genitores e origens no mesmo comando. Conferir as assinaturas efetivas antes da integração.
- A [#416](https://github.com/somosvira/fazendinha/issues/416) trata avisos da programação e da execução. Alinhar semântica e conferir os consumidores comuns, mantendo o aceite de cada fluxo.
- Pontos de partida no código. [FormReproducao](../../client/src/pecuaria/rebanho/reproducao/FormReproducao.tsx) · [Registros reprodutivos](../../server/src/services/pecuaria/reproducao/registros.ts) · [Aplicações e carências](../../server/src/services/pecuaria/sanidade/aplicacoes.ts) · [Rotas de Sanidade](../../server/src/routes/pecuaria/sanidade.ts)
