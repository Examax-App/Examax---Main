import { BookMarked, ChevronRight, Languages, Sigma } from "lucide-react";
import { E8Icon } from "@/components/ui/E8Icon";
import Link from "@/components/ui/Link";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { prefetchFor } from "@/lib/routes";

const EXAMS = [
  { mark: E8Icon, name: "Ósmoklasista", since: "od 2019" },
  { mark: MaturaIcon, name: "Matura", since: "od 2023" },
];

const SUBJECTS = [
  { icon: Sigma, name: "Matematyka", href: "/math" },
  { icon: BookMarked, name: "Język polski", href: "/polish" },
  { icon: Languages, name: "Język angielski", href: "/english" },
];

/** What Examax covers: each exam in its own row, by its original mark, with its three subjects. */
export function ExamsBand() {
  return (
    <section aria-labelledby="exams-heading" className="relative overflow-clip border-b border-ash bg-white px-4">
      <div className="mx-auto max-w-[var(--page-max-width)] border-x border-ash">
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-5 py-4 text-center text-body font-medium">
          <h2 id="exams-heading" className="text-balance text-slate">
            Wszystko, czego uczeń potrzebuje do{"\u00a0"}egzaminu.
          </h2>
          <Link href="/simulation" prefetch={prefetchFor("/simulation")} className="focus-ring group flex items-center gap-1 rounded-sm text-fog transition-colors hover:text-charcoal">
            Zobacz arkusze
            <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" strokeWidth={2} aria-hidden />
          </Link>
        </div>
        {EXAMS.map((exam) => (
          <div key={exam.name} className="grid grid-cols-3 border-t border-ash lg:grid-cols-4">
            <h3 className="relative col-span-3 flex h-20 items-center justify-center gap-2.5 font-satoshi text-body-xl font-medium text-charcoal lg:col-span-1">
              <exam.mark className="h-7 w-10" />
              {exam.name}
              <span className="absolute bottom-0 right-0 border-l border-t border-ash px-1.5 py-0.5 font-inter text-[11px] font-normal leading-4 text-fog">{exam.since}</span>
            </h3>
            {SUBJECTS.map((subject) => (
              <Link
                key={subject.name}
                href={subject.href}
                prefetch={prefetchFor(subject.href)}
                className="flex h-20 flex-col items-center justify-center gap-2 border-l border-t border-ash text-center font-satoshi text-body font-medium text-charcoal outline-none transition-colors first-of-type:border-l-0 hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-charcoal lg:flex-row lg:gap-3 lg:border-t-0 lg:text-body-xl lg:first-of-type:border-l"
              >
                <subject.icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
                {subject.name}
              </Link>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
