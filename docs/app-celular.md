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
- **Barra de abas:** Início, Operações, Compromissos, Estoque e Mais. Em Mais ficam Contas e extratos, Relatórios, Configurações financeiras.

As telas são as mesmas do sistema. No celular, as tabelas viram cartões: [`tabelasEmCartoes.ts`](../client/src/lib/tabelasEmCartoes.ts) copia o título de cada coluna para as células e [`app-movel.css`](../client/src/styles/app-movel.css) empilha rótulo e valor. Os estilos do app só valem com `html[data-modo-app]` e descontam as áreas seguras do iPhone (entalhe e barra de início).

## Instalar no celular

**iPhone (Safari):**

1. Abra `https://<endereço do ambiente>/app` no Safari.
2. Toque em **⋯ → Compartilhar → Ver Mais → Adicionar à Tela de Início**. Deixe **Abrir como app web** ligado e toque em **Adicionar**.
3. Abra o ícone "Terrano" e entre com e-mail e senha. O app instalado guarda a sessão separada do Safari, então o login é pedido uma vez dentro dele.

**Android (Chrome):** abra o mesmo endereço, entre e use **⋮ → Instalar app** (ou **Adicionar à tela inicial**).

O ícone abre o app em tela cheia, já no Financeiro.

## Por que não um app nativo

Instalar um app nativo no iPhone exige a conta paga de desenvolvedor da Apple (App Store ou TestFlight). Sem ela, um app instalado pelo Xcode expira em 7 dias. O app web instalado pelo Safari não passa pela Apple, roda em tela cheia e recebe as atualizações de cada deploy.
