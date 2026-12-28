# Mercado de leilões de gado e como trazer os dados para o Fazendinha

Estudo de 01/12/2026, feito em sites públicos, agendas de transmissão, portais do setor e buscas. Complementa a [análise casa por casa](leiloes-captacao-por-casa.md) e a [proposta de entrada automática](leiloes-entrada-automatica.md). Premissa do usuário: **sem API e sem parceria com as casas**. Os dados vêm do que é público ou do que o próprio comprador recebe e acessa.

## Resumo

- **O mercado é fragmentado.** Não existe ranking nem cadastro nacional de leiloeiras. Os leiloeiros oficiais são matriculados nas Juntas Comerciais (só no RS são cerca de 500, segundo a imprensa de 2024). As empresas promotoras de leilão de animais se registram na defesa agropecuária de cada estado (INDEA-MT, IMA-MG, Idaron-RO e outras).
- **Três camadas se repetem:**
  1. a **leiloeira**, que vende, emite contrato e nota e cobra;
  2. o **software ou plataforma de lances**: Suporte Leilões, NC Brasil, Rematefy, bid365 e sites próprios;
  3. a **transmissão e a agenda**: Remate Web, Lance Rural, Canal do Criador, SBA (Canal do Boi e AgroCanal), TerraViva, EBweb e YouTube.
- **Nenhuma casa publica preço por lote com o comprador.** O que é público:
  - a agenda, em todas;
  - o catálogo, em quase todas (PDF ou HTML);
  - médias por categoria, em algumas.
- **O arremate do nosso cliente só existe em três lugares:** nos documentos que ele recebe (contrato, nota de leilão, carta de arremate, promissórias, boletos), na área logada dele em cada casa ou plataforma, e nos boletos registrados no CPF ou CNPJ dele.
- **Software compartilhado é a alavanca.** Um leitor feito para uma plataforma atende todas as casas que a usam: bid365 tem login único de comprador; o Rematefy atende mais de 20 escritórios do RS e de SC; o painel do Suporte Leilões é igual em todas as casas clientes.

## Mapa do mercado

### Segmentos

| Segmento | O que se vende | Frequência | Peso para o nosso cliente |
|---|---|---|---|
| **Elite / genética (PO)** | Doadoras, matrizes, touros, prenhezes, aspirações, sêmen. Valores altos, **condomínio comum** | Eventos pontuais, muitos organizados pelo próprio criatório com uma leiloeira | **Alto**: é onde nascem os condomínios e as parcerias |
| **Comercial / corte** | Bezerros, garrotes, vacas de cria, gado geral, reposição | Semanal (ex.: MB Leilões no 575º leilão virtual) | Médio: compras de rebanho, quase sempre sem condomínio |
| **Leite** | Girolando, Gir Leiteiro, novilhas | Feiras (Megaleite, Expozebu) e virtuais | Médio |

### Leiloeiras encontradas, por região

Este é o retrato das agendas de dezembro de 2026 e dos portais, não um censo.

| Região | Casas |
|---|---|
| **PR / SP (elite)** | Programa Leilões (Londrina; a maior, segundo o próprio site, com mais de 1.300 leilões por ano; realiza com co-realizadores como "Programa MT" e Agroshop), Connect Leilões (Londrina), Central Leilões (Araçatuba), Embral (São Paulo), Leilonorte (São Paulo e Salvador), Nhandeara Leilões |
| **MS (corte)** | LN Leilões (Aquidauana), Marca P Remates (Aquidauana), Leiloboi, MS Pecuária, Pantanal, Fazenda Leilões, LeiloGrande, Comitiva, LeiloSat, Correa da Costa, Taquari, Triângulo (Camapuã), Leilosin (Paranaíba), Leilosul (Bataguassu), Mais Remates (ex-Boi Remates, Campo Grande) |
| **MT** | MB Leilões (Cuiabá, leilões virtuais semanais), Estância Bahia / EB Leilões (mega leilões de reposição) |
| **MG / GO** | MF Leilões (leite), Ouro Fino Leilões (Sul de Minas), Unaí Leilões, CP Leilões (Uberlândia), Iturama Leilões, Bela Vista Leilões (GO), EPAMIG (Gir Leiteiro, via Remate Web), Mercado do Leite |
| **Nordeste** | Agreste Leilões (AL), Agrocorte / Vila Rica (PE), Matopiba Leilões, Agroremate (Bahia Farm Show) |
| **Sul** | Parceria Leilões / Parceria Remates (RS), Cargnelutti (RS/SC), Gralha Azul (PR), Capitaliza, e escritórios de "gado geral" no Rematefy: Clínica, Veterano, BC, 4Tentos, Casarão, Pampeano, Abascal, Santa Rita, Ponta de Tropa, Jaguari, Centauro, Socever, Agropec |
| **Marketplaces e apps** | eRural (leilões de terceiros e shopping), LeiloApp (app; comissão de 2%), Central de Lances Digital (app de lances), CompreGados e AgroBrazil (classificados) |

