# Carga privada do catálogo operacional

Importação assistida dos produtos da fazenda em STG. O material privado fica na pasta da execução, fora do repositório. As referências públicas novas seguem pela migration de expansão. A criação de material genético segue o arquivo [genetica.md](genetica.md).

## Entradas

- `previa-operacional.csv`, `previa-genetica.csv` e `produtos-com-evidencia-de-uso.csv` da rodada aprovada.
- `snapshot-operacional-stg.json` obtido em leitura antes da expansão. Use `snapshot.sql` no projeto, branch e banco STG explícitos, com saída `psql -XAt`. Preserve esse snapshot após a expansão. Ele fixa as 2.583 chaves e IDs de referência, 37 produtos preexistentes, seus vínculos de origem, categorias, centros e usuários ativos para a auditoria.
- `notas-operacionais.json` com `arquivoSha256` da cópia de origem e `porCodigo` por `CDPRODUTO`. Cada linha de `NOTAITEM` conserva ID do item/nota, tipo E/S, unidade do SKU em `PRODUTO`, quantidade, conta de `CONTAGERENCIAL` e indicadores de estoque e patrimônio. A comparação exige que o número de entradas e saídas coincida com o CSV de evidências.
- `decisoes-operacionais.json` com a chave `privados`, indexada pelo código da origem. Informe `motivo` em cada decisão e `categoria`, `unidade` e `servico` quando houver cadastro. `provaUnidade` documenta uma equivalência comprovada caso a unidade divirja da fonte. `centro` é opcional quando há evidência para associá-lo ao produto. O responsável seleciona centro na operação quando a origem não sustenta um padrão.

A carga usa o vínculo `IDEAGRI:FAZENDA:777 / PRODUTO / CDPRODUTO` em `VinculoImportacaoPecuaria` para os 37 existentes e para os novos privados. As quatro associações aproveitam esses IDs por código e só alteram o vínculo com a referência, a indicação da origem do nome e o timestamp. Um homônimo sem vínculo explícito interrompe o lote. Os outros 33 recebem recibo de preservação, sem atualização no produto.

O cadastro privado inicial tem uso operacional sanitário, nutricional e genético desabilitado. Isso permite comprar e classificar o item comercial sem deduzir carências, dose, formulação ou identidade genética. Serviços usam o atributo próprio e o centro se informado na decisão. A categoria autorizada **A classificar** é criada no primeiro lote que precisar dela, sem grupo nem flags de uso. A carga aceita reclassificações posteriores para uma categoria ativa e as mostra no verificador.

## Gerar e conferir a prévia

```sh
umask 077
python3 server/prisma/import-stg/catalogo-operacional/preparar.py \
  --entrada "$PASTA_PRIVADA" --saida "$PASTA_NOVA_DA_EXECUCAO" --autor "$AUTORIA_TECNICA" --tamanho-lote 200
```

Os arquivos `resumo.sql`, `verificar-todos.sql` e `verificar-NNN.sql` são consultas de leitura. Rode `resumo.sql` no destino antes da escrita. Confirme que a fila que exige escrita esteja `APTO` e confira as pendências e a genética pelo manifesto. Produtos ou vínculos que mudaram desde a leitura pedem reconciliação da chave afetada.

## Ensaiar, executar e retomar

1. Confirme projeto, branch, timeline, banco e autoria técnica em STG. Informe `--usuario-id` somente quando existir um usuário autenticado e identificado para executar a carga. Sem esse usuário, a autoria técnica completa fica no recibo. Use a conexão direta. As migrations de catálogo e serviço devem estar aplicadas primeiro. A escrita exige 10.120 referências DADOS000 e sete DADOS777 ativas e confere a impressão dos registros congelados.
2. Para ensaio integral, inicie `BEGIN` em uma sessão psql, inclua todos os `aplicar-NNN.sql` em ordem, execute os mesmos lotes uma segunda vez e termine com `ROLLBACK`. Use `ON_ERROR_STOP`. Confira os avisos de criação, conciliação e reexecução. Só os produtos, seus vínculos, a categoria autorizada e a auditoria entram na carga. Compare a situação de itens, movimentos, partidas e compromissos com a linha de base.
3. Para aplicar, execute os `aplicar-NNN.sql` em ordem com `psql -X -v ON_ERROR_STOP=1 -f` ou como um bloco por chamada no conector. Cada arquivo é uma transação por si mesmo. Um erro desfaz a categoria, os produtos, os vínculos e os recibos daquele lote. A retomada usa o mesmo manifesto e pode reenviar os lotes concluídos.
4. Execute `resumo.sql` e exporte `verificar-todos.sql` (ou os arquivos menores) para o recibo privado, incluindo chaves pendentes, autor e IDs. Reexecute e confirme zero novas criações. Edição de unidade, vínculo ou categoria incompatível aparece como divergência e exige conferência. A sentinela conserva o status histórico e deve permanecer sem vínculo comercial.
5. Em caso de necessidade de reversão após compromisso, use os recibos e registros anteriores para revisar cada chave. Verifique movimentos, itens financeiros e fatos de domínio já vinculados antes de decidir uma correção pontual. O executor de carga é aditivo e não oferece remoção em lote.

## Ensaio automatizado

`python3 server/prisma/import-stg/catalogo-operacional/testar_local.py --concorrencia` roda no PostgreSQL local `fazendinha_seedatev3`. As fixtures de carga, interrupção, reenvio e reclassificação são revertidas. O caso concorrente cria registros exclusivamente de teste, põe o comando normal de adoção e a carga em sessões diferentes, confere a convergência para um único ID e remove as fixtures. O fluxo de CI executa o mesmo ensaio sobre o banco da seed.
