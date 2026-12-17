# Produção de leite e lactação · 16/12/2026

## Resultado da homologação técnica local

Aprovados 2.475 testes nos módulos verificados. A validação com a fazenda continua em aberto. O navegador chegou à tela de entrada da versão local em http://127.0.0.1:42875. A gravação dos cenários foi exercitada pelos serviços, rotas e componentes de teste. Nenhuma venda, pesagem ou secagem real foi lançada.

| Abrangência | Resultado | O que foi verificado |
|---|---|---|
| Servidor | 1.342 em 173 arquivos | Reprodução, alertas, produção, regras de histórico, estoque, autorizações e contratos de serviço. |
| Aplicação | 1.037 em 173 arquivos | Formulários, permissões, busca, ficha, histórico, consultas e tratamento de erros em componentes. Cada arquivo foi contado pela sua execução mais recente. |
| PostgreSQL local | 96 em 11 arquivos | Dados próprios de teste, transações revertidas ou remoção do cenário criado. Inclui concorrência, integridade, peso, origem e parcelas. |
| Tipos e inicialização | Verificados | Servidor e cliente compilados para conferência de tipos. O servidor respondeu à verificação de saúde com conexão ativa e migrações em dia. Sem sessão, o acesso ao total diário retornou 401. |
| Fazenda | Pendente | Login com perfil real, comparação com o Excel original, um fechamento operacional conferido e aceite da equipe. A coleta automática da ordenhadeira depende de integração futura. |

A versão local está na ramificação `codex/producao-lactacoes`, a partir de `c9a818b1` de staging, com o trabalho anterior de Reprodução do PR 475. Foram aplicadas quatro migrações locais em `fazendinha_seedatev3`. A base principal de trabalho e os ambientes publicados foram preservados.

## Plano executado por agentes

| Responsável | Ordem e dependência | Benefício e custo |
|---|---|---|
| Coordenação e integração | Definir primeiro as regras compartilhadas, contratos e alterações de banco. Integrar por fim os formulários, a planilha e os testes cruzados. | Centraliza as mudanças de banco e evita três versões da mesma regra. Maior esforço nos vínculos e na correção retroativa. |
| Lactações | Em paralelo com avisos e indicadores. Tratar parto, aborto, transferência, compra, secagem, reversão e concorrência. | Prioridade máxima. Um erro aqui afeta o histórico inteiro. |
| Indicadores | Em paralelo. Reconstruir o plantel às 12h, separar planilha de ordenha, calcular referência por turno e revisar o atalho da ficha. | Permite usar os dados atuais sem esperar pela máquina nem inventar medições individuais. |
| Aviso de secagem | Em paralelo. Usar a previsão existente, a configuração da fazenda e a central de alertas. | Evita manter uma segunda agenda e reduz omissões sem registrar procedimentos fictícios. |
| Revisão independente de produto | Conferir as regras combinadas em quatro leituras, com retorno aos responsáveis e testes de regressão. | O revisor não implementou o código. Concentrou a verificação em duas lactações, dois sítios, correções tardias e dados preservados. |

## Parecer de produto e correções

A primeira revisão apontou seis problemas. Foram corrigidos o envio indevido de um parto oculto no sítio de destino, a rejeição de “não ordenhada” fora do intervalo, o bloqueio da reversão por linhas pendentes sem litros, o uso do colostro na referência, a sobreposição após corrigir parto ou aborto e a falta de vínculo com o parto declarado de uma comprada.

Na segunda leitura, o revisor confirmou as seis correções e encontrou quatro casos adicionais. A terceira leitura confirmou a separação das lactações por ordenha, a ocultação do peso enquanto o encerramento é provisório e a distinção entre ordenha geral anterior e posterior ao parto. O último achado envolvia corrigir apenas o relato da compra. O formulário enviava também o encerramento. Depois do parecer, o envio foi separado e o teste de regressão de CorrigirFato passou. Na quarta leitura, o revisor confirmou a correção e conferiu os 15 testes aprovados do formulário. Os dez achados da revisão foram tratados no recorte local.

## Registro por regra de negócio

As provas abaixo ficam em `server/src/services/pecuaria`, `server/src/routes/pecuaria` e `client/src/pecuaria/rebanho`. Os identificadores R01 a R16 ligam a decisão ao teste manual.

