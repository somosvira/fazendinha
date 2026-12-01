# Proposta — entrada automática de arremates

Status: proposta de 01/12/2026, para discussão. Complementa a [spec do condomínio](condominio-leilao.md) e parte da [auditoria de fontes](../auditoria-leiloes.md).

## Objetivo

Quando o usuário arremata um animal, em qualquer casa de leilão, o arremate aparece sozinho no Fazendinha: leilão, lote, animal com registro e genealogia, lance × parcelas, comissão, sócios e percentuais. O usuário só confere e confirma. Ninguém digita a nota.

## O que existe hoje nas casas de leilão

Verificado em 13/11 e 01/12/2026:

- **Não há padrão comum** nem fonte pública com preço final e comprador por lote. Cada casa usa um sistema.
- **Suporte Leilões** é o único com API REST e webhooks documentados ("publique eventos do seu leilão para sistemas externos"). A chave é gerada pelo **leiloeiro**, por instância, e há o programa de parceiros "SL Partner". Não está documentado se existe evento de arremate nem acesso do comprador.
- **NC Brasil** (ERP de leiloeiras) gera carta de arremate eletrônica, faturas, boletas e nota do produtor, e exporta para Excel e texto. Não tem API documentada.
- **LeiloApp, eRural, MF, Programa Leilões e outros**: o comprador acompanha as compras no app ou no site da casa. Nenhum documenta API para terceiros.
- **O que toda casa entrega ao comprador:** carta, contrato ou nota de arremate, boletos das parcelas e, quase sempre, um e-mail ou WhatsApp de confirmação.

## Referência de mercado: MeuBoi

Lido em 01/12/2026 em [meuboi.com.br](https://meuboi.com.br/). Segundo o usuário, é o único sistema do mercado que faz isso hoje.

- **Proposta:** gestão do rebanho de elite como investimento, com rentabilidade, sociedades, percentual de compra de cada animal, valores investidos e vendidos. Os recursos anunciados incluem condomínio ("saiba quem são seus sócios em cada animal"), documentos (ABCZ e contrato de compra e venda), localização em mapa, categorias (sêmen, aspirações, prenhezes, bezerros) e busca de animal na ABCZ.
- **Programa Leilões:** a página diz que a Programa Leilões "é a parceira oficial" e que "custeará o Setup" dos animais comercializados pela leiloeira, numa campanha válida de abril a dezembro de 2026. O site não descreve a integração técnica.
- **Preço:** R$ 499 a R$ 2.499 por mês, de 50 a 600 animais, mais **setup de R$ 80 por animal**. O setup cobrado por animal sugere que o cadastro inicial é trabalho manual da equipe deles, e não importação automática. Falta confirmar.
- **O que podemos fazer além:** o rateio da nota vai direto para o Financeiro, com parcelas e comissão. A gestão operacional completa já existe (reprodução, sanidade, leite, estoque). E a entrada automática por documento elimina o custo de setup.

### Programa Leilões: Módulo Cliente

A maior leiloeira do país, segundo o próprio site (mais de 1.300 leilões por ano), oferece ao comprador o [Módulo Cliente](https://programaleiloes.com/modulo-cliente). Segundo a página, ele traz "mapas de compra e venda, cópias de contratos", "dados de faturamento" e a "consulta aos parceiros/condôminos de compras e/ou vendas". O acesso é por e-mail e senha, liberado pela equipe deles mediante solicitação.

Ou seja, **a Programa Leilões já registra os condôminos e os contratos de cada compra**. É a fonte mais rica, e a leiloeira já fez parceria com um sistema de gestão. O caminho natural é pedir a ela o mesmo tipo de parceria: envio ou exportação dos contratos e mapas de compra dos nossos clientes, ou acesso por API. Não seria por login automático na conta do cliente.

## Estratégia em camadas

O que funciona com qualquer casa desde o primeiro dia vem antes do que depende de parceria.

### 1. Caixa de entrada de arremates (universal)

Cada conta ganha um endereço de e-mail próprio para arremates. O usuário cria **uma vez** uma regra de encaminhamento no e-mail dele: mensagens das leiloeiras vão para esse endereço. Também dá para anexar o PDF ou a foto direto na tela.

1. O documento chega (carta de arremate, nota, boleto, e-mail de confirmação) e fica guardado como evidência (R2).
2. A IA extrai os campos com o modelo mais barato compatível (regra do AGENTS.md): leiloeira, leilão, data, lote, animal, registro ABCZ, valor da parcela, número de parcelas, comissão, vendedor e compradores com percentual, quando a carta é de condomínio.
3. O sistema monta uma **proposta de arremate**. Ela aparece em Leilões → Arremates como "Para conferir", com cada campo marcado como lido do documento, completado pelo catálogo ou faltando.
4. O usuário confere e confirma. Confirmar chama o mesmo `registrarArremate` da tela manual.
5. Boletos que chegam depois casam com o arremate pela leiloeira, pelo lote e pelo valor, e preenchem os vencimentos exatos das parcelas.

A deduplicação usa a chave leiloeira + leilão + lote + comprador. Assim, carta, nota e e-mail do mesmo arremate não geram duas propostas.

### 2. Enriquecimento pelo catálogo (já começado)

O piloto já lê a agenda e o catálogo em PDF da Programa Leilões e as fichas do eRural ([leiloes.md](../leiloes.md)). Com o lote identificado, o catálogo completa a identidade e a genealogia: RGD/RGN, pai, mãe e composição. Novas fontes de catálogo entram conforme as casas que o cliente mais usa.

### 3. Integração direta com plataformas (parcerias)

Para as casas que aceitarem, o arremate chega sem documento nenhum:

- **Atualização de 01/12/2026:** o usuário descartou parcerias. A captação sem API, casa por casa, está em [leiloes-captacao-por-casa.md](leiloes-captacao-por-casa.md). Para a Programa Leilões, o caminho passa a ser a extensão de navegador no Módulo Cliente, além dos contratos.

- **Suporte Leilões:** entrar no SL Partner e pedir às leiloeiras clientes que autorizem a chave e o webhook. Falta confirmar se existe evento de arremate.
- **NC Brasil:** acordo para enviar a carta de arremate ou o fechamento ao nosso endereço, ou um arquivo de exportação.
- **Demais casas:** priorizar pelo volume de compras dos nossos clientes.

Isso é trabalho comercial, caso a caso. A camada 1 cobre essas casas enquanto a integração não existe.

### O que não fazer

Entrar na conta do comprador com a senha dele para copiar "minhas compras" de cada site: quebra a cada mudança de layout, pode violar os termos das casas e obriga a guardar senhas de terceiros.

## Encaixe com o que está sendo construído

- O destino é o mesmo: `ArremateLeilao` + condomínio + `Operacao`, gravados por `registrarArremate`. A tela de conferência é a própria tela "Registrar arremate", já preenchida.
- Novos modelos: `DocumentoArremate` (arquivo, origem e hash) e `PropostaArremate` (campos extraídos, origem de cada campo, situação e arremate gerado).
- O canal de WhatsApp continua suspenso pelas flags. O e-mail é o primeiro canal.

## Para definir com o cliente

1. **Amostras reais** (podem ter nomes e valores trocados): 3 a 5 cartas ou notas de arremate, boletos e e-mails de confirmação, de casas diferentes, incluindo pelo menos um arremate em condomínio.
2. **As casas que ele mais usa**, para priorizar catálogo e parcerias.
3. Se a carta de arremate de condomínio costuma listar todos os compradores com percentual, ou se cada sócio recebe a sua.