### Plataformas por trás das casas

| Plataforma | Tipo | Casas | O que o comprador tem | Interesse para nós |
|---|---|---|---|---|
| **Suporte Leilões** | ERP de leiloeiro (SaaS) | Não divulga clientes | "Painel do Arrematante" com **minhas compras**, composição do valor, Pix ou boleto | Um leitor serve para todas as casas clientes |
| **NC Brasil** | Software de leilão rural | Cabanhas e leiloeiros, nomes não verificados | **Carta de arremate eletrônica**, recibo, nota do produtor, GTA e app | O documento ideal para a leitura automática |
| **Rematefy** | Software de leiloeiro e app do produtor | Mais de 20 escritórios no RS e SC, mais Marca P (MS) | App com **histórico de compras**. A agenda pública mostra lotes e animais | Agenda agregada pública; o histórico fica no app |
| **bid365** (Dix Digital) | Plataforma de lances | LN Leilões e Gralha Azul | **Login único** em bid365.app | Um leitor serve para várias casas |
| **SBA / Canal do Boi** | TV, agenda e lances (@Play / ArrobaPlay) | MB Leilões, Qualidade Total, Nelore MCN, Nelore SCAL, Mercado do Leite… | Cadastro e lances | Agenda agregada pública |
| **Remate Web** | Transmissão e agenda (Programa) | Programa e parceiros | Só cadastro, sem compras | Agenda |
| **Lance Rural** (Canal Rural) | Transmissão | Programa e outras | Só o app de transmissão | Catálogo PDF por evento |
| **Canal do Criador** | Transmissão | Programa, Central | — | Agenda com o campo "Leiloeira" |
| **MeuBoi** | Gestão para o comprador (concorrente) | Parceiro oficial da Programa, que paga o setup | Condomínio, investimento, documentos | Referência de produto. Cobra setup de R$ 80 por animal |

## Formas de trazer os dados (sem API)

| # | Forma | Cobertura | Esforço | Automação | Riscos |
|---|---|---|---|---|---|
| **A** | **Documentos do comprador**: e-mail dedicado por conta com regra de encaminhamento, upload de PDF ou foto e WhatsApp quando liberado. A IA extrai os campos e gera "Para conferir" | **Todas as casas** | Médio | Alta, depois da regra de e-mail | Layouts variados. Mitigação: IA mais origem de cada campo mais conferência |
| **B** | **Extensão do Chrome** no computador do cliente: lê a área logada (minhas compras, contratos, condôminos) e envia com um clique ou a cada visita | Casas com área web: Programa (Módulo Cliente), Suporte, bid365, MF, Connect, Unaí, Central | Médio por plataforma | Semiautomática | Mudança de layout (manutenção por leitor). A senha não sai do navegador |
| **C** | **Robô com a senha do cliente** | Mesmas de B | Alto | Total | Guardar senha de terceiros, SMS e 2FA, captcha, termos (LeiloApp proíbe compartilhar a conta). **Não recomendado** |
| **D** | **Catálogo público** (PDF ou HTML) para completar identidade, registro ABCZ e genealogia a partir de leilão + lote | Quase todas | Médio por formato | Alta | Formatos variam. O piloto já lê a Programa e o eRural |
| **E** | **Agendas agregadas** mais **lembrete pós-leilão**: "Você arrematou algo no Leilão X?" | Rematefy, SBA, Programa, Canal do Criador e Remate Web cobrem boa parte | Baixo | Alta | Nenhum relevante |
| **F** | **Boletos no CPF/CNPJ** (DDA ou Open Finance) para confirmar parcelas e descobrir arremates pela cobrança | Todas que emitem boleto | Alto (integração bancária) | Total | Depende de banco ou agregador. Só confirma valores, não traz o animal |
| **G** | **Médias públicas** (Leiloboi, LN, Gralha, Capitaliza) | Corte | Baixo | Alta | Só referência de preço e valorização, sem arremate individual |

## Estratégia recomendada