| Regra | Resultado e limite | Evidência automatizada |
|---|---|---|
| R01 · Parto e DEL | O parto de uma matriz leiteira inicia o DEL em zero, inclusive com natimorto. Gêmeos, reenvios e gravações concorrentes não abrem duas lactações. A receptora que pariu e a doadora mantêm históricos distintos. | lactacao-parto.test.ts, partos-v2.integration.test.ts, reproducao.integration.test.ts |
| R02 · Aborto | O padrão preserva a lactação atual ou a ausência dela. Uma abertura manual exige evento compatível e nenhum intervalo sobreposto. | lactacao-parto.test.ts, partos-v2.integration.test.ts |
| R03 · Reversão | Exige justificativa, preserva o parto e registra autoria. Linhas pendentes sem medição podem ser desvinculadas com auditoria. Evidências existentes impedem apagar o vínculo automaticamente. | partos-v2.integration.test.ts, lactacao-parto.test.ts |
| R04 · Parto com anterior aberta | A mesma operação encerra a anterior provisoriamente e abre a nova. Uma correção confirma a secagem real ou a ausência de intervalo seco. Antecipar o parto sobre outra lactação é recusado. | partos-v2.integration.test.ts, lactacao-parto.test.ts |
| R05 · Secagem tardia | Enquanto o fato é desconhecido, a contagem pode estar acima da real. Detectado o conflito, dias da anterior ainda incertos ficam em revisão. A correção em 10/10 antes do meio-dia retira a vaca até 03/12, 55 dias antes do parto em 04/12. O volume permanece. | indicadores-plantel.test.ts, total-diario.integration.test.ts |
| R06 · Transferência, gestação e lotes | O ciclo pertence à matriz. O sítio controla a permissão na data do fato. Troca de lote, inseminação, diagnóstico e transferência preservam a lactação. A secagem preserva a gestação. | partos-v2.integration.test.ts, necessidades.integration.test.ts, fatos.test.ts |
| R07 · Compra | Permite abertura histórica com início conhecido e fonte, com ou sem declaração anterior. O vínculo exige animal, sítio e data compatíveis. A entrada limita a contagem. Corrigir só a declaração não confirma a secagem. | lactacoes.integration.test.ts, CorrigirFato.test.tsx |
| R08 · Aviso | Ativo por padrão com 60 dias de antecedência. O intervalo implementado é de 1 a 365 dias. Sem previsão válida, pede conferência. Reavalia transferência, previsão, secagem e reversão sem duplicar o aviso. | secagem.test.ts, necessidades.integration.test.ts, ConfiguracaoAvisoSecagem.test.tsx |
| R09 · Censo das 12h | Em São Paulo, abertura até 12h entra e secagem até 12h sai. Às 12h01 muda a média do dia seguinte. O histórico usa a finalidade Leite e o sítio na data. Sem hora, sinaliza estimativa com efeito na data. | indicadores-plantel.test.ts, total-diario.integration.test.ts |
| R10 · Planilha | Uma declaração por sítio e dia, sem colostro e já com o descarte para o bezerreiro. A correção exige versão e motivo. Reenvio não duplica. 40 L para duas vacas passam de 20 para 40 L por lactante quando uma sai do censo. | total-diario.integration.test.ts, leite.test.ts, TotalDiario.test.tsx |
| R11 · Médias e cobertura | O total declarado tem precedência inclusive com zero. Alternativamente, entram turnos completos com natureza resolvida. Somam-se litros e vacas-dia das mesmas datas válidas. Sem vacas não há divisão. | consultas-producao.test.ts, indicadores-plantel.test.ts, ConsultasProducaoLeite.test.tsx |
| R12 · Referência individual | Uma ordenha no mês, ou a média de 1 a 365 aferições válidas do mesmo turno e lactação. Frequência configurável, inclusive diária. Amostras insuficientes ficam pendentes. O colostro confirmado não renova a referência. | historico.test.ts, HistoricoProdutivoLeite.test.tsx, ConfiguracoesOrdenha.test.tsx |
| R13 · Duas lactações no dia | Às 7h os litros são da anterior. Parto às 14h e ordenha às 17h pertencem à nova. No exemplo do histórico, 7 L e 4 L dão 11 L medidos e referência de 4 L. Uma ordenha fora do intervalo aceita ausência justificada e recusa litros. | total-diario.integration.test.ts, historico.test.ts, HistoricoProdutivoLeite.test.tsx |
| R14 · Colostro, estoque e venda | A natureza é registrada à parte e não altera o DEL. A planilha não cria saldo. Alimentação, descarte físico, coleta, venda e recebimento continuam eventos distintos. Uma correção incompatível com medição ou estoque exige conciliação. | parcelas.integration.test.ts, origens-gerais.integration.test.ts, retiradas-internas.integration.test.ts, testes de comercialização |
| R15 · Ficha e acesso | O atalho usa o identificador da matriz, o sítio autorizado e a data. A vaca seca mostra DEL sem aplicação. Zero fica reservado ao início. Quem só consulta não pode lançar totais. | HistoricoProdutivoLeite.test.tsx, ControleIndividualConsolidado.test.tsx, leite.test.ts, TotalDiario.test.tsx |
| R16 · Capacidade | No PostgreSQL, 108 vacas de teste e três turnos produziram 324 posições. Uma aferição de 12 L deixou 323 pendentes. Em simulação, 500 vacas e três turnos usaram uma consulta de lactações e gravações em lote. | total-diario.integration.test.ts, producao.test.ts |

