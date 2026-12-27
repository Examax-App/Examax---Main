import { BookMarked, BrainCircuit, ChartNoAxesColumn, Database, KeyRound, Languages, Mail, PencilLine, Presentation, Route, Sigma, Timer } from "lucide-react";
import { Learner } from "@/components/enterprise/Learner";
import { Band, BandHeading, Cell, Cells, FADE_OUT, LATE, POP, after } from "@/components/enterprise/pieces";
import { BrandMark } from "@/components/ui/BrandMark";
import { E8Icon } from "@/components/ui/E8Icon";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { cn } from "@/lib/cn";
import { SALES_EMAIL } from "@/lib/contact";

export function SchoolSection() {
  return (
    <Band labelledBy="school-heading">
      <BandHeading id="school-heading" lines={["Dopasowane", "do pracy szkoły"]}>
        Uczniowie mogą zacząć od razu, a my pomożemy szkole na starcie.
      </BandHeading>
      <Cells columns={3}>
        <Cell title="Cała klasa w Examax" picture={<ClassPicture />} link={{ href: "#kontakt", label: "Porozmawiajmy" }}>
          Każdy uczeń ma własne konto, plan nauki i historię treningów.
        </Cell>
        <Cell title="Korepetytor AI w zadaniu" picture={<TutorPicture />} link={{ href: "/agents", label: "Poznaj Korepetytora AI" }}>
          Wyjaśnia krok po kroku i prowadzi ucznia pytaniami do samodzielnego rozwiązania.
        </Cell>
        <Cell title="Arkusze z wielu lat" picture={<YearsPicture />} link={{ href: "/simulation", label: "Zobacz arkusze" }}>
          Arkusze egzaminu ósmoklasisty od 2019 roku i matury od 2023 roku.
        </Cell>
      </Cells>
      <Cells columns={2}>
        <Cell wide title="Bezpieczeństwo danych" picture={<PrivacyPicture />} link={{ href: "/legal/privacy", label: "Polityka prywatności" }}>
          Baza danych znajduje się w Irlandii, a każdy uczeń widzi tylko swoje dane. Od dostawców AI wymagamy, by nie używali ich do trenowania modeli.
        </Cell>
        <Cell wide title="Wsparcie" picture={<MessagePicture />} link={{ href: "#kontakt", label: "Napisz do nas" }}>
          Odpowiadamy bezpośrednio. Pomożemy zacząć i odpowiemy na pytania w trakcie roku.
        </Cell>
      </Cells>
    </Band>
  );
}

const CLASS = [
  { name: "Klasa 8a", role: "E8" },
  { name: "Maja", who: "maja", role: "Uczeń" },
  { name: "Kacper", who: "kacper", role: "Uczeń" },
  { name: "Szymon", who: "szymon", role: "Uczeń" },
] as const;

/** A class is its students, each with an account of their own. There is no teacher account to show. */
function ClassPicture() {
  return (
    <div className={cn("w-full max-w-[282px] space-y-2.5", FADE_OUT)}>
      {CLASS.map((row, index) => (
        <p key={row.name} className={cn("flex h-[46px] items-center gap-2.5 rounded-xl border border-ash bg-canvas-muted px-2 text-xs font-medium text-charcoal", LATE)} style={after(index * 160)}>
          {"who" in row ? (
            <Learner who={row.who} size={32} className="rounded-lg" />
          ) : (
            <span className="grid size-8 place-items-center rounded-lg bg-ash">
              <Presentation className="size-4" strokeWidth={1.75} />
            </span>
          )}
          {row.name}
          <span className="ml-auto rounded-md border border-smoke bg-white px-2 py-0.5 text-slate">{row.role}</span>
        </p>
      ))}
    </div>
  );
}

const TOOLS = [
  { icon: Route, tint: "text-electric-blue" },
  { icon: PencilLine, tint: "text-[#c2410c]" },
  { icon: Timer, tint: "text-lavender" },
  { icon: Languages, tint: "text-lavender" },
  { icon: Sigma, tint: "text-electric-blue" },
  { icon: BookMarked, tint: "text-[#15803d]" },
  { icon: ChartNoAxesColumn, tint: "text-[#c2410c]" },
];

