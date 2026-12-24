import { startRoute } from "@/lib/auth/siteOAuth";

/** "Kontynuuj przez Microsoft", and Settings › Połącz with ?mode=link: Google's twin, behind MICROSOFT_SIGN_IN_VIA_SITE (lib/auth/siteOAuth.ts). */
export const GET = startRoute("microsoft");