## Roteiro manual por página

Use uma conta local com acesso aos sítios de teste. Para comparar permissões, use também uma conta de consulta. Nesta instância, os envios de notificações e o armazenamento externo de anexos não estão ativos. Reserve matrizes de teste diferentes para desfechos incompatíveis. As vacas 1004 e 1027 e as imagens de 13/12 são referências históricas. Não faça lançamentos nelas para validar o roteiro.

| Página e componente | Ação de conferência | Resultado esperado |
|---|---|---|
| R01 · Animais → ficha → Reprodução → Registrar parto | Em uma matriz de Leite, registre parto às 11h59. Repita em outras com natimorto, gêmeos e finalidade Reprodução. Confira a mesma ficha em Produção. | Uma lactação com DEL 0 por parto leiteiro. Nenhuma duplicação por cria. A matriz fora de Leite fica fora da média. |
| R02 · Reprodução → Registrar parto → Desfecho | Escolha aborto sem marcar início. Em outra vaca sem lactação, marque Registrar início de lactação. Repita com uma lactação já aberta. | Só a escolha explícita compatível abre. A lactação anterior permanece se o aborto não originar nova abertura. |
| R03 · Ficha → Produção → Gerenciar lactação → Reverter abertura | Tente sem motivo. Justifique em uma abertura indevida sem medições. Repita em outra com litros registrados. | Preserva o parto, exige motivo e protege os litros. Uma linha apenas pendente não impede a reversão. |
| R04–R05 · Ficha → Produção → lactação encerrada → Corrigir lactação | Com anterior em aberto, registre parto em 04/12 às 10h. Na anterior, informe 10/10 às 11h e justifique. Em outro animal, confirme o fim no próprio parto com motivo. | Uma única ativa em cada caso. Na primeira, verifique os 55 dias afetados em Leite → Produção. Na segunda, nenhum dia seco fictício. |
| R06 · Ficha → Movimentações e Produção → Encerrar lactação | Transfira de A para B. Troque o lote. Registre a secagem em B com hora e sem peso. Confira a gestação. Repita com peso opcional. | A origem permanece em A e a secagem fica em B. O lote e a gestação não mudam por consequência da secagem. A correção usa o sítio real do fato. |
| R07 · Ficha → Partos e crias → Informar parto anterior | Numa comprada, registre uma data completa anterior à entrada. Em Produção → Gerenciar lactação → Informar lactação histórica, selecione a declaração. Repita sem declaração em outra comprada. | Ambas podem estar lactantes na compra. Nenhum parto clínico inventado ou contagem antes da entrada. Desvincular o relato não confirma secagem. |
| R08 · Configurações → Pecuária → Reprodução → Alertas operacionais | Confira 60 dias e depois 45. Para uma previsão de 04/12, compare as datas calculadas. Use previsão futura ao testar hoje. | Com DPP 04/12, os limites são 05/10 e 20/10. Sem acesso de gestão a edição deve ser recusada. Restaure a configuração ao terminar. |
| R08 · Pecuária → Alertas → Reprodução → Aviso de secagem | Reavalie a previsão, transfira a vaca, registre a secagem e reverta a secagem quando permitido. | O mesmo aviso acompanha a matriz, sai após a secagem e reaparece se ela voltar a ser elegível. O aviso sozinho não seca a vaca. |
| R09 · Ficha → Registrar parto ou Encerrar lactação | Em animais de teste separados, use 11h59, 12h e 12h01. Confira o total das 12h na data e no dia seguinte. | Parto soma uma vaca hoje, hoje e amanhã, respectivamente. Secagem retira uma hoje, hoje e amanhã. O DEL segue a data efetiva. |
| R10 · Leite → Ordenhas → Total diário da planilha | Selecione um sítio, lance 40 L com 5 L já incluídos para o bezerreiro. Tente 41 L de parcela. Abra duas abas e corrija em ambas. | O total fica em 40 L. Parcela maior é recusada. A segunda correção de versão antiga exige recarga. O estoque não muda. |
| R11 · Leite → Produção → Leite produzido | Selecione o mesmo sítio e data sem filtros de animal, turno ou natureza. Teste também um dia ausente, um zero declarado e um dia com turnos e planilha. | Com duas lactantes, 20 L por vaca. Após retirar uma às 12h, 40 L. Ausência não vira zero. Turnos e planilha não se somam. |
| R12 · Leite → Configurações de produção → Controle individual | Escolha frequência mensal e uma aferição. Em Ordenhas → Individual, registre 10 L de manhã e, no mês seguinte, 14 L de manhã. Experimente duas aferições e a frequência diária com vigência compatível. | Referência de 14 L com uma aferição e 12 L com duas. Não usar outro turno, colostro ou lactação anterior. O intervalo diário não multiplica litros. |
| R13 · Leite → Ordenhas → Individual → turnos | Registre 7 L às 7h. Registre parto às 14h, depois 4 L às 17h. Em outra matriz seca às 14h, tente lançar litros às 17h e depois marque Não ordenhado com motivo. | Preserva 11 L físicos no primeiro exemplo e separa os dois DEL. Na seca, rejeita os litros posteriores e aceita a justificativa. |
| R14 · Leite → Ordenhas → Registrar ordenha e Alimentação e descarte | Registre colostro separado. Identifique a parcela destinada às crias. Verifique o destino uma única vez. | Colostro fica fora da média e da referência. Fornecimento ao bezerreiro não vira novo descarte físico. |
| R14 · Leite → Estoque → Coletas → Vendas | Em cenário isolado, simule saldo de 500 L, entrada confirmada de 2.000 L e coleta de 1.800 L. Compare com uma venda reconhecida de 1.790 L. | Saldo físico de 700 L. Os 10 L de divergência pedem conferência. A venda e o recebimento não dão nova baixa. |
| R15 · Ficha → Produção → Controle individual | Abra pelo consolidado e confira a matriz, a data e o sítio. Depois consulte uma vaca seca e uma sem histórico. | O atalho preserva a matriz correta. Seca mostra Não se aplica no DEL. Sem informação não se presume secagem. |
| R16 · Leite → Ordenhas → Individual | Em grupo de teste conhecido, informe uma medição e recarregue. Confira os animais pendentes e a soma do turno. | Só o volume informado entra no total. Posições pendentes não recebem zero nem leite distribuído por média. |

