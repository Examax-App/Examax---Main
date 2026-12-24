# Scripts

| Script | What it does |
| --- | --- |
| `pnpm dev` | Development server with hot reload; compiles every dashboard route in the background once it answers (`EXAMAX_NO_WARM=1` skips it) |
| `pnpm dev:warm` | Compiles every dashboard route of a running dev server and prints their times |
| `pnpm build` | Production build |
| `pnpm start` | Serve the production build |
| `pnpm lint` / `pnpm lint:fix` | ESLint (Next.js rules) |
| `pnpm typecheck` | TypeScript, no emit |
| `pnpm check` | Typecheck, lint and build; run before every push |
| `pnpm audit:prod` | Audit production dependencies for known vulnerabilities |
| `pnpm test` | Playwright end-to-end tests. Reuses the dev server on :3000 or starts one; set `E2E_BASE_URL` to test another address |
| `pnpm test:ui` | The same tests in Playwright's interactive UI |
| `pnpm test:report` | Open the last HTML test report |
| `pnpm test:install` | Install the browsers Playwright needs (once per machine, and after upgrading Playwright) |
| `pnpm ai:mock` | Korepetytor AI's checks against the AI SDK's mock model: tools, proposals, limits, the guard, the context's privacy. No key, no network, no tokens |
| `pnpm film:studio` | Open Remotion Studio for the launch film |
| `pnpm film:audio` | Synthesise the film's soundtrack (Python 3 with numpy and scipy) |
| `pnpm film:render` | Render the launch film to `public/about/examax-film.mp4` |
| `pnpm film:poster` | Render the film's poster frame |
| `pnpm short:audio` | Synthesise the portrait short's soundtrack (`remotion/audio/short.py`, numpy and scipy) |
| `pnpm short:render` | Render the 90-second portrait short (1080×1920, for Instagram, TikTok and X) to `remotion/out/`. Downloadable from the dev panel's Eksporty menu, never shipped |
| `pnpm short:cover` | Render the short's cover image to `remotion/out/` |
| `pnpm cke:*` | The CKE import: fetch papers, import tasks and figures, check and sweep the bank. Development database only |
| `pnpm billing:modes` | Checks that live and sandbox payments can't mix, with made-up keys |
| `pnpm limits:check` | Checks the shared request limits across two servers |
| `pnpm notify:mock` / `pnpm report:mock` | Checks notices and problem reports without sending anything |
