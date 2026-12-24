import { Suspense } from "react";
import type { Metadata } from "next";
import { DiscoverView } from "@/components/dashboard/views/DiscoverView";

export const metadata: Metadata = { title: "Odkrywaj treningi" };

/** The marketplace reads its filters from the URL, which needs a Suspense boundary. */
export default function DiscoverPage() {
  return (
    <Suspense fallback={null}>
      <DiscoverView />
    </Suspense>
  );
}
