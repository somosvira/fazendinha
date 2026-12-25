# App do celular (Financeiro e Estoque)

O app do celular é o próprio Terrano instalado como aplicativo da web (PWA). Ele usa o mesmo Worker, a mesma API e o mesmo banco do sistema, e mostra somente o Financeiro e o Estoque. Cada deploy atualiza o app. Não há loja, conta de desenvolvedor da Apple nem arquivo de instalação.

## Como funciona

- A entrada é `/app`, o `start_url` do [manifesto](../client/public/pwa/manifest.webmanifest). Ela liga o modo app e abre `/financeiro`.
- O modo app vale na janela instalada (`display-mode: standalone`) e na aba do navegador que entrou por `/app`. O sistema aberto em outra aba continua completo.
- O recorte está em [`client/src/lib/modoApp.ts`](../client/src/lib/modoApp.ts): `podeAcessarTab` libera somente as abas do Financeiro e o Estoque. Um endereço fora do recorte volta para o Financeiro.
- É um recorte de navegação. A API continua aplicando as permissões do usuário logado.

## Navegação no app

[`AppMovel.tsx`](../client/src/components/AppMovel.tsx) troca a barra lateral e o cabeçalho do sistema por:

- **Só consulta:** o app não lança, edita, cadastra nem transfere nada, nem para o dono; quem lança usa o sistema. A regra é `somenteConsulta()` em [`modoApp.ts`](../client/src/lib/modoApp.ts): a permissão de lançar (`podeLancar`, `podeAjustarEstoque`, edição de produto) fica falsa no app, então somem Nova operação, Registrar pagamento, Cancelar/Estornar, Movimentar, Novo produto, Transferir e Novo relatório. Os formulários `/financeiro/operacoes/nova` e `/financeiro/relatorios/novo` também não abrem por link. Baixar o PDF de um relatório continua.
- **Topo:** seletor de sítio, busca, sininho de notificações e menu da conta (com Sair). A última escolha de sítio fica guardada e vale ao reabrir o app; um sítio guardado que deixou de existir volta para Todos os sítios, como no topo do sistema. Trocar o sítio mostra o mesmo aviso "Mostrando os dados de…" do sistema, acima da barra de abas. Como o app não grava, a pergunta "Em qual sítio registrar?" nunca aparece nele.
- **Barra de abas:** Início, Operações, Estoque, Assistente e Mais. Em Mais ficam Compromissos, Contas e extratos, Balanço (no modo Gastos) e Relatórios. As Configurações financeiras ficam só no sistema: o app não abre a tela nem mostra os atalhos para ela (cadastro do parceiro, fornecedor do produto, Gerenciar contas).

As telas são as mesmas do sistema. No celular, as tabelas viram cartões: [`tabelasEmCartoes.ts`](../client/src/lib/tabelasEmCartoes.ts) copia o título de cada coluna para as células e [`app-movel.css`](../client/src/styles/app-movel.css) empilha rótulo e valor. Os estilos do app só valem com `html[data-modo-app]` e descontam as áreas seguras do iPhone (entalhe e barra de início).

Para sobrar tela para a lista, o app compacta o que vem antes dela:

- **Cabeçalho:** os comandos que sobram (período, por exemplo) dividem a linha com o título quando cabem; senão ficam numa linha logo abaixo.
- **Números do topo** (`Destaques` e os indicadores da Visão geral): dois por linha.
- **Barra das tabelas** (`BarraConsulta`): a busca com o botão de ordenar (só o ícone) ao lado; o período e Filtros na linha de baixo. Sem período, Filtros (só o ícone) sobe para a linha da busca.
- **Rodapé das tabelas:** sem a contagem "N itens na consulta" e sem o seletor de itens por página; a paginação ([`PaginacaoTerrano`](../client/src/components/PaginacaoTerrano.tsx), regra em `partesPaginacao`) só aparece quando há outra página. No sistema, a mesma regra esconde a paginação inteira quando a lista cabe numa página do menor tamanho.

## Assistente

A aba Assistente é a mesma conversa da IA Terrano ([`AssistenteConsulta.tsx`](../client/src/components/AssistenteConsulta.tsx)), mas **aberta**: as telas do app são só Financeiro e Estoque, e a IA conversa sobre qualquer assunto, usando os dados da fazenda inteira quando a pergunta é sobre ela e pesquisando na internet o que muda com o tempo. No app, toda chamada a `/api/assistente/*` leva o cabeçalho `X-Terrano-Canal: app` ([`api/assistente.ts`](../client/src/api/assistente.ts)). No servidor, esse canal:

