"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, GripVertical, Plus, X } from "lucide-react";
import { SUBJECTS } from "@/components/progress/events";
import { SubjectMark } from "@/components/progress/SubjectMark";
import { AppWindow } from "@/components/tutors/AppWindow";
import { STUDENTS } from "@/components/tutors/data";
import { Face, Marta, useStill, useTurn } from "@/components/tutors/kit";
import { PlanProgress } from "@/components/tutors/PlanProgress";
import { DEMO, MOST_LESSONS, MOST_TOPICS, moved, PLANS, type PlanKey, ticked, type Topic } from "@/components/tutors/student-plans";
import { cn } from "@/lib/cn";

const LAST = DEMO.length - 1;
const WHO: PlanKey[] = ["maja", "kacper", "zuzanna"];

/**
 * A student's plan the visitor can edit like a page: rename, add, remove,
 * reorder, tick. Nothing is saved. The first time it is on screen it shows
 * itself once (DEMO in student-plans.ts); any touch ends that at its finished state.
 */
export function Plan() {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const rows = useRef(new Map<string, HTMLLIElement>());
  const tops = useRef(new Map<string, number>());
  /** The dragged row: how far under its top it was taken, and where the pointer is. */
  const hold = useRef({ grab: 0, y: 0 });
  const refocus = useRef<(() => void) | null>(null);
  const made = useRef(0);

  const turn = useTurn(box);
  const still = useStill();
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState(false);
  const [who, setWho] = useState<PlanKey>("maja");
  const [edited, setEdited] = useState<Partial<Record<PlanKey, Topic[]>>>({});
  const [draft, setDraft] = useState("");
  const [lit, setLit] = useState<string | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [said, setSaid] = useState("");

  const scene = DEMO[touched || still ? LAST : step];
  const topics = edited[who] ?? (who === "maja" ? scene.topics : PLANS[who]);
  const typed = who === "maja" ? scene.typed : "";
  const order = topics.map(({ id }) => id).join();
  /** The topic with the next lesson, which is outlined. */
  const next = topics.find(({ lessons }) => lessons.includes(false));

  const begun = turn || step > 0;
  useEffect(() => {
    if (!begun || touched || step === LAST) return;
    const wait = window.setTimeout(() => setStep(step + 1), DEMO[step + 1].wait);
    return () => window.clearTimeout(wait);
  }, [begun, touched, step]);

  const change = (next: Topic[]) => setEdited((all) => ({ ...all, [who]: next }));
  const update = (id: string, with_: Partial<Topic>) => change(topics.map((topic) => (topic.id === id ? { ...topic, ...with_ } : topic)));
  const add = () => {
    const name = draft.trim();
    if (!name || topics.length >= MOST_TOPICS) return;
    made.current++;
    change([...topics, { id: `own-${made.current}`, name, lessons: [false] }]);
    setDraft("");
    setSaid(`Dodano: ${name}`);
    /* The tenth topic takes the field away. */
    if (topics.length + 1 === MOST_TOPICS) refocus.current = () => list.current?.querySelector<HTMLElement>("li:last-child input")?.focus();
  };
  const remove = (topic: Topic, index: number) => {
    change(topics.filter(({ id }) => id !== topic.id));
    setLit(null);
    setSaid(`Usunięto: ${topic.name}`);
    refocus.current = () => (list.current?.querySelectorAll<HTMLElement>("[data-remove]")[Math.min(index, topics.length - 2)] ?? field.current)?.focus();
  };
  const place = (topic: Topic, to: number) => {
    if (to < 0 || to >= topics.length) return;
    change(moved(topics, topic.id, to));
    setSaid(`${topic.name}: miejsce ${to + 1} z ${topics.length}`);
    refocus.current = () => rows.current.get(topic.id)?.querySelector("button")?.focus();
  };

  /* Rows that changed places slide there. The dragged one stays under the pointer. */
  useLayoutEffect(() => {
    const before = tops.current;
    const now = new Map<string, number>();
    for (const [id, node] of rows.current) {
      now.set(id, node.offsetTop);
      const from = before.get(id);
      if (id === dragged) {
        node.style.transform = `translateY(${hold.current.y - hold.current.grab - node.offsetTop}px)`;
        continue;
      }
      if (still || from === undefined || from === node.offsetTop) continue;
      node.animate([{ transform: `translateY(${from - node.offsetTop}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(0.16,1,0.3,1)" });
    }
    tops.current = now;
    refocus.current?.();
    refocus.current = null;
  }, [order, dragged, still]);

  /* On the window: the grip moves in the document while it is dragged, which would end a captured pointer. */
  const drop = useRef<(index: number) => void>(() => {});
  useEffect(() => {
    drop.current = (index) => {
      const at = topics.findIndex(({ id }) => id === dragged);
      if (dragged && at !== index) change(moved(topics, dragged, index));
    };
  });
  useEffect(() => {
    if (!dragged) return;
    const node = rows.current.get(dragged);
    if (!node) return;
    const move = (event: PointerEvent) => {
      const ul = list.current;
      if (!ul) return;
      hold.current.y = event.clientY - ul.getBoundingClientRect().top;
      const top = hold.current.y - hold.current.grab;
      node.style.transform = `translateY(${top - node.offsetTop}px)`;
      drop.current(Math.max(0, Math.min(rows.current.size - 1, Math.round(top / node.offsetHeight))));
    };
    const end = () => {
      const from = node.style.transform;
      node.style.transform = "";
      if (!still) node.animate([{ transform: from }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(0.16,1,0.3,1)" });
      setDragged(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [dragged, still]);

  const { name, subject } = STUDENTS[who];
  const quiet = "[@media(hover:hover)]:opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100";
  return (
    <div ref={box} data-plan={touched || still || step === LAST ? "ready" : "demo"} onPointerDownCapture={() => setTouched(true)} onFocusCapture={() => setTouched(true)}>
      <AppWindow
        active="Postępy"
        person={<Marta size={28} />}
        title={
          <>
            <SubjectMark subject={subject} />
            Plan: {name}
          </>
        }
        className="shadow-sm max-lg:rounded-[10px] lg:shadow-none"
      >
        <div role="group" aria-label="Plan ucznia" className="flex gap-1 overflow-x-auto border-b border-ash p-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {WHO.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={who === key}
              onClick={() => {
                setWho(key);
                setLit(null);
                setDraft("");
              }}
              className={cn("focus-ring flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-buttons px-3 text-body-sm font-medium transition-colors duration-150 sm:h-9", who === key ? "bg-paper-mist text-charcoal" : "text-steel hover:text-charcoal")}
            >
              <Face who={key} size={22} />
              {STUDENTS[key].name}
              <span className="hidden font-normal text-steel sm:inline">{SUBJECTS[STUDENTS[key].subject].name.replace("Język ", "").toLowerCase()}</span>
            </button>
          ))}
        </div>
        <div className="lg:grid lg:h-[496px] lg:grid-cols-[47fr_53fr]">
          <div className="min-w-0 px-2 py-1.5 sm:px-3 lg:px-2">
            <ul ref={list} aria-label={`Tematy, ${name}`} className="relative">
              {topics.map((topic, index) => (
                <li
                  key={topic.id}
                  ref={(node) => {
                    if (node) rows.current.set(topic.id, node);
                    return () => {
                      rows.current.delete(topic.id);
                    };
                  }}
                  data-lit={lit === topic.id}
                  onPointerEnter={(event) => event.pointerType === "mouse" && !dragged && setLit(topic.id)}
                  onPointerLeave={() => !dragged && setLit(null)}
                  onFocus={() => setLit(topic.id)}
                  onBlur={() => setLit(null)}
                  className={cn(
                    "group/row grid h-[84px] grid-cols-[32px_minmax(0,1fr)_40px] grid-rows-[40px_40px] items-center border-b border-ash bg-white transition-[background-color,box-shadow] duration-150 sm:h-11 sm:grid-cols-[24px_minmax(0,1fr)_auto_24px] sm:grid-rows-1",
                    dragged === topic.id ? "relative z-10 rounded-buttons shadow-md" : lit === topic.id && "bg-soft-blue/30",
                  )}
                >
                  <button
                    type="button"
                    aria-label={`Zmień miejsce: ${topic.name}`}
                    aria-keyshortcuts="ArrowUp ArrowDown"
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      const row = rows.current.get(topic.id);
                      const ul = list.current;
                      if (!row || !ul) return;
                      event.currentTarget.focus();
                      const y = event.clientY - ul.getBoundingClientRect().top;
                      hold.current = { y, grab: y - row.offsetTop };
                      setDragged(topic.id);
                      setLit(topic.id);
                    }}
                    onKeyDown={(event) => {
                      const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
                      if (!by) return;
                      event.preventDefault();
                      place(topic, index + by);
                    }}
                    className={cn("focus-ring grid h-10 w-8 touch-none place-items-center rounded-md text-fog transition-opacity duration-150 sm:h-8 sm:w-6", dragged ? "cursor-grabbing" : "cursor-grab", quiet)}
                  >
                    <GripVertical className="size-4" strokeWidth={1.75} aria-hidden />
                  </button>
                  <Name
                    key={topic.name}
                    topic={topic}
                    onName={(next) => {
                      update(topic.id, { name: next });
                      setSaid(`Zmieniono nazwę: ${next}`);
                    }}
                  />
                  <div role="group" aria-label={`Lekcje: ${topic.name}`} className="flex items-center max-sm:col-start-2 max-sm:row-start-2">
                    {topic.lessons.map((held, lesson) => (
                      <button
                        key={lesson}
                        type="button"
                        aria-pressed={held}
                        aria-label={`Lekcja ${lesson + 1}: ${topic.name}`}
                        onClick={() => change(ticked(topics, topic.id, lesson))}
                        className="focus-ring group/tick grid h-8 w-8 cursor-pointer place-items-center rounded-md sm:w-6 [@media(pointer:coarse)]:h-10 max-lg:[@media(pointer:coarse)]:w-10"
                      >
                        <span
                          className={cn(
                            "grid size-5 place-items-center rounded-md border transition-colors duration-150",
                            held ? "border-transparent bg-electric-blue/10 text-deep-sapphire" : "bg-white text-transparent group-hover/tick:border-electric-blue",
                            held ? null : topic.id === next?.id && lesson === topic.lessons.indexOf(false) ? "border-electric-blue" : "border-smoke",
                          )}
                        >
                          <Check className="size-3" strokeWidth={3} aria-hidden />
                        </span>
                      </button>
                    ))}
                    {topic.lessons.length < MOST_LESSONS ? (
                      <button
                        type="button"
                        aria-label={`Dodaj lekcję: ${topic.name}`}
                        onClick={() => {
                          update(topic.id, { lessons: [...topic.lessons, false] });
                          /* The fifth takes the button away. */
                          if (topic.lessons.length + 1 === MOST_LESSONS) refocus.current = null;
                        }}
                        className={cn("focus-ring grid h-8 w-8 cursor-pointer place-items-center rounded-full text-fog transition-[opacity,color] duration-150 hover:text-charcoal sm:w-6 [@media(pointer:coarse)]:h-10 max-lg:[@media(pointer:coarse)]:w-10", quiet)}
                      >
                        <Plus className="size-3.5" strokeWidth={2} aria-hidden />
                      </button>
                    ) : (
                      <span className="hidden sm:block sm:w-6" />
                    )}
                  </div>
                  <button
                    type="button"
                    data-remove
                    aria-label={`Usuń temat: ${topic.name}`}
                    onClick={() => remove(topic, index)}
                    className={cn("focus-ring grid h-10 w-10 cursor-pointer place-items-center rounded-md text-fog transition-[opacity,color] duration-150 hover:text-charcoal max-sm:col-start-3 max-sm:row-start-1 sm:h-8 sm:w-6", quiet)}
                  >
                    <X className="size-3.5" strokeWidth={2} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            {topics.length < MOST_TOPICS ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  add();
                }}
                className="flex h-11 items-center gap-1 max-sm:h-12"
              >
                <Plus className="mx-[5px] size-4 shrink-0 text-fog max-sm:mx-2" strokeWidth={1.75} aria-hidden />
                <input
                  ref={field}
                  value={draft || typed}
                  onChange={(event) => setDraft(event.target.value)}
                  maxLength={40}
                  aria-label="Dodaj temat"
                  placeholder="Dodaj temat"
                  autoComplete="off"
                  enterKeyHint="done"
                  className="h-10 min-w-0 flex-1 rounded-md bg-transparent text-base text-charcoal outline-none placeholder:text-steel focus-visible:bg-paper-mist focus-visible:px-2 sm:h-8 sm:text-body-sm [@media(pointer:coarse)]:h-10"
                />
                {draft.trim() ? (
                  <button type="submit" className="focus-ring h-8 cursor-pointer rounded-buttons bg-primary-action-fill px-3 text-body-sm font-medium text-white [@media(pointer:coarse)]:h-10">
                    Dodaj
                  </button>
                ) : null}
              </form>
            ) : null}
          </div>
          <PlanProgress key={who} who={who} topics={topics} still={still} className="min-w-0 border-t border-ash lg:h-full lg:border-l lg:border-t-0" />
        </div>
        <p aria-live="polite" className="sr-only">
          {said}
        </p>
      </AppWindow>
    </div>
  );
}

/** A topic's name, edited where it stands. Emptied, it goes back to what it was. */
function Name({ topic, onName }: { topic: Topic; onName: (name: string) => void }) {
  const [text, setText] = useState(topic.name);
  return (
    <input
      value={text}
      onChange={(event) => setText(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setText(topic.name);
      }}
      onBlur={() => {
        const next = text.trim();
        if (!next || next === topic.name) return setText(topic.name);
        onName(next);
      }}
      maxLength={40}
      aria-label={`Nazwa tematu: ${topic.name}`}
      autoComplete="off"
      spellCheck={false}
      className="h-10 w-full min-w-0 text-ellipsis rounded-md bg-transparent px-1 text-base font-medium text-charcoal outline-none focus-visible:bg-paper-mist sm:h-8 sm:text-body-sm [@media(pointer:coarse)]:h-10"
    />
  );
}
