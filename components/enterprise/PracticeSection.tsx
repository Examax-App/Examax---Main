import { CircleCheck, CircleSlash, Clock, Flag, Layers, PencilLine, Route, Sparkles } from "lucide-react";
import { Learner } from "@/components/enterprise/Learner";
import { Band, BandHeading, Cell, Cells, DrawnButton, LATE, POP, Pick, after } from "@/components/enterprise/pieces";
import { cn } from "@/lib/cn";

export function PracticeSection() {
  return (
    <Band labelledBy="practice-heading">
      <BandHeading id="practice-heading" lines={["Od zadania", "do całego arkusza"]}>
        Uczeń ćwiczy to, co sprawia mu trudność, wraca do błędów i sprawdza się na pełnych arkuszach CKE.
      </BandHeading>
      <Cells columns={3}>
        <Cell title="Trening dopasowany do ucznia" picture={<BuilderPicture />} link={{ href: "/training", label: "Zobacz trening" }}>
          Uczeń wybiera temat, poziom i liczbę zadań. Resztę Examax dobierze automatycznie.
        </Cell>
        <Cell title="Powtórki tam, gdzie są najbardziej potrzebne" picture={<StudentPicture />} link={{ href: "/progress", label: "Zobacz postępy" }}>
          Examax zapamiętuje błędy ucznia i podpowiada, do których tematów wrócić.
        </Cell>
        <Cell title="Pełne arkusze na czas" picture={<PaperPicture />} link={{ href: "/simulation", label: "Zobacz symulację" }}>
          Po zakończeniu arkusza uczeń widzi wynik z podziałem na działy i może omówić go z Korepetytorem AI.
        </Cell>
      </Cells>
    </Band>
  );
}

function BuilderPicture() {
  const row = "flex items-center gap-2.5 rounded-lg border border-ash bg-white px-2.5 py-2.5 text-xs text-charcoal";
  const icon = "grid size-6 shrink-0 place-items-center rounded-md bg-paper-mist";
  return (
    <div className="w-full max-w-[294px] rounded-xl border border-ash bg-white">
      <div className="px-3 pb-3.5 pt-3 text-xs leading-[22px] text-charcoal">
        <p className="mb-2 flex w-fit items-center gap-1.5 rounded-md bg-paper-mist px-2 py-0.5 font-medium">
          <PencilLine className="size-3.5" strokeWidth={1.75} />
          Nowy trening
        </p>
        Przygotuj <Pick>10 zadań</Pick> z <Pick>matematyki</Pick>,
        <br />
        temat:{" "}
        <span className={cn("inline-block", POP)} style={after(400)}>
          <Pick>Procenty</Pick>
        </span>
      </div>
      <div className="-mx-px -mb-px space-y-1.5 rounded-xl border border-ash bg-canvas-muted p-1.5">
        <p className={cn(row, LATE)} style={after(700)}>
          <span className={icon}>
            <Layers className="size-3.5" strokeWidth={1.75} />
          </span>
          Poziom trudności <Pick>Mieszany</Pick>
        </p>
        <p className={cn(row, LATE)} style={after(950)}>
          <span className={icon}>
            <Sparkles className="size-3.5" strokeWidth={1.75} />
          </span>
          Pomoc AI <Pick>podpowiedzi w zadaniu</Pick>
        </p>
        <DrawnButton className="!h-8 text-xs">Rozpocznij trening</DrawnButton>
      </div>
    </div>
  );
}

const STUDENT = [
  { icon: Flag, label: "Najsłabszy dział: Stereometria" },
  { icon: Route, label: "Tematy do powtórki", count: 3, tint: "bg-ash text-slate" },
  { icon: CircleCheck, label: "Opanowane tematy", count: 12, tint: "bg-soft-mint text-[#15803d]" },
  { icon: CircleSlash, label: "Błędne odpowiedzi", count: 4, tint: "bg-[#fee2e2] text-[#b91c1c]" },
];

function StudentPicture() {
  return (
    <div className="w-full max-w-[236px] rounded-xl border border-ash bg-canvas-muted">
      <p className="-m-px flex items-center gap-2 rounded-xl border border-ash bg-white px-2.5 py-2 text-body-sm font-medium text-charcoal shadow-subtle">
        <Learner who="maja" size={22} className="rounded-full" />
        Maja
      </p>
      <div className="space-y-1.5 p-2 pt-2.5">
        {STUDENT.map((row, index) => (
          <p key={row.label} className={cn("flex h-8 items-center gap-2 rounded-lg border border-ash bg-white px-2.5 text-xs text-charcoal", LATE)} style={after(150 + index * 180)}>
            <row.icon className="size-3.5 shrink-0" strokeWidth={1.75} />
            {row.label}
            {row.count ? <span className={cn("ml-auto min-w-5 rounded px-1 text-center font-medium tabular-nums leading-[18px]", row.tint)}>{row.count}</span> : null}
          </p>
        ))}
        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <DrawnButton secondary className="!h-8 !px-1 text-xs">Powtórz błędy</DrawnButton>
          <DrawnButton secondary className="!h-8 !px-1 text-xs">Powtórz tematy</DrawnButton>
        </div>
      </div>
    </div>
  );
}

const PAPER = [
  ["Arkusz", "Matura, maj 2025"],
  ["Przedmiot", "Matematyka"],
  ["Poziom", "Podstawowy"],
  ["Czas", "180 minut"],
];

function PaperPicture() {
  return (
    <div className="w-full max-w-[294px] rounded-xl border border-ash bg-gradient-to-b from-[#fff7ed] to-white to-45% p-4 pt-3.5">
      <div className="flex items-start justify-between">
        <Learner who="kacper" size={34} className="rounded-full" />
        <span className="flex h-5 items-center gap-1 rounded-md bg-soft-peach px-1.5 text-xs font-medium text-[#c2410c]">
          <Clock className="size-3" strokeWidth={2.25} />W toku
        </span>
      </div>
      <p className="mt-2 text-body-sm font-medium text-charcoal">Kacper</p>
      <dl className="mt-2.5 space-y-1.5 rounded-lg border border-ash bg-white px-3 py-2.5 text-xs">
        {PAPER.map(([label, value]) => (
          <div key={label} className="grid grid-cols-2">
            <dt className="font-medium text-charcoal">{label}</dt>
            <dd className="text-steel">{value}</dd>
          </div>
        ))}
      </dl>
      <DrawnButton className="mt-3 !h-8 text-xs">
        <CircleCheck className="size-3.5" strokeWidth={2} />
        Oddaj arkusz
      </DrawnButton>
    </div>
  );
}
