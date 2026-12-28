# Mockup v1 — Leilões · Registrar arremate

Proposta de 01/12/2026 para a [especificação do condomínio](../../../pecuaria/planos/condominio-leilao.md). Aguarda aprovação. Ferramenta usada: skill `frontend-design` (Claude), com os tokens de [cooperativa-theme.css](../../../../client/src/styles/cooperativa-theme.css) e os princípios de [DESIGN.md](../../../../client/DESIGN.md).

Para abrir, sirva a pasta e acesse o endereço no navegador. Abrindo o arquivo direto, o CSS e o JS não carregam no painel do app.

```bash
python3 -m http.server 41897 --bind 127.0.0.1 --directory docs/design/condominio/mockup-v1
```

A barra escura no topo só troca o cenário do mockup e não faz parte da tela:

| Cenário | O que mostra |
|---|---|
| Animal vem para o nosso sítio | Três sócios em partes iguais e a nota de R$ 1.008.000,00, com cada sócio em R$ 336.000,00 |
| Animal fica com um sócio | "Com quem", aviso no cartão do animal e "Nenhum animal entra no rebanho" na prévia |
| Percentuais não fecham 100% | 40/30/20: soma em vermelho, campos marcados, aviso na prévia e botão desabilitado |
| Compra só nossa | Sem tabela de sócios. Nota e nossa parte iguais |

## Escolhas

- **Área própria na barra lateral.** Leilões fica ao lado de Financeiro e Pecuária, com Arremates e vendas e Condomínios, porque há quem use o sistema só para isso.
- **Tela no vocabulário do leilão.** O valor entra como o leilão anuncia: lance por parcela × parcelas, mais comissão. A nota cheia é calculada, e não digitada.
- **"Quem comprou" como escolha explícita.** "Só nós" ou "Condomínio" ficam lado a lado, em vez de uma caixa de marcar escondida. A escolha define os campos seguintes.
- **Faixa escura "Nota cheia → Nossa parte".** É o único elemento de destaque da tela e marca a virada: acima, valores da nota; abaixo, o que vamos pagar.
- **Parcelas com duas colunas.** "Na nota" e "Nossa parte" permitem conferir cada boleto. Em parcelas repetidas, mostra a faixa (R$ 10.666,66 a R$ 10.666,67) em vez de esconder o centavo alternado.
- **Prévia lateral.** Reaproveita o padrão "Prévia dos efeitos" do formulário de operação. No celular, vai para o fim da página.

## Leilões → Condomínios (`condominios.html`)

Abra pelo item "Condomínios" da barra lateral ou direto em `/condominios.html`. Cenários: com condomínios, nenhum condomínio ainda e usuário sem permissão de ver valores. Clique numa linha para abrir o detalhe.

- **Lista para comparar.** A tabela segue o princípio de comparação do DESIGN.md. Os destaques do topo usam o mesmo padrão `Destaques` do Financeiro, e "no nosso sítio" e "com sócios ou terceiros" funcionam como filtro.
- **Barra de composição.** Mostra de relance quanto é nosso (petróleo) diante dos outros sócios (tons da paleta de séries). O percentual fica sempre escrito ao lado: a cor não é a única pista.
- **Onde fica.** Etiqueta verde para o nosso sítio e âmbar para "Com fulano". Destaca os animais que não estão no nosso rebanho.
- **Detalhe em quatro painéis:** composição, nossas parcelas, origem e histórico. Responde "quanto é meu", "quanto falta pagar", "de onde veio" e "quem mudou o quê".
- **Ajustar percentuais** é um diálogo centralizado. A nossa parte fica travada, porque mudá-la tem efeito financeiro e terá fluxo próprio (venda ou compra de cota). Ao salvar, a nova versão vira "vigente" e a anterior continua no histórico. No mockup, o cenário de exemplo é a Estrela FIV Santa Clara.

O mockup também revelou duas regras, já incorporadas à spec: o rateio acumulado das parcelas e o percentual com 10 casas.
