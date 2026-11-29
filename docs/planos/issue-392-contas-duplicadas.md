# Plano da #392 · Contas bancárias possivelmente duplicadas

Proposta para revisão · HOM-09 · [Issue #392](https://github.com/somosvira/fazendinha/issues/392)

## Situação atual

O cadastro mantém instituição, agência, número, dígito e tipo bancário em campos distintos. A unicidade existente no schema e no SQL é por sítio e nome de exibição. Assim, nomes diferentes podem identificar a mesma conta. O servidor cria e atualiza com auditoria e confere `lancar`, `verValores` e sítio na rota. A edição precisa comparar os dados efetivos após combinar o PATCH com o registro, excluindo a própria conta.

## Decisão proposta

Começar com **aviso e confirmação explícita** quando houver correspondência. Há texto livre, cadastros históricos e instituições com preenchimento incompleto. A confirmação reduz o risco de gravar uma duplicidade por engano e permite documentar exceções legítimas. Avaliar bloqueio como decisão posterior se as identidades e os casos históricos sustentarem unicidade.

| Caso | Comportamento proposto |
| --- | --- |
| Conta bancária no mesmo sítio com instituição, agência e número correspondentes e dígito equivalente | Mostrar a conta encontrada e oferecer editar/cancelar ou continuar com confirmação. |
| Dígito ausente em um lado ou identidade da instituição incerta | Apresentar como correspondência possível quando os demais componentes sustentarem o aviso. Dígitos explicitamente diferentes representam contas distintas para esta regra. |
| Conta inativa com a mesma identidade | Mostrar que existe um cadastro inativo e oferecer revisão antes de registrar outro. Revalidar na reativação. |
| Outro sítio, caixa ou aplicação sem identidade bancária | Fora da comparação inicial. Confirmar a política de aplicações com o produto antes de ampliar. |
| Edição de dados que não alteram a identidade de uma conta histórica | Permitir a edição sem repetir o aviso. Se a operação alterar a identidade ou reativar a conta, consultar novamente. |

Usar uma normalização de comparação separada do texto salvo. Padronizar caixa, espaços e separadores comprovadamente cosméticos. Preservar zeros à esquerda e dígitos alfanuméricos. Confirmar como tratar dígito embutido no número, tipos bancários distintos e nomes equivalentes por instituição antes de habilitar essas equivalências. Usar identificação estável quando disponível, sem inferir correspondência por logotipo ou substring.

## Sequência proposta

1. Verificar por leitura restrita a existência de formatos incompletos e de duplicidades legadas, sem copiar dados bancários para o PR. Confirmar a regra de comparação e preparar o mockup para aprovação com colisão, caso inativo e edição.
2. Após o aceite, implementar normalização e comparação testáveis no domínio financeiro. Resolver escopo de escrita no servidor e excluir o próprio ID. Encaminhar, pelo padrão de conflito financeiro, somente referências e rótulos de contas que o perfil já pode consultar.
3. Integrar a verificação nas transações de criação, alteração de identidade e reativação. Serializar a comparação e gravação de chaves concorrentes, considerando a ordem das travas existentes de conta e de saldo. A confirmação deve corresponder ao sítio, à identidade e às contas encontradas pelo servidor. Recalcular a lista ao confirmar e reapresentar o aviso quando ela mudar. Registrar a confirmação na auditoria da conta.
4. Usar o mesmo formulário para a confirmação e preservar o rascunho ao retornar. Conferir o link da conta existente e o resultado da busca global sob os gates atuais. Auditar os caminhos de desativação e reativação. Preservar saldos, extratos e vínculos das contas existentes.

A solução inicial pode reaproveitar o índice por sítio e a persistência atual, com consulta de candidatos limitada e resultados revalidados. Se a decisão mudar para bloqueio obrigatório, planejar uma migration nova e gradual após identificar duplicidades e tratar o legado sem fundir contas ou reatribuir movimentos.

## Validação prevista

- Servidor com formatos equivalentes, zeros à esquerda, dígito diferente ou ausente, perfis sem acesso, cadastros de outro sítio, identidade incompleta, edição do próprio registro e reativação.
- Concorrência com criação simultânea e com nova conta entre aviso e confirmação. Verificar conflito reavaliado, efeito único por gravação e auditoria correspondente. Usar as garantias da transação em teste de integração apropriado.
- Navegador em desktop e celular com cancelamento, revisão da conta encontrada e confirmação explícita. Reabrir os extratos para conferir as contas e movimentos originais.

## Relações

- A [#406](https://github.com/somosvira/fazendinha/issues/406) propõe identificação institucional estável e reutiliza o mesmo cadastro. A comparação inicial pode operar com o texto que já existe. Se o identificador estável chegar antes, preferi-lo somente para vínculos confirmados.
- A [#383](https://github.com/somosvira/fazendinha/issues/383) e o [PR #443](https://github.com/somosvira/fazendinha/pull/443) alteram `FormConta` e seus estados de erro. Reaproveitar essa superfície e conferir o conflito de nome já tratado.
- Pontos de partida no código. [FormConta](../../client/src/financeiro/FormConta.tsx) · [Serviço de contas](../../server/src/services/financeiro/contas.ts) · [Testes de contas](../../server/src/services/financeiro/contas.test.ts) · [Schema Prisma](../../server/prisma/schema.prisma)
