# Security Policy

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security problems.

Report them privately to **pomoc@examax.app** with "Security" in the subject. Include what you found, where (URL or file), and the steps to reproduce it. We will confirm receipt within 3 working days and keep you informed until it is fixed.

## Scope

- The website at https://examax.app and this repository.
- Out of scope: findings that need a compromised device or browser, social engineering, and denial-of-service through sheer request volume.

## What the site does to stay safe

- A strict Content Security Policy, HSTS, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a locked-down Permissions-Policy on every response.
- No ads or tracking cookies. The only outside services the browser reaches are Supabase (accounts), Cloudflare Turnstile (bot protection on the account forms) and Sanity (the changelog's images). Page views are counted with Vercel Web Analytics, served from our own domain.
- The marketing pages are static. The few server routes (contact form, payments, notifications) accept same-origin requests only, are rate-limited and size-limited, and keep every secret on the server.
- Dependencies are audited in CI (`pnpm audit --prod`) and kept current by Dependabot.
