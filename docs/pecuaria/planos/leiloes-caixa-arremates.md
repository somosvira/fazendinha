# Especificação: caixa de arremates (entrada automática por e-mail e documento)

Status: proposta de 01/12/2026, para revisão. O mockup v1 está em [docs/design/leiloes-caixa/mockup-v1](../../design/leiloes-caixa/mockup-v1/README.md), aguardando aprovação. Sem implementação. Parte da [estratégia de captação](leiloes-mercado.md#estratégia-recomendada) (forma A). O destino dos dados é o fluxo já entregue em [Registrar arremate](condominio-leilao.md) (PR #461).

## Por que

O cliente arremata em várias casas, cada uma com um formato. Hoje, contrato, nota de leilão e boletos chegam no e-mail dele, e alguém precisa digitar tudo. O objetivo é que **o arremate apareça sozinho no Fazendinha para conferir**, sem digitação e sem depender de parceria com as casas. A maioria dos clientes usa **Gmail** (decisão de 01/12/2026).

## Objetivos

1. Cada instalação tem um **endereço de arremates**. O que chega nele vira documento guardado e, quando possível, uma **proposta de arremate** "Para conferir".
2. O cliente configura o encaminhamento do Gmail **guiado pela própria tela do Fazendinha**, que inclusive mostra o código de confirmação que o Gmail envia.
3. O mesmo fluxo aceita **upload manual** (PDF ou foto) para quem não quer configurar e-mail.
4. Na conferência, o cliente abre **Registrar arremate já preenchido**, com a origem de cada campo. Ao registrar, os documentos ficam anexados à compra no Financeiro (isso resolve o anexo da nota, que ficou de fora do PR #461).
5. **Boletos** que chegam depois são ligados às parcelas do arremate, e divergências de valor ou vencimento são apontadas.

## Fora do objetivo

- Conectar o Gmail por OAuth. Fica para depois, porque exige verificação do Google com auditoria de segurança anual.
- WhatsApp, que segue suspenso pelas flags.
- Extensão do Chrome (forma B), leitores de catálogo novos (forma D) e DDA (forma F).
- **Registrar sem conferência.** Nada vira compra, animal ou condomínio sem o clique do usuário.

## O que não pode acontecer

- Um e-mail qualquer (spam, golpe, alguém que descobriu o endereço) criar algo no Financeiro ou no Rebanho.
- O texto do documento dar ordens à IA. O conteúdo do e-mail é dado, nunca instrução.
- O mesmo arremate entrar duas vezes, porque chegou carta, nota e e-mail de confirmação.
- Perder o documento original. Ele fica guardado como evidência, com hash.

## Abordagens consideradas

| | Abordagem | Prós | Contras |
|---|---|---|---|
| **1** | **Cloudflare Email Routing + Email Worker**: handler `email()` no Worker atual, com domínio "pega-tudo" | Mesma infraestrutura e o mesmo deploy, sem fornecedor novo; limite de 25 MiB por mensagem | Só funciona no Worker. Em desenvolvimento local precisa de um simulador |
| 2 | Serviço de entrada de terceiros (Postmark, SendGrid, Mailgun) com webhook | Desenvolvimento local mais fácil | Fornecedor e custo novos, e dados de cliente passando por terceiros |
| 3 | Gmail por OAuth (ler a caixa do cliente) | Zero configuração no Gmail e histórico antigo | Escopo restrito: verificação mais auditoria anual paga. Fica para uma fase posterior |

**Escolha: 1.** A 2 traz fornecedor e custo novos sem ganho real. A 3 vem depois, quando o volume justificar a verificação do Google.

## Experiência do usuário

### Configurar (Leilões → Receber por e-mail)

```
Receber arremates por e-mail
──────────────────────────────────────────────────────────────
Seu endereço   arremates-7k3q9x@leiloes.<dominio>     [Copiar]

1. No Gmail: Configurações → Encaminhamento e POP/IMAP → Adicionar
   endereço de encaminhamento → cole o endereço acima.
2. Código de confirmação do Gmail:  ▸ 482 913 607  (recebido às 14:02)  [Copiar]
3. Crie o filtro com este texto (casas que você marcou):
   from:(programaleiloes.com OR conectleiloes.com.br OR centralleiloes.com.br)
   → "Encaminhar para" o endereço acima.                       [Copiar]

Casas que você usa   [x] Programa  [x] Connect  [x] Central  [ ] MF  [+ outra]
Também aceitar de    seu-email@gmail.com   (para encaminhar à mão)
Situação             ● Funcionando · último e-mail recebido hoje às 14:05
──────────────────────────────────────────────────────────────
Ou envie o documento:  [Enviar PDF ou foto]
```

Os itens 1 a 3 são o passo a passo com imagens. O item 2 aparece sozinho quando o e-mail de confirmação do Gmail chega ao endereço. O texto do filtro é montado a partir das casas marcadas. Os domínios ficam num cadastro editável, já preenchido com as casas do [estudo de mercado](leiloes-mercado.md).

### Conferir (Leilões → Arremates e vendas)

- No topo, a seção **"Para conferir (n)"**, uma linha por proposta: casa, leilão, lote, animal, nota cheia e quando chegou.
- Ao abrir, aparece **Registrar arremate já preenchido**. Cada campo tem uma etiqueta discreta: "lido do documento", "do catálogo" ou "faltando". Ao lado, o documento original para comparar (PDF ou imagem).
- Ações: **Registrar arremate** (o fluxo atual) ou **Descartar** (com motivo: "não é arremate", "duplicado", "de outra pessoa").
- **Sítio:** o e-mail chega para a instalação inteira. A proposta vem com o sítio principal sugerido, e o usuário escolhe outro na conferência. Na visão "Consolidado", a seção mostra as propostas de todos os sítios.
- Propostas que não conseguem nem identificar o leilão viram "Documento recebido, não foi possível ler", com o arquivo e um botão para registrar à mão.

O desenho final sai do mockup, que precisa de aprovação antes do código, como manda o AGENTS.md.

## Funcionamento

```
Gmail do cliente ──encaminha──▶ arremates-<token>@leiloes.<dominio>
                                        │  Email Routing (pega-tudo)
                                        ▼
                         Worker.email(): confere token, remetente e tamanho
                                        │  grava o .eml bruto no R2 e registra o e-mail
                                        ▼
                         cron de cada minuto (já existe): processa os pendentes
                                        │  separa anexos e corpo, classifica, extrai com IA
                                        ▼
                         proposta "Para conferir" (com deduplicação)
                                        │  usuário confere e registra
                                        ▼
                         registrarArremate (PR #461) + documentos anexados à operação
```

1. **Recebimento (`email()` no `server/src/worker.ts`):**
   - aceita só destinatários `arremates-<token>@…` com token válido e ativo;
   - recusa mensagens acima de 25 MiB (`setReject`);
   - grava o MIME bruto no R2 (bucket de documentos), com hash, e cria o registro do e-mail;
   - não chama a IA aqui, para responder rápido e não perder e-mail.
2. **Processamento no cron atual (`scheduled`):**
   - pega os e-mails pendentes e separa corpo e anexos;
   - **e-mail de confirmação do Gmail** (remetente do Google, assunto de confirmação de encaminhamento): extrai o código e o link e mostra na tela de configuração;
   - **remetente fora da lista** (casas marcadas mais os e-mails do próprio cliente) fica como "ignorado", visível no histórico, sem chamar a IA;
   - cada anexo PDF ou imagem, mais o corpo do e-mail, vai para a **extração**.
3. **Extração por IA:**
   - usa a infraestrutura OpenAI já usada pelo assistente (`input_file` para PDF, `input_image` para foto);
   - usa **saída estruturada (JSON Schema)**, **sem ferramentas** e com instrução de tratar o conteúdo como dado;
   - o modelo é o de **menor custo compatível** com PDF e imagem (`OPENAI_MODEL`, hoje `gpt-5-nano`), conferido nos preços oficiais na implementação, **sem fallback automático para modelo mais caro** (política do AGENTS.md);
   - limites por documento: 10 páginas e 5 MiB, ajustáveis;
   - o que passar dos limites fica como "não foi possível ler".
4. **Classificação e campos extraídos:** tipo do documento (contrato/nota de leilão, carta de arremate, boleto, confirmação ou outro) e os campos abaixo, cada um com uma **confiança** e o **trecho de origem**:
   - leilão: nome, data, lote, leiloeira (nome e CNPJ), vendedor, número da nota;
   - animal: nome, registro ABCZ, sexo, nascimento, RGN/RGD;
   - valores: lance por parcela, número de parcelas, comissão %, total;
   - compradores: nome, CPF/CNPJ e percentual. A carta de condomínio costuma listar todos; isso precisa ser confirmado com as amostras;
   - boleto: beneficiário, valor, vencimento, nosso número e linha digitável.
5. **Montagem da proposta:**
   - **Nós:** reconhecidos pelos CPF/CNPJ cadastrados na configuração ("documentos do comprador"). Os outros compradores viram **sócios**, ligados a parceiros pelo documento ou, se não houver, pelo nome. Os que não existirem são criados com um clique na conferência.
   - **Leiloeira:** ligada a um parceiro pelo CNPJ ou nome. Se não existir, é sugerida.
   - **Animal:** quando o piloto de catálogo (Programa, eRural) tiver o lote, completa registro e genealogia, com a origem "do catálogo".
   - **Deduplicação:** pela chave `leiloeira + data do leilão + lote`. Carta, nota e confirmação do mesmo arremate juntam documentos e campos numa única proposta. O campo de maior confiança vence, e um conflito é mostrado.
6. **Boletos:** ligados ao arremate já registrado pela leiloeira e pelo valor, com tolerância de centavos para o rateio, ou pela ordem dos vencimentos. A tela mostra "boleto da parcela 3 recebido". Divergência de valor ou data vira **aviso**, e **nunca altera compromissos sozinho**.

## Achado: o parcelamento real não é uniforme

Catálogos e regulamentos públicos (Embral, Leilonorte e o regulamento do SBA/Canal do Boi) mostram o padrão dos leilões de elite:

- o **lance é por parcela**, e o total é o lance vezes o número de parcelas;
- as parcelas vêm **em grupos**, por exemplo **"2 à vista + 2 em 30 dias + 2 em 60 + 2 em 90 + 2 em 120 + 20 mensais"** (30 parcelas);
- a **comissão de compra fica em torno de 8%**, paga à vista com a primeira parcela;
- há **reserva de domínio** até a quitação, inclusive sobre as crias;
- animais de alto valor às vezes são **vendidos por cotas**, em condomínio com os outros donos, e existe direito de preferência entre condôminos.

Consequência para o que já foi entregue (PR #461): "Registrar arremate" hoje gera parcelas iguais e periódicas (1ª parcela mais frequência). É preciso aceitar um **plano de parcelas em grupos** (`[{ quantidade, vencimento }]`). Ele vale para a extração e para o lançamento manual, e o rateio acumulado continua igual, aplicado parcela a parcela na ordem. A mudança fica registrada aqui e entra na entrega 1.

## Modelo de dados (rascunho)

- `CaixaArremates`:
  - token, ativo, domínios aceitos, e-mails do cliente aceitos e documentos do comprador (CPF/CNPJ);
  - último e-mail recebido;
  - último código de confirmação do Gmail (com validade).
- `EmailRecebidoArremate`:
  - de, para, assunto, `Message-ID` (único, para não processar duas vezes), resultado do SPF/DKIM pelo cabeçalho `Authentication-Results`, chave do .eml no R2, tamanho;
  - situação: `PENDENTE`, `PROCESSADO`, `IGNORADO`, `CONFIRMACAO_GMAIL` ou `ERRO`, mais o motivo.
- `DocumentoArremate`:
  - origem (`EMAIL` ou `UPLOAD`), e-mail de origem, nome, tipo MIME, tamanho, `sha256` (único), chave no R2;
  - tipo detectado e extração (JSON com campos, confiança e trecho de origem).
- `PropostaArremate`:
  - sítio, situação (`PARA_CONFERIR`, `REGISTRADA`, `DESCARTADA` ou `ILEGIVEL`), chave de deduplicação, campos consolidados, documentos;
  - arremate gerado, motivo do descarte, autoria e datas.
- Ao registrar, os `DocumentoArremate` viram `DocumentoFinanceiro` da operação. A mesma chave no R2 é referenciada, sem copiar.

## Segurança e privacidade

- **Endereço com token aleatório** (não adivinhável) e **troca de token** na tela, que invalida o anterior.
- **Lista de remetentes:** só os domínios das casas marcadas e os e-mails do próprio cliente geram proposta. O SPF/DKIM aparece na conferência. Falha de autenticação vira aviso visível, sem bloquear, porque encaminhamentos às vezes quebram o DKIM.
- **Nada é registrado sem conferência humana.** A proposta não tem efeito financeiro nem no rebanho.
- **IA isolada:** saída só em JSON validado por Zod, sem ferramentas, com o conteúdo marcado como não confiável. Campos fora do formato são descartados.
- **LGPD:** os documentos têm dados de terceiros (vendedor, outros sócios). A retenção dos e-mails ignorados e descartados é limitada (sugestão: 90 dias). Os documentos ligados a arremate seguem a retenção do Financeiro. O acesso fica restrito à área Leilões; os valores, a `verValores`.
- **Custo da IA:** limite de documentos por dia (configurável) e registro do consumo por documento.

## Desenvolvimento e testes

- O Email Worker só roda na Cloudflare. Localmente, uma rota **só de desenvolvimento** recebe um `.eml` e passa pelo mesmo caminho do `email()`, o mesmo padrão da "conferência simulada" do piloto.
- Testes:
  - unitários do parser de MIME (anexos, corpo em HTML ou texto, nomes com acento);
  - detecção da confirmação do Gmail;
  - deduplicação;
  - casamento de "nós" e sócios por documento;
  - casamento de boletos com rateio de centavos;
  - schema da extração, com recusa de formato inválido.
- **Amostras reais anonimizadas** do cliente viram _fixtures_ (os PDFs com dados trocados). A extração é avaliada contra elas antes de ligar em produção.

## Entregas

1. **Upload manual + extração + "Para conferir" + conferência** (testável sem e-mail; **implementada** na branch `claude/leiloes-caixa-arremates`, com o plano de parcelas em grupos): `DocumentoArremate`, `PropostaArremate`, extração, deduplicação e a tela preenchida. Os documentos anexados à compra fecham o item "anexo da nota".
2. **Endereço de arremates:** domínio no Email Routing, handler `email()`, tela de configuração guiada com o código do Gmail e o filtro gerado, e histórico de e-mails recebidos.
3. **Boletos:** ligação com as parcelas e avisos de divergência.
4. **Depois:** "Conectar Gmail" por OAuth (com a verificação do Google), WhatsApp quando a flag for liberada e lembrete pós-leilão pela agenda (forma E).

## Para confirmar com o cliente

1. **Amostras:** 3 a 5 documentos reais de casas diferentes, pelo menos um em condomínio, e um boleto.
2. A **carta de arremate de condomínio** lista todos os compradores com percentual, ou cada sócio recebe a própria?
3. Quais **CPF/CNPJ** identificam "nós" como comprador (produtor, empresa, condomínio rural)?
4. As casas mandam os documentos **por e-mail**, só pelo app ou site, ou entregam em papel no dia?

## Para o construtor decidir

- O domínio de entrada (`leiloes.<dominio>` ou outro) e o formato exato do token.
- A biblioteca de parse de MIME compatível com Workers (ex.: `postal-mime`), conferindo o tamanho do bundle.
- Os limites de páginas, tamanho e documentos por dia, a partir das amostras.