- oferece ao modelo as ferramentas de leitura da fazenda que o usuário pode usar: `consultar_financeiro`, `consultar_estoque` ([`estoque.ts`](../server/src/services/assistente/estoque.ts): saldo atual, abaixo do mínimo, movimentações e previsão), `consultar_pecuaria` ([`pecuaria.ts`](../server/src/services/assistente/pecuaria.ts), só com a área Pecuária) e a ajuda; e a busca na internet (`web_search` da OpenAI) quando `OPENAI_APP_BUSCA_WEB=true` (padrão);
- usa um prompt próprio com o perfil da fazenda (sítios ativos, sítio escolhido, estoque único ou por sítio e quais dados o usuário pode consultar). Não há mais recusa por assunto: `fora_do_contexto`, `consulta_indisponivel`, `esclarecer_consulta` e `acesso_negado` não são oferecidos no app;
- aceita fotos e recusa o modo editar, a confirmação de pesagem e PDFs;
- guarda o histórico do app separado do histórico do computador.

A tela é enxuta, pensada para leitura fácil: quatro perguntas prontas (saldo, a pagar no mês, estoque atual e abaixo do mínimo), respostas em letra maior e só o campo "Pergunte o que quiser" com um botão à direita. Conversa por voz, PDFs, áudio anexado e guias de uso ficam só no computador.

- **Perguntas prontas sem IA:** as quatro perguntas, os atalhos depois de uma resposta e uma pergunta digitada igual a uma delas (sem diferença de acento, caixa ou ponto de interrogação) vão direto para a consulta do servidor, sem chamar a OpenAI. Só o texto livre e o áudio usam a IA.
- **Perguntas livres com IA:** no texto livre e no áudio, a IA ([`agente.ts`](../server/src/services/assistente/agente.ts), `responderApp`) busca os dados nas ferramentas quantas vezes precisar (até 4 rodadas), faz as contas (comparar meses, médias, quanto dura) e escreve a resposta, com o atalho da tela de origem quando ela existe no app. Os números da fazenda saem só das ferramentas; a IA não inventa valores. Diferente do computador, **os resultados das consultas vão para a OpenAI** para ela calcular (sem guardar: `store: false`). O modelo é `OPENAI_APP_MODEL` (padrão `gpt-5-mini`); o computador continua com `OPENAI_MODEL`. O resumo financeiro manda para a IA as receitas e as despesas realizadas por categoria (ex.: "quanto deu o leite"). A IA não pode escolher "acesso negado": quem nega é a ferramenta de dados, e uma ferramenta que o usuário não pode usar nem é oferecida (o prompt diz que aquele assunto não está liberado).
- **Pecuária na conversa:** `consultar_pecuaria` só lê e reaproveita os serviços das telas, no sítio escolhido no topo. Visões: `rebanho` (ativos por categoria e sítio, saídas dos últimos 30 dias e últimos eventos), `femeas` (vazias, prenhes, aguardando diagnóstico, aptas, em lactação e secas, pela regra da ficha), `animais` (até 30 animais com peso, GMD, DEL, dias de gestação e tratamento em curso), `animal` (ficha de um brinco ou nome), `leite` (litros por dia ou por mês, vacas ordenhadas e média por vaca, até 366 dias), `leite_por_vaca` (média por dia, último dia e começo do período de cada vaca, da menor para a maior, até 93 dias; lê as medições da folha de ordenha mesmo quando o sítio registra pelo tanque) e `alertas` (sanidade e reprodução atrasados e dos próximos dias). Como o app não abre a Pecuária, essas respostas não trazem o atalho **Abrir …**.
- **Consulta livre (SQL de leitura):** para qualquer pergunta que as consultas prontas não respondem direto (rankings, filtros, cruzamentos, históricos), a IA escreve um `SELECT` sobre as visões do schema `ia` ([migration `ia_camada_leitura`](../server/prisma/migrations/20261208150000_ia_camada_leitura/migration.sql); ferramenta [`consulta-livre.ts`](../server/src/services/assistente/consulta-livre.ts)). São 22 visões em português: rebanho (animais com lactação, prenhez e último peso, pesagens, leite por vaca e do tanque, coberturas, gestações, partos, lactações, doenças, tratamentos com carência e custo, exames, alertas), estoque (produtos com saldo e movimentos), parceiros e Financeiro (lançamentos e itens, contas a pagar e receber, pagamentos e recebimentos, contas com saldo, demonstrativos do leite). As visões já saem sem estornos, anulações e registros excluídos. O catálogo (visões, o que trazem e as colunas, lidas do próprio banco) entra nas instruções da IA, só com o que o usuário pode ver.
  - **Segurança:** a consulta roda numa conexão própria (`DATABASE_IA_URL`) com o papel `terrano_ia`, que só tem `SELECT` nas visões `ia` (nenhum acesso às tabelas, a usuários, sessões ou à tabela de escopo), em transação só de leitura, com limite de 6 s e de 200 linhas. Antes de cada consulta o servidor grava em `ia_interno.escopo`, com um token aleatório, o sítio escolhido e o que o usuário pode ver (Pecuária = área Pecuária; Estoque = Financeiro ou Pecuária; Financeiro = área, ver valores, ver salários e Painel, como na consulta pronta; valores do estoque e custo de tratamento = ver valores). As visões só devolvem o que essa linha libera e voltam vazias sem token; a linha é apagada ao fim. O erro do banco volta para a IA corrigir a consulta.
  - **Ligar num ambiente:** a migration cria o papel sem login (se o usuário da migration não puder criar papéis, ela avisa e segue; crie o papel e rode os `GRANT`s do fim dela à mão). Depois: `ALTER ROLE terrano_ia LOGIN PASSWORD '...'` e `DATABASE_IA_URL=postgresql://terrano_ia:...@host/banco` no servidor. Sem a variável, a consulta livre não aparece e a IA usa só as prontas.