## Limites e liberação

A conta da fazenda exige conferência do total de uma data real, do grupo contado às 12h e da classificação das parcelas. Se a secagem ocorrer e ninguém informar, o sistema não conhece o dia exato. O alerta é preventivo. A correção retroativa recalcula novas consultas e não reescreve documentos já emitidos.

Sem o agendador local, uma mudança global de antecedência afeta os registros na reavaliação. Um fato real de teste que altere a previsão já dispara a avaliação da matriz. Para repetir sem alterar a previsão, a operação autenticada é `POST /api/pecuaria/rebanho/alertas/reproducao/reavaliacao`, com `animalId`, `propriedadeId` e o cabeçalho `X-Propriedade-Id` do sítio atual.

A planilha entra por digitação do total. A integração com o equipamento, a importação de arquivos, o aceite operacional pela fazenda, o teste de carga sustentada, a publicação e a aplicação das migrações em outros ambientes continuam fora da validação local. O gráfico de período misto mantém os turnos medidos. A média usa primeiro o declarado por sítio e data.

O gerador de relatórios não ganhou variáveis para posição intradiária, revisão de secagem e origem da declaração. Esses dados são recalculados em consulta e ainda exigem uma definição de versão para emissão preservada. As comparações operacionais ficam em Leite → Produção e na ficha da matriz.
