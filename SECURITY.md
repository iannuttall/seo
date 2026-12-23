# Security

## Report a vulnerability

Do not open a public issue for a suspected vulnerability.

Use GitHub's private vulnerability reporting flow:

```txt
https://github.com/iannuttall/seo/security/advisories/new
```

Include the affected command, package, or workflow, clear reproduction steps,
and the practical impact. Remove Google tokens, API keys, account identifiers,
analytics data, private URLs, and client data from every example.

Use [GitHub Issues](https://github.com/iannuttall/seo/issues) for ordinary
questions and non-sensitive bugs.

## Local data and credentials

`seo` is local-first. Settings, Google OAuth metadata, provider keys and
caches stay on the machine running the command. Access and refresh tokens
use the operating-system keychain when enabled; fallback token files and local
credential files use private file permissions.

Local first does not mean offline. Crawls, connected accounts, research
providers, Chrome UX Report, package checks, and anonymous telemetry
can make the direct network requests described in the
[privacy policy](https://seoskill.dev/privacy).

Desktop OAuth client credentials are not confidential secrets. User tokens,
provider API keys, and analytics data are confidential and must never be
committed, pasted into issues, or included in fixtures.

The hosted tools keep provider keys on the server. Public forms never receive
them.

Use `seo privacy` to inspect local files. `seo reset --yes` removes Google
tokens, saved provider credentials, and the local config,
cache, and log directories. Reset stops before deleting those directories if
an active keychain credential cannot be removed. Environment variables remain
under the control of your shell or runtime. Google grants can also be revoked at
<https://myaccount.google.com/connections>.