- **Internet:** a IA pesquisa preço do leite, da arroba e dos grãos, clima, notícias, normas e bulas, e junta com os dados da fazenda quando faz sentido ("vale a pena vender agora?"). As páginas citadas aparecem no rodapé da resposta como **Fonte: domínio**, abrindo fora do app (`target=_blank`, sem levar a sessão); os links saem do texto. Cada busca é cobrada pela OpenAI à parte dos tokens; `OPENAI_APP_BUSCA_WEB=false` desliga e a IA avisa que não confirma informação do dia. Uma rodada com busca pode levar mais tempo: o limite por chamada no app é de 60 s.
- **Foto:** o botão de câmera à esquerda do campo abre **Tirar foto** (câmera traseira, `capture="environment"`) ou **Escolher da galeria**. Fotos do iPhone (HEIC) e de até 30 MB entram: o aparelho reduz para no máximo 1600 px em JPEG antes de enviar, sem os metadados (local da foto). A foto vai só com a pergunta atual (sem texto, a pergunta é "O que você vê nesta foto?") e aparece em miniatura na conversa. A IA descreve o que vê e responde; com um brinco legível, consulta a ficha do animal. Em doença, orienta e indica o veterinário, sem fechar diagnóstico pela foto. A foto não é guardada no histórico.
- **Previsão do estoque:** a visão `previsao` de `consultar_estoque` calcula no servidor quando cada produto acaba: saldo atual ÷ média das saídas dos últimos 30 dias (ou desde o primeiro movimento, se o produto é mais novo). As movimentações também trazem os totais do período por produto, para a IA somar tudo e não só as linhas listadas.
- **Áudio:** com o campo vazio, o botão é um microfone; com texto, vira Enviar. Um toque começa a gravar e outro para ([`GravacaoVoz.tsx`](../client/src/components/GravacaoVoz.tsx)). Durante a gravação, as ondas seguem o volume do microfone e ficam na cor da marca com "Ouvindo…" quando há voz; no silêncio, ficam cinza com "Pode falar". Ao parar, a transcrição entra no campo para conferir e enviar. Áudio sem fala devolve "Não ouvi nenhuma pergunta no áudio".
- **Respostas:** a última fica aberta num cartão só: números, uma linha por item (sem tabela) e o atalho **Abrir …** para a tela de origem no rodapé do cartão. As anteriores viram uma linha com o assunto e o número principal; tocar nela abre a resposta completa num diálogo, com o mesmo atalho. Ouvir, hora e Copiar não aparecem no app, e os atalhos depois da resposta não repetem a consulta que acabou de ser respondida.
- **Conversa aberta:** ir para o Radar no meio de uma pergunta não a interrompe; a resposta chega e espera na Conversa (só a voz e o áudio param). Trocar de aba ou recarregar a página reabre a conversa em andamento (o id fica no `sessionStorage` do app, por sítio). **Nova conversa** esquece. Trocar o sítio no topo abre uma conversa nova, já consultando o sítio escolhido. O campo de pergunta cresce com o texto até umas 5 linhas e só depois rola.
- **Radar:** no app, sem o bloco "De onde vem esta leitura"; cada leitura já tem o atalho para conferir.
- **Datas relativas:** o prompt do app leva o dia da semana e as datas de "esta semana", "semana que vem" e "próximos 7/30 dias" já calculadas pelo servidor.

