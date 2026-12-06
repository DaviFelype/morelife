# NNN — <Tema>

- **Status:** rascunho | aprovada em AAAA-MM-DD
- **Fase do roadmap:** <ex.: 4>
- **PR:** <link quando existir>

## Objetivo

O que esta leva entrega, em uma ou duas frases.

## Escopo

- **Dentro:** …
- **Fora:** …

## Regras de negócio

1. …

## Casos de teste

| ID | Cenário | Entrada | Resultado esperado | Tipo |
|---|---|---|---|---|
| T01 | … | … | … | unidade / integração / propriedade / e2e |

## Casos de segurança

| ID | Ataque ou falha | Entrada hostil | Resultado esperado |
|---|---|---|---|
| S01 | … | … | … |

## Dados de teste

Fixtures em `tests/fixtures/`, **sempre sintéticas**: como foram geradas.
Para integrações externas: formato e termos de uso da API verificados em AAAA-MM-DD.

## Critério de pronto

- [ ] Todos os casos acima automatizados e passando.
- [ ] Cobertura das linhas novas em `domain/` e `application/` ≥ 90%.
- [ ] CI verde.

## Riscos

O que pode dar errado e como mitigar.
