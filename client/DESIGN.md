---
name: Terrano
description: Interface de registro, consulta e análise de dados da fazenda
colors:
  primary: "#006f68"
  brand-accent: "#009c91"
  canvas: "#f7f8fa"
  surface: "#ffffff"
  heading: "#203c39"
  text-muted: "#526863"
  border: "#dfe7e5"
  control-border: "#7a928d"
typography:
  headline:
    fontFamily: '"Public Sans", "Helvetica Neue", Arial, sans-serif'
    fontSize: "24px"
  section-title:
    fontSize: "18px"
    fontWeight: 700
  block-title:
    fontSize: "16px"
    fontWeight: 700
  dialog-title:
    fontSize: "24px"
    fontWeight: 700
  body:
    fontFamily: '"Public Sans", "Helvetica Neue", Arial, sans-serif'
    fontSize: "16px"
  label:
    fontSize: "16px"
    fontWeight: 500
  button:
    fontSize: "15px"
  table-header:
    fontSize: "14px"
    fontWeight: 600
  table-cell:
    fontSize: "15px"
  note:
    fontSize: "14px"
sizes:
  control-height: "40px"
  control-height-touch: "44px"
rounded:
  control: "8px"
  panel: "8px"
  dialog: "10px"
  tag: "4px"
---

# Design do Terrano

## Overview

Uma boa tela ajuda a registrar um fato corretamente ou a responder uma pergunta sobre os dados da fazenda. Escolha a composição pelo que a pessoa precisa fazer. Na [lista do rebanho](src/pecuaria/rebanho/telas/ListaAnimais.tsx), ela compara animais, abre um indivíduo ou seleciona vários para manejo. Na [ficha animal](src/pecuaria/rebanho/telas/DetalheAnimal.tsx), reconhece o indivíduo e encontra o histórico e as ações junto ao assunto.

## Colors

Use a paleta do [tema compartilhado](src/styles/cooperativa-theme.css). Petróleo identifica ações e seleção, e turquesa é o acento de marca. Superfícies claras e divisórias discretas favorecem a leitura. Dê aos estados um rótulo reconhecível também sem cor.

## Typography

Use Public Sans e a escala do tema. Campos de mesma importância devem ter o mesmo tratamento. Diferencie título, rótulo, valor e ajuda. Aproxime unidades e datas dos valores a que pertencem.

Nas áreas operacionais (Pecuária, Estoque e Configurações), a escala é a do [estilo aprovado](src/styles/operacional-aprovado.css): título de página 24px, título de seção 18px, título de bloco 16px, título de diálogo 24px, corpo, rótulos e campos 16px, botões 15px, cabeçalho de tabela 14px e célula 15px. Notas, datas, tags e metadados ficam em 14px, o menor tamanho de texto em tela. Campos, selects e botões têm a altura de controle (40px, ou 44px abaixo de 900px de largura) e cantos de 8px. Uma tela densa reduz espaço entre blocos, não o tamanho do texto nem a altura dos controles. O Financeiro mantém a própria escala densa.

## Layout

Alinhe rótulos, controles e bordas entre linhas, inclusive quando só um campo apresenta ajuda ou erro. Use a largura inteira para Nome e textos mais longos, como Observações e Orientação de uso. Distribua campos curtos relacionados na mesma linha, com larguras equilibradas. Em Programar protocolo, **Início previsto** e **Horário** dividem a linha e se alinham com os campos acima. Empilhe os campos quando a largura deixar de comportá-los e preserve a ordem de preenchimento. Nas listas de seleção, reúna o nome e os dados de identificação em uma linha quando houver espaço. Deixe o conteúdo quebrar conforme a largura disponível.

Use a altura disponível para manter conteúdo, resumo e ações na mesma composição. Em fluxos por etapas com resumo lateral, o stepper abrange as duas colunas, o resumo acompanha a altura da área de trabalho e as ações ficam no rodapé. Deixe a rolagem na região com conteúdo excedente e elimine a rolagem para áreas vazias. Use o espaço em branco para separar assuntos e facilitar a leitura.

Agrupe as informações que a pessoa consegue decidir de uma vez. Quando uma escolha determina os campos seguintes ou tem efeitos que merecem conferência, explore etapas. Voltar para corrigir deve preservar o que já foi preenchido.

## Shapes

Reutilize o arredondamento, as bordas e os estados dos componentes compartilhados para que controles equivalentes sejam reconhecíveis em todas as páginas. Para a mesma tarefa, reutilize o componente que já a executa. A seleção de touro ou doadora usa o seletor de genitores do registro animal, com busca entre animais da fazenda e genitores externos.

## Components

