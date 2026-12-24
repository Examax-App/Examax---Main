"use client";

import { useId, useState } from "react";
import { MousePointer2 } from "lucide-react";
import { AgentFace } from "@/components/dashboard/ai/faces";
import { Modal } from "@/components/ui/Modal";
import { finishAiIntro, useDashboardState } from "@/lib/dashboard/store";
import { INK_DARK } from "@/components/dashboard/ui";
import { cn } from "@/lib/cn";

/*
 * Korepetytor AI's introduction, on the first visit to its section — Grok
 * Bot's own three screens (Design/platform/dashboardScreens/ai: start,
 * second, third) in the dashboard's light palette: meet it, see that it
 * works inside the panel, and see that every agent has its own job. A
 * wide button moves on, a quiet one goes back; the last one closes it for
 * good.
 */

const STEPS = ["Poznaj Korepetytora AI", "Pracuje w Twoim panelu, tak jak Ty", "Każdy korepetytor ma swoje zadanie"];

/** Grok's second screen: a blue wash, two windows of the panel, and the tutor at work with its cursor. */
function InPanel() {
  const pane = "absolute overflow-hidden rounded-xl border border-white/80 bg-white shadow-[0_12px_32px_-12px_rgba(30,64,175,0.35)]";
  const dots = (
    <span className="flex gap-1.5 border-b border-ash bg-paper-mist px-3 py-2.5">
      {["#ef4444", "#f59e0b", "#22c55e"].map((color) => (
        <span key={color} className="size-2 rounded-full" style={{ backgroundColor: color }} />
      ))}
    </span>
  );
  return (
    <div aria-hidden className="relative mx-auto h-60 w-full max-w-md overflow-hidden rounded-2xl" style={{ background: "radial-gradient(120% 90% at 85% 0%, #60a5fa, transparent 60%), radial-gradient(90% 90% at 0% 100%, #bfdbfe, transparent 60%), #dbeafe" }}>
      <div className={cn(pane, "left-8 top-8 h-36 w-64")}>
        {dots}
        <div className="grid grid-cols-3 gap-2 p-3">
          {[0, 1, 2].map((cell) => (
            <span key={cell} className="h-8 rounded-md bg-paper-mist" />
          ))}
          <span className="col-span-3 h-12 rounded-md bg-paper-mist" />
        </div>
      </div>
      <div className={cn(pane, "bottom-6 right-6 h-36 w-60")}>
        {dots}
        <div className="flex gap-2 p-3">
          <span className="h-20 w-14 rounded-md bg-paper-mist" />
          <span className="flex flex-1 flex-col gap-2">
            <span className="h-2.5 w-4/5 rounded-full bg-ash" />
            <span className="h-2.5 w-3/5 rounded-full bg-ash" />
            <span className="mt-auto h-7 rounded-md bg-charcoal" />
          </span>
        </div>
      </div>
      <span className="absolute right-[5.5rem] top-[4.75rem] flex items-start">
        <MousePointer2 className="size-5 -rotate-12 fill-charcoal text-charcoal" strokeWidth={1.5} />
        <AgentFace size={40} state="working" className="-ml-1 mt-3" />
      </span>
    </div>
  );
}

/** Grok's third screen: three agents, each with the name of its job under it. */
const CREW = [
  { name: "Korektor", type: "clover" as const, place: "left-1/2 top-2 -translate-x-1/2" },
  { name: "Trener powtórek", type: "star" as const, place: "left-[6%] top-[46%]" },
  { name: "Nawigator", type: "triangle" as const, place: "right-[6%] top-[40%]" },
];

function Crew() {
  return (
    <div aria-hidden className="relative mx-auto h-60 w-full max-w-md">
      {CREW.map((member, index) => (
        <div key={member.name} className={cn("absolute flex flex-col items-center gap-2.5", member.place)}>
          <AgentFace type={member.type} size={64} seed={index / 3} />
          <span className="rounded-full bg-paper-mist px-3.5 py-1.5 text-[13px] font-medium text-charcoal">{member.name}</span>
        </div>
      ))}
    </div>
  );
}

export function AiIntro() {
  const state = useDashboardState();
  const id = useId();
  const [step, setStep] = useState(0);
  if (state.aiIntro === "done") return null;
  const last = step === STEPS.length - 1;

  return (
    <Modal open onClose={finishAiIntro} labelledBy={`${id}-title`} className="max-w-xl overflow-hidden">
      <div className="flex flex-col items-center px-6 pb-6 pt-10 text-center sm:px-10">
        <div aria-hidden className="mb-6 flex gap-1.5">
          {STEPS.map((title, index) => (
            <span key={title} className={cn("h-1.5 rounded-full transition-[width,background-color] duration-300", index === step ? "w-6 bg-charcoal" : "w-1.5 bg-ash")} />
          ))}
        </div>
        <h2 id={`${id}-title`} className="text-balance text-[26px] font-semibold leading-tight tracking-tight text-charcoal">
          {STEPS[step]}
        </h2>
        <p className="mt-2 max-w-sm text-pretty text-sm text-steel">
          {step === 0 ? "Tłumaczy krok po kroku i pyta o Twój następny ruch, zamiast podawać wynik." : step === 1 ? "Sam układa treningi, czyta Twoje wyniki i pilnuje roadmapy. Zmiany w planie czekają na Twoje „tak”." : "Stwórz korepetytorów do jednej pracy — sprawdzania zadań, powtórek albo planu — i ustaw im rutyny."}
        </p>
        <div className="mt-8 grid h-60 w-full place-items-center">
          {step === 0 ? <AgentFace size={120} interactive /> : step === 1 ? <InPanel /> : <Crew />}
        </div>
        <div className="mt-8 flex w-full max-w-xs flex-col gap-2">
          <button type="button" onClick={() => (last ? finishAiIntro() : setStep((value) => value + 1))} className={cn("h-11 rounded-lg border border-charcoal bg-charcoal text-sm font-medium text-white outline-none transition-colors hover:bg-graphite focus-visible:ring-4 focus-visible:ring-black/20", INK_DARK)}>
            {last ? "Zaczynamy" : "Dalej"}
          </button>
          <button type="button" onClick={() => (step ? setStep((value) => value - 1) : finishAiIntro())} className="h-11 rounded-lg bg-paper-mist text-sm font-medium text-steel outline-none transition-colors hover:bg-ash hover:text-charcoal focus-visible:ring-4 focus-visible:ring-black/10">
            {step ? "Wstecz" : "Pomiń"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
