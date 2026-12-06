# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue.

Report it privately through GitHub:
[Security → Report a vulnerability](https://github.com/DaviFelype/morelife/security/advisories/new).

Include what you can: affected version or commit, steps to reproduce, and impact.
You will get an answer within 7 days. Once a fix is released, the advisory is
published with credit to you, unless you prefer to stay anonymous.

## Supported versions

Until 1.0.0, only the latest release gets security fixes.

## Scope

morelife is a single-user app that runs on the owner's machine and handles
personal financial data. In scope:

- the server: authentication (passkeys, password + TOTP, recovery codes),
  sessions, authorization, input validation, and the HTTP API;
- the web app: XSS, CSRF, content security policy, session handling;
- the bank sync: how Pluggy credentials are stored and how bank data is
  validated before it is stored;
- the MCP server: token scopes and what each scope can read or change;
- backups: encryption and restore;
- the container image and the release pipeline: GitHub Actions workflows, image
  signing, provenance and the signature check in `morelife update`.

Out of scope: vulnerabilities in Pluggy, the banks, Tailscale or other upstream
services. Report those to their maintainers.

## Data

The repository never holds real financial data. Test fixtures are synthetic. If
you find anything that looks like real personal or financial data in the
repository or its history, report it privately as above.
