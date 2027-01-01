import { readFileSync } from "node:fs";
import type { NextConfig } from "next";
import { projectId as sanityProjectId } from "./lib/sanity/env";
import { missingForDashboard } from "./lib/dashboard/enabled";
import { missingForPayments } from "./lib/stripe/mode";
import { supabaseEnv, supabaseOrigin } from "./lib/supabase/env";
import { FORMER_TUTORS_HOST, onLocalhost, TUTORS_HOST } from "./lib/tutorsHost";

const isDev = process.env.NODE_ENV !== "production";

/** Where /docs leads: the documentation lives on Mintlify. */
const DOCS_ORIGIN = "https://dokumentacja.examax.app";

/**
 * A production deployment without the Supabase project would ship a sign-in
 * that cannot start (the browser client throws on every click), so Vercel's
 * production builds stop here and name the missing variable. CI and local
 * builds without it still pass.
 */
if (process.env.VERCEL_ENV === "production") supabaseEnv();

/** The same for payments: switched on there (STRIPE_CHECKOUT_ENABLED), they need the live key, the webhook's secret and the billing store. */
const unpayable = missingForPayments(process.env);
if (unpayable) throw new Error(`${unpayable} is missing or not live, but STRIPE_CHECKOUT_ENABLED is "true" (see .env.example).`);

/** And for the dashboard: a production build with it on (NEXT_PUBLIC_DASHBOARD_ENABLED) needs its database and the billing store. */
const undashed = missingForDashboard(process.env);
if (undashed) throw new Error(`${undashed} is missing or not on, but NEXT_PUBLIC_DASHBOARD_ENABLED is "true" (see .env.example).`);

/**
 * Content Security Policy. Everything the site loads is its own: fonts are
 * self-hosted at build time (next/font), and every image, video and script
 * is served from this origin. Next's App Router hydrates through inline
 * scripts, hence 'unsafe-inline' for scripts; there is no user-generated
 * content anywhere on the site for it to be exploited through. Development
 * adds what React's dev tooling and hot reload need ('unsafe-eval', the HMR
 * websocket, and the debug build of Vercel Analytics, which only development
 * loads from Vercel's CDN; in production it is served from this origin).
 * The outside sources: Sanity (its image CDN, and the project's API for live
 * content updates, lib/sanity/live.ts); Supabase, which the auth forms call
 * from the browser (lib/supabase/client.ts) and whose Storage holds the
 * e-mail logo the dev panel's previews show; and Cloudflare Turnstile, whose
 * script and challenge frame guard those forms (components/auth/Turnstile.tsx).
 */
