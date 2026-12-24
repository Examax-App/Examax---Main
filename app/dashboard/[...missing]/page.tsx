import { notFound } from "next/navigation";

/** Any address under /dashboard that no page answers: the panel's own not-found, inside the shell, rather than the site's. */
export default function MissingDashboardPage() {
  notFound();
}