Sem o cabeçalho vale o assistente completo do computador, que continua restrito ao Terrano. O canal não concede acesso: cada ferramenta confere as permissões do usuário (Pecuária exige a área Pecuária; valores do estoque, Financeiro com ver valores). As consultas de estoque e de pecuária não existem no assistente do computador.

### Radar

A página do Assistente no app ([`PaginaAssistenteApp.tsx`](../client/src/assistente/PaginaAssistenteApp.tsx)) tem duas abas: **Conversa** e **Radar**. O Radar é o mesmo do computador ([`Radar.tsx`](../client/src/assistente/Radar.tsx)), com o cabeçalho do canal app ([`radar-api.ts`](../client/src/assistente/radar-api.ts)). No canal app, a coleta ([`coleta.ts`](../server/src/services/assistente/radar/coleta.ts)):

- pula as leituras da Pecuária (rebanho, pesagens, produção de leite e sanidade);
- mantém os vencimentos financeiros;
- soma a leitura **Estoque** (produtos com saldo e quantos estão abaixo do mínimo) e a prioridade **Produto abaixo do mínimo**, que abre o Estoque ou leva a pergunta para a Conversa.

Os retratos do dia e as assinaturas do Radar do app são guardados à parte dos do computador. O `processarRadarDiario` regenera os dois.

## Instalar no celular

**iPhone (Safari):**

1. Abra `https://<endereço do ambiente>/app` no Safari.
2. Toque em **⋯ → Compartilhar → Ver Mais → Adicionar à Tela de Início**. Deixe **Abrir como app web** ligado e toque em **Adicionar**.
3. Abra o ícone "Terrano" e entre com e-mail e senha. O app instalado guarda a sessão separada do Safari, então o login é pedido uma vez dentro dele.

**Android (Chrome):** abra o mesmo endereço, entre e use **⋮ → Instalar app** (ou **Adicionar à tela inicial**).

O ícone abre o app em tela cheia, já no Financeiro.

### App do tablet da sanidade

O tablet do curral instala um segundo app, separado do app do celular. A página `/pecuaria/sanidade/tablet` publica um manifesto próprio (`/pwa/tablet.webmanifest`), que abre direto nessa página, em tela cheia e sem travar a orientação.

**Android (Chrome):** abra `https://<endereço do ambiente>/pecuaria/sanidade/tablet`, entre e use **⋮ → Instalar app**. O ícone "Terrano Tablet" abre nas aplicações do tablet; Aprovação e Templates ficam no mesmo app para quem tem a permissão.

A janela instalada do tablet não liga o recorte do app do celular: ela segue as permissões normais do usuário.

## Notificações

O app instalado recebe avisos no celular (Web Push, sem custo e sem a Apple). No iPhone, exige iOS 16.4 ou mais novo e o app aberto pelo ícone da Tela de Início.

