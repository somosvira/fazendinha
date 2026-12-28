# Captação de arremates sem API: análise por casa de leilão

Levantamento de 01/12/2026, feito nos sites públicos. Complementa a [proposta de entrada automática](leiloes-entrada-automatica.md). Não há parceria nem API com as casas, por decisão do usuário. Tudo aqui usa só o que é público ou o que o próprio comprador recebe ou acessa.

## Conclusões gerais

1. **Nenhuma casa publica preço por lote com o comprador.** As que publicam resultado mostram só médias por categoria (Leiloboi, LN, Gralha Azul, Capitaliza).
2. **O arremate só existe em três lugares:** nos documentos enviados ao comprador (contrato, nota de leilão, carta de arremate, notas promissórias, boletos), na área logada do comprador no site ou app da casa, e nos boletos emitidos no CPF ou CNPJ dele.
3. **Transmissoras não guardam compras.** Remate Web, Lance Rural, Canal do Boi e Canal do Criador só transmitem. O mesmo leilão aparece em vários sites, então é preciso deduplicar por leilão + lote.
4. **Várias casas rodam sobre o mesmo software.** LN e Gralha Azul usam o bid365. Há também Suporte Leilões, NC Brasil e Rematefy. Um leitor feito para um software atende todas as casas que o usam.

## Formas de captar sem API

| Forma | Como funciona | Automático? | Riscos |
|---|---|---|---|
| **A. Documentos do comprador** | O usuário cria uma vez uma regra no e-mail dele que encaminha as mensagens das leiloeiras para o endereço de arremates da conta, ou envia o PDF ou a foto. A IA extrai os campos e gera "Para conferir". | Sim, depois da regra de e-mail | Layout varia entre casas. A IA lida com isso, e cada campo sai marcado com a origem. |
| **B. Extensão de navegador do usuário** | Extensão do Chrome instalada pelo cliente. Quando ele abre a área de compras de uma casa suportada, já logado, a extensão lê a página e envia ao Fazendinha com um clique, ou sozinha a cada visita. | Semiautomático | A senha nunca sai do navegador dele. Se o site mudar, ajustamos o leitor daquela casa. |
| **C. Robô com a senha do cliente** | O servidor entra na área do comprador com as credenciais dele e consulta as compras periodicamente. | Totalmente automático | Guardar senha de terceiros, SMS e 2FA (Parceria), captcha, termos que proíbem compartilhar a conta (LeiloApp: "pessoal e intransferível") e quebra frequente. **Não recomendado**, no máximo como exceção autorizada por escrito. |
| **D. Catálogo público** | Lê a agenda e o catálogo (HTML ou PDF) de cada casa. Com leilão + lote vindos de A, B ou C, completa a identidade, o registro ABCZ e a genealogia. | Sim | Formatos variam. O piloto já lê a Programa Leilões e o eRural. |
| **E. Agenda + lembrete** | O sistema sabe quando aconteceu um leilão das casas em que o cliente é cadastrado e pergunta "Você arrematou algo no Leilão X?". Evita que um arremate fique de fora. | Sim | Nenhum. |
| **F. Boletos no CPF/CNPJ (DDA)** | Todo boleto registrado no CPF ou CNPJ do comprador aparece no DDA do banco dele, com beneficiário, valor e vencimento. Lido pelo banco ou pelo extrato, confirma as parcelas de cada arremate. | Sim, com integração bancária | Depende de integração com o banco. Serve para conferir as parcelas, não para descobrir o animal. |

Recomendação: **A como base universal**, **B para as casas com área do comprador rica** (começando pela Programa Leilões), **D e E sempre ligados** e **F quando houver integração bancária**. C fica fora, salvo exceção.

## Casa por casa

