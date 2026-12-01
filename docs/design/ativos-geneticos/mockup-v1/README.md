# Mockup v1: ativos de genética e herança de participação

Proposta de 01/12/2026 para a [spec dos ativos de genética](../../../pecuaria/planos/ativos-geneticos.md). Aguarda aprovação. Usa os tokens e o shell do [mockup do condomínio](../../condominio/mockup-v1/README.md). Dados fictícios.

Para abrir, sirva a pasta `docs/design`:

```bash
python3 -m http.server 41997 --bind 127.0.0.1 --directory docs/design
```

Depois abra `http://127.0.0.1:41997/ativos-geneticos/mockup-v1/index.html`.

## Telas

| Arquivo | Tela | O que mostrar |
|---|---|---|
| `index.html` | **Leilões → Genética**: abas Prenhezes, Aspirações e Embriões | Prenhez atrasada, prenhez em receptora nossa, prenhezes com terceiros, aspiração agendada e concluída, lotes de embriões. Diálogos: **Registrar nascimento** (com "Quem é dono da cria"), **Registrar resultado** da aspiração, **Transferir** embriões e **Registrar perda** |
| `arremate.html` | **Registrar arremate** com "O que foi arrematado" | Animal, Prenhez (receptora com o vendedor ou vindo para o sítio), Aspiração e Embriões. A prévia muda conforme o tipo |
| `parto.html` | **Registrar parto** em Pecuária com a herança | `?cenario=mae` (mãe em condomínio), `lote` (receptora nossa com embrião de aspiração em condomínio; pais genéticos ≠ receptora) e `nossa` (mãe 100% nossa) |

## Escolhas

- **Genética é um item próprio em Leilões.** O que ainda não é animal fica num lugar só, com a contagem por tipo e o que pede atenção (atrasadas, aguardando resultado).
- **Linha do ciclo em cada cartão** (aspiração → embrião → prenhez → nascimento). É uma sequência real; mostra de onde o ativo veio e o que falta.
- **Prenhez com receptora nossa não tem "Registrar nascimento"** em Genética: o parto acontece na receptora, em Pecuária, e conclui o ativo. A ação leva até a receptora.
- **"Quem é dono da cria" vem herdado e explicado** (de onde veio e a data da composição). "Só nós" e "Ajustar" ficam ao lado; ajustar pede motivo. A tela diz que herdar não gera lançamento no Financeiro.
- **Pais genéticos separados da receptora** no parto e no nascimento, para ninguém registrar a receptora como mãe.
- **"O que foi arrematado" como quatro opções grandes** no topo do formulário. O resto (valor, quem comprou, pagamento) não muda, e a frase sob "Quem comprou" avisa o que vai herdar os sócios.
