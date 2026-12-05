# App do celular (Financeiro e Estoque)

O app do celular é o próprio Terrano instalado como aplicativo da web (PWA). Ele usa o mesmo Worker, a mesma API e o mesmo banco do sistema, e mostra somente o Financeiro e o Estoque. Cada deploy atualiza o app. Não há loja, conta de desenvolvedor da Apple nem arquivo de instalação.

## Como funciona

- A entrada é `/app`, o `start_url` do [manifesto](../client/public/pwa/manifest.webmanifest). Ela liga o modo app e abre `/financeiro`.
- O modo app vale na janela instalada (`display-mode: standalone`) e na aba do navegador que entrou por `/app`. O sistema aberto em outra aba continua completo.
- O recorte está em [`client/src/lib/modoApp.ts`](../client/src/lib/modoApp.ts): `podeAcessarTab` libera somente as abas do Financeiro e o Estoque. Um endereço fora do recorte volta para o Financeiro.
- É um recorte de navegação. A API continua aplicando as permissões do usuário logado.

## Navegação no app

[`AppMovel.tsx`](../client/src/components/AppMovel.tsx) troca a barra lateral e o cabeçalho do sistema por:

- **Topo:** seletor de sítio, busca e menu da conta (com Sair).
- **Barra de abas:** Início, Operações, Compromissos, Estoque e Mais. Em Mais ficam Contas e extratos, Relatórios, Configurações financeiras e Notificações.

As telas são as mesmas do sistema. No celular, as tabelas viram cartões: [`tabelasEmCartoes.ts`](../client/src/lib/tabelasEmCartoes.ts) copia o título de cada coluna para as células e [`app-movel.css`](../client/src/styles/app-movel.css) empilha rótulo e valor. Os estilos do app só valem com `html[data-modo-app]` e descontam as áreas seguras do iPhone (entalhe e barra de início).

## Instalar no celular

**iPhone (Safari):**

1. Abra `https://<endereço do ambiente>/app` no Safari.
2. Toque em **⋯ → Compartilhar → Ver Mais → Adicionar à Tela de Início**. Deixe **Abrir como app web** ligado e toque em **Adicionar**.
3. Abra o ícone "Terrano" e entre com e-mail e senha. O app instalado guarda a sessão separada do Safari, então o login é pedido uma vez dentro dele.

**Android (Chrome):** abra o mesmo endereço, entre e use **⋮ → Instalar app** (ou **Adicionar à tela inicial**).

O ícone abre o app em tela cheia, já no Financeiro.

## Notificações

O app instalado recebe avisos no celular (Web Push, sem custo e sem a Apple). No iPhone, exige iOS 16.4 ou mais novo e o app aberto pelo ícone da Tela de Início.

- **Ligar:** **Mais → Notificações → Ligar notificações neste aparelho**. O iPhone pede a permissão nesse toque. Cada tipo de aviso tem um interruptor; **Enviar um teste** confere o aparelho.
- **O que avisa:**
  - *Lançamentos do financeiro:* operações confirmadas ou canceladas, pagamentos e recebimentos de compromissos, transferências, lançamentos avulsos e estornos.
  - *Movimentações do estoque:* entradas, saídas e ajustes registrados fora de uma operação. Os da operação saem no aviso dela; as baixas automáticas, sem autor, não avisam.
  - *Produto abaixo do mínimo:* uma vez, quando o saldo do sítio cai abaixo do mínimo do produto. Voltar acima do mínimo rearma o aviso.
- **Regras:** ninguém é avisado do que ele mesmo lançou. Avisos com valores vão só para quem tem o Financeiro e a permissão de ver valores; os de estoque, para quem tem Financeiro ou Pecuária. Três ou mais lançamentos da mesma pessoa no mesmo minuto viram um aviso só, e cada rodada manda no máximo cinco. Tocar em um aviso individual abre o registro correspondente. Para um pagamento ou recebimento avulso no modo Gastos, quem pode consultar Operações abre o avulso nessa tela. Quem tem acesso apenas ao Balanço abre o lançamento no Balanço do sítio.
- **Como funciona:** o vigia ([`vigia.ts`](../server/src/services/notificacoes/vigia.ts)) roda no cron de cada minuto. Ele relê os últimos 15 minutos da auditoria do financeiro e dos movimentos de estoque e guarda em `AvisoNotificacao` o que já avisou. Nenhuma gravação existente foi alterada. O envio cifrado e a assinatura VAPID estão em [`webpush.ts`](../server/src/services/notificacoes/webpush.ts); o service worker é [`public/sw.js`](../client/public/sw.js), só para notificações, sem cache.
- **Sair da conta** desvincula o aparelho dos avisos daquela conta. O próximo login no app vincula de novo.

### Ligar em um ambiente

1. Gere o par de chaves uma vez: `pnpm --filter rionovo-server run notificacoes:chaves`. Trocar o par desfaz as inscrições: cada aparelho precisa ligar de novo.
2. Configure `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (segredo: `wrangler secret put` no Worker), `VAPID_SUBJECT` (`mailto:` de contato; a Apple recusa `localhost`) e `NOTIFICACOES_PUSH_ENABLED=true`.
3. Aplique a migration `20261204120000_notificacoes_push`.

No desenvolvimento local, o servidor Node roda o vigia a cada minuto quando `NOTIFICACOES_PUSH_ENABLED=true`.

## Por que não um app nativo

Instalar um app nativo no iPhone exige a conta paga de desenvolvedor da Apple (App Store ou TestFlight). Sem ela, um app instalado pelo Xcode expira em 7 dias. O app web instalado pelo Safari não passa pela Apple, roda em tela cheia e recebe as atualizações de cada deploy.
