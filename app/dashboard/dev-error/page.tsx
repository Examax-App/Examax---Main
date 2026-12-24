import { notFound } from "next/navigation";
import { DevErrorPreview } from "@/components/dashboard/DevErrorPreview";

/** Development only: the panel's error screen on demand, for review (the Dane pill's "Pokaż stronę błędu"). */
export default function DevErrorPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DevErrorPreview />;
}
