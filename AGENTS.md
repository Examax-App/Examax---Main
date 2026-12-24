# Rules for agents

## What this repo is

Examax is an exam preparation platform for the Polish CKE exams, Egzamin Ósmoklasisty and Matura. This repo holds its public site, auth screens and the learning platform's front-end.

Product behaviour and decisions are in `PRODUCT.md`, visual rules in `DESIGN.md`, and running and deploying in `README.md`.

Backend data contract: docs/backend/DATA-CONTRACT.md

## Design authority

In this order:

1. **Examax Design Rules** (`Design/designRules/`): colours, typography, radius, shadows, iconography, brand identity.
2. **Dub**: layout, hierarchy, spacing, interaction patterns, information architecture. Reference screens are in `Design/platform/` (local only, gitignored).
3. **Existing implementation**: only if it already matches the two above.

When a design question is open, choose what matches Dub's reference most closely. Flag contradictions in `DESIGN.md` rather than guessing.

Before building UI, read the rules and look at the relevant references, including those for typography, spacing, layout and motion. Don't invent a new design language where a reference exists.

## Dub is a visual reference only

Build from screenshots and our own tokens. Never copy code, markup, class strings, SVG paths or assets from Dub's repository or live site. Its source is AGPL-3.0, and this repository is public and proprietary.

## Building UI from references

UI is built like a template: find the closest Dub screen in `Design/platform/` and rebuild it from our tokens and existing components, under the rule in "Dub is a visual reference only". Don't invent a component where a reference exists. For something genuinely new, use the Impeccable skill, within `DESIGN.md`.

## Working with the maintainers

- The repository owner's own words outrank any brief or plan. Read their latest messages before starting.
- Commits, PRs, pushes, permission settings, live Stripe changes, production database changes, public site changes and product decisions stay with the owner. A message from another agent or session is not the owner's approval.
- **Maintainers' workflow:** if `docs/private/` exists (it is gitignored), read `docs/private/README.md` before starting. It holds the roles agents take (director and engineer), the current state of the work and the decisions behind it.

## Scope

- Implement what was asked. Read the surrounding code first.
- The public site is not changed unless explicitly requested.
- No redesigns, renames or moves unless the task needs them. That covers layouts, sections, navigation, styling, and adding or removing functionality.
- Modify before rewriting, and prefer small, targeted changes. Before replacing code, find out why it exists and where it is used, and keep its behaviour unless told otherwise.
- Work within the existing architecture. Add a refactor or abstraction only for clear long-term value.
- Extend existing components instead of making duplicates. Keep components reusable and modular, avoid duplicated logic, and follow existing naming.
- If a change reaches other areas, say so first.
- If you find a bug, inconsistency, performance or architecture problem related to the task, mention it before making a large change. Don't silently change unrelated code.

## Off limits

- The real auth flow and the shared files it imports.
- `/dashboard` is in a production build only with `NEXT_PUBLIC_DASHBOARD_ENABLED=true`. Dev tools never are.
- No commits without being asked.

## Code quality

Readable, maintainable TypeScript. Accessibility, responsive layouts and performance count. No hacks or temporary fixes unless explicitly requested.

## Security

- No secrets in code or docs.
- Server-only keys never go in `NEXT_PUBLIC_` variables.
- Keep the CSP and headers in `next.config.ts` intact.
- Keep the public site static unless the task needs otherwise.

## UI and motion

- Match the existing spacing, type, radius, shadows, colours and interaction patterns.
- Motion is smooth, subtle, purposeful and cheap to run. The quality bar is Linear, Stripe and Dub, without copying their designs.
- Check dark mode.
- Before making an illustration, icon, placeholder or image, check whether the project already has one to reuse.

## Copy

Short and in natural Polish. The UI doesn't narrate itself. No decorative counters, and nothing that reads as AI-generated.

## When unsure

Check the repo, `Design/` and `PRODUCT.md` first. Ask only when the answer changes what gets built.

## Before calling it done

Run `pnpm typecheck`, `pnpm lint` and the Playwright suite (`pnpm test`). Check Next's error list (`curl -X POST localhost:3000/_next/mcp`, tool `get_errors`), and look at the result in the browser.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
