<p align="center">
  <a href="https://examax.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.png">
      <img src="docs/images/banner-light.png" alt="Examax: egzamin ósmoklasisty i matura na oryginalnych arkuszach CKE" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://examax.app">Website</a> ·
  <a href="https://examax.app/updates">Changelog</a> ·
  <a href="PRODUCT.md">Product</a> ·
  <a href="DESIGN.md">Design</a> ·
  <a href="#documentation">Documentation</a>
</p>

<p align="center">
  <a href="https://github.com/Examax-App/Examax---Main/actions/workflows/ci.yml"><img src="https://github.com/Examax-App/Examax---Main/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

Examax is an exam preparation platform for the Polish CKE exams: Egzamin Ósmoklasisty and Matura. Students practise on original CKE tasks, follow a roadmap set to their exam date, sit full papers under exam rules, and get help from an AI tutor that guides them to the answer instead of giving it away.

This repository holds the whole web app: the public site, accounts, the learning platform and its database.

![The student's start page: today's plan, the tutor, papers and subjects](docs/images/app-start.png)

## What's inside

| | |
| --- | --- |
| **Trening** | Practice on official CKE tasks, by subject, topic and difficulty, with worked solutions |
| **Roadmapa** | Every topic for the student's exam, in an order set by the exam date and a diagnostic quiz |
| **Symulacje** | Full CKE papers in the official time, without hints, followed by a report |
| **Postępy** | Results, activity and readiness per subject and topic |
| **Korepetytor AI** | A tutor that asks for the next step. It proposes changes to the plan, and the student approves them |

Mathematics, Polish and English are covered.

| Training | Exam papers |
| --- | --- |
| ![Training library](docs/images/app-training.png) | ![Exam papers](docs/images/app-simulations.png) |

## How it fits together

```mermaid
flowchart LR
  B["Browser<br/>Next.js, React"] --> A["Examax server<br/>route handlers on Vercel"]
  A --> D[("Supabase<br/>Postgres, Auth, Storage")]
  A --> S["Stripe<br/>plans and payments"]
  S -- signed webhook --> A
  A --> G["Vercel AI Gateway<br/>Korepetytor AI"]
  A --> R["Resend<br/>e-mail"]
  C["Sanity<br/>changelog"] --> A
```

- **Answers are graded on the server.** The browser never decides a score, a plan or a limit.
- **Row-level security** keeps each student's data to that student.
- **Plans change only on Stripe's word**, through a signed webhook or a read from Stripe.
- **The AI has limits and boundaries:** it works from the student's own data, within daily limits, and asks before it changes anything.

## Stack

[Next.js 16](https://nextjs.org) (App Router) · React 19 · TypeScript · Tailwind CSS 4 · [Supabase](https://supabase.com) · [Stripe](https://stripe.com) · [AI SDK](https://ai-sdk.dev) · [Sanity](https://www.sanity.io) · [Remotion](https://www.remotion.dev) · [Playwright](https://playwright.dev)

## Getting started

You need Node.js 20.9 or newer (22 recommended, see `.nvmrc`) and [pnpm](https://pnpm.io) 11.

```bash
pnpm install
cp .env.example .env.local   # then fill in the values
pnpm dev                     # http://localhost:3000
```

The public site runs without any values. Accounts and the dashboard need the Supabase variables. Every `.env*` file except the example is gitignored.

| Command | What it does |
| --- | --- |
| `pnpm dev` | Development server |
| `pnpm check` | Typecheck, lint and build; run before every push |
| `pnpm test` | Playwright end-to-end tests |
| `pnpm build` / `pnpm start` | Production build, and serving it |

All of them are in [Scripts](docs/development/scripts.md).

## Project structure

```
app/          Routes: public pages, accounts, dashboard and API
components/   UI, by area
lib/          Data, rules and server code: dashboard, AI, billing, auth
supabase/     Migrations, database tests and auth e-mail templates
tests/        Playwright end-to-end tests
scripts/      Tooling: CKE import, build checks, billing and AI checks
remotion/     The product films
docs/         Technical documentation
Design/       Design rules
```

## Documentation

| Document | What it covers |
| --- | --- |
| [Product](PRODUCT.md) | What Examax does, for whom, and the rules behind it |
| [Design](Design/designRules/DESIGN.md) | Colour, type, spacing, motion |
| [Database](docs/database/SCHEMA.md) | Tables, access rules and decisions |
| [Data contract](docs/backend/DATA-CONTRACT.md) | How the dashboard talks to the server |
| [Accounts](docs/development/accounts.md) | Sign-in methods, routes and auth e-mails |
| [Payments](docs/development/payments.md) | Checkout, webhooks, live and sandbox |
| [Content](docs/development/content.md) | The changelog in Sanity |
| [Brand assets](docs/development/brand-assets.md) | Logo, icons and how they are made |
| [Contributor rules](AGENTS.md) | How people and AI agents work in this repository |

## Deployment

Examax runs on [Vercel](https://vercel.com). The variables are listed in `.env.example`; secrets are server-only and never start with `NEXT_PUBLIC_`.

The dashboard is one switch: `NEXT_PUBLIC_DASHBOARD_ENABLED=true` at build time, together with `BILLING_DB_ENABLED=true`. Without it, every dashboard page and route answers 404. `pnpm build` ends with a check that refuses a build containing a development tool or a secret.

## Security

Please report vulnerabilities privately, as described in [`SECURITY.md`](SECURITY.md).

## License

Proprietary. © Examax. All rights reserved. This code may not be copied, modified or distributed without permission.
