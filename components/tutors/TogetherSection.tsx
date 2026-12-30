import { CalendarDays, FolderOpen, MessageCircle, NotebookPen, PenLine, Table2 } from "lucide-react";
import { after, Band, FADE_IN, LATE } from "@/components/enterprise/pieces";
import { Stage } from "@/components/enterprise/Stage";
import { PROFILES, type StudentKey, STUDENTS } from "@/components/tutors/data";
import { Frost, Glass, GLASS } from "@/components/tutors/Frost";
import { Heading } from "@/components/tutors/Heading";
import { Face } from "@/components/tutors/kit";
import { TopicTag } from "@/components/tutors/marks";
import styles from "@/components/tutors/tutors.module.css";
import { Logo } from "@/components/ui/Logo";
import { cn } from "@/lib/cn";

/** `loose`: how far each one lies from its place before they line up, in px. */
const TOOLS = [
  { name: "Kalendarz", icon: CalendarDays, loose: [44, -6] },
  { name: "Czat", icon: MessageCircle, loose: [-18, 10] },
  { name: "Tablica", icon: PenLine, loose: [70, -4] },
  { name: "Pliki", icon: FolderOpen, loose: [6, 12] },
  { name: "Arkusz", icon: Table2, loose: [54, 4] },
  { name: "Notatki", icon: NotebookPen, loose: [-10, -8] },
];
/* The desktop drawing's own pixels: tools on the left, the mark in the middle, the students on the right. */
const ROW = 64;
const TOP = 34;
const MARK = { x: 476, y: TOP + ROW * 3 - 6 };

/** Section 8: six separate tools go into one place, and one calm list comes out. Played once. */
export function TogetherSection() {
  return (
    <Band labelledBy="together-heading">
      <Heading id="together-heading" lines={["Jak to się", "łączy"]}>
        Kalendarz, tablica, pliki i postępy są ze sobą powiązane.
      </Heading>
      <Stage className="group/stage relative select-none border-t border-ash px-5 pb-10 pt-8 lg:h-[440px] lg:p-0">
        <Frost from="corners" />
        <svg className="absolute inset-0 hidden size-full lg:block" fill="none">
          {TOOLS.map(({ name }, index) => {
            const y = TOP + ROW * index + 26;
            const d = `M212 ${y}C340 ${y} 340 ${MARK.y} ${MARK.x - 36} ${MARK.y}`;
            return (
              <g key={name}>
                <path d={d} stroke="#a3a3a3" strokeWidth="1.5" strokeDasharray="1 6" strokeLinecap="round" className={FADE_IN} style={after(500)} />
                <circle r="3.5" fill="#2563eb" className={styles.travel} style={{ offsetPath: `path("${d}")`, animationDelay: `${900 + index * 130}ms` }} />
              </g>
            );
          })}
          <path d={`M${MARK.x + 36} ${MARK.y}H640`} stroke="#2563eb" strokeWidth="1.5" className={FADE_IN} style={after(1700)} />
        </svg>
        <div className="relative grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:static lg:block">
          {TOOLS.map(({ name, icon: Icon, loose }, index) => (
            <div
              key={name}
              className={cn(
                GLASS,
                "flex h-[52px] items-center gap-2.5 rounded-[10px] px-3.5 text-body font-medium text-charcoal lg:absolute lg:left-12 lg:w-[164px]",
                "transition-transform duration-[700ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[stage=wait]/stage:[transform:translate(var(--x),var(--y))_rotate(var(--r))]",
              )}
              style={{ top: TOP + ROW * index, "--x": `${loose[0]}px`, "--y": `${loose[1]}px`, "--r": `${loose[1] / 5}deg` } as React.CSSProperties}
            >
              <Icon className="size-4 text-electric-blue" strokeWidth={1.75} />
              {name}
            </div>
          ))}
        </div>
        <span className="mx-auto block h-9 w-px border-l-2 border-dotted border-silver lg:hidden" />
        <div className="relative mx-auto grid size-[72px] max-lg:!left-0 max-lg:!top-0 place-items-center rounded-largecards bg-charcoal shadow-md lg:absolute lg:-ml-9 lg:-mt-9" style={{ left: MARK.x, top: MARK.y }}>
          <Logo wordmark={false} inverted />
        </div>
        <span className="mx-auto block h-9 w-px bg-electric-blue lg:hidden" />
        <Glass blur className="relative mx-auto max-w-[440px] px-5 lg:absolute lg:right-12 lg:top-[94px] lg:w-[392px]">
          <ul className="divide-y divide-deep-sapphire/10">
            {(Object.keys(PROFILES) as StudentKey[]).map((who, index) => (
              <li key={who} className="flex h-[62px] items-center gap-3">
                <Face who={who} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-medium text-charcoal">{STUDENTS[who].name}</span>
                  <span className="block text-body-sm text-steel">{PROFILES[who].next}</span>
                </span>
                <span className={LATE} style={after(1800 + index * 110)}>
                  <TopicTag state={PROFILES[who].topics[0][1]} />
                </span>
              </li>
            ))}
          </ul>
        </Glass>
      </Stage>
    </Band>
  );
}
