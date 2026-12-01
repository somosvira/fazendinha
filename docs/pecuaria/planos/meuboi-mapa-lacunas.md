# MeuBoi: o que ele tem e o Fazendinha ainda não

> Levantamento de 01/12/2026, feito navegando a conta de um cliente no MeuBoi (meuboi.com.br), só leitura. Registra funcionalidades, não dados do cliente.

## Resumo

O MeuBoi é uma **carteira de investimento em genética** para quem compra em leilão, quase sempre em condomínio. O centro do produto é cada "ativo" (animal, prenhez, embrião, aspiração, sêmen, receptora) com **quanto investi, qual a minha parte, quanto vale hoje e quanto já voltou**. Quase não tem operação de fazenda: não tem manejo, sanidade, protocolos, leite nem financeiro de verdade.

O Fazendinha cobre a operação e acabou de ganhar compra em leilão, condomínio e caixa de arremates. **As lacunas estão na visão de investimento:**
- ativos que não são animais;
- valorização e retorno;
- compra e venda de cotas ao longo do tempo;
- avaliações genéticas e ABCZ;
- o lado do vendedor (montar o próprio leilão).

Preço do MeuBoi: de R$ 499 a R$ 2.499 por mês, conforme o número de animais (até 600), mais R$ 80 por animal na implantação. A Programa Leilões paga essa implantação para animais vendidos por ela até dezembro de 2026. Os documentos dos animais aparecem como "copia-contrato-compras-<nº>-lote-<nº>.pdf", o padrão dos contratos da Programa: indício de que a implantação traz os contratos da leiloeira.

## Mapa por tela

| Tela do MeuBoi | O que tem | No Fazendinha hoje |
|---|---|---|
| **Rebanho** | Abas por tipo de ativo com contagem: **Animais, Prenhezes, Embriões, Aspirações, Sêmen, Receptoras**. Cartão com foto, pai × mãe, registro, raça, local, idade, último leilão, categoria e "valor (minha %)". Filtros por sócio, leilão, responsável ("sou / não sou responsável"), sexo, faixa etária, raça e categoria; busca de **filhos pelo nome ou RGN do pai, mãe, avô ou bisavô**; ordenação por investido e valorização; **Exportar**; **Ocultar valores** | Rebanho operacional completo. Sem abas para prenhez, aspiração e embrião como ativos, sem busca por ascendência, sem ordenação por valor |
| **Ficha do animal** | Vídeo do lote (YouTube) com "copiar link"; aquisição (leilão, vendedor, data, valor de avaliação); cartões **Investido, Minha participação (valorização atual, %, patrimônio), Retorno R$, Retorno %**; Documentos (contrato e ficha ABCZ); **genealogia de 3 gerações com registros**, exportável em Excel; proprietários com %; localização (fazenda) com "alterar"; **extrato com comissão** (compra e venda, leilão, comprador, vendedor, status, NF, entrada, saída); **histórico de valorizações** com gráfico; blocos de prenhez, aspirações, peso, acasalamento e observações; atalhos para **Gerar PDF/Compartilhar**, Leilões do animal, Apartações e Time Campeonato | Ficha operacional rica. Condomínio mostra sócios, investido e a pagar. Faltam valorização, retorno, genealogia com registros, vídeo, documentos por animal e o PDF para compartilhar |
| **Avaliações** | **ANCP (MGTe), PMGZ (iABCZg) e GENEPLUS (IQGg)** por registro, com TOP% ou DECA e a posição no rebanho; ~35 DEPs para filtrar; "Cargas" de arquivos; base compartilhada entre os usuários | Nada para corte (há o espelho de PTA de leite) |
| **Calendário** | Mês com **previsão de nascimento, aspirações, entregas agendadas** e eventos próprios | Agenda reprodutiva e de tarefas; sem aspirações nem entregas de compras |
| **Compras** | Tipos: animal, bezerro, embrião, prenhez, aspiração, sêmen, receptora e **compra de cota**. Filtros por leilão, vendedor, categoria e data; Excel e PDF. Detalhe da prenhez: status, mãe e pai, sexo previsto, **previsão de nascimento**, leilão, % comprado, **valor do ativo (100%)**, proprietários, documentos | Compra de animais no Financeiro e, agora, arremate com condomínio. Não compra prenhez, aspiração ou cota de animal que já temos |
| **Vendas** | Venda de animal ou de **parte do animal** ("venda de 25%"), aspiração, embrião, prenhez e bezerro; comprador, participação na venda, total e a parte recebida | Venda de animais no Financeiro; não vende cota de condomínio |
| **Nascidos** | Prenhezes **pendentes e atrasadas**, com previsão e receptora vinculada; botão **Registrar** que transforma a prenhez em animal | Partos dos animais do rebanho; não há prenhez comprada aguardando nascimento |
| **Baixas** | Lista com motivo (vendido, morto), contadores e filtros | Baixas completas |
| **Observações** | Notas livres por animal | Observação no cadastro e nos eventos |
| **Acasalamento** | Nota livre por fêmea ("descrever acasalamento") | Mais completo: acasalamento dirigido, parentesco e plano por lote |
| **Montar Leilão** | **Lado do vendedor**: criar leilão (datas, vídeo, catálogo PDF, condições "30 parcelas 1+29 / 40 parcelas 1+39", comissão, local, transmissão, prazos de confirmação e de envio de material, valor do folder, agência de marketing, capa); **Apartação** (marcar no curral os animais que vão a leilão, com ranking pelos índices genéticos); **Comparar Leilões** | Nada |
| **Time Campeonato** | Calendário de exposições oficiais (ex.: Expoinel, com classes) e **equipes** do usuário por campeonato (até 2) | Nada |
| **Buscar Animal ABCZ** (página pública) | RGN → **PDF da consulta pública da ABCZ**: identificação, genealogia de 3 gerações e eficiência reprodutiva (filhos, partos, IPP, IEP, índices) | Nada (ver a [spec da integração ABCZ](abcz-integracao.md)) |

