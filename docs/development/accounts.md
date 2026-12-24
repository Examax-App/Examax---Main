# Accounts

Accounts run on [Supabase Auth](https://supabase.com/docs/guides/auth), project `eijggddzbwjtmpifoalj`.

- **Sign-in methods:** e-mail and password, sign-in links, Google, Microsoft and passkeys. Facebook appears once it is switched on in Supabase.
- **Account actions:** password reset, address change and account deletion.
- **Bots:** Cloudflare Turnstile guards sign-up, sign-in, links, resets and passkey sign-in. Supabase verifies every token itself (Attack Protection → CAPTCHA), so there is no secret on our side for these.
- **Passkeys** belong to `examax.app` (Supabase's relying party), so they can be added and used there only. On localhost the prompt is refused and the forms say so.

## Where the code is

- `lib/supabase/`: the browser, server and admin (secret-key, server-only) clients, and the session refresh that the root `proxy.ts` runs on the account pages only, so the marketing site stays static.
- `lib/auth/`: where auth sends people (`redirect.ts`, with `safeNext` against open redirects), Polish error messages, the provider switchboard read from Supabase, passkey helpers, the server actions, and the Google flow on our own domain (`google.ts`, so Google's screen names Examax rather than supabase.co; on with `GOOGLE_SIGN_IN_VIA_SITE=true`).
- `components/dev/`: the Examax dev panel, localhost only. Its corner button opens every auth screen, dialog, e-mail and message, rendered from the real components in a preview mode that sends nothing. Production builds do not contain it.

## Routes

| Route | Job |
| --- | --- |
| `app/login`, `app/signup` | The forms |
| `app/auth/callback` | OAuth and PKCE codes |
| `app/auth/google` | The Google flow |
| `app/auth/confirm` | Every e-mail link: the page confirms by itself on open, through a POST its script sends, then lands with a toast |
| `app/verify` | Expired links, resend, the halfway point of an address change |
| `app/reset-password` | Setting a new password |
| `app/account-deleted` | A session whose account is gone |
| `app/welcome` | The signed-in page while the dashboard is switched off, with the account settings and passkeys |

## Auth e-mails

`supabase/templates/` holds the e-mails Supabase Auth sends. Supabase does not read these files: paste each one into **Authentication → Emails → Templates**, one template per tab, under **Body → Source**.

| Template tab | File | Subject |
| --- | --- | --- |
| Confirm sign up | `confirmation.html` | Potwierdź swój adres e-mail |
| Magic link | `magic_link.html` | Twój link do logowania w Examax |
| Reset password | `recovery.html` | Ustaw hasło w Examax |
| Change email address | `email_change.html` | Potwierdź zmianę adresu e-mail |

The button points at `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=…` rather than Supabase's `{{ .ConfirmationURL }}`. `{{ .RedirectTo }}` is the address the app asked Supabase to return to (`emailRedirect` in `lib/auth/client.ts`): `/auth/confirm?next=…` on whichever site the visitor started from, so the same templates work on `localhost:3000` and `examax.app`. It always carries a query string, which is why the template continues with `&`.

- **Any device:** a `token_hash` link works wherever it is opened. The default link carries a PKCE code that only the browser that asked for the e-mail can redeem.
- **Mail scanners:** `/auth/confirm` spends the token only through that POST, never on a GET. Gmail and school Outlook accounts (Safe Links) fetch links on their own, which would otherwise use the link up before the student clicked it.
- **Allowed origins only:** Supabase uses `RedirectTo` only for addresses under Authentication → URL Configuration → Redirect URLs (`http://localhost:3000/**` and `https://examax.app/**` are listed). For anything else it substitutes the Site URL and the link breaks, so add a host there before sending e-mails from it, such as a Vercel preview.
- **Left at the default:** a template still using `{{ .ConfirmationURL }}` works in the same browser, because `/auth/confirm` hands the code to `/auth/callback`.
- **No "copy this link" line:** the button is the only way in, on purpose.

The logo is in Supabase Storage, in the public `email` bucket: `https://eijggddzbwjtmpifoalj.supabase.co/storage/v1/object/public/email/examax-logo.png`. It is a copy of `public/brand/email-logo.png`, on the project's own domain so it also shows in the dashboard's template preview and needs no deploy. The bucket takes PNGs up to 1 MB, can be read by URL but not listed, and only the secret key can write to it. To replace the logo, upload over the same path.

The markup is built for e-mail clients: tables, inline styles, a fixed-width frame for Outlook on Windows (`<!--[if mso]>`), a button Outlook can pad, and a logo on solid white so dark-mode inboxes cannot hide it. Edit with that in mind.
