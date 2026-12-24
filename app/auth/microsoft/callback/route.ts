import { callbackRoute } from "@/lib/auth/siteOAuth";

/** Where Microsoft sends people back; the same checks as Google's callback, with Supabase's "azure" provider. */
export const GET = callbackRoute("microsoft");
