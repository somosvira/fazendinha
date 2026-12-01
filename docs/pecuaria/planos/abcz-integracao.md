# Especificação: integração com a ABCZ (consultas e comunicações como a CDC)

> Rascunho de 01/12/2026. Depende do credenciamento do sistema na ABCZ: ver [o pedido](abcz-pedido-credenciamento.md).

## Por que

Quem cria zebuíno registrado precisa comunicar à ABCZ, dentro dos prazos do regulamento, cada **cobrição (CDC)**, **nascimento (CDN)** e **morte (CDM)**, além das pesagens de quem participa do PMGZ. Vender um animal sem as comunicações em dia é infração ao regulamento do registro genealógico. Hoje o criador lança a cobertura no Fazendinha e depois digita tudo de novo no site da ABCZ ou no PRODUZ, o software da própria ABCZ.

Do lado das compras, o arremate de um animal registrado termina numa **ADT (Autorização de Transferência)** na ABCZ. A ADT é a confirmação oficial da compra e traz a genealogia do animal, mas hoje nada disso chega ao Fazendinha.

A integração com a ABCZ era uma das duas funcionalidades grandes que ficaram de fora do levantamento de lacunas frente ao IDEAGRI. O IDEAGRI já envia essas comunicações.

## O que a ABCZ oferece

**Não há API pública aberta.** Há um serviço oficial para softwares de terceiros, o **Eletro**: SOAP em `https://www.abczstat.com.br/softwareterceiros/eletro.asmx`, com a descrição formal em `?WSDL`. Ele usa duas credenciais:

- **código de software** (`software`, inteiro): identifica o sistema credenciado. É fornecido pela ABCZ;
- **credenciais do criador** (`criador_codigo`, `login`, `senha`): as mesmas do site da ABCZ. Para o envio por terceiros, o criador pede autorização à ABCZ e assina um termo registrado em cartório (procedimento descrito pelo IDEAGRI).

| Grupo | Operações | Precisa de |
|---|---|---|
| **Consulta de animal** | `PesquisarAnimalSUI_GEN` (série + RGN), `PesquisarAnimalRGD_GEN` (raça, grau de sangue, sexo e RGD), versões `Complementar` com pai e mãe, `PesquisarGenealogia` | Código de software. A genealogia completa pede também as credenciais do criador |
| **Situação do animal** | `PesquisarSituacao…RGD/SUI` | Software + criador |
| **Tabelas** | `PesquisarRacas`, `PesquisarGrausDeSangue`, `PesquisarPelagens`, `PesquisarCausasMorte`, `PesquisarCondicaoCriacao` | Nada |
| **Criadores** | `PesquisarCriador`, `PesquisarCriadorNome`, `PesquisarSerieAlfa` (dono de uma série) | Nada |
| **Transferências (ADT)** | `BuscarListaDeAdtsNovo` (ADTs do criador como adquirente, por mês e ano), `BuscarADT` / `BuscarADTPN` (ADT completa com animais e genealogia) | Criador |
| **Coberturas** | `BuscarCoberturas`: CDCs possíveis para um animal (tipo de serviço, touro, matriz, receptora, data e CDC de origem) | Criador |
| **Envio de comunicações** | `SolicitarIdentificadorPassandoSoftware` (abre um lote) → `VerificarDocumentoOnline` (pré-validação, devolve pendências) → `EnviarDocumento` (um documento por chamada) → `BuscarProtocolo` (processamento, protocolo, inconsistências e "carta de CDN") | Software + criador |
| **PMGZ** | `ParticipaComercial`, `AdicionarAnimalNoComercial`, `RemoverAnimalNoComercial`, `BuscarPesosCalculados` | Criador |

O que **não** está público e precisa vir da ABCZ:

- o **formato do `lote_xml` e do `documento_xml`** de cada comunicação (CDC, CDN, CDM, pesagem): o WSDL só diz que é texto;
- um ambiente de homologação, os limites de uso e as regras de prazo que a validação aplica.

