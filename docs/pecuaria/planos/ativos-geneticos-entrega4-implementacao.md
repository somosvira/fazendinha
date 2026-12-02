# Ativos de genética, entrega 4 (caixa de arremates lendo o tipo do lote): plano de implementação

> Execução: superpowers:executing-plans (inline), com TDD. Continua a [entrega 3b](ativos-geneticos-entrega3b-implementacao.md), na mesma branch e com as mesmas restrições. Spec: [ativos-geneticos.md](ativos-geneticos.md), seção "Arremate".

**Objetivo:** quando o documento do arremate é de prenhez, aspiração ou embriões, a proposta "Para conferir" já abre o "Registrar arremate" com o objeto certo e os campos de genética preenchidos.

## Decisões

- **A leitura ganha `objeto`** (ANIMAL, PRENHEZ, ASPIRACAO, EMBRIOES ou null) e **`genetica`**:
  - doadora e touro, com nome e registro;
  - previsão de parto e sexo previsto;
  - quantidade, estado (vitrificado ou fresco) e laboratório;
  - data prevista da aspiração.
- **Leituras antigas continuam válidas:** os campos novos têm padrão null, e uma proposta sem `objeto` é tratada como Animal.
- **O objeto é decidido antes dos obrigatórios:**
  - Animal: continuam obrigatórios nome, sexo e nascimento.
  - Genética: os dados do animal deixam de ser obrigatórios. Passam a ser obrigatórios a doadora; o touro na prenhez e nos embriões; a previsão na prenhez; a quantidade nos embriões.
- **Documentos que divergem no objeto** geram o aviso de divergência de sempre e marcam "conferir".
- **A receptora da prenhez** (para onde vai, com quem fica) não vem do documento: o usuário preenche na conferência, como hoje.
- **Na lista da caixa**, a linha mostra a descrição do ativo ("Prenhez Doadora × Touro") no lugar do nome do animal.
- **O modelo continua o mais barato configurado**, sem fallback. O documento continua sendo dado, nunca instrução.

## Tarefas

1. **Leitura (servidor):**
   - `extracaoSchema` e `SCHEMA_EXTRACAO` com `objeto` e `genetica`;
   - novos campos de evidência;
   - instruções com os sinais de cada tipo (por exemplo "prenhe de", "aspiração/OPU/FIV", "embriões");
   - `consolidarProposta` com `objeto` e `genetica` e os obrigatórios por objeto;
   - lista da caixa com `objeto` e `item`;
   - testes da consolidação.
2. **Conferência (cliente):**
   - `EstadoInicialArremate` com `objeto` e `genetica`;
   - "Registrar arremate" abre com o objeto e os campos;
   - etiquetas de origem nos campos novos;
   - `estadoDaProposta` mapeia;
   - a caixa mostra o item;
   - testes.
3. **Verificação:** suítes, `tsc`, build e teste da conferência no banco local, com uma proposta de prenhez gravada direto (sem chave da OpenAI no ambiente local).
