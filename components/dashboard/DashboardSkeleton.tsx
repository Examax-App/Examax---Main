/*
 * A page of the panel's frame in quiet grey: the header, a wide card and a row
 * of three, never a spinner. Still with reduced motion. Since 2026-11-21 (C10)
 * it is also the routes' loading screen (app/dashboard/loading.tsx and the
 * sections' own, SectionSkeleton below): the main view changes the moment the
 * route does, while the sidebar stays. The dev panel's "Pokaż ładowanie" holds
 * it on screen for review.
 */
const BLOCK = "rounded-cards bg-black/[0.04] motion-safe:animate-pulse [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.05)]";

export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Wczytywanie" className="flex flex-col">
      <div className="flex h-16 items-center border-b border-ash px-6">
        <span className={`${BLOCK} h-6 w-40 rounded-md`} />
      </div>
      <div className="flex flex-col gap-4 p-6">
        <span className={`${BLOCK} h-56`} />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <span className={`${BLOCK} h-40`} />
          <span className={`${BLOCK} h-40`} />
          <span className={`${BLOCK} h-40`} />
        </div>
      </div>
    </div>
  );
}

/*
 * The same quiet grey, in the shape of what a data read replaces (lib/dashboard/data/useData.ts): a
 * question, topic rows, paper cards. A 1.2s pulse, still with reduced motion; never a spinner. A failed
 * read leaves one line and "Spróbuj ponownie".
 */
/** A skeleton's bar at rest: the same shape and tint, without the pulse — for an empty state, which is not loading. */
export const SKELETON_BAR = "rounded-md bg-black/[0.05] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.06)]";
/** A bar while something loads, with the pulse. */
export const PIECE = `${SKELETON_BAR} motion-safe:animate-pulse [animation-duration:1.2s]`;

/** A question while its task loads: the header line, two lines of prompt, the answer field and the check button. */
export function QuestionSkeleton() {
  return (
    <div aria-busy="true" aria-label="Wczytywanie zadania" className="flex flex-col">
      <span className={`${PIECE} h-4 w-48`} />
      <span className={`${PIECE} mt-5 h-6 w-full`} />
      <span className={`${PIECE} mt-2 h-6 w-3/4`} />
      <span className={`${PIECE} mt-8 h-3 w-20`} />
      <span className={`${PIECE} mt-2 h-10 w-full max-w-sm rounded-inputs`} />
      <span className={`${PIECE} mt-8 h-10 w-full rounded-lg`} />
    </div>
  );
}

/** A conversation while its messages load: a question on the right, an answer under it. */
export function ThreadSkeleton() {
  return (
    <div aria-busy="true" aria-label="Wczytywanie rozmowy" className="flex flex-col gap-2">
      <span className={`${PIECE} mb-4 h-10 w-2/5 self-end rounded-[20px]`} />
      <span className={`${PIECE} h-4 w-full`} />
      <span className={`${PIECE} h-4 w-5/6`} />
      <span className={`${PIECE} h-4 w-3/5`} />
    </div>
  );
}

/** Topic or chapter rows while the curriculum loads: an icon, a name, a progress bar. */
export function TopicRowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <ul aria-busy="true" aria-label="Wczytywanie tematów" className="flex flex-col">
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className="flex items-center gap-3 border-b border-ash/70 py-3 last:border-b-0">
          <span className={`${PIECE} size-4`} />
          <span className={`${PIECE} h-4`} style={{ width: `${40 - (index % 3) * 8}%` }} />
          <span className={`${PIECE} ml-auto h-2 w-40 rounded-full`} />
        </li>
      ))}
    </ul>
  );
}

/** Paper cards while the papers load. */
export function PaperCardsSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div aria-busy="true" aria-label="Wczytywanie arkuszy" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: cards }, (_, index) => (
        <div key={index} className="flex flex-col gap-3 rounded-xl border border-ash p-4">
          <span className={`${PIECE} size-10 rounded-[11px]`} />
          <span className={`${PIECE} h-4 w-2/3`} />
          <span className={`${PIECE} h-3 w-1/2`} />
        </div>
      ))}
    </div>
  );
}

/** A read that failed: one quiet line and the way to try again. */
export function DataErrorLine({ onRetry, className }: { onRetry: () => void; className?: string }) {
  return (
    <p role="alert" className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-steel ${className ?? ""}`}>
      Nie udało się wczytać.
      <button type="button" onClick={onRetry} className="rounded-sm font-medium text-charcoal underline decoration-ash underline-offset-4 outline-none transition-colors hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
        Spróbuj ponownie
      </button>
    </p>
  );
}

/** Three figures and a list of rows: a page's body under its header. */
export function RowsSkeleton() {
  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <span className={`${BLOCK} h-28`} />
        <span className={`${BLOCK} h-28`} />
        <span className={`${BLOCK} h-28`} />
      </div>
      <div className="rounded-cards border border-ash px-5 py-2">
        <TopicRowsSkeleton rows={6} />
      </div>
    </>
  );
}

/**
 * A section's loading screen (the sections' loading.tsx, C10): the page header's bar, then the section's own shape —
 * paper cards (Trening, Symulacje), topic rows in a card (Roadmapa, Postępy, Przedmioty)
 * or the conversation's centred column (Korepetytor AI).
 */
export function SectionSkeleton({ shape }: { shape: "cards" | "rows" | "chat" }) {
  return (
    <div aria-busy="true" aria-label="Wczytywanie" className="flex flex-col">
      <div className="flex h-16 items-center border-b border-ash px-6">
        <span className={`${BLOCK} h-6 w-40 rounded-md`} />
      </div>
      <div className="flex flex-col gap-4 p-6">
        {shape === "cards" ? (
          <>
            <span className={`${BLOCK} h-40`} />
            <PaperCardsSkeleton />
          </>
        ) : shape === "rows" ? (
          <RowsSkeleton />
        ) : (
          <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 pt-16">
            <span className={`${PIECE} size-14 rounded-full`} />
            <span className={`${PIECE} h-6 w-72`} />
            <span className={`${PIECE} mt-4 h-24 w-full rounded-[14px]`} />
          </div>
        )}
      </div>
    </div>
  );
}

/** A focus mode's loading screen (a practice, a sitting, the onboarding): no page header, the question's shape centred. */
export function FocusSkeleton() {
  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-16">
      <QuestionSkeleton />
    </div>
  );
}