const sanityApi = ` https://${sanityProjectId}.api.sanity.io https://${sanityProjectId}.apicdn.sanity.io`;
const supabaseApi = supabaseOrigin ? ` ${supabaseOrigin}` : "";
const turnstile = "https://challenges.cloudflare.com";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${turnstile}${isDev ? " 'unsafe-eval' https://va.vercel-scripts.com" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://cdn.sanity.io${supabaseApi}`,
  "font-src 'self' data:",
  "media-src 'self' blob:",
  `connect-src 'self'${sanityApi}${supabaseApi}${isDev ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  `frame-src ${turnstile}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' mailto:",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

/** The app's version for the dashboard's footer line, set at build time: importing package.json in a component would ship the whole file (scripts included) to the browser. */
const APP_VERSION: string = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;

/**
 * The tutors' address (30 Dec 2026, lib/tutorsHost.ts): it shows the teachers' and tutors' login page (app/tutors/login) at
 * /login, and any other page there leads to the same path on examax.app, so there is no second copy of the site. In
 * development its name on localhost behaves the same and leads back to localhost, on whichever port it runs. The former address leads to the new one's login from every page.
 */
const isHost = (...hosts: string[]) => ({ type: "host" as const, value: hosts.map((host) => host.replaceAll(".", "\\.")).join("|") });
const tutorsHost = isDev ? isHost(TUTORS_HOST, onLocalhost(TUTORS_HOST)) : isHost(TUTORS_HOST);
const localhost = (host: string) => `http://${host}:${process.env.PORT ?? 3000}`;
/** Every page, but no file a page loads: the build's own, fonts, icons and pictures (by their extension), and /.well-known. */
const PAGES = "/:path((?!_next/|_vercel/|\\.well-known/|.*\\.(?:avif|css|gif|ico|jpg|js|png|svg|webmanifest|webp|woff2)$).*)";
/** All of them but the login page. */
const LEAVES_TUTORS = PAGES.replace("(?!", "(?!login$|");

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_APP_VERSION: APP_VERSION,
    /* Links between examax.app and the tutors' address are full only on the live site (lib/tutorsUrl.ts). */
    NEXT_PUBLIC_LIVE_SITE: String(process.env.VERCEL_ENV === "production"),
  },
  /** No "X-Powered-By: Next.js" on responses. */
  poweredByHeader: false,
  /**
   * Next's development badge sits in the bottom-right corner, at the end of
   * the Examax dev panel's buttons (components/dev/DevTools.tsx), so it no
   * longer covers the dashboard's account menu in the bottom-left.
   */
  devIndicators: { position: "bottom-right" },
  /** Never ship source maps to the browser (the default, kept explicit). */
  productionBrowserSourceMaps: false,
  /**
   * Development-only routes (docs/database/SCHEMA.md §10): files named
   * page.dev.tsx or route.dev.ts, such as the CKE review tool under
   * app/dashboard/review, are routes only under `next dev`. Any other build
   * keeps Next's default extensions, so those files are never routes there.
   * The dashboard's own routes are ordinary files, behind lib/dashboard/enabled.ts.
   */
  ...(process.env.NODE_ENV === "development" ? { pageExtensions: ["tsx", "ts", "jsx", "js", "dev.tsx", "dev.ts"] } : {}),
  /** Sanity's image CDN, for next/image (build the URL with urlFor in lib/sanity/image.ts). */
  images: {
    /** 75 is Next's default; 90 is for /brand's screenshots, whose small text must stay sharp. */
    qualities: [75, 90],
    remotePatterns: [{ protocol: "https", hostname: "cdn.sanity.io", pathname: `/images/${sanityProjectId}/**` }],
  },
  /**
   * One host for search engines: www.examax.app answers on Vercel too, so it
   * sends every path to examax.app (the canonical host) instead of serving a
   * second copy of the site. The privacy policy lives under /legal, as dub's
   * does; the short path still finds it.
   */
  async redirects() {
    return [
      { source: "/:path*", has: [{ type: "host", value: "www.examax.app" }], destination: "https://examax.app/:path*", permanent: true },
      ...["/", PAGES].flatMap((source) => [
        { source, has: [isHost(FORMER_TUTORS_HOST)], destination: `https://${TUTORS_HOST}/login`, permanent: false },
        ...(isDev ? [{ source, has: [isHost(onLocalhost(FORMER_TUTORS_HOST))], destination: `${localhost(onLocalhost(TUTORS_HOST))}/login`, permanent: false }] : []),
      ]),
      { source: "/", has: [tutorsHost], destination: "/login", permanent: false },
      { source: "/tutors/login", has: [tutorsHost], destination: "/login", permanent: false },
      ...(isDev ? [{ source: LEAVES_TUTORS, has: [isHost(onLocalhost(TUTORS_HOST))], destination: `${localhost("localhost")}/:path`, permanent: false }] : []),
      { source: LEAVES_TUTORS, has: [isHost(TUTORS_HOST)], destination: "https://examax.app/:path", permanent: false },
      { source: "/tutors/login", has: [isHost("examax.app")], destination: `https://${TUTORS_HOST}/login`, permanent: false },
      { source: "/privacy", destination: "/legal/privacy", permanent: true },
      { source: "/terms", destination: "/legal/terms", permanent: true },
      { source: "/cookies", destination: "/legal/cookies", permanent: true },
      { source: "/gdpr", destination: "/legal/gdpr", permanent: true },
      { source: "/docs", destination: DOCS_ORIGIN, permanent: false },
      { source: "/docs/:path*", destination: `${DOCS_ORIGIN}/:path*`, permanent: false },
    ];
  },
  /**
   * Microsoft's publisher-domain check (Entra → Branding & properties) asks
   * for /.well-known/microsoft-identity-association without the extension
   * as well as with it; both answer with the same JSON file in public/.
   */
  async rewrites() {
    return {
      /* Before the pages are looked up, so the tutors' /login wins over the students' on their address. */
      beforeFiles: [{ source: "/login", has: [tutorsHost], destination: "/tutors/login" }],
      afterFiles: [{ source: "/.well-known/microsoft-identity-association", destination: "/.well-known/microsoft-identity-association.json" }],
      fallback: [],
    };
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      /* The self-hosted fonts' paths carry their version (public/fonts/inter-v20), so they never change in place. */
      { source: "/fonts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
};

export default nextConfig;
