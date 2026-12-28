-- Intenções distintas podem ter a mesma data, contas, quantidade ou valor.
-- Somente o reenvio de uma mesma chave na mesma ação é único.
CREATE UNIQUE INDEX "AuditoriaFinanceira_transferencia_chave_unique"
  ON public."AuditoriaFinanceira" (("estadoPosterior" ->> 'chave'))
  WHERE entidade = 'TransacaoFinanceira' AND acao = 'TRANSFERENCIA_CONFIRMADA' AND ("estadoPosterior" ? 'chave');

CREATE UNIQUE INDEX "AuditoriaFinanceira_ajuste_contagem_chave_unique"
  ON public."AuditoriaFinanceira" (("estadoPosterior" ->> 'chave'))
  WHERE entidade = 'Operacao' AND acao = 'AJUSTE_CONTAGEM' AND ("estadoPosterior" ? 'chave');
