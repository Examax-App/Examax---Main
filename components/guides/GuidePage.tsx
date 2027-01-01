import Image from "next/image";
import { ChevronLeft } from "lucide-react";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { DocumentBand, type LegalSection } from "@/components/legal/LegalDocument";
import { GUIDES_PATH } from "@/components/guides/guides";
import { GridSection, MiniFeatures, type MiniFeature } from "@/components/roadmap/sections";
import Link from "@/components/ui/Link";
import { BRAND_SCREENS } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { CKE, CHECKED, dayYear } from "@/lib/exams2027";

/*
 * The exam pages (/matura, /egzamin-osmoklasisty) and the guides (/poradniki/…), from parts the site already has: a
 * subject page's heading, then the legal pages' document band with its contents rail. Static, and without any script of
 * their own. Text and dates come from each page and lib/exams2027.ts.
 */

const SOURCES: Record<keyof typeof CKE, string> = {
  timetable: "harmonogram egzaminów w 2027 roku",
  aids: "komunikat o przyborach w 2027 roku",
  maturaInfo: "informacja o egzaminie maturalnym 2026/2027",
  maturaAbout: "o egzaminie maturalnym",
  maturaPapers: "arkusze maturalne i zasady oceniania",
  marking2026: "zasady oceniania, matematyka, maj 2026",
  e8Papers: "arkusze egzaminu ósmoklasisty",
  e8About: "o egzaminie ósmoklasisty",
};

/** Where the facts come from, and the day they were checked. */
export function Sources({ of }: { of: Array<keyof typeof CKE> }) {
  return (
    <p className="text-sm! leading-6! text-fog">
      Źródła CKE:{" "}
      {of.map((key, index) => (
        <span key={key}>
          {index ? ", " : null}
          <a href={CKE[key]} target="_blank" rel="noopener noreferrer">
            {SOURCES[key]}
          </a>
        </span>
      ))}
      . Stan na {dayYear(CHECKED)}.
    </p>
  );
}

/** One of the app's screens from /brand under a step's text: sample data, 2400 × 1260. */
export function Screen({ name }: { name: "nowy-trening" | "symulacje" | "korepetytor-ai" | "postepy" }) {
  const screen = BRAND_SCREENS.find(({ file }) => file.endsWith(`-ekran-${name}.jpg`));
  if (!screen) return null;
  return <Image src={screen.file} alt={screen.alt} width={2400} height={1260} quality={90} sizes="(min-width: 1112px) 670px, (min-width: 768px) 65vw, calc(100vw - 144px)" className="my-6 h-auto w-full rounded-xl border border-ash" />;
}

/** The three subjects and their topics on the exam, under an exam page's text; its first column starts where the text does. */
export function SubjectsBand({ heading, items, cta }: { heading: string; items: MiniFeature[]; cta: { label: string; href: string } }) {
  return (
    <GridSection labelledBy="topics-heading">
      <h2 id="topics-heading" className="px-8 pb-8 pt-14 font-satoshi text-2xl font-medium text-graphite sm:px-12">
        {heading}
      </h2>
      <div className="sm:[&>div>div>div:first-child]:pl-12 sm:[&>div>div:last-child]:pl-12">
        <MiniFeatures items={items} summary="Zadania z&nbsp;arkuszy CKE według tematów. Roadmapa układa je po kolei i&nbsp;podpowiada następny." also={{ label: "Wszystkie poradniki", href: GUIDES_PATH }} cta={cta} />
      </div>
      <div aria-hidden className="h-12" />
    </GridSection>
  );
}

type FrameProps = {
  /** The list the page belongs to, over the heading; an exam page shows its official mark there instead. */
  back?: { label: string; href: string };
  mark?: React.ReactNode;
  heading: string;
  sub: React.ReactNode;
  children?: React.ReactNode;
};

/** Menu, heading and footer: the whole of /poradniki around its list. */
export function GuideFrame({ back, mark, heading, sub, children }: FrameProps) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-buttons focus:bg-midnight-ink focus:px-4 focus:py-2 focus:text-white"
      >
        Przejdź do treści
      </a>
      <Navbar />
      <main id="main" className="flex-1 bg-white">
        <GridSection labelledBy="guide-heading" innerClassName="px-8 pb-12 pt-16 sm:px-12 sm:pb-14 sm:pt-20">
          {back ? (
            <Link href={back.href} className="focus-ring group flex w-fit items-center gap-1.5 rounded-[4px] text-body font-medium text-steel">
              <ChevronLeft className="size-3 text-fog transition-transform group-hover:-translate-x-0.5" strokeWidth={2} aria-hidden />
              {back.label}
            </Link>
          ) : null}
          {mark}
          <h1 id="guide-heading" className={cn(Boolean(back ?? mark) && "mt-4", "max-w-3xl text-balance font-satoshi text-4xl font-medium leading-[1.1] text-charcoal sm:text-5xl")}>
            {heading}
          </h1>
          <p className="mt-4 max-w-2xl text-balance text-lg leading-relaxed text-fog">{sub}</p>
        </GridSection>
        {children}
      </main>
      <Footer />
    </>
  );
}

/** A page of text: the frame, the document, and the bands under it (subjects, questions, the closing band). */
export function GuidePage({ sections, numbered, after, children, ...frame }: FrameProps & { sections: LegalSection[]; numbered?: boolean; after?: React.ReactNode }) {
  return (
    <GuideFrame {...frame}>
      <DocumentBand sections={sections} numbered={numbered} after={after} />
      {children}
    </GuideFrame>
  );
}
