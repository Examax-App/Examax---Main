import { BookOpen, CalendarDays, ChartNoAxesColumn, ClipboardList, GraduationCap, ListChecks, PenLine, Presentation } from "lucide-react";
import { SUBJECTS, type SubjectKey } from "@/components/progress/events";
import { BrandMark } from "@/components/ui/BrandMark";
import { E8Icon } from "@/components/ui/E8Icon";
import { accentStyles, type Accent } from "@/components/ui/FeaturePill";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";
import styles from "@/components/tutors/login/login.module.css";

const DISC = "grid size-[72px] shrink-0 place-items-center overflow-hidden rounded-full";

function Glyph({ icon: Icon, accent }: { icon: IconComponent; accent: Accent }) {
  return (
    <span className={cn(DISC, accentStyles[accent].chip)}>
      <Icon className="size-8" strokeWidth={2} />
    </span>
  );
}
const Subject = ({ subject }: { subject: SubjectKey }) => <Glyph {...SUBJECTS[subject]} />;

function Exam({ icon: Icon }: { icon: typeof E8Icon }) {
  return (
    <span className={cn(DISC, "border border-ash bg-white")}>
      <Icon className="h-8 w-auto" />
    </span>
  );
}

const Mark = () => (
  <span className={cn(DISC, "bg-charcoal text-white")}>
    <BrandMark className="h-7" />
  </span>
);

/** What a teacher's week is made of. No companies and no faces: there are no customers to show. */
const DISCS = [
  <Mark key="mark" />,
  <Glyph key="board" icon={Presentation} accent="tangerine" />,
  <Subject key="math" subject="math" />,
  <Exam key="e8" icon={E8Icon} />,
  <Glyph key="calendar" icon={CalendarDays} accent="lavender" />,
  <Glyph key="homework" icon={ClipboardList} accent="sapphire" />,
  <Subject key="polish" subject="polish" />,
  <Glyph key="pen" icon={PenLine} accent="tangerine" />,
  <Exam key="matura" icon={MaturaIcon} />,
  <Glyph key="cap" icon={GraduationCap} accent="blue" />,
  <Subject key="english" subject="english" />,
  <Glyph key="quiz" icon={ListChecks} accent="green" />,
  <Glyph key="book" icon={BookOpen} accent="tangerine" />,
  <Glyph key="chart" icon={ChartNoAxesColumn} accent="sapphire" />,
];

const ROWS = 7;
const IN_ROW = 12;
/** Every row holds the same circles, starting five further on, so no two of a kind meet above each other. */
const row = (index: number) => Array.from({ length: IN_ROW }, (_, place) => DISCS[(index * 5 + place) % DISCS.length]);

/** Slanted rows of circles that slide past each other for ever, softer and paler towards the right edge and the foot. */
export function Circles() {
  return (
    <div aria-hidden className={cn("absolute inset-x-0 bottom-0 top-[calc(50%+78px)] overflow-hidden", styles.arrive)}>
      <div className="absolute left-0 top-[196px] flex origin-top-left -skew-y-16 flex-col gap-7">
        {Array.from({ length: ROWS }, (_, index) => (
          <div key={index} className={cn("flex w-max", styles.slide, index % 2 === 0 && styles.right)}>
            {/* Two of the same after each other, so the end of a round looks like its beginning. */}
            {[0, 1].map((copy) => (
              <div key={copy} className="flex gap-5 pr-5">
                {row(index)}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className={cn("absolute inset-0", styles.soft)} />
      <div className={cn("absolute inset-0", styles.softer)} />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,transparent_70%,color-mix(in_srgb,var(--color-canvas-muted)_45%,transparent)),linear-gradient(to_bottom,transparent_55%,color-mix(in_srgb,var(--color-canvas-muted)_80%,transparent))]" />
    </div>
  );
}
