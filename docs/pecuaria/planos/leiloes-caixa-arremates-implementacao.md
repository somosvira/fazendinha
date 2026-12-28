# Caixa de arremates, entrega 1: plano de implementação

> Execução: superpowers:executing-plans, com TDD em cada tarefa.

**Objetivo:** o usuário envia o PDF ou a foto de um documento de arremate. O sistema guarda o arquivo, lê com IA e cria uma proposta "Para conferir". A conferência abre "Registrar arremate" preenchido, e ao registrar os documentos ficam anexados à compra. Inclui o **plano de parcelas em grupos** (2+2+2+2+2+20).

**Spec:** [leiloes-caixa-arremates.md](leiloes-caixa-arremates.md) (entrega 1). **Mockup aprovado:** [mockup-v1](../../design/leiloes-caixa/mockup-v1/README.md). **Base:** branch `claude/leiloes-caixa-arremates`, empilhada sobre `claude/leiloes-condominio` (PR #461).

## Restrições globais

- Nada vira compra, animal ou condomínio sem o clique em "Registrar arremate". A proposta não tem efeito financeiro.
- IA: o cliente OpenAI vem de `env.OPENAI_API_KEY`, com o modelo `env.OPENAI_MODEL` (o mais barato compatível), saída por JSON Schema estrito validada com Zod, sem ferramentas, sem novas tentativas automáticas e sem fallback para modelo mais caro. Sem chave, o documento é guardado e a proposta fica como `ILEGIVEL` com o motivo "Leitura automática indisponível".
- Arquivos: PDF, JPG, PNG ou WEBP de até 10 MB, guardados no R2 (`getStorage`) com `sha256` único. O mesmo arquivo enviado de novo devolve a proposta existente.
- O conteúdo do documento é **dado, nunca instrução**.
- Área `leiloes`. Enviar, descartar e registrar exigem `lancar`. Os valores exigem `verValores`.

## Tarefas

1. **Plano de parcelas em grupos:**
   - `pagamento.grupos?: { quantidade, vencimento }[]`, cuja soma tem de ser igual a `lance.parcelas`. Com grupos, `primeiroVencimento` e `frequencia` ficam dispensados;
   - `planejarArremate` expande os grupos na ordem;
   - no cliente, um botão "Plano em grupos" com o preset "2 à vista + 2/30 + 2/60 + 2/90 + 2/120 + 20 mensais" a partir da data do leilão, editável.
   - Testes: rateio igual sobre a expansão, recusa quando a soma não bate e o preset.
2. **Modelos e migration:**
   - `DocumentoArremate` (sha256 e storageKey únicos, extração em JSON, erro de leitura);
   - `PropostaArremate` (situação `PARA_CONFERIR`, `REGISTRADA`, `DESCARTADA` ou `ILEGIVEL`; chave de deduplicação; campos em JSON; arremate gerado);
   - `ConfiguracaoLeiloes` (CPF/CNPJ de "nós").
   - Índice único parcial na chave de deduplicação para as propostas `PARA_CONFERIR`.
3. **Leitura e consolidação** (`services/leiloes/leitura.ts` e `leitura.calc.ts`):
   - `extrairDocumento` (OpenAI) devolve `ExtracaoDocumento`;
   - `consolidarProposta(extracoes, contexto)` é pura e liga nós, sócios e leiloeira por documento ou nome;
   - define origem e confiança por campo, a chave `leiloeira+data+lote` e os conflitos entre documentos.
   - Testes da função pura e da validação do JSON com recusa de formato inválido.
4. **Rotas:**
   - `POST /leiloes/documentos` (multipart);
   - `GET /leiloes/propostas` e `GET /leiloes/propostas/:id`;
   - `GET /leiloes/documentos/:id/arquivo` (redireciona para um link assinado);
   - `POST /leiloes/propostas/:id/descartar`;
   - `POST /leiloes/arremates` com `propostaId` opcional, que marca `REGISTRADA` e cria `DocumentoFinanceiro` da operação na mesma transação;
   - `GET/PUT /leiloes/configuracao`.
5. **Cliente:**
   - seção **Para conferir** e **Enviar documento** em Arremates e vendas;
   - página **Conferir** (`/leiloes/arremates/conferir/:id`): documento ao lado, "Registrar arremate" preenchido com etiquetas de origem e pendências, e "Descartar…";
   - CPF/CNPJ de "nós" na configuração.
6. **Verificação:**
   - suítes e `tsc`, nos dois lados, e build;
   - teste manual com upload, mostrando a leitura indisponível quando não há chave;
   - revisão e commit.

## Fora desta entrega

Endereço de e-mail e handler `email()` (entrega 2), boletos (entrega 3) e "Conectar Gmail".
