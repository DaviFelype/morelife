# 2026-12-06 — gitleaks vermelho em PRs que não tinham segredo

- **Status:** resolvido (comportamento esperado, documentado)
- **Commits/PRs:** PRs de prova #4 a #16 e #18

## Sintoma

Durante a prova dos gates, o job `security / gitleaks` falhou em quase todos os PRs,
inclusive nos que não mexiam em nada parecido com um segredo. Todos apontavam o
mesmo achado:

```
RuleID:      github-pat
File:        config/gate-s13.env
```

## Causa raiz

O job faz checkout com `fetch-depth: 0`, que baixa **todas as branches**, e o
`gitleaks git` varre todo o histórico alcançável. Enquanto a branch do caso S13
(token falso de propósito) existia, todo PR via o token.

## Solução

Nenhuma mudança no job: num repositório público, um segredo em qualquer branch já
vazou, e é correto que todo PR fique vermelho até ele ser removido e revogado.
As branches de prova foram apagadas ao fim da leva.

## Como evitar

Em provas futuras com segredos falsos, criar o caso de segredo por último e apagar a
branch logo depois de registrar o resultado.

Observação: a push protection do GitHub **não** bloqueou esse token quando o commit
foi criado pela API de dados do Git (blobs, trees, commits). No thedailybugle, pela
API de conteúdo, ela bloqueou. O gate que vale para o morelife é o gitleaks (local e
no CI).
