# ADR-0004 — Modelo de segurança

- **Status:** aceita
- **Data:** 2026-12-06
- **Decisões relacionadas:** D6, D7, D8, D9, D14

## Contexto

O app guarda dados financeiros e uma credencial que dá acesso de leitura às minhas
contas pelo Open Finance. Roda no meu PC, que tem disco com LUKS e é usado só por
mim; mais tarde, o celular acessa pela Tailscale. O repositório é público, então
qualquer pessoa lê o código, mas nunca os dados. Não tenho chave de segurança física
(YubiKey); o segundo fator é o celular.

## Decisão

As ameaças estão na seção 4.1 do ROADMAP. As defesas, por camada:

### 1. Rede: ninguém alcança a porta

- O servidor escuta **só em `127.0.0.1`**, nunca em `0.0.0.0`. O contêiner publica a
  porta só nesse endereço.
- O celular (fase 12) chega pelo `tailscale serve`, que termina HTTPS com
  certificado válido e só aceita dispositivos da minha tailnet.

### 2. Autenticação: login sempre, inclusive no PC

A tailnet sozinha não basta: um celular roubado desbloqueado está dentro dela.

| Camada | Como |
|---|---|
| Principal | **Passkey (WebAuthn)**. No celular, fica no gerenciador nativo (Google Password Manager ou iCloud Keychain), com biometria. No PC, o Chromium mostra um QR code, o celular confirma por Bluetooth. Uma passkey já é MFA: posse do aparelho + biometria. E não tem senha para vazar nem phishing: a passkey só responde para a origem certa |
| Reserva | Senha com hash **Argon2id** (`crypto.argon2` do Node) + **TOTP** obrigatório (Microsoft Authenticator) |
| Recuperação | Códigos de uso único gerados no setup, guardados offline, armazenados como hash |

- Rate limit e atraso crescente no login, na verificação do TOTP e nos códigos de
  recuperação.
- Os parâmetros do Argon2id seguem a recomendação atual da OWASP, conferida na
  estratégia da fase 3.

### 3. Sessão

- Cookie `HttpOnly; Secure; SameSite=Strict`, com id aleatório; o banco guarda só o
  hash do id. Quem lê o banco não consegue se passar por uma sessão.
- 30 dias por dispositivo, rotação do id no login e na reautenticação, lista de
  dispositivos com revogação ("desconectar celular").
- **Reautenticação** (passkey ou senha + TOTP, nos últimos minutos) para: conectar
  ou trocar a credencial do banco, criar token do MCP, exportar dados, mudar
  métodos de login.

### 4. Aplicação web

- **Toda entrada validada com Zod** na fronteira (HTTP, Pluggy, arquivos OFX/CSV,
  variáveis de ambiente). O que vem do banco também é entrada não confiável: a
  descrição de uma transação pode conter HTML.
- **SQL só pelo Drizzle** ou queries parametrizadas.
- **CSP rígida** sem `unsafe-inline` nem `unsafe-eval`; React escapa texto por
  padrão, e `dangerouslySetInnerHTML` é proibido por lint.
- **CSRF:** `SameSite=Strict` mais verificação de origem (`Origin`/`Sec-Fetch-Site`)
  em toda requisição que altera estado.
- **DNS rebinding:** o servidor recusa qualquer requisição cujo `Host` não esteja na
  lista permitida (`127.0.0.1:PORT` e, na fase 12, o nome da tailnet). Sem isso,
  uma página maliciosa poderia apontar um domínio próprio para `127.0.0.1` e falar
  com o app pelo navegador.
- Cabeçalhos: `X-Content-Type-Options`, `Referrer-Policy: no-referrer`,
  `frame-ancestors 'none'`, `Permissions-Policy` mínima.

### 5. Segredos

- A credencial do Meu Pluggy e a chave de assinatura de sessões **nunca** vão para o
  banco, o git, os logs ou o front. Ficam num **Podman secret** (montado como arquivo
  só leitura no contêiner) ou num arquivo `0600` fora do repositório.
- O front nunca fala com o Pluggy: só o servidor.

### 6. Dados em repouso e backup

- Disco com LUKS protege o PC desligado.
- O backup sai da máquina **já criptografado** (restic): HD externo agora, nuvem
  depois. A senha do repositório restic fica fora do backup.
- `morelife restore` é testado; backup que nunca foi restaurado não conta.

### 7. MCP e IA

- O servidor MCP (`apps/mcp`) acessa os dados **só pela API**, com um token próprio:
  passa pela mesma autenticação, autorização, validação e auditoria que o celular.
  Ele nunca lê o SQLite direto.
- Tokens com **escopos** que eu libero (`read:finance`, `write:categorization`,
  `write:goals`…), revogáveis, com expiração e auditados. Escrita sempre como
  proposta que eu aprovo no app.
- Tudo o que o Claude lê pelo MCP vai para a Anthropic como parte da conversa. É uma
  escolha consciente, por escopo.
- Categorização por LLM é **opt-in** e envia só descrição e valor, sem nome de conta.

### 8. Avisos e push

- Notificação no desktop pelo `notify-send` com texto genérico quando envolver valores.
- Web Push (fase 12) passa pelos servidores do Google ou da Apple: o payload diz só
  "você tem 1 aviso novo"; o detalhe aparece depois de abrir o app autenticado.

### 9. Auditoria

Log de eventos de segurança, guardado no banco e só acrescentado: login (sucesso e
falha), novo dispositivo, sessão revogada, reautenticação, token criado ou revogado,
credencial do banco alterada, sync, exportação.

### 10. Ordem de construção

Nenhum dado bancário real antes de existirem autenticação, sessões e backup
criptografado (fases 3 e 5). Fixtures são sempre sintéticas (D14).

## Alternativas

- **Confiar em `localhost` sem login no PC:** qualquer programa local leria tudo
  pelo HTTP, e uma página web maliciosa poderia tentar alcançar `127.0.0.1` por DNS
  rebinding. Rejeitada: login sempre. (O login não protege contra um malware
  rodando como meu usuário, que pode ler o arquivo do banco direto; contra isso, a
  defesa é não rodar código não confiável fora de sandbox.)
- **Só senha + TOTP:** funciona, mas é vulnerável a phishing e a vazamento de senha.
  Fica como reserva.
- **Expor o servidor na rede local:** qualquer dispositivo do Wi-Fi alcançaria a
  porta. Rejeitada em favor da Tailscale.

## Consequências

- Mais trabalho na fase 3 antes de qualquer valor visível.
- Perder o celular **e** os códigos de recuperação significa recuperar pelo acesso
  ao PC (comando local de reset que exige o usuário do sistema), a definir na
  estratégia da fase 3.
- Cada regra acima vira caso de teste de segurança nas estratégias.
