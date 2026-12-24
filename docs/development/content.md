# Content

Content (the changelog at `/updates`, to start) comes from [Sanity](https://www.sanity.io), project `64k3ozib`, dataset `production`.

- **Studio:** a separate repo, [Examax-App/Examax---CMS](https://github.com/Examax-App/Examax---CMS) (`npm run dev` there, http://localhost:3333) and hosted at [examax.sanity.studio](https://examax.sanity.studio). Its README explains how posts are written and how they reach the site.
- **In the app:** `lib/sanity` reads it, with `sanityFetch` and `<SanityLive />` from `lib/sanity/live.ts` for live content and `urlFor` for images.
- **Types:** after changing the schema or a GROQ query, run `npm run typegen` in the Studio to regenerate `sanity.types.ts`.
- **Variables:** `NEXT_PUBLIC_SANITY_PROJECT_ID` and `NEXT_PUBLIC_SANITY_DATASET` are public and fall back to `64k3ozib` / `production`, so CI and preview builds work without them. `SANITY_API_READ_TOKEN` is a viewer token, server-only, never sent to the browser.
