"use client";

import { useId, useState } from "react";
import type { BotAvatarType } from "bot-avatars";
import { BookOpenCheck, CalendarClock, ChevronRight, FileCheck2, RefreshCcw, ScanSearch, Search } from "lucide-react";
import { Face } from "@/components/agents/Face";
import { PlanChip } from "@/components/agents/parts";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";

/* What the app's own builder asks for (components/dashboard/views/AiViews.tsx AgentBuilder), in its words. Nothing is saved here. */

const FACES: Array<{ type: BotAvatarType; name: string }> = [
  { type: "hexagon", name: "Sześciokąt" },
  { type: "cloud", name: "Chmura" },
  { type: "star", name: "Gwiazda" },
  { type: "flower", name: "Kwiat" },
  { type: "drop", name: "Kropla" },
  { type: "ghost", name: "Duch" },
  { type: "cat", name: "Kot" },
  { type: "droid", name: "Robot" },
  { type: "clover", name: "Koniczyna" },
  { type: "alien", name: "Kosmita" },
];
const COLOURS = [
  { name: "Żółty", value: "#f59e0b" },
  { name: "Czerwony", value: "#ef4444" },
  { name: "Różowy", value: "#ec4899" },
  { name: "Fioletowy", value: "#8b5cf6" },
  { name: "Niebieski", value: "#3b82f6" },
  { name: "Zielony", value: "#22c55e" },
];
const VOICES = [
  { name: "Ciepły", line: "Spokojnie, zrobimy to razem. Co już wiesz?" },
  { name: "Rzeczowy", line: "Zacznij od danych. Co jest niewiadomą?" },
  { name: "Motywujący", line: "Pierwszy krok i ruszamy. Od czego zaczniesz?" },
];
const MAY: Array<{ name: string; icon: IconComponent; plan?: string }> = [
  { name: "Tłumaczy krok po kroku", icon: BookOpenCheck },
  { name: "Sprawdza rozwiązania", icon: ScanSearch },
  { name: "Dobiera zadania CKE", icon: Search },
  { name: "Tworzy treningi", icon: FileCheck2, plan: "Pro" },
  { name: "Proponuje zmiany w roadmapie", icon: CalendarClock },
  { name: "Pilnuje powtórek", icon: RefreshCcw },
];

const LABEL = "text-body font-medium text-slate";
const FIELD = "mt-2 w-full rounded-md border border-smoke bg-white px-3 text-base text-charcoal placeholder:text-fog focus:border-steel focus:outline-none focus:ring-4 focus:ring-ash/70 sm:text-body";

