import { notFound } from "next/navigation";

/*
 * Hidden (D1, 2026-11-20): the essay page showed a prompt Examax wrote, not a CKE one, which breaks the CKE-only
 * rule. The route answers the dashboard's 404; components/dashboard/views/EssayView.tsx is kept for later.
 */
export default function EssayPage() {
  notFound();
}
