# Plano da #406 · Identificar instituições financeiras

Proposta para revisão · HOM-11 · [Issue #406](https://github.com/somosvira/fazendinha/issues/406)

## Situação atual

`FormConta` recebe a instituição como texto para banco e aplicação. O servidor grava `ContaFinanceira.instituicao` e as consultas exibem esse texto. O campo também aparece em leituras de extrato. A seleção precisa reconhecer instituições conhecidas e continuar a ler e editar contas antigas, inclusive cooperativas, instituições fora da lista e nomes livres.

## Proposta

- Usar a lista do STR do Banco Central como fonte inicial para nomes e identificadores das instituições cobertas. Avaliar o ISPB como chave estável, armazenada como texto para manter zeros à esquerda. O número de compensação pode ajudar na busca quando existir. A lista tem cobertura de participantes do STR e licença ODbL indicada no portal. Antes de redistribuir uma cópia, registrar proveniência, versão, atribuição e forma de cumprir a licença. [Dados Abertos do Banco Central](https://dadosabertos.bcb.gov.br/dataset/lista-de-participantes-do-str)
- Adotar uma referência versionada revisada no repositório ou provisionada pelo processo já existente de dados de referência. Manter a consulta de contas independente da disponibilidade do site do Banco Central. Definir um processo simples de revisão do catálogo e conservar identificadores de contas que já os referenciem.
- Permitir nome livre no mesmo campo em que aparecem sugestões de instituições por nome, código ou ISPB. Propor vínculo opcional com a instituição selecionada e preservar `instituicao` como nome legível. Validar chaves do catálogo no servidor e persistir nome e vínculo juntos. Não inferir vínculo para cadastros históricos por semelhança de texto. Permitir vinculação explícita ao editar.
- Usar logos apenas para instituições com origem e condições de uso verificadas, em arquivo local do produto associado ao identificador. O nome aparece em todos os casos. Usar ícone neutro quando o logo estiver ausente, indisponível ou sem autorização. Evitar dependência de um CDN de terceiros ou download automático de marcas durante a consulta.

## Sequência proposta

1. Conferir a amostra de instituições que o produto precisa cobrir, o conteúdo da fonte oficial e quais marcas têm ativos utilizáveis. Definir a manutenção do catálogo, o tratamento de mudanças de nome e o escopo da amostra inicial.
2. Preparar o mockup para aprovação com busca no seletor, opção manual, nome longo, instituição sem logo, edição de conta antiga e tabela em largura estreita. Reutilizar campo, seletor buscável e padrão tabular do cadastro.
3. Após o aceite, publicar a referência junto ao produto e incluir o vínculo opcional no contrato de criação e edição. Se houver persistência nova, usar migration aditiva e compatível com a leitura do campo legado. Adaptar o formulário, a tabela e seus DTOs. Aplicação pode usar a mesma seleção, caixa conserva o fluxo próprio.
4. Reaproveitar a apresentação de nome e fallback entre modal e tabela. Conferir relatórios/extratos e a busca global para que consultas e links de contas continuem legíveis e respeitem `verValores`. Atualizar o manual com o fluxo selecionado e o procedimento de atualização da referência.

## Validação prevista

- Fonte e catálogo com identificadores únicos, zeros à esquerda, nomes semelhantes, código de compensação ausente, mudança de nome e opção fora da lista.
- API para criar, editar e limpar o vínculo, rejeitar chave inválida e conservar texto livre, auditoria e registros antigos. Conferir acesso e autorização das contas.
- Navegador em desktop e celular com escolha por teclado, busca, opção manual, conta histórica, logo ausente ou quebrado e reabertura do registro no modal e na tabela.

## Relações

- A [#392](https://github.com/somosvira/fazendinha/issues/392) usa o cadastro para avaliar duplicidades. Um ISPB explicitamente vinculado pode reforçar a comparação, enquanto nome e logo continuam atributos de apresentação. A #406 preserva compatibilidade com contas que só têm texto.
- A [#383](https://github.com/somosvira/fazendinha/issues/383) e o [PR #443](https://github.com/somosvira/fazendinha/pull/443) mexem no formulário e na tabela. A [#402](https://github.com/somosvira/fazendinha/issues/402) e o [PR #447](https://github.com/somosvira/fazendinha/pull/447) são referência para rolagem, foco e pesquisa em seletores dentro de modal.
- Pontos de partida no código. [FormConta](../../client/src/financeiro/FormConta.tsx) · [Configurações financeiras](../../client/src/financeiro/ConfiguracoesFinanceiras.tsx) · [Serviço de contas](../../server/src/services/financeiro/contas.ts) · [Busca global](../busca-global.md)
