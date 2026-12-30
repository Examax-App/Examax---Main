import Link from "@/components/ui/Link";
import { TUTORS_LOGIN } from "@/lib/tutorsUrl";

/** The dotted card that leads from one login to the other. */
export function DottedCard({ href, question, children }: { href: string; question: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="focus-ring relative block overflow-hidden rounded-lg border border-ash bg-canvas-muted px-2 py-4 transition-colors hover:bg-paper-mist">
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(var(--color-ash)_1px,transparent_1px)] [background-position:1px_5px] [background-size:12px_12px]" />
      <div className="relative text-center text-sm text-steel">
        <p className="text-balance">{question}</p>
        <span className="block font-semibold text-graphite">{children}</span>
      </div>
    </Link>
  );
}

/** The way from the students' login and sign-up to the one for tutors, teachers and schools. The words are here once, so both pages say the same. */
export function TeacherCard() {
  return (
    <DottedCard href={TUTORS_LOGIN} question="Szukasz konta korepetytora, nauczyciela lub szkoły?">
      Zaloguj się do Examax dla{"\u00a0"}nauczycieli
    </DottedCard>
  );
}
