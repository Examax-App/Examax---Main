import { isAuthError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { BRAND_MARK_PATHS } from "@/components/ui/BrandMark";

/*
 * /dashboard when the session couldn't be checked (27 Dec 2026, the user): the sign-in service didn't answer, which says
 * nothing about the session, so it isn't the 404. proxy.ts answers with this page itself: one document with its own
 * styles, nothing of the dashboard or the student in it, and no service, bundle or outside font behind it. The look is
 * ErrorPage's (components/ui), in the panel's theme (the examax-theme cookie DashboardShell writes).
 */

/** No status, 0, 429 or 5xx: the question failed on its way (as in data/account.server.ts). Any other status is an answer. */
export const failedOnTheWay = (error: unknown) => !!error && (!isAuthError(error) || !error.status || error.status === 429 || error.status >= 500);

/** Whether the browser holds a session, whole or in chunks (`.0`, `.1`), whatever it is worth. */
export const hasSessionCookie = (request: NextRequest) => request.cookies.getAll().some(({ name }) => /^sb-.+-auth-token(\.\d+)?$/.test(name));

const DARK = "color-scheme:dark;--page:#111;--line:#2a2a2a;--ink:#ededed;--soft:#a3a3a3;--button:#fff;--label:#111";

const STYLES = `
@font-face{font-family:Inter;font-weight:100 900;font-display:swap;src:url(/fonts/inter-v20/latin.woff2) format("woff2")}
@font-face{font-family:Inter;font-weight:100 900;font-display:swap;src:url(/fonts/inter-v20/latin-ext-a.woff2) format("woff2");unicode-range:U+0100-017F}
:root{color-scheme:light;--page:#fff;--line:#e5e5e5;--ink:#171717;--soft:#525252;--button:#000;--label:#fff}
:root[data-theme=dark]{${DARK}}
@media (prefers-color-scheme:dark){:root[data-theme=system]{${DARK}}}
*{box-sizing:border-box;margin:0}
html{overflow:clip auto}
body{position:relative;isolation:isolate;display:flex;min-height:100vh;min-height:100dvh;align-items:center;justify-content:center;overflow:hidden;padding:64px 24px;background:var(--page);color:var(--ink);font-family:Inter,ui-sans-serif,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.grid,.glow{position:absolute;z-index:-1;pointer-events:none}
.grid{inset:0 auto 0 calc(50% - 600px);width:1200px;--l:color-mix(in srgb,var(--line) 50%,transparent) 1px,transparent 1px;background:linear-gradient(var(--l)) 0 -1px/60px 60px,linear-gradient(90deg,var(--l)) 0 0/60px 60px;mask-image:linear-gradient(#000,transparent 320px),linear-gradient(90deg,transparent,#000 5% 95%,transparent);mask-composite:intersect}
.glow{inset:0 0 auto;height:80px;overflow:hidden}
.glow::before{content:"";position:absolute;inset:-40px -20% auto;height:28px;filter:blur(28px);background:linear-gradient(90deg,transparent,#2563eb5c,#2563eb,#2563ebd9,#2563eb4d,transparent)}
main{display:flex;max-width:448px;flex-direction:column;align-items:center;text-align:center}
.mark{display:grid;width:56px;height:56px;place-items:center;border-radius:16px;background:#0a0a0a;color:#fff;box-shadow:0 0 0 6px var(--page),0 0 0 7px var(--line)}
.mark svg{height:20px}
h1{margin-top:32px;font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.01em;text-wrap:balance}
p{margin-top:8px;font-size:15px;line-height:1.5;color:var(--soft)}
button{display:inline-flex;height:40px;margin-top:28px;align-items:center;justify-content:center;gap:8px;border:0;border-radius:8px;padding:0 16px;background:var(--button);color:var(--label);font:500 14px/20px inherit;font-family:inherit;cursor:pointer}
button:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
button:disabled{cursor:default;opacity:.6}
button svg{width:16px;height:16px}
button:disabled svg{animation:turn 1s linear infinite reverse}
@keyframes turn{to{rotate:360deg}}
@media (max-width:639px){main,button{width:100%}}
@media (prefers-reduced-motion:reduce){button:disabled svg{animation:none}}
`;

const page = (theme: "light" | "dark" | "system") => `<!DOCTYPE html>
<html lang="pl" data-theme="${theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Brak połączenia — Examax</title>
<style>${STYLES}</style>
</head>
<body>
<div class="grid" aria-hidden="true"></div>
<div class="glow" aria-hidden="true"></div>
<main role="alert">
<span class="mark" aria-hidden="true"><svg viewBox="0 0 224 202" fill="currentColor">${BRAND_MARK_PATHS.map((d) => `<path d="${d}"/>`).join("")}</svg></span>
<h1>Nie udało się połączyć.</h1>
<p>Sprawdź sieć i&nbsp;spróbuj ponownie.</p>
<button type="button" onclick="this.disabled=true;location.reload()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>Spróbuj ponownie</button>
</main>
</body>
</html>`;

export function noConnection(request: NextRequest) {
  const stored = request.cookies.get("examax-theme")?.value;
  return new NextResponse(page(stored === "dark" || stored === "system" ? stored : "light"), {
    status: 503,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
