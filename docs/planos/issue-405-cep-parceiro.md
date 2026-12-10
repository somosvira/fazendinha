# Plano da #405 · Buscar endereço de parceiro por CEP

Mockup aprovado: CEP editável com sugestões durante a digitação. Ao escolher uma sugestão, o formulário substitui logradouro, bairro, cidade e UF quando fornecidos, preservando campos ausentes, número, complemento e referência. O endereço continua editável e pode ser preenchido manualmente.

Entre cinco e sete dígitos, as sugestões vêm dos endereços de parceiros já cadastrados no Financeiro, inclusive inativos, sem nomes ou identificadores. Essa cobertura é local e não representa todos os CEPs do país. Com oito dígitos, o ViaCEP é consultado uma vez para o CEP completo. A consulta envia somente o CEP à origem fixa, pela API, sob a permissão Financeiro `lancar`. Erros e ausência de resultado não impedem o cadastro. A consulta não grava dados; a gravação permanece no cadastro de parceiro.

A mudança não altera navegação, destinos ou fontes da busca global. A ficha do parceiro permanece o destino existente. A revisão manual em desktop e celular e a homologação são etapas separadas dos testes automatizados.