| Casa | Público | O que o comprador recebe ou acessa | Caminho recomendado |
|---|---|---|---|
| **Programa Leilões** (a maior, segundo o próprio site) | Agenda HTML e catálogo PDF por evento. Vídeos com "LOTE 01 ANP 4693". | **Módulo Cliente** (acesso solicitado à casa): mapas de compra e venda, **cópias de contratos**, faturamento e **parceiros/condôminos** de cada compra. Regulamento em PDF. | **B** no Módulo Cliente (traz o condomínio pronto). **A** com os contratos. **D** no catálogo, já no piloto. |
| **Connect Leilões** | Agenda HTML. **Lotes em HTML** com genealogia em texto. Catálogo PDF. | Pelo regulamento: **Nota de Leilão**, **contrato de compra e venda com reserva de domínio**, **notas promissórias** (valor e comissão), com assinatura digital. Comissão por evento (ex.: 8%), paga à vista. Área "/cliente/meus-lances". | **A** (os documentos são completos). **D** nas páginas de lote. **B** em "meus lances". |
| **Central Leilões** | Agenda HTML e catálogo PDF. Resultados com só 2 eventos de 2025. | "Área do cliente" com login. Regulamento em PDF de 15 páginas. | **A**. **B** na área do cliente, a confirmar o conteúdo. **D**. |
| **MF Leilões** | Agenda HTML. Catálogo HTML e PDF ("LOTE 01 - ZILÁ 327"). | Login e compra dentro do site ("Confirmar compra"). Multa de 10% por desistência. | **B** no painel MF. **A**. **D**. |
| **eRural** | Agenda e lote em HTML. O lote mostra "vendido", sem preço. | Cadastro com consultor. Área da conta não descrita. | **A**. **D** nas páginas de lote, já no piloto. |
| **Capitaliza** | Agenda e resultados por evento. "Médias anteriores". | Regulamento: venda à vista, **taxa de 4%** e "documentos fiscais" emitidos. Acerto até as 11h do dia seguinte. Cadastro por WhatsApp. | **A** (nota fiscal e acerto). **E**. |
| **MB Leilões** | Agenda (montada por JavaScript). | Cadastro e catálogos **por e-mail, SMS ou WhatsApp**. Sem portal. | **A** (e-mail e WhatsApp encaminhados). **E**. |
| **EB Leilões / Estância Bahia** | Agenda HTML. | App próprio. "Regulamento Geral" não lido. | **A**. **E**. Conferir o app. |
| **Leiloboi** | Agenda e **médias por categoria** desde 2010. | Cadastro. Regulamento não encontrado. | **A**. **E**. As médias servem de referência de preço. |
| **LN Leilões** (bid365) | Agenda, lotes por evento e médias. | "Minha conta" e app (bid365). | **A**. **B** num leitor bid365, que atende LN e Gralha Azul. |
| **Gralha Azul** (bid365) | Agenda e médias. Lotes não públicos. | "Minha conta" (bid365). | Igual à LN. |
| **Parceria Leilões** | Agenda. Catálogo no Google Drive. | Acesso por celular com **código SMS**. Pós-arremate não documentado. | **A**. **D** com o catálogo do Drive. C não funciona por causa do SMS. |
| **Unaí Leilões** | Agenda e lotes por leilão. | "Meu Painel" com login. Regulamento por leilão. | **A**. **B** no painel. |
| **Mais Remates** (ex-Boi Remates) | Agenda com edital por leilão. | Login. Condições "no edital correspondente". | **A**. **D** com os editais. |
| **LeiloApp** | Sem agenda ou catálogo públicos na web. | App: "Acompanhe suas compras". **Comissão de 2%** paga no app, que depois libera os dados do vendedor. Boleto possível. Termos: conta "pessoal e intransferível". | **A** (pedir ao cliente o comprovante e os dados liberados). B e C não funcionam: o app é só mobile e os termos proíbem. |
| **Casas que usam Suporte Leilões** | Lances com nomes mascarados. | "Painel do Arrematante": **minhas compras**, composição do valor, Pix ou boleto. | **B**, com um leitor do painel Suporte que serve todas as casas clientes. **A** com os e-mails de cobrança. |
| **Casas que usam NC Brasil** | Ficha genética com RGD, RGN e DEP. | **Carta de arremate eletrônica**, recibo do arrematante, nota do produtor, boleto do frete e GTA. App do comprador. | **A** (a carta é o documento ideal). **D**. |
| **Casas que usam Rematefy** | Catálogo só no app. | App do Produtor com "histórico de compras". | **A**. Descobrir quais casas usam o Rematefy. |
| Ouro Fino, Embral, Ricardo Nicolau | Sites montados por JavaScript, conteúdo não lido. | — | Conferir no navegador. **A** atende enquanto isso. |
| Gramadão | Domínio não respondeu. | — | Conferir o endereço. |
| Remate Web, Lance Rural, Canal do Boi | Agenda e catálogo PDF dos eventos que transmitem. | Nada de compras. | Só **D** e **E**, como apoio. |

## Ordem de construção sugerida

1. **A**: endereço de arremates por conta, leitura por IA, "Para conferir" e deduplicação. Cobre todas as casas.
2. **D + E**: ampliar o piloto de catálogo (Connect HTML, MF, Central e Programa já lida) e o lembrete pós-leilão.
3. **B**: extensão do Chrome com leitores para o Módulo Cliente da Programa, o painel Suporte, o bid365 (LN e Gralha) e o painel MF.
4. **F**: quando houver integração bancária, conferir as parcelas pelo DDA.

## Para validar com o cliente

- Documentos reais de 3 a 5 arremates recentes (Programa, Connect e mais uma casa), com pelo menos um em condomínio.
- Em quais casas ele tem login, se já pediu acesso ao Módulo Cliente da Programa e o que aparece lá.
- Se aceita encaminhar automaticamente os e-mails das leiloeiras e se aceita instalar uma extensão no Chrome.