export function TutorBuilder() {
  const id = useId();
  const [face, setFace] = useState(0);
  const [colour, setColour] = useState(4);
  const [name, setName] = useState("Mistrz procentów");
  const [job, setJob] = useState("Ćwiczy ze mną procenty i pyta o każdy krok.");
  const [voice, setVoice] = useState(0);
  const [may, setMay] = useState([0, 1, 2]);
  const { type } = FACES[face];
  const color = COLOURS[colour].value;
  const called = name.trim() || "Bez nazwy";

  return (
    <div className="mx-auto w-full max-w-[800px] rounded-xl border border-ash bg-white text-left shadow-[0_24px_60px_-24px_rgb(0_0_0/0.18)]">
      <p className="flex min-w-0 items-center gap-1.5 px-5 pb-1 pt-4 text-body font-medium text-charcoal">
        <span className="shrink-0 text-steel">Korepetytorzy</span>
        <ChevronRight className="size-3.5 shrink-0 text-fog" strokeWidth={2} aria-hidden />
        <Face key={`${type}${color}`} type={type} color={color} size={20} still seed={0} />
        <span className="truncate">{called}</span>
      </p>

      <div className="grid gap-5 p-3 sm:p-5 md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="space-y-5 max-md:order-2 max-md:px-2 max-md:pb-2">
          <div>
            <label htmlFor={`${id}-name`} className={LABEL}>
              Imię
            </label>
            <input id={`${id}-name`} value={name} maxLength={32} autoComplete="off" onChange={(event) => setName(event.target.value)} className={cn(FIELD, "h-9")} />
          </div>
          <div>
            <label htmlFor={`${id}-job`} className={LABEL}>
              Czym się zajmuje
            </label>
            <textarea id={`${id}-job`} value={job} rows={2} maxLength={120} onChange={(event) => setJob(event.target.value)} className={cn(FIELD, "block resize-none py-2")} />
          </div>
          <fieldset>
            <legend className={LABEL}>Głos</legend>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-paper-mist p-1">
              {VOICES.map((option, index) => (
                <label key={option.name} className={cn("flex h-8 cursor-pointer items-center justify-center rounded-md text-[13px] font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-charcoal", voice === index ? "bg-white text-charcoal shadow-subtle" : "text-steel hover:text-charcoal")}>
                  <input type="radio" name={`${id}-voice`} checked={voice === index} onChange={() => setVoice(index)} className="sr-only" />
                  {option.name}
                </label>
              ))}
            </div>
          </fieldset>
          <div role="group" aria-labelledby={`${id}-may`}>
            <p id={`${id}-may`} className={LABEL}>
              Uprawnienia
            </p>
            <ul className="mt-2 divide-y divide-ash rounded-lg border border-ash">
              {MAY.map((item, index) => (
                <li key={item.name} className="flex h-10 items-center gap-2.5 px-3 text-[13px] text-charcoal">
                  <item.icon className="size-4 shrink-0 text-steel" strokeWidth={1.75} aria-hidden />
                  <span className="min-w-0 truncate">{item.name}</span>
                  {item.plan ? <PlanChip>{item.plan}</PlanChip> : null}
                  <Toggle label={item.name} checked={may.includes(index)} onChange={(on) => setMay((now) => (on ? [...now, index] : now.filter((other) => other !== index)))} className="ml-auto cursor-pointer" />
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-col rounded-xl border border-ash bg-canvas-muted p-3.5 max-md:order-1">
          <div className="flex flex-col items-center rounded-lg border border-ash bg-white px-3 pb-4 pt-7 text-center">
            <Face key={`${type}${color}`} type={type} color={color} size={88} />
            <p className="mt-4 w-full truncate text-body font-semibold text-charcoal">{called}</p>
            <p className="mt-1 line-clamp-2 h-10 w-full break-words text-[13px] leading-5 text-steel">{job.trim()}</p>
            <p className="mt-3 flex min-h-[56px] w-full items-center justify-center rounded-lg bg-paper-mist px-3 py-2 text-balance text-[13px] leading-5 text-charcoal">{VOICES[voice].line}</p>
          </div>
          <fieldset className="mt-4">
            <legend className={LABEL}>Kształt</legend>
            <div className="mt-2 grid grid-cols-5 gap-1.5">
              {FACES.map((option, index) => (
                <label key={option.type} className={cn("grid h-10 cursor-pointer place-items-center rounded-lg border bg-white transition-[border-color,box-shadow] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-charcoal", face === index ? "border-charcoal ring-1 ring-charcoal" : "border-ash hover:border-silver")}>
                  <input type="radio" name={`${id}-face`} aria-label={option.name} checked={face === index} onChange={() => setFace(index)} className="sr-only" />
                  <Face key={color} type={option.type} color={color} size={24} still seed={0} />
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="mt-4">
            <legend className={LABEL}>Kolor</legend>
            <div className="mt-2 flex justify-between">
              {COLOURS.map((option, index) => (
                <label key={option.name} className="grid size-9 cursor-pointer place-items-center rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-charcoal">
                  <input type="radio" name={`${id}-colour`} aria-label={option.name} checked={colour === index} onChange={() => setColour(index)} className="sr-only" />
                  <span className={cn("size-6 rounded-full ring-offset-2 ring-offset-canvas-muted transition-shadow", colour === index ? "ring-2 ring-charcoal" : "ring-1 ring-black/10")} style={{ backgroundColor: option.value }} />
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </div>

      <div className="flex justify-end border-t border-ash px-5 py-3.5">
        <Button href="/signup">Utwórz korepetytora</Button>
      </div>
    </div>
  );
}