1. **Base universal (A + E):** e-mail de arremates por conta, leitura por IA de contrato, nota, carta e boletos, e o "Para conferir", que é a tela "Registrar arremate" já preenchida. As agendas agregadas e o lembrete garantem que nenhum arremate fique de fora. Funciona com qualquer casa desde o primeiro dia.
2. **Enriquecimento (D):** leitores de catálogo, em ordem de volume:
   - Programa (PDF, já feito);
   - Connect (HTML com genealogia);
   - LN e bid365 (HTML);
   - Leilonorte e Embral (PDFs públicos);
   - Central e MF.
3. **Área do comprador (B):** extensão do Chrome com leitores, em ordem de valor:
   - **Módulo Cliente da Programa**: contratos, mapas de compra e venda e **condôminos**, ou seja, o condomínio pronto;
   - **bid365** (várias casas com um leitor);
   - **painel do Suporte Leilões** (várias casas);
   - MF, Connect e Central.
4. **Conciliação financeira (F):** quando houver integração bancária, casar boletos no CPF com as parcelas de cada arremate.

**Por que essa ordem:** o cliente compra genética em condomínio, e quem concentra esse segmento é a Programa e as casas de elite. A leitura de documentos cobre essas casas desde o primeiro dia. A extensão traz o condomínio já montado do Módulo Cliente. As plataformas compartilhadas (bid365, Suporte, Rematefy) dão o maior número de casas por leitor.

## Como manter o mapa do mercado atualizado

- **Casas ativas:** varrer semanalmente as agendas agregadas (Rematefy, SBA, Programa, Canal do Criador e Remate Web) e registrar cada leiloeira nova, com cidade, segmento e canal.
- **Universo completo:** listas públicas de leiloeiros das Juntas Comerciais (JUCEB, JUCEG, JucisRS…), cadastros estaduais de promotores de eventos (INDEA, IMA, Idaron…) e o Guia de Remates do Sindiler-RS e da Farsul.
- **Plataforma de cada casa:** rodapé do site ("desenvolvido por"), domínio de login (bid365.app) e formato de catálogo e lote. Isso define qual leitor atende a casa.

## Pontos de atenção

- **LGPD:** contratos e boletos têm dados pessoais de terceiros (vendedor, outros sócios). O uso precisa de consentimento do cliente (ele encaminha ou instala a extensão), retenção definida e acesso restrito à conta dele.
- **Termos de uso:** a leitura de páginas públicas deve respeitar o `robots.txt` e ter frequência baixa. A área logada deve ser lida só no navegador do próprio cliente.
- **Deduplicação:** o mesmo leilão aparece em vários sites (realizadora, co-realizadora e transmissoras). A chave do arremate é leiloeira + leilão + data + lote + comprador.
- **Sites que precisam de navegador:** Ouro Fino, Embral, Ricardo Nicolau e a agenda da Lance Rural só mostram conteúdo com JavaScript. Os leitores de agenda e catálogo dessas casas precisam de renderização.

## Próximos passos

1. Com o cliente: 3 a 5 documentos reais de arremate (Programa, Connect e uma casa de corte), com pelo menos um em condomínio, e a lista de casas em que ele tem login (e se já tem acesso ao Módulo Cliente).
2. Spec e mockup da **caixa de arremates** (forma A): endereço por conta, leitura por IA, "Para conferir" e deduplicação.
3. Spec do **coletor de agendas** (forma E) a partir das agendas públicas agregadas, com o lembrete pós-leilão.
4. Prova de conceito da **extensão** (forma B) no Módulo Cliente da Programa, com uma conta de teste do cliente.

## Fontes consultadas

- Sites e agendas: Programa Leilões, Remate Web, Lance Rural, Canal do Criador, SBA (sba1.com, Canal do Boi e AgroCanal), Rematefy (agenda e software), bid365, Suporte Leilões, NC Brasil, LeiloApp, eRural, Connect, Central, MF, MB, Capitaliza, Estância Bahia, Leiloboi, LN, Gralha Azul, Parceria, Unaí, Mais Remates, Leilonorte, Ouro Fino, Embral e MeuBoi.
- Portais: CompreRural (categoria "Casas de leilões" e matérias sobre apps, Central de Lances Digital e MeuBoi + Programa), Portal DBO (Jornal de Leilões), Canal Rural, Agrolink e Jornal do Comércio (Sindiler e temporada de remates no RS).
- Órgãos: Juntas Comerciais (JUCEB, JUCEG), INDEA-MT, IMA-MG e Idaron (cadastro de promotores de eventos agropecuários).
