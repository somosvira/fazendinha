# Plano da #405 · Buscar endereço de parceiro por CEP

Proposta para revisão · HOM-13 · [Issue #405](https://github.com/somosvira/fazendinha/issues/405)

## Situação atual

Em Configurações financeiras › Clientes e fornecedores, `FormParceiro` já oferece CEP, logradouro, número, complemento, bairro, cidade, UF e referência. O formulário e os schemas de parceiro normalizam e validam o CEP. A API salva esses campos no cadastro existente. A busca externa ainda precisa ser acrescentada ao fluxo.

## Proposta

- Usar a ação explícita **Buscar CEP** junto ao campo. Quem está digitando ou corrigindo um endereço pode continuar com o preenchimento manual e salvar mesmo quando o serviço estiver indisponível.
- Propor o ViaCEP como fonte inicial. O contrato documenta oito dígitos, resposta `400` para formato inválido e um indicador `erro` para CEP inexistente. A consulta enviaria apenas o CEP à origem fixa por meio da API do Fazendinha. Aplicar prazo curto, limitar chamadas e validar a resposta. [Documentação do ViaCEP](https://viacep.com.br/)
- Preencher logradouro, bairro, cidade e UF quando os campos estiverem vazios e vierem na resposta. Em edição de endereço já preenchido, indicar os valores divergentes e pedir confirmação antes de substituí-los. Preservar número, complemento e referência, inclusive em CEP geral de município.
- Distinguir carregamento, CEP inválido, CEP inexistente, resultado parcial e falha de serviço. Se o CEP mudar, o modal fechar ou outra consulta assumir a vez, descartar a resposta anterior. Uma edição manual feita durante a consulta continua valendo.

## Sequência proposta

1. Conferir o fluxo atual de criação e edição. Preparar o mockup para aprovação com endereço vazio, endereço já preenchido, CEP geral e falha. Reutilizar os componentes de campo, feedback e foco do `PainelCadastro`.
2. Após o aceite, criar leitura sob a área Financeiro e a permissão `lancar` já exigida no cadastro de parceiros. Validar o parâmetro com Zod e devolver somente os campos de endereço necessários. Usar o padrão de erros da rota e um adapter testável para tratar timeout, resposta inesperada e indisponibilidade.
3. Integrar ao `FormParceiro`. A consulta altera apenas o rascunho. A gravação e a auditoria continuam pelas rotas de parceiro e pelos campos já existentes. Conferir a ficha exata de parceiro pela busca global, cujos destinos e permissões seguem os atuais.
4. Atualizar as instruções de uso de parceiros no manual após a confirmação do comportamento.

## Validação prevista

- Servidor com resposta simulada para CEP válido, genérico, inexistente, malformado, timeout e retorno incompleto. Conferir autenticação, área e permissão. Exercitar os testes sem dependência do serviço externo.
- Formulário com resposta atrasada, edição durante a busca, confirmação de divergências, fechamento do modal e salvamento manual após falha.
- Navegador em desktop e celular. Criar e editar parceiro fictício, consultar um CEP geral, testar falha, salvar manualmente e reabrir a ficha pela busca global.

## Relações

- A [#383](https://github.com/somosvira/fazendinha/issues/383) e o [PR #443](https://github.com/somosvira/fazendinha/pull/443) mexem no mesmo formulário. Integrar sobre a versão mais recente de `FormParceiro` e reaproveitar seus estados de validação.
- Pontos de partida no código. [FormParceiro](../../client/src/financeiro/FormParceiro.tsx) · [Rotas financeiras](../../server/src/routes/financeiro.ts) · [Schemas de cadastro](../../server/src/services/financeiro/schemas.ts) · [Busca global](../busca-global.md)