- **Sininho:** fica no topo, ao lado da busca, com o número de avisos novos ([`SininhoApp.tsx`](../client/src/components/SininhoApp.tsx)). Tocar abre os avisos dos últimos 30 dias e destaca os novos. A leitura vai até o aviso mais recente da lista. Quem recebe outro aviso durante a abertura ainda o encontra como novo. Tocar num aviso abre a tela dele. A lista vale com ou sem o aparelho inscrito: o vigia grava cada aviso em `NotificacaoUsuario` para todos os usuários ativos que podem recebê-lo e só manda o push para quem tem aparelho. Cada aviso guarda o tipo, e a leitura confere a permissão atual: quem perde "ver valores" ou o Financeiro deixa de ver os avisos do financeiro já guardados. Com o app aberto, o service worker avisa a página quando chega um push e o número atualiza na hora; fora isso, ele é relido a cada minuto e ao voltar para o app.
- **Destino conforme o acesso.** A caixa reúne os avisos da pessoa em todos os sítios. O link mantém o sítio do fato quando disponível. Um resumo exclusivo de estoque abre Estoque e só fixa o sítio se for comum a todos os avisos resumidos. Sem a aba Operações, quem pode consultar Compromissos abre a parcela indicada. Para outros casos, o app procura uma aba financeira autorizada, começando pela Visão geral. Se não houver destino autorizado, o aviso continua legível no sino, sem link nem envio ao aparelho. Os links dos avisos já guardados também seguem as abas atuais.
- **Ligar:** **sininho → Configurar avisos → Ligar notificações neste aparelho**. O iPhone pede a permissão nesse toque. Cada tipo de aviso tem um interruptor; **Enviar um teste** confere o aparelho.
- **O que avisa:**
  - *Lançamentos do financeiro:* operações confirmadas ou canceladas, pagamentos e recebimentos de compromissos, transferências, lançamentos avulsos e estornos.
  - *Movimentações do estoque:* entradas, saídas e ajustes registrados fora de uma operação. Os da operação saem no aviso dela; as baixas automáticas, sem autor, não avisam.
  - *Produto abaixo do mínimo:* uma vez, quando o saldo do sítio cai abaixo do mínimo do produto. Voltar acima do mínimo rearma o aviso.
- **Regras:** ninguém é avisado do que ele mesmo lançou. Avisos com valores vão só para quem tem o Financeiro e a permissão de ver valores; os de estoque, para quem tem Financeiro ou Pecuária. Três ou mais lançamentos da mesma pessoa no mesmo minuto viram um aviso só, e cada rodada manda no máximo cinco. Tocar em um aviso individual abre o registro correspondente com o item do aviso em foco: a URL leva `?foco=<âncora>` (`destinoComFoco` em [`mensagens.ts`](../server/src/services/notificacoes/mensagens.ts)) e a tela rola até o elemento com `data-ancora` igual e mostra o anel de foco até o próximo toque ([`focoDaUrl.ts`](../client/src/lib/focoDaUrl.ts)). Operação lançada ou cancelada destaca o resumo da operação; pagamento ou recebimento, a parcela; estorno ou transferência, a transação; movimento de estoque abre a ficha do produto com o movimento no histórico; produto abaixo do mínimo destaca o saldo. Avisos guardados antes disso abrem a tela sem destaque. Para um pagamento ou recebimento avulso no modo Gastos, quem pode consultar Operações abre o avulso nessa tela. Quem tem acesso apenas ao Balanço abre o lançamento no Balanço do sítio.
- **Como funciona:** o vigia ([`vigia.ts`](../server/src/services/notificacoes/vigia.ts)) roda no cron de cada minuto. Ele relê os últimos 15 minutos da auditoria do financeiro e dos movimentos de estoque e guarda em `AvisoNotificacao` o que já avisou. Nenhuma gravação existente foi alterada. O envio cifrado e a assinatura VAPID estão em [`webpush.ts`](../server/src/services/notificacoes/webpush.ts); o service worker é [`public/sw.js`](../client/public/sw.js), só para notificações, sem cache.
- **Sair da conta** desvincula o aparelho dos avisos daquela conta. O próximo login no app vincula de novo.

### Ligar em um ambiente

1. Gere o par de chaves uma vez: `pnpm --filter rionovo-server run notificacoes:chaves`. Trocar o par desfaz as inscrições: cada aparelho precisa ligar de novo.
2. Configure `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (segredo: `wrangler secret put` no Worker), `VAPID_SUBJECT` (`mailto:` de contato; a Apple recusa `localhost`) e `NOTIFICACOES_PUSH_ENABLED=true`.
3. Aplique as migrations `20261204120000_notificacoes_push`, `20261208120000_caixa_notificacoes` e `20261208121000_caixa_notificacoes_tipo` (a caixa do sininho).

No desenvolvimento local, o servidor Node roda o vigia a cada minuto quando `NOTIFICACOES_PUSH_ENABLED=true`.

## Por que não um app nativo

Instalar um app nativo no iPhone exige a conta paga de desenvolvedor da Apple (App Store ou TestFlight). Sem ela, um app instalado pelo Xcode expira em 7 dias. O app web instalado pelo Safari não passa pela Apple, roda em tela cheia e recebe as atualizações de cada deploy.
