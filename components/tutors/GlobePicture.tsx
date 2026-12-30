import { cn } from "@/lib/cn";

/** The globe standing still: until the moving one (Globe.tsx) has loaded, and in its place where no graphics chip draws. It is that globe's own picture, at rest. */
export function GlobePicture({ className }: { className?: string }) {
  return (
    <div className={cn("aspect-square", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- one small file, already in its only size */}
      <img src="/tutors/globe.avif" alt="" width={720} height={720} loading="lazy" decoding="async" className="size-full" />
    </div>
  );
}