- **Comparação.** Priorize tabelas para conjuntos de registros repetitivos, como produtos em estoque, lotes ou protocolos em execução. Escolha as colunas pela comparação que a pessoa quer fazer.
- **Ordenação.** A célula inteira de um cabeçalho ordenável aciona a ordenação da consulta. Mostre uma seta de dois sentidos nas colunas disponíveis e a direção na coluna ativa. O primeiro clique em uma nova coluna ordena de forma ascendente, e o próximo inverte a direção. Use o [cabeçalho compartilhado](src/financeiro/OrdenarConsulta.tsx), já integrado à tabela compartilhada, com o botão nativo acessível por teclado e `aria-sort` na coluna ativa. Filtros do cabeçalho conservam um comando próprio. A consulta determina quais campos são ordenáveis, aplica a ordem ao conjunto filtrado antes da paginação e conserva agrupamentos que façam parte do significado da tabela. Cabeçalhos de ações e documentos são estáticos.
- **Listas no celular.** Em Financeiro, Estoque e Pessoas, use o resumo `LinhaMovel` da [TabelaFinanceira](src/financeiro/financeiro-ui.tsx) para itens com ficha. Mostre à esquerda o nome e o mínimo necessário para distinguir o registro. Em itens com quatro informações, use dois pares. Na primeira linha, alinhe o nome à esquerda e o valor à direita, centralizado na altura do nome. Na segunda, distribua a data ou situação à esquerda e o atalho ou complemento à direita. Com apenas duas ou três informações, centralize o valor na altura do item inteiro. Alinhe pela linha de base os textos vizinhos, como datas, selos e atalhos. Preserve a área de toque sem deslocar o texto do botão. Reserve o início da linha para avisos. O toque na linha abre a ficha e cada atalho tem seu próprio alvo. Mantenha as colunas completas nas telas grandes. Em cartões gerados pelas colunas, use `linhaInteira` para composições que precisam de espaço abaixo do rótulo. Em celulares estreitos, uma ação longa deve ficar abaixo dos campos para preservar datas e nomes.
- **Situação individual.** Um cartão ou bloco contextual funciona bem para reunir um estado, sua data e a ação relacionada, como na situação reprodutiva de um animal.
- **Controles.** Procure uma tabela, um filtro ou um seletor existente antes de criar outro. Evite compor a interface em torno de checkboxes. Prefira um toggle compartilhado para opções de ligar e desligar, como registrar ciência de um aviso. Use o [seletor compartilhado](src/components/SeletorOpcoes.tsx) quando houver poucas alternativas mutuamente exclusivas que a pessoa precisa ver lado a lado e uma delas deve permanecer selecionada. Para um critério numérico que só vale quando ativado, use [ParametroOpcional](src/components/ParametroOpcional.tsx). Ao ativar, o campo recebe foco e apresenta a unidade. Ao desativar, o campo sai do formulário. Use checkboxes quando a tarefa for marcar itens independentemente, como selecionar linhas para uma ação em lote. Para escolher várias categorias, parta do [multisseletor compartilhado](src/components/MultiSelect.tsx). Mantenha os chips de seleção compactos e use as cores de fundo e texto do botão primário. Garanta nome acessível, estado perceptível e área fácil de acionar.
- **Paginação.** Use a [paginação compartilhada](src/components/PaginacaoTerrano.tsx) nas listas. Marque a página atual com contorno e mantenha as setas junto aos números e às reticências. Em espaços estreitos, as setas acompanham a posição atual. Use **Itens por página** quando a lista ou a consulta aceitar outros tamanhos. Quando aparecer qualquer parte da paginação, a regra única está em `partesPaginacao`: lista que cabe numa página do menor tamanho não mostra contagem nem seletor; no app do celular a paginação só aparece com outra página e sem o seletor. Ao mudar o tamanho, volte à primeira página do mesmo recorte. A navegação sequencial de Sanidade indica a página atual e oferece avançar quando a consulta entrega um lote completo. A prévia do PDF mantém a navegação pelas páginas do documento e históricos incrementais mantêm **Carregar mais**. Neste ajuste, telas principais de Estoque, Rebanho, Nutrição e Leite receberam o seletor. Algumas listas secundárias de Bezerreiro, Reprodução, Protocolos, Sanidade e Leite ainda usam uma quantidade fixa.
- **Avisos e explicações.** Mantenha a informação junto ao dado ou à ação que ela esclarece. Evite parágrafos soltos e prefira o [tooltip compartilhado](src/components/Dica.tsx) para explicações curtas e avisos complementares. Mostre erros e avisos que condicionam uma decisão diretamente na interface, no campo correspondente ou em um componente de aviso. O tooltip deve estar acessível por teclado e toque.
- **Ações e detalhes.** Prefira botões, tabelas e outros componentes compartilhados que deixem claro o que pode ser feito. Reserve links para navegação. Evite texto clicável isolado e títulos de texto usados para expandir e recolher conteúdo. Quando os detalhes forem necessários para decidir, apresente-os no próprio componente. Para ações com uma etapa de confirmação, use o diálogo compartilhado.
- **Lançamentos coletivos na Pecuária.** A planilha ocupa a página e tem uma única volta no topo. Mantenha as cores alternadas por animal, a coluna de status com a descrição da pendência e os ícones de limpar e retirar. Use a [planilha compartilhada](src/pecuaria/rebanho/manejo/PlanilhaManejo.tsx) para campos por animal e a [revisão](src/pecuaria/rebanho/manejo/RevisaoManejo.tsx) antes da gravação. Cada animal tem um resumo expansível. Abra os detalhes por padrão quando houver um único registro. Voltar à planilha preserva o preenchimento.
- **Agendas.** Toda agenda de dias usa a [agenda mensal](src/components/AgendaMensal.tsx), originada nos Compromissos: mês de domingo a sábado, navegação ‹ › com **Hoje**, legenda das cores e, quando houver lista, a alternância **Lista** ou **Calendário**. Cada evento tem a borda à esquerda na cor da sua natureza; atrasados ficam em vermelho e concluídos, esmaecidos. Dias com muitos eventos rolam por dentro e oferecem **Ver N** para a lista do dia. Quando o tipo do evento importa no campo, a legenda vira **filtros rápidos** (pílulas com a cor e a contagem do mês, **Todos** limpa a seleção), como os manejos da Reprodução: início, meio e fim do protocolo, diagnóstico, parto previsto e em atraso. No celular a grade vira a lista do mês. Ela está nos Compromissos (página e painel do Financeiro), na Agenda da Reprodução, nas avaliações da ficha e na agenda sanitária. O calendário de fechamentos da Nutrição mostra períodos de vários dias e tem desenho próprio.
- **Modais.** Use o [modal padrão](src/components/ModalTerrano.tsx), originado nos modais de reprodução da ficha da matriz. Ele traz ícone do assunto, título e, quando houver, uma linha de contexto (animal, período, produto); o corpo rola e as ações ficam no rodapé, com a principal à direita. Cadastros partem de [PainelCadastro](src/financeiro/PainelCadastro.tsx), que protege o rascunho, e confirmações de [ConfirmDialog](src/components/ConfirmDialog.tsx). Escolha uma das quatro larguras pelo conteúdo: compacta, padrão, ampla ou máxima. O modal já dá o respiro e a distância entre os blocos, portanto o conteúdo não repete o título nem acrescenta recuo próprio. Dentro do corpo, use as classes `modal-terrano-secao`, `modal-terrano-faixa`, `modal-terrano-grade` e `modal-terrano-resumo` para grupo, aviso, campos lado a lado e conferência. A busca global, a conversa com a IA e os menus deslizantes do celular têm composição própria.
  - **Consulta e histórico.** Comece pelo resumo. Agrupe cada ação com o dado ou registro correspondente. Use a identificação da ficha quando não houver contexto mais específico. Ao consultar uma cria, identifique a própria cria. Mostre o carregamento, explique a ausência de registros e ofereça uma saída em caso de erro. Respeite o acesso também nos resumos e nas prévias. Omita o rodapé sem ações.
  - **Formulário e registro por etapas.** Vincule o botão principal ao formulário ativo. Preserve campos, filtros e posição ao voltar. Use controles de pelo menos 44 px no rodapé da ficha, com os botões empilhados em telas estreitas. Mantenha o cabeçalho e o rodapé visíveis enquanto o corpo rola.
  - **Correção e confirmação.** Mostre o registro de origem, o que muda e o efeito da decisão. Exija escolha explícita quando o resultado puder mudar. Dê foco inicial à saída segura em operações destrutivas.
  - **Menu e seleção.** Ajuste a altura ao grupo de opções. Devolva a escolha e o foco ao controle de origem. Somente a janela ativa recebe a confirmação ou o Escape. Feche primeiro o calendário ou seletor aberto e proteja o rascunho inclusive nas mudanças feitas nesses controles.
- **Interação.** Mostre o efeito de selecionar, salvar ou corrigir. Nas aberturas auxiliares, use o diálogo centralizado com foco, rascunho e retorno ao contexto de origem. Confira teclado, toque e conteúdo realista. Se o padrão existente deixar uma dificuldade sem solução, leve a alternativa ao mockup.
- **Validação.** Marque campos obrigatórios com asterisco e use o rótulo simples para os demais. Após uma tentativa de envio inválida, mostre a mensagem junto ao campo e leve o foco ao primeiro controle que precisa de correção, na ordem de preenchimento.
