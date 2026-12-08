-- Com o estoque único a fazenda opera como uma só: todo sítio usa o modo Gastos.
UPDATE public."Propriedade"
SET "modoFinanceiro" = 'GASTOS'
WHERE "modoFinanceiro" = 'CONTAS'
  AND EXISTS (SELECT 1 FROM public."ConfiguracaoEstoque" WHERE id = 1 AND modo = 'UNICO');
