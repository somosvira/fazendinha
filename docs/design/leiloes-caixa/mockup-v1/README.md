# Mockup v1: caixa de arremates

Proposta de 01/12/2026 para a [spec da caixa de arremates](../../../pecuaria/planos/leiloes-caixa-arremates.md). Aguarda aprovação. Usa os tokens e o shell do [mockup do condomínio](../../condominio/mockup-v1/README.md).

Os documentos mostrados são **fictícios**. Não há amostras reais de compradores em fontes públicas. O formato segue o que regulamentos e catálogos públicos descrevem (Connect, Embral, Leilonorte e SBA): lance por parcela, plano "2 à vista + 2/30 + 2/60 + 2/90 + 2/120 + 20 mensais", comissão de compra de 8% à vista, reserva de domínio e arrematantes em condomínio.

Para abrir, sirva a pasta `docs/design` (as páginas usam o CSS do outro mockup):

```bash
python3 -m http.server 41997 --bind 127.0.0.1 --directory docs/design
```

Depois abra `http://127.0.0.1:41997/leiloes-caixa/mockup-v1/index.html`.

## Telas

| Arquivo | Tela | Cenários |
|---|---|---|
| `index.html` | Arremates e vendas, com a seção **Para conferir** no topo e os registrados embaixo | Proposta completa, com campos para revisar e documento ilegível |
| `conferir.html` | **Conferência**: documento original à esquerda e "Registrar arremate" preenchido à direita | `?cenario=completa`, `pendencias` ou `ilegivel` (também pela barra do topo) |
| `configuracao.html` | **Receber por e-mail**: endereço, passo a passo do Gmail com o código de confirmação recebido, texto do filtro, casas aceitas, CPF/CNPJ de "nós" e histórico de e-mails | Botão "Código do Gmail recebido" / "Aguardando" |

## Escolhas

- **"Para conferir" no topo de Arremates.** O que chegou e ainda não foi registrado fica onde o usuário já trabalha, com um contador. A borda âmbar indica pendência e a vermelha, documento que não deu para ler.
- **Documento ao lado do formulário.** Cada campo leva a etiqueta "lido do documento", "do catálogo", "conferir" ou "faltando". Passar o mouse num campo destaca o trecho de onde ele veio. No celular, o formulário vem primeiro e o documento fica abaixo.
- **Bloqueio por pendência.** Com um campo "conferir" ou "faltando", o botão "Registrar arremate" fica desabilitado até a revisão. Um conflito com o catálogo oferece "Usar o do catálogo".
- **Quem comprou, ligado aos cadastros.** Cada arrematante do documento aparece com o resultado da ligação: reconhecido pelo CPF (nós), sócio cadastrado ou novo, que será cadastrado ao registrar.
- **Plano de parcelas em grupos.** A tabela mostra os grupos reais (2 à vista, 2 em 30 dias… 20 mensais) com as colunas "Na nota" e "Nossa parte". Isso pede a mudança no "Registrar arremate" descrita na spec.
- **Configuração em passos numerados.** O código de confirmação do Gmail aparece no passo 2 assim que chega. O texto do filtro é montado com as casas marcadas, e o histórico mostra o que aconteceu com cada e-mail (para conferir, juntado, ignorado ou ilegível).
