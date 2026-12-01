# Rascunho: pedido de credenciamento na ABCZ

> Rascunho para enviar à ABCZ (Tecnologia da Informação e Serviço de Registro Genealógico, SRGRZ). Preencha o que está entre colchetes antes de enviar. Contexto técnico na [spec da integração](abcz-integracao.md).
>
> **Para quem:** ABCZ, Uberaba (MG), telefone (34) 3319-3900. Pergunte na central qual é o e-mail da área de TI ou de softwares de terceiros; o mesmo texto serve para o formulário de contato do site.

---

**Assunto:** Pedido de credenciamento de software para comunicações eletrônicas (serviço Eletro)

Prezados,

Somos a [razão social], CNPJ [CNPJ], responsável pelo [nome do produto], um sistema de gestão de fazendas usado por criadores de gado, com módulos de rebanho, reprodução (IA, IATF, monta e transferência de embriões), partos, baixas, compras em leilão e financeiro.

Alguns dos nossos clientes são criadores de zebuínos registrados na ABCZ. Hoje eles lançam coberturas, nascimentos e mortes no nosso sistema e depois repetem tudo no site da ABCZ ou no PRODUZ. Gostaríamos de oferecer a comunicação eletrônica diretamente pelo sistema, como outros softwares de terceiros já fazem, sempre com a autorização formal de cada criador conforme o procedimento da ABCZ.

Identificamos o serviço Eletro (`https://www.abczstat.com.br/softwareterceiros/eletro.asmx`) e pedimos:

1. **Credenciamento** do [nome do produto] como software de terceiros e o respectivo **código de software**.
2. A **documentação dos layouts** do `lote_xml` e do `documento_xml` para:
   - Comunicação de Cobrição (CDC), com os tipos de serviço aceitos (IA, monta controlada, monta com mais de um touro, TE e FIV);
   - Comunicação de Nascimento (CDN);
   - Comunicação de Morte (CDM);
   - pesagens, se aplicável.
3. Um **ambiente de homologação** (ou criador de teste) para validarmos os envios antes de usar dados reais.
4. As **regras que a validação aplica**: prazos de cada comunicação, situações que geram pendência e o significado dos códigos de retorno de `EnviarDocumento` e de `BuscarProtocolo`.
5. **Limites de uso** recomendados (consultas e envios por minuto ou por dia) e eventuais **custos** do credenciamento ou do uso do serviço.
6. O **modelo do termo de comunicação por terceiros** que o criador precisa assinar e registrar em cartório, e como ele deve ser entregue à ABCZ.
7. Confirmação de que podemos usar as consultas de animal (`PesquisarAnimalSUI_GEN`, `PesquisarAnimalRGD_GEN`) e as de ADT (`BuscarListaDeAdtsNovo`, `BuscarADT`) para os animais dos criadores que nos autorizarem.

Nosso compromisso:

- nenhum envio à ABCZ acontece sem a ação do criador no sistema;
- as credenciais do criador ficam cifradas e só são usadas para os animais dele;
- cada consulta e cada envio ficam registrados para auditoria;
- seguimos as orientações da ABCZ sobre frequência de uso e tratamento de dados (LGPD).

Ficamos à disposição para uma conversa com a equipe técnica.

Atenciosamente,

[nome]
[cargo]
[razão social] · CNPJ [CNPJ]
[telefone] · [e-mail de contato da empresa]
[site]

---

## Antes de enviar

- Confirme o **nome do produto** como a ABCZ deve conhecê-lo (o app aparece como Terrano).
- Use o **e-mail da empresa** como contato, não um e-mail pessoal.
- Se um cliente já tiver o termo assinado com outro software, pergunte à ABCZ se o mesmo termo vale para um segundo sistema ou se precisa de outro.
