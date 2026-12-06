# ADR-0003 — Ledger de partidas dobradas em centavos inteiros

- **Status:** aceita
- **Data:** 2026-12-06
- **Decisões relacionadas:** D3, D4

## Contexto

O módulo de finanças vai receber transações de três bancos (Inter, Nubank, Itaú),
cartões de crédito com fatura, transferências entre contas e investimentos, e
precisa responder perguntas como "quanto gastei com delivery?" e "qual meu
patrimônio líquido?". O objetivo é liberdade financeira, então os números precisam
fechar sempre.

## Decisão

### Partidas dobradas

Todo lançamento (transação) tem **dois ou mais postings, e a soma deles é zero**.
É o modelo da contabilidade e de ferramentas como Ledger e Beancount.

| Tipo de conta | Exemplos |
|---|---|
| Ativo | Inter (corrente), Nubank (conta), carteira, investimentos |
| Passivo | Cartão Nubank, cartão Itaú |
| Receita | Salário, rendimentos |
| Despesa | Alimentação:Mercado, Alimentação:Delivery, Transporte |
| Patrimônio | Saldo de abertura |

Exemplos:

```
Mercado no débito, R$ 100,00
  Ativo:Nubank                 −10000
  Despesa:Alimentação:Mercado  +10000

Compra no cartão, R$ 50,00
  Passivo:Cartão Itaú           −5000
  Despesa:Transporte            +5000

Pagamento da fatura, R$ 50,00 (uma transferência, não uma despesa)
  Ativo:Itaú                    −5000
  Passivo:Cartão Itaú           +5000
```

O que isso compra:
- **Saldos sempre fecham.** Se a soma de uma transação não for zero, ela não grava.
- **Pagar fatura não conta como gasto duas vezes**: a despesa aconteceu na compra; o
  pagamento só move dinheiro entre contas.
- **Patrimônio líquido sai de graça**: soma dos ativos menos a soma dos passivos.
- Transferências, estornos e investimentos não viram casos especiais.

A interface não mostra "débito" e "crédito": eu lanço "gastei R$ 100 no mercado
pelo Nubank" e o domínio monta os postings.

### Dinheiro

- **Centavos em inteiro**, nunca ponto flutuante (`0.1 + 0.2 !== 0.3`). No SQLite,
  coluna `INTEGER`; em TypeScript, `number` inteiro validado. O limite seguro do
  `number` (2^53 centavos, cerca de R$ 90 trilhões) basta.
- Um value object `Money` em `packages/kernel` concentra soma, comparação e
  formatação. Divisão (rateios, parcelas) distribui o resto em centavos, para a soma
  das partes ser igual ao total.
- **Toda quantia carrega moeda.** Só `BRL` por enquanto, mas a coluna existe desde
  a primeira migration, e o domínio recusa somar moedas diferentes.

### Invariantes (viram testes de propriedade com fast-check)

1. Para qualquer transação gravada, a soma dos postings é zero.
2. O saldo de uma conta é a soma dos seus postings, para qualquer sequência de
   lançamentos.
3. Ativos − passivos = patrimônio líquido, sempre.
4. Importar duas vezes o mesmo extrato não duplica nada (id externo do Pluggy).
5. Dividir um valor em N partes e somar as partes devolve o valor original.

### Edição e conciliação

- Editar um lançamento substitui seus postings numa única transação do banco; a
  alteração vai para o log de auditoria.
- Transações importadas guardam o id externo do Pluggy. Quando um lançamento manual
  e uma transação importada parecem ser a mesma, o app **sugere** juntar; nunca junta
  sozinho (D4).

## Alternativas

- **Transações simples** (valor + categoria + conta): mais fácil no começo, mas
  transferências, faturas e investimentos viram exceções, e os saldos divergem.
- **Decimal com biblioteca** (ex.: decimal.js): resolve o arredondamento, mas
  adiciona dependência e é mais lento. Centavos inteiros resolvem o mesmo problema
  para BRL.

## Consequências

- Mais tabelas e uma camada de tradução entre a interface simples e os postings.
- Relatórios (gasto por categoria, patrimônio, taxa de poupança) viram somas sobre
  postings, uniformes e testáveis.
- Investimentos com valor de mercado (cotação ≠ custo) vão precisar de lançamentos
  de ajuste de valor. O desenho fica para a estratégia da fase 6.
