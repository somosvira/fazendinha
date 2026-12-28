# Colunas configuráveis por tabela — design

Aprovado por Rafael em 2026-12-21 a partir do mockup `client/mockups/colunas-tabela/`.

## Intenção

Cada fazenda gere de um jeito. Em vez de o Terrano decidir sozinho quais colunas aparecem nas tabelas, a fazenda escolhe, para cada tabela, quais colunas do catálogo dela ficam visíveis e em que ordem. A escolha é feita uma vez e ajustada de vez em quando, e por isso não pode atrapalhar o uso do dia a dia.

## Metas

- Um botão **Colunas** na barra da tabela, ao lado de Filtros e Ordenar. Não entra página nova nem item de menu.
- A escolha vale **para a fazenda** (toda a equipe vê igual), não por usuário.
- Só configura quem tem a flag `gerenciarAcessos` ou é dono. O servidor também recusa os outros com 403.
- Janela com prévia do cabeçalho, uma lista "Na tabela" (arrastar, ↑/↓, remover) e uma lista "Disponíveis" (busca, grupos, +). Rodapé com Restaurar padrão, Cancelar e "Salvar para a fazenda", que só fica ativo quando há mudança.
- A barra de contagem mostra "Colunas definidas por {nome} · {data}" quando existe configuração salva.
- No celular os cartões seguem a escolha: a coluna fixa é o título e as demais viram pares rótulo/valor, na ordem escolhida.
- Cada tabela tem sua configuração. Fase 1: Rebanho › Animais. Fase 2: Reprodução › Filas de manejo.
- O checkbox "Mostrar todas as colunas" sai do diálogo Filtros do Rebanho.

## Não-metas

- Preferência por usuário.
- Largura de coluna, renomear coluna, colunas calculadas novas (fase 4, à parte).
- Exportações, PDFs e relatórios continuam no formato atual.
- A tela Pesagem e manejo (o mesmo componente em modo `pesagem`) mantém as colunas de hoje.

## Antigoals (o que seria falha mesmo funcionando)

- A tabela quebrar ou ficar vazia por causa de uma configuração velha, inválida ou que não carregou.
- Coluna nova do sistema aparecer sozinha na tabela de quem já configurou.
- Quem não tem permissão conseguir gravar pela API.
- Seleção em lote ou ações da linha sumirem.

## Regras

1. Sem configuração salva, ou se a leitura falhar, vale o padrão de hoje.
2. Colunas exibidas = configuração ∩ catálogo da tela, na ordem da configuração. Uma chave desconhecida é ignorada. A coluna fixa (ex.: `brinco`) entra sempre, na posição escolhida, ou na frente se faltar.
3. As colunas automáticas (`selecionar` no início, `acoes` no fim) não aparecem no editor e continuam seguindo `podeLancar`.
4. Uma coluna nova no catálogo vai para "Disponíveis" e não entra em uma configuração já salva.
5. "Restaurar padrão" apaga a configuração salva, e a tabela volta a seguir o padrão do código, inclusive quando ele mudar depois.
6. Ordenar e filtrar não dependem de a coluna estar visível.

## Abordagens consideradas

- **A. Prop `configuracao` dentro de `TabelaFinanceira`.** É o mais "automático", mas mexe no componente usado em ~138 arquivos e briga com telas que já montam colunas dinâmicas (sítio em Todos os sítios, `podeLancar`, modo pesagem).
- **B. Hook `useColunasConfiguradas` ao lado da tabela (escolhido).** Cada tela entrega o catálogo e o padrão e recebe as colunas finais, o botão e a autoria. A adoção é tela por tela, sem risco para as outras 136. O resultado visível é o mesmo do mockup.
- **C. Configuração no localStorage.** Descartada porque a escolha é da fazenda, não do aparelho.

## Dados

O banco é de uma fazenda só (como `ConfiguracaoEstoque` com id=1), então a chave é o identificador da tabela.

`ConfiguracaoColunasTabela` (schema `public`): `tabela` (texto, PK, ex.: `rebanho.animais`), `colunas` (texto[]), `alteradoPorId` (int?), `alteradoPorNome` (texto), `alteradoEm` (timestamp).

API: `GET /api/colunas` → lista de todas as configurações. `PUT /api/colunas/:tabela` grava e `DELETE /api/colunas/:tabela` restaura o padrão; as duas exigem `gerenciarAcessos`.

## Decisões deixadas ao implementador

Estilo visual fino da janela (seguir ModalTerrano e DESIGN.md: toggle em vez de checkbox, controles de 40px, texto mínimo de 14px), texto de erro e cache em memória da leitura.
