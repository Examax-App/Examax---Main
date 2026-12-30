import { glue } from "@/components/enterprise/pieces";
import { Reveal } from "@/components/ui/Reveal";
import { cn } from "@/lib/cn";
import { SECTION_H2 } from "@/lib/type";

/** A section's heading on /tutors: one or two lines, and a line under them. The page's two big moments set it on the left. */
export function Heading({ id, lines, left = false, className, children }: { id: string; lines: [string] | [string, string]; left?: boolean; className?: string; children: string }) {
  return (
    <Reveal className={cn("flex flex-col px-5 pb-10 pt-12 sm:pb-[62px] sm:pt-24", left ? "items-start sm:px-8" : "items-center text-center", className)}>
      <h2 id={id} className={cn("text-balance text-charcoal", SECTION_H2)}>
        {glue(lines[0])}
        {lines[1] ? (
          <>
            {" "}
            {/* The narrowest phones break the line themselves. */}
            <br className="max-[380px]:hidden" />
            {glue(lines[1])}
          </>
        ) : null}
      </h2>
      <p className="mt-3 max-w-[600px] text-balance text-body-lg text-steel sm:text-body-xl">{glue(children)}</p>
    </Reveal>
  );
}
