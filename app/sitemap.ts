import type { MetadataRoute } from "next";
import { GUIDES, GUIDES_PATH, PUBLISHED } from "@/components/guides/guides";
import { COOKIES_UPDATED } from "@/components/legal/cookies";
import { GDPR_UPDATED } from "@/components/legal/gdpr";
import { PRIVACY_UPDATED } from "@/components/legal/privacy";
import { TERMS_UPDATED } from "@/components/legal/terms";
import { sanityFetch } from "@/lib/sanity/live";
import { UPDATES_QUERY } from "@/lib/sanity/queries";
import { SITE_URL } from "@/lib/seo";

/** Every public page, most important first. `updated` only where the page itself holds the date: a guessed one teaches search engines to ignore them all. */
const PAGES: Array<{ path: string; priority: number; updated?: string }> = [
  { path: "", priority: 1 },
  { path: "/training", priority: 0.9 },
  { path: "/roadmap", priority: 0.9 },
  { path: "/progress", priority: 0.9 },
  { path: "/simulation", priority: 0.9 },
  { path: "/agents", priority: 0.9 },
  { path: "/pricing", priority: 0.8 },
  { path: "/math", priority: 0.8 },
  { path: "/polish", priority: 0.8 },
  { path: "/english", priority: 0.8 },
  { path: "/matura", priority: 0.8, updated: PUBLISHED },
  { path: "/egzamin-osmoklasisty", priority: 0.8, updated: PUBLISHED },
  { path: GUIDES_PATH, priority: 0.7, updated: PUBLISHED },
  ...Object.values(GUIDES).map(({ path, published }) => ({ path, priority: 0.7, updated: published })),
  { path: "/enterprise", priority: 0.7 },
  { path: "/tutors", priority: 0.6 },
  { path: "/about", priority: 0.6 },
  { path: "/updates", priority: 0.6 },
  { path: "/brand", priority: 0.4 },
  { path: "/contact", priority: 0.5 },
  { path: "/contact/sales", priority: 0.4 },
  { path: "/contact/support", priority: 0.4 },
  { path: "/legal/privacy", priority: 0.3, updated: PRIVACY_UPDATED },
  { path: "/legal/terms", priority: 0.3, updated: TERMS_UPDATED },
  { path: "/legal/cookies", priority: 0.3, updated: COOKIES_UPDATED },
  { path: "/legal/gdpr", priority: 0.3, updated: GDPR_UPDATED },
];

/*
 * Rebuilt hourly: the sitemap is outside /updates, so the live refresh that
 * picks up a newly published post there never reaches it.
 */
export const revalidate = 3600;

/** /sitemap.xml — the pages above, then every changelog post from Sanity. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { data: posts } = await sanityFetch({ query: UPDATES_QUERY, perspective: "published", stega: false });
  const newest = posts.map((post) => post._updatedAt).sort().at(-1);
  return [
    ...PAGES.map(({ path, priority, updated }) => {
      /* The changelog's list changes with its posts. */
      const lastModified = path === "/updates" ? newest : updated;
      return { url: `${SITE_URL}${path}`, changeFrequency: "weekly" as const, priority, ...(lastModified ? { lastModified } : {}) };
    }),
    ...posts.map((post) => ({ url: `${SITE_URL}/updates/${post.slug}`, lastModified: post._updatedAt, priority: 0.5 })),
  ];
}