A [Consulta Individual](https://zebu.org.br/ConsultaIndividual) do zebu.org.br é a consulta pública. Ela mostra só animais cujo dono autorizou a publicação e não envia nada. Ela gera um **PDF por RGN** com identificação, genealogia de 3 gerações e eficiência reprodutiva. O MeuBoi usa exatamente isso no botão "Buscar Animal ABCZ" (ver o [mapa de lacunas](meuboi-mapa-lacunas.md)). **Revisão de 01/12/2026:** a consulta pública por RGN, sob demanda e com baixa frequência, entra como ponte para as consultas até o credenciamento sair. Ela só lê dados publicados e não substitui o serviço oficial para ADT e comunicações.

## Objetivos

1. Completar o cadastro de um animal registrado a partir da série + RGN ou do RGD: nome, nascimento, raça, grau de sangue, pelagem e pai e mãe com os registros deles.
2. Trazer as **ADTs** em que o criador é comprador e ligá-las aos arremates e às compras de animais. Uma ADT sem compra correspondente vira aviso.
3. Gerar a **CDC** a partir das coberturas já lançadas (IA, IATF, monta e TE), validar na ABCZ, enviar com um clique e acompanhar o protocolo até o fim.
4. Na mesma linha, a **CDN** (partos) e a **CDM** (baixas por morte).
5. Mostrar o que está **pendente ou perto do prazo**, para nenhuma comunicação vencer.

## Fora do objetivo

- Pesagens do PMGZ, avaliações genéticas e a inscrição no PMGZ Comercial (depois, com o mesmo canal).
- Outras associações (Girolando, ABCGIL), que têm sistemas próprios.
- Pedido de registro, inspeção de RGD e emissão de certificados: continuam na ABCZ.

## O que não pode acontecer

- **Nada é enviado à ABCZ sem o clique do usuário** em "Enviar". A geração e a pré-validação podem ser automáticas; o envio, não.
- A senha da ABCZ nunca aparece em tela, log, auditoria ou mensagem de erro. Fica cifrada no banco e só é decifrada no momento da chamada.
- Credenciais de um criador nunca são usadas para animais de outro criador ou de outro sítio.
- Dado vindo da ABCZ não sobrescreve sem aviso o que o usuário lançou: divergências viram "conferir", como na caixa de arremates.
- Sem credenciamento ou com a ABCZ fora do ar, o sistema continua funcionando: a comunicação fica "não enviada" com o motivo.

## Abordagens consideradas

| Abordagem | Como | Prós | Contras |
|---|---|---|---|
| **A. Serviço oficial (Eletro)** ✅ | Credenciar o sistema, guardar as credenciais de cada criador e chamar o SOAP pelo servidor | Oficial, cobre consulta, ADT e envio, com protocolo e pendências | Depende de credenciamento, do termo em cartório de cada criador e do formato do XML |
| **B. Arquivo do PRODUZ** (interina) | O criador exporta do PRODUZ (Exportar genealogia ou Exportar para leilão) e importa no Fazendinha | Funciona já, sem credenciamento | Só traz dados; não envia comunicações; é manual |
| **C. Consulta pública do zebu.org.br** (ponte) | Busca sob demanda do PDF da Consulta Individual por RGN, como o MeuBoi faz | Funciona já, sem credenciamento; traz genealogia de 3 gerações e eficiência reprodutiva | Só animais publicados; pode mudar sem aviso; não traz ADT nem envia nada |

**Escolha: A**, com B e C como ponte até o credenciamento sair. C é só sob demanda (botão "Buscar na ABCZ"), nunca varredura.

## Experiência do usuário

- **Configuração** (Pecuária → Configurações → ABCZ, por sítio): código do criador, código da fazenda na ABCZ (normalmente "1"), login e senha da ABCZ e a data da autorização para terceiros. O botão **Testar conexão** chama uma consulta simples e mostra o nome do criador e da fazenda que a ABCZ devolve.
- **Ficha do animal:** campo **Registro ABCZ** (série + RGN ou RGD) com o botão **Buscar na ABCZ**, que preenche o cadastro e a genealogia e marca o que divergir do que já estava lançado.
- **Comunicações ABCZ** (lista por sítio): CDC, CDN e CDM geradas a partir dos lançamentos, com a situação de cada uma: *para enviar*, *com pendências*, *enviada*, *processada*, *rejeitada*. Mostra o prazo e destaca as que estão perto de vencer. Selecionar várias e **Enviar** faz a pré-validação, mostra as pendências da ABCZ e só envia as que passaram.
- **Leilões → Arremates:** ADTs recebidas aparecem ao lado da compra correspondente ("ADT 12345 confirmada"). ADT sem compra aparece em **Para conferir**.

## Funcionamento

1. **Credenciais:** `ABCZ_SOFTWARE_CODIGO` em variável de ambiente, fornecido pela ABCZ. As credenciais de cada criador ficam no banco, com a senha cifrada (AES-GCM, chave em secret do Worker).
2. **Cliente SOAP:** módulo `server/src/services/abcz/` com um cliente pequeno: monta o envelope SOAP 1.1, faz `fetch` com timeout curto e lê a resposta com o parser XML que o piloto de leilões já usa (`@xmldom/xmldom`). Sem novas tentativas automáticas no envio; consultas podem tentar de novo uma vez.
3. **Tabelas:** raças, graus de sangue, pelagens e causas de morte sincronizadas uma vez por semana pelo cron do Worker. A raça do Fazendinha ganha a sigla ABCZ correspondente.
4. **Consulta de animal:** sob demanda, pelo botão. O resultado é guardado com a data da consulta, e o cadastro só muda depois da confirmação do usuário.
5. **ADTs:** o cron, uma vez por dia, lista as ADTs do mês corrente e do anterior para cada criador configurado e busca as novas. A ligação com a compra usa série + RGN do animal, data de posse e transmitente (vendedor).
6. **Comunicações:** quando um fato elegível é lançado (cobertura, parto, baixa por morte) de um animal com registro ABCZ, o sistema gera a comunicação correspondente como *para enviar*. Anular o fato antes do envio cancela a comunicação; depois do envio, gera um aviso para corrigir na ABCZ.
7. **Envio:** `SolicitarIdentificadorPassandoSoftware` com o lote → `VerificarDocumentoOnline` para cada documento → `EnviarDocumento` para os que passaram → `BuscarProtocolo` pelo cron até o processamento terminar. Pendências e inconsistências da ABCZ ficam guardadas e aparecem na lista.

### Mapeamento inicial

| ABCZ | Fazendinha | Observação |
|---|---|---|
| Série + RGN / RGD, raça, grau de sangue, sexo | `RegistroGenealogicoAnimal` (hoje `ABCZ:RGD:SERIE:NUMERO`), `Animal.sexo`, composição racial | O registro precisa ganhar campos separados (série, RGN, RGD, sigla da raça, grau de sangue) |
| Pai e mãe | `Animal.pai/mae` ou `paiExterno/maeExterna` (`GenitorExterno.codigo`) | Genitor de fora guarda o registro em `codigo` |
| CDC: tipo de serviço, data, touro, matriz, receptora | `TentativaReprodutiva`: `tipo` (IA, IATF, COBERTURA, TE), `data`, `touroId`/`touroExternoId`, material genético (sêmen ou embrião, com touro e doadora) | O de-para dos tipos (IA, monta controlada, monta com vários touros, TE, FIV) vem do layout da ABCZ |
| CDN: nascimento, mãe, pai, CDC de origem | `PartoAnimal` + cria + gestação ligada à tentativa | A CDN referencia a CDC que originou a gestação |
| CDM: data e causa | `BaixaAnimal` com motivo MORTE | Causa conforme `PesquisarCausasMorte` |
| ADT: transmitente, data de posse, animais | `ArremateLeilao` e compra de animais no Financeiro | Liga pelo registro do animal e pela data |

## Modelo de dados (rascunho)

- `CredencialAbcz`: `propriedadeId`, `criadorCodigo`, `fazendaCodigo`, `login`, `senhaCifrada`, `autorizadoTerceirosEm`, `verificadoEm`, `ativo`.
- `RegistroAbczAnimal` (evolução de `RegistroGenealogicoAnimal`): `animalId` ou `genitorExternoId`, `serie`, `rgn`, `rgd`, `racaSigla`, `grauSangueSigla`, `consultadoEm`, `dadosAbcz` (Json).
- `ComunicacaoAbcz`: `tipo` (CDC, CDN, CDM), `propriedadeId`, origem (tentativa, parto ou baixa), `situacao`, `prazo`, `documentoXml`, `identificadorLote`, `retorno` (Json com pendências e protocolo), `enviadoEm/Por`.
- `AdtAbcz`: `numero`, `credencialId`, `transmitente`, `dataPosse`, `situacao`, `animais` (Json), ligação opcional a `ArremateLeilao` e à operação de compra.

## Segurança e privacidade

- A senha da ABCZ é uma credencial de terceiro guardada **com autorização formal do criador** (o termo da própria ABCZ). Cifrada no banco, nunca devolvida pela API do Fazendinha; a tela mostra só "senha cadastrada".
- Acesso à configuração exige `gerenciarAcessos`. Ver e enviar comunicações exige a área pecuária e `lancar`.
- Cada envio e cada consulta com credencial do criador gera auditoria (quem, quando, qual animal), sem o conteúdo da senha.
- Dados pessoais de transmitentes nas ADTs seguem a mesma regra dos documentos de arremate (LGPD).

## Entregas

0. **Credenciamento** (fora do código): pedido à ABCZ, código de software, layouts e ambiente de homologação.
1. **Consultas:** cliente SOAP, tabelas, configuração por sítio, **Buscar na ABCZ** na ficha do animal e campos de registro separados.
2. **ADTs:** sincronização diária e ligação com arremates e compras.
3. **CDC:** geração a partir das coberturas, lista de comunicações, pré-validação, envio e protocolo, com alerta de prazo.
4. **CDN e CDM** no mesmo fluxo.
5. **Depois:** pesagens e PMGZ Comercial.

Até a entrega 1, a importação do arquivo do PRODUZ (abordagem B) preenche os registros.

## Perguntas para a ABCZ

Estão no [pedido de credenciamento](abcz-pedido-credenciamento.md): layouts dos XMLs, homologação, prazos que a validação aplica, limites de uso, custos e o modelo do termo para o criador.

## Para confirmar com o cliente

- Quais criadores (códigos ABCZ) e fazendas ele usa, e se já tem o termo de comunicação por terceiros com outro software (IDEAGRI, por exemplo).
- Se hoje comunica pelo site da ABCZ, pelo PRODUZ ou por outro sistema, e quais comunicações dão mais trabalho.
- Se participa do PMGZ (pesagens).

## Fontes

- Serviço Eletro da ABCZ: <https://www.abczstat.com.br/softwareterceiros/eletro.asmx> (lista de operações e WSDL, consultados em 01/12/2026).
- IDEAGRI, comunicação online com a ABCZ: <https://centralderecursos.ideagri.com.br/posts/comunicacao-online-com-a-abcz-conheca-a-rotina-etapa-1-3> (autorização e termo em cartório; campos do criador).
- ABCZ, comunicações eletrônicas (CDN, CDC, CDM, ADT): <https://www.abcz.org.br/noticias/noticia/19362/abcz-promove-palestras-gratuitas-de-comunicacoes-eletronicas>.
- Manual do PRODUZ, CDC: <https://abcz.org.br/common/uploads/produz/3507.pdf>.
- Consulta Individual: <https://zebu.org.br/ConsultaIndividual>.