## Lacunas, por prioridade

### Alta: o centro do cliente que compra em leilão

1. **Ativos que não são animais.** Prenhez, embrião, aspiração e sêmen comprados como **ativos com dono, % e valor**, cada um com o seu ciclo:
   - aspiração → registrar prenhez ou embriões;
   - embrião → prenhez → nascimento;
   - prenhez → nascimento, com previsão, atraso e receptora vinculada.

   Hoje o sêmen e o embrião existem como estoque (`MaterialGenetico`), e a gestação só existe para animais do rebanho. Fecha com o pedido do cliente sobre o "estoque de embriões por estado" e a "parceria e aspiração" ([spec do condomínio](condominio-leilao.md)).
2. **Valorização e retorno por ativo.** Cada transação fixa o **valor do ativo a 100%** (preço ÷ % negociado). A ficha mostra:
   - investido, valor atual da nossa parte e patrimônio;
   - retorno em R$ e em % (vendido ÷ investido);
   - histórico de valorizações em gráfico.

   O painel de carteira do Fazendinha mede produtividade, não valor de mercado.
3. **Comprar e vender cota ao longo do tempo.** "Venda de 25% do animal", "compra de cota" de outro sócio e a participação que muda com o tempo. O condomínio do Fazendinha hoje trava a nossa parte e deixa a mudança para um fluxo futuro.
4. **A cria herda a participação.** Nascimento de mãe em condomínio entra com a nossa % ("nascimento interno com 25% de participação").
5. **Extrato por animal com comissão.** Compras e vendas do animal ou da cota, com leilão, contraparte, NF e saldo. O Financeiro tem as operações, mas não essa visão por animal.

### Média

6. **Avaliações genéticas de corte** (ANCP, PMGZ, GENEPLUS): importação dos arquivos, DEPs por animal, TOP% ou DECA, ranking no rebanho e filtros por DEP.
7. **ABCZ:**
   - buscar por RGN, com a ficha pública da ABCZ anexada ao animal;
   - genealogia de 3 gerações com registros, exportável;
   - busca de filhos pela ascendência.

   Ver a [spec](abcz-integracao.md); a consulta pública dá para fazer antes do credenciamento.
8. **Documentos e mídia por animal:** contrato, ficha ABCZ, **vídeo do lote** e foto do catálogo, com "copiar link".
9. **Ficha em PDF para compartilhar** e "Exportar" Excel/PDF nas listas.
10. **Categorias comerciais do usuário** (Elite, Prova, Pista, Produção, Pintado, Mocho, Reprodutores) e **localização** do animal (a fazenda onde ele está, com "alterar"; o site promete mapa).
11. **Ocultar valores**: um botão que esconde os R$ na tela, para mostrar a ficha a terceiros.
12. **Calendário de investimento:** previsão de nascimento das prenhezes compradas, aspirações e entregas agendadas.

### Baixa ou estratégica

13. **Montar Leilão (vendedor):** planejamento do próprio leilão, apartação com ranking por índices e comparação entre leilões. Abre o Fazendinha para quem também vende.
14. **Time Campeonato:** exposições oficiais e equipes por campeonato.

## O que o Fazendinha tem e o MeuBoi não

Operação de fazenda:
- reprodução com IA, IATF, protocolos e diagnóstico;
- sanidade, leite, nutrição, estoque e custos;
- financeiro de verdade, com parcelas, rateio acumulado por parcela e conciliação;
- multi-sítio, permissões por área e assistente com IA.

Do lado dos leilões:
- **caixa de arremates com leitura automática** dos documentos;
- plano de parcelas em grupos (2+2+2+2+2+N);
- acasalamento dirigido.

O cadastro inicial do MeuBoi é feito pela equipe deles, a R$ 80 por animal. A caixa de arremates cumpre esse papel sozinha.

## Ordem sugerida

1. **Ativos de genética** (prenhez, embrião e aspiração comprados, com ciclo até o nascimento) junto com **a cria herdar a %**. Aproveita o condomínio e o arremate que já existem.
2. **Valorização, retorno e venda ou compra de cota**: o "valor do ativo a 100%" em cada transação, e a ficha com investido, patrimônio e retorno.
3. **ABCZ pela consulta pública + genealogia com registros + documentos e vídeo por animal.**
4. **Avaliações genéticas de corte** (importação de arquivos ANCP/PMGZ/GENEPLUS).
5. Depois: PDF para compartilhar, ocultar valores, categorias, Montar Leilão e Time Campeonato.
