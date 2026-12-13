# Carga privada do catálogo genético em staging

O manifesto privado declara a versão, o SHA-256 da prévia e do arquivo de origem, o autor da conciliação e o destino. Cada código recebe uma decisão de cadastro em dose, conferência comercial em unidade, revisão ou preservação histórica. O manifesto registra os IDs de genitores, materiais e raças reaproveitados e a composição em 64 avos. Identificação e homônimos são conferidos antes da geração.

O comando abaixo gera os SQLs e o corpo da transação do Neon a partir de um manifesto revisado. Use os caminhos absolutos de arquivos privados fora do repositório. Consulte a estrutura em `genetica-manifesto.ts`.

```sh
pnpm --filter rionovo-server exec tsx prisma/import-stg/catalogo-operacional/genetica-cli.ts \
  /caminho/privado/manifesto.json /caminho/privado/saida-nova
```

1. Confira projeto, branch e endpoint antes de enviar o SQL. Abra `previa-genetica.sql` em leitura. O banco, endpoint, tenant e timeline são verificados pelo próprio SQL, junto com categoria, raças, vínculos e candidatos encontrados. Revise qualquer bloqueio e rode a prévia novamente após corrigir o manifesto.
2. Rode o conteúdo de `transacao-genetica.json` em uma transação do Neon no destino declarado. O equivalente em `psql` é executar `executar-genetica.sql` com `-X -v ON_ERROR_STOP=1`. A transação repete a conferência depois de adquirir as travas. A validação posterior verifica os vínculos e os recibos antes da confirmação. Em caso de bloqueio ou espera pela aplicação, a transação falha inteira. A mesma entrada pode ser reenviada depois de uma nova conferência.
3. Leia `recibo-genetica.sql` após confirmar a transação. Cada linha aplicada informa os IDs do genitor, material e produto, sua chave, a decisão e a evidência. A carga grava o vínculo de origem em `VinculoImportacaoPecuaria` e o recibo em `AuditoriaPecuaria`. A autoria técnica fica no recibo. Quando existe uma conta autorizada para a operação, informe seu ID no manifesto. A conciliação comercial em unidade é de responsabilidade da carga operacional.

O reenvio idêntico recupera o recibo e confere os mesmos IDs. Em caso de mudança ou divergência, use as chaves do recibo para revisar o estado do cadastro e seus usos antes de corrigir dados. Confira itens financeiros, movimentos de estoque, partidas, tentativas e pedigree antes de editar qualquer destino já usado. Os recortes classificados como revisão ou histórico aparecem na prévia sem gerar cadastros. Para o marcador histórico, mantenha no manifesto os IDs dos pedigrees e tentativas, o cadastro legado e a impressão do vínculo de origem. A execução confere essa trilha antes e depois de gravar os códigos aprovados. A carga não altera saldos, lotes, compras ou IA históricas.

O teste de integração usa fixtures sintéticas e é executado pelo CI externo no banco efêmero. O cenário cobre interrupção, retomada, reaproveitamento de material e reenvio dos mesmos IDs.
