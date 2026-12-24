"use client";

import { SiteErrorScreen } from "@/components/ui/SiteErrorScreen";

/** A page outside the panel failed (the public site, sign-in, /welcome): Examax's own screen, never Next's default. The panel has its own, app/dashboard/error.tsx. */
export default function SiteError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <SiteErrorScreen error={error} retry={retry} />;
}
