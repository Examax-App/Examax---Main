import { notFound } from "next/navigation";

/**
 * Not reachable for now (2 Dec 2026): the site's own 404, as for an unknown address. It returns with an admin removal
 * path (post-MVP), which will write a record and set a one-time pass for it. The page's body (components/auth/
 * AccountDeleted) stays, shown in the dev panel.
 */
export default function AccountDeletedPage() {
  notFound();
}
