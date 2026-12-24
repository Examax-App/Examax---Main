import { startRoute } from "@/lib/auth/siteOAuth";

/** "Kontynuuj przez Google", and Settings › Połącz with ?mode=link: leaves for Google, returning to this site (lib/auth/siteOAuth.ts). */
export const GET = startRoute("google");
