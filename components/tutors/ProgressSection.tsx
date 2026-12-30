import { Heading } from "@/components/tutors/Heading";
import { Plan } from "@/components/tutors/Plan";

/** Section 4: the plan is the tutor's own; the progress counts itself. */
export function ProgressSection() {
  return (
    <section id="postepy" aria-labelledby="progress-heading" className="relative scroll-mt-14 overflow-clip border-b border-ash bg-canvas-muted px-4">
      <div className="relative mx-auto max-w-[var(--page-max-width)] border-x border-ash">
        <Heading id="progress-heading" left lines={["Plan", "ucznia"]}>
          Dopisujesz tematy, zmieniasz kolejność i odhaczasz lekcje. Postępy aktualizują się po odhaczeniu lekcji.
        </Heading>
        <div className="px-3 pb-5 sm:px-8 sm:pb-14">
          <Plan />
        </div>
      </div>
    </section>
  );
}
