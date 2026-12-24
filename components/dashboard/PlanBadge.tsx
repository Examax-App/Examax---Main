import { Crown } from "lucide-react";
import { lacks } from "@/lib/dashboard/plans";
import type { PlanTier } from "@/lib/dashboard/types";

/** dub's plan pill beside a dialog's title, a field or a locked option ("♕ PRO"), shown only to a plan without the feature. */
export function PlanBadge({ plan, needs }: { plan: PlanTier; needs: "pro" | "max" }) {
  if (!lacks(plan, needs)) return null;
  return (
    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-ash bg-paper-mist px-2 text-xs font-medium uppercase text-charcoal">
      <Crown className="size-3" strokeWidth={2} aria-hidden />
      {needs}
    </span>
  );
}
