import Image from "next/image";
import kacper from "@/public/mockups/learner-kacper.jpg";
import maja from "@/public/mockups/learner-maja.jpg";
import szymon from "@/public/mockups/learner-szymon.jpg";
import zuzanna from "@/public/mockups/learner.jpg";
import { cn } from "@/lib/cn";

const PHOTOS = { kacper, maja, szymon, zuzanna };

/** One of the site's sample learners, by the photo it already uses for them. */
export function Learner({ who, size, className }: { who: keyof typeof PHOTOS; size: number; className?: string }) {
  return <Image src={PHOTOS[who]} alt="" width={size} height={size} sizes={`${size}px`} className={cn("shrink-0 object-cover", className)} style={{ width: size, height: size }} />;
}
