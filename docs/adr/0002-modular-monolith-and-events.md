# ADR-0002 — Monólito modular com eventos de domínio

- **Status:** aceita
- **Data:** 2026-12-06
- **Decisões relacionadas:** D2, D10, D11

## Contexto

Quatro módulos (finanças, metas, conquistas, hábitos) que dependem uns dos outros
de um jeito assimétrico: metas leem finanças e hábitos; conquistas leem **tudo**.
Um usuário, uma máquina. O app vai crescer por fases durante meses, e precisa
continuar fácil de mudar.

## Decisão

### Um processo, fronteiras rígidas

Microsserviços trariam rede, falhas parciais e deploy distribuído sem nenhum ganho
para um usuário. A disciplina vem das **fronteiras entre módulos**, não da separação
em processos. Um processo, um banco SQLite, quatro módulos.

### Camadas de cada módulo (arquitetura hexagonal)

```
modules/<nome>/
  domain/       entidades, value objects, regras e eventos. Sem I/O.
  application/  casos de uso; define as portas (interfaces) de que precisa.
  infra/        implementa as portas: repositórios Drizzle, adapter do Pluggy.
  http/         rotas Hono; traduz HTTP ↔ caso de uso, nada mais.
```

As dependências apontam para dentro: `http` e `infra` → `application` → `domain`.
O domínio não conhece banco, HTTP, relógio nem aleatoriedade: `Clock` e geradores
de id chegam por porta. Por isso o domínio inteiro é testável com funções puras e
testes de propriedade, sem banco e sem mocks.

### Comunicação entre módulos por eventos

Um módulo nunca chama o interior de outro. Ele publica **eventos de domínio** e os
outros reagem:

```
finance ── TransactionRecorded ──► goals ── GoalReached ──► achievements
habits ─── HabitCheckedIn ───────► goals
                                └─────────────────────────► achievements
```

Sem isso, conquistas virariam um emaranhado de dependências para todos os módulos.
Com eventos, adicionar uma conquista nova não muda finanças nem hábitos.

### Eventos gravados na mesma transação (outbox)

Proposta para confirmar na estratégia 001:

1. O caso de uso grava a mudança **e** o evento (tabela `domain_events`) na mesma
   transação SQLite. Ou os dois existem, ou nenhum.
2. Depois do commit, o barramento entrega o evento aos handlers inscritos, no mesmo
   processo.
3. Cada handler registra o último evento processado e é **idempotente**: receber o
   mesmo evento duas vezes não muda o resultado.

O que isso compra:
- **Nada se perde** se o processo cair entre gravar e reagir: na subida, o
  barramento reentrega o que ficou pendente.
- **Avaliação retroativa (D11) sai de graça:** uma conquista nova é avaliada
  reprocessando o histórico de eventos, então o histórico bancário importado já
  desbloqueia marcos.
- **Auditoria:** a tabela de eventos é um registro do que aconteceu e quando.

### Contratos públicos

O que um módulo expõe aos outros (tipos dos eventos e consultas de leitura) fica em
`packages/contracts`. A regra "nenhum import do interior de outro módulo" é
verificada automaticamente no CI; a ferramenta é escolhida na estratégia 001.

## Alternativas

- **Microsserviços:** complexidade operacional sem ganho para um usuário.
- **Monólito sem fronteiras (chamadas diretas entre módulos):** mais rápido no
  começo; vira acoplamento circular quando conquistas chegam.
- **Event sourcing completo** (o estado é derivado só dos eventos): poderoso, mas
  exige projeções e versionamento de eventos desde o primeiro dia. O outbox entrega
  o que precisamos (retroatividade, auditoria) com tabelas normais.

## Consequências

- Domínio testável sem infraestrutura; cobertura alta é barata.
- Reações entre módulos são assíncronas em relação ao caso de uso que as disparou:
  a tela pode precisar de um instante para mostrar o progresso da meta atualizado.
- Eventos viram contrato: mudar o formato de um evento já gravado exige versionar
  (`TransactionRecorded.v2`) ou migrar.
- Se um dia o servidor for para uma VPS, nada muda: continua um processo.