function TutorPicture() {
  return (
    <div className="w-full max-w-[294px] text-xs leading-[18px] text-charcoal">
      <p className="ml-auto w-fit max-w-[200px] rounded-xl bg-paper-mist px-3 py-2">Jak znaleźć wierzchołek paraboli {"y\u00a0=\u00a0x²\u00a0−\u00a04x\u00a0+\u00a01"}?</p>
      <div className={cn("mt-3 space-y-2.5", LATE)} style={after(500)}>
        <p>Zacznij od wzoru na pierwszą współrzędną.</p>
        <p className="flex w-fit items-center gap-2 rounded-full border border-ash bg-white py-1 pl-1.5 pr-3 font-medium">
          <span className="grid size-5 place-items-center rounded-full bg-charcoal">
            <BrandMark className="size-2.5 text-white" />
          </span>
          p = −b / 2a
        </p>
        <p>Ile wynoszą tutaj a i{"\u00a0"}b?</p>
      </div>
      <div className="relative mt-4 h-[74px] overflow-hidden [mask-image:linear-gradient(to_right,transparent,#000_22%,#000_78%,transparent)]">
        {TOOLS.map((tool, index) => {
          const step = index - 3;
          return (
            <span
              key={index}
              className="absolute left-1/2 top-1 -ml-5"
              style={{ transform: `translate(${step * 48}px, ${step * step * 2.6}px) rotate(${step * 6}deg)` }}
            >
              <span className={cn("grid size-10 place-items-center rounded-[10px] border border-ash", step === 0 ? "bg-white shadow-sm" : "bg-canvas-muted", tool.tint, POP)} style={after(900 + Math.abs(step) * 120)}>
                <tool.icon className="size-5" strokeWidth={1.75} />
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** E8 2019–2026 and Matura 2023–2026: every year the bank has. */
const YEARS = [
  ...[2026, 2025, 2024, 2023].map((year) => ({ mark: E8Icon, year, tint: "from-[#dcfce7]" })),
  ...[2026, 2025, 2024, 2023].map((year) => ({ mark: MaturaIcon, year, tint: "from-[#ede9fe]" })),
  ...[2022, 2021, 2020, 2019].map((year) => ({ mark: E8Icon, year, tint: "from-[#dcfce7]" })),
];

export function YearsPicture() {
  return (
    <div className="grid w-full max-w-[290px] grid-cols-4 gap-1.5 [mask-image:linear-gradient(to_bottom,#000_55%,transparent_108%)]">
      {YEARS.map((paper, index) => (
        <span key={index} className={cn("flex h-[70px] flex-col items-center justify-center gap-1.5 rounded-xl border border-ash bg-gradient-to-b to-white to-30%", paper.tint, POP)} style={after(index * 60)}>
          <paper.mark className="h-5 w-7" />
          <span className="text-xs font-medium leading-none tabular-nums text-charcoal">{paper.year}</span>
        </span>
      ))}
    </div>
  );
}

/** Plain facts, never the name of a certificate. */
const DISCS = [
  { icon: Database, lines: ["Baza", "w UE"], place: "left-0 top-0" },
  { icon: BrainCircuit, lines: ["Bez", "uczenia AI"], place: "left-1/2 top-[96px] -ml-[62px]" },
  { icon: KeyRound, lines: ["Tylko", "własne dane"], place: "right-0 top-0" },
];

function PrivacyPicture() {
  return (
    <div className="relative h-[220px] w-full max-w-[370px] max-sm:max-w-[300px]">
      {DISCS.map((disc, index) => (
        <span key={disc.lines[1]} className={cn("absolute", disc.place)}>
          <span
            className={cn("grid size-[124px] place-items-center rounded-full shadow-md", POP)}
            style={{ ...after(index * 200), backgroundImage: "conic-gradient(from 20deg, #d4d4d4, #fafafa, #c7c7c7, #f5f5f5, #cfcfcf, #ffffff, #c4c4c4, #f0f0f0, #d4d4d4)" }}
          >
            <span className="grid size-[92px] place-content-center justify-items-center rounded-full border border-white bg-gradient-to-b from-[#e5e5e5] to-[#fafafa] text-center text-xs font-medium leading-[14px] text-slate">
              <disc.icon className="mb-1.5 size-6" strokeWidth={1.5} />
              {disc.lines[0]}
              <br />
              {disc.lines[1]}
            </span>
          </span>
        </span>
      ))}
    </div>
  );
}

function MessagePicture() {
  return (
    <div className="w-full max-w-[440px] rounded-xl bg-gradient-to-b from-paper-mist to-white p-1">
      <p className="flex h-11 items-center gap-3 rounded-lg border border-ash bg-white px-4 font-satoshi text-body-lg font-medium text-slate shadow-subtle">
        <Mail className="size-[18px]" strokeWidth={1.75} />
        {SALES_EMAIL}
      </p>
      <div className="space-y-4 px-4 pb-3 pt-5 text-body leading-[22px] text-steel">
        <div className="flex gap-3.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-ash font-medium text-charcoal">S</span>
          <p>
            <span className="font-medium text-charcoal">Szkoła</span> <span className="text-body-sm text-fog">przykład</span>
            <br />
            Chcemy sprawdzić Examax w klasach ósmych. Od{"\u00a0"}czego zacząć?
          </p>
        </div>
        <div className={cn("flex gap-3.5", LATE)} style={after(700)}>
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-charcoal">
            <BrandMark className="size-4 text-white" />
          </span>
          <p>
            <span className="font-medium text-charcoal">Examax</span> <span className="text-body-sm text-fog">przykład</span>
            <br />
            Dzień dobry! Ilu uczniów przygotowujecie?
          </p>
        </div>
      </div>
    </div>
  );
}
