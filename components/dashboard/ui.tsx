"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { Check, ChevronDown, CircleQuestionMark, EllipsisVertical, LoaderCircle, PanelLeft, Search } from "lucide-react";
import { useDevToolsShown } from "@/lib/dev/toolbar";
import { Popover } from "@/components/dashboard/Floating";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { Kbd } from "@/components/ui/Kbd";
import { Tooltip } from "@/components/ui/Tooltip";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";
import { type ButtonSize, type ButtonVariant, buttonClass } from "@/components/dashboard/buttonClass";

/*
 * The dashboard's page kit: the page header and body, the
 * buttons, the toolbar's menus, the search field, the empty state and the
 * list footer. Pages are assembled from these, so every page shares one
 * rhythm: a 64px header over a hairline, then the toolbar, then the content.
 */

/* ── Page ────────────────────────────────────────────────────────────────── */

/** A 1280px column with 12px gutters, 24px from lg. */
export function PageWidth({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-screen-xl px-3 lg:px-6", className)}>{children}</div>;
}

/** Opens the sidebar drawer — the header's first control below 1024px. */
function NavButton() {
  const { setSidebarOpen } = useDashboard();
  return (
    <button
      type="button"
      onClick={() => setSidebarOpen((open) => !open)}
      aria-label="Otwórz menu"
      // Only the icon (the user, 2 Jan 2027), its edge on the page's edge; the press area stays around it.
      className="-ml-2 flex size-9 shrink-0 items-center justify-center rounded-lg text-graphite outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 lg:hidden"
    >
      <PanelLeft className="size-5" strokeWidth={1.75} aria-hidden />
    </button>
  );
}

/** The help bubble beside a page title. */
export function InfoTip({ children }: { children: React.ReactNode }) {
  return (
    <Tooltip content={children} className="flex items-center rounded-full">
      <CircleQuestionMark className="size-4 text-fog" strokeWidth={1.75} aria-hidden />
      <span className="sr-only">Więcej informacji</span>
    </Tooltip>
  );
}

export function PageContent({
  title,
  info,
  leading,
  controls,
  wide = false,
  fill = false,
  className,
  children,
}: {
  title: React.ReactNode;
  /** The help bubble's text; omitted, no bubble. */
  info?: React.ReactNode;
  /** A control before the title (Korepetytor AI's tutor picker). */
  leading?: React.ReactNode;
  /** The header's right-hand actions. */
  controls?: React.ReactNode;
  /** Settings pages read narrower; lists and charts use the full column. */
  wide?: boolean;
  /** The body fills the sheet edge to edge and to its foot, for a page that scrolls its own panes (Korepetytor AI's chat). */
  fill?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const tools = useDevToolsShown();
  return (
    <div className={cn("flex flex-col", fill ? "h-full" : "min-h-full")}>
      <div className="border-b border-ash">
        <PageWidth>
          <div className="flex h-12 items-center justify-between gap-4 sm:h-16">
            <div className="flex min-w-0 items-center gap-3">
              <NavButton />
              {leading}
              <div className="flex min-w-0 items-center gap-2">
                <h1 className="min-w-0 truncate text-lg font-semibold leading-7 text-charcoal">{title}</h1>
                {info ? <InfoTip>{info}</InfoTip> : null}
              </div>
            </div>
            {controls ? <div className="flex shrink-0 items-center gap-2 max-sm:[&_[data-label]]:sr-only max-sm:[&_kbd]:hidden">{controls}</div> : null}
          </div>
        </PageWidth>
      </div>
      {fill ? (
        <div className={cn("min-h-0 flex-1", className)}>{children}</div>
      ) : (
        // Clear of the floating tutor launcher (56px, 12px off the bottom) plus 16px (B14, 2026-11-20); while the dev
        // tools show, the launcher sits 50px higher (Assistant), and so does the page's end (POL 21).
        <div className={cn("flex-1 pt-3 lg:pt-5", tools ? "pb-[138px]" : "pb-[88px]")}>
          <PageWidth className={cn(!wide && "max-w-screen-lg", className)}>{children}</PageWidth>
        </div>
      )}
    </div>
  );
}

/* ── Buttons ─────────────────────────────────────────────────────────────── */

export { buttonClass, INK_DARK, type ButtonSize, type ButtonVariant } from "@/components/dashboard/buttonClass";

type ButtonOwnProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconComponent;
  /** A keyboard shortcut shown inside the button, as dub's "Create link  C". */
  shortcut?: string;
  /** What it does is under way: the loader takes the icon's place, or lies over the label, so the width stays. */
  busy?: boolean;
  className?: string;
  children?: React.ReactNode;
};

/** The panel's small loader, for a button or a row that is starting something. */
export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cn("animate-spin motion-reduce:animate-none", className)} aria-hidden />;
}

function ButtonInner({ icon: Icon, shortcut, busy, variant, children }: ButtonOwnProps) {
  if (busy && !Icon)
    return (
      <>
        <span className="inline-flex items-center gap-2 opacity-0">
          <ButtonInner shortcut={shortcut} variant={variant}>
            {children}
          </ButtonInner>
        </span>
        <Spinner className="absolute inset-0 m-auto size-4" />
      </>
    );
  return (
    <>
      {busy ? <Spinner className="size-4" /> : Icon ? <Icon className="size-4" strokeWidth={1.75} aria-hidden /> : null}
      {/* With an icon the label is its own span, so a page header can show the icon alone on a phone and keep the label for screen readers. */}
      {Icon && children ? <span data-label="">{children}</span> : children}
      {shortcut ? (
        <Kbd tone={variant === "primary" ? "dark" : "light"} className={cn("ml-0.5", variant === "primary" && "[html[data-dashboard-theme=dark]_&]:bg-[rgb(0_0_0/0.06)] [html[data-dashboard-theme=dark]_&]:text-[#404040]")}>
          {shortcut}
        </Kbd>
      ) : null}
    </>
  );
}

export function Button({ variant = "primary", size = "md", icon, shortcut, busy, className, children, type = "button", ...props }: ButtonOwnProps & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children"> & { ref?: React.Ref<HTMLButtonElement> }) {
  return (
    <button type={type} aria-busy={busy || undefined} {...props} className={buttonClass(variant, size, cn(busy && "relative", className))}>
      <ButtonInner icon={icon} shortcut={shortcut} busy={busy} variant={variant}>
        {children}
      </ButtonInner>
    </button>
  );
}

export function ButtonLink({ href, variant = "primary", size = "md", icon, shortcut, className, children }: ButtonOwnProps & { href: string }) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      <ButtonInner icon={icon} shortcut={shortcut} variant={variant}>
        {children}
      </ButtonInner>
    </Link>
  );
}

/* ── Toolbar menus ───────────────────────────────────────────────────────── */

export type MenuOption = { value: string; label: string; icon?: IconComponent; hint?: string };

/** A menu row: icon, label, an optional hint, and a check when chosen. */
export function MenuRow({ option, selected, onPick }: { option: MenuOption; selected: boolean; onPick: () => void }) {
  const Icon = option.icon;
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={selected}
      onClick={onPick}
      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-charcoal outline-none transition-colors duration-75 hover:bg-ash/50 focus-visible:bg-ash/50 active:bg-ash/80"
    >
      {Icon ? <Icon className="size-4 shrink-0 text-steel" strokeWidth={1.75} aria-hidden /> : null}
      <span className="min-w-0 flex-1 truncate">{option.label}</span>
      {option.hint ? <span className="shrink-0 text-xs text-fog">{option.hint}</span> : null}
      <Check className={cn("size-4 shrink-0 text-charcoal transition-opacity", selected ? "opacity-100" : "opacity-0")} strokeWidth={2} aria-hidden />
    </button>
  );
}

/**
 * A single-choice dropdown — the date range ("Ostatnie 30 dni ▾") and the
 * like. The button shows the current choice.
 */
export function SelectMenu({
  icon,
  options,
  defaultValue,
  value: controlled,
  onChange,
  label,
  className,
}: {
  icon?: IconComponent;
  options: MenuOption[];
  defaultValue?: string;
  /** Controlled: the page owns the choice (and may keep it in the URL). */
  value?: string;
  onChange?: (value: string) => void;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [internal, setInternal] = useState(defaultValue ?? options[0]?.value);
  const value = controlled ?? internal;
  const setValue = (next: string) => {
    setInternal(next);
    onChange?.(next);
  };
  const current = options.find((option) => option.value === value) ?? options[0];
  const Icon = icon;
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label={label}
      className="w-60 p-1"
      trigger={(props) => (
        <button type="button" {...props} aria-label={`${label}: ${current.label}`} className={buttonClass("secondary", "toolbar", className)}>
          {Icon ? <Icon className="size-4 text-graphite" strokeWidth={1.75} aria-hidden /> : null}
          <span className="text-charcoal">{current.label}</span>
          <ChevronDown className={cn("size-4 text-fog transition-transform duration-150", open && "rotate-180")} strokeWidth={1.75} aria-hidden />
        </button>
      )}
    >
      <div role="menu" aria-label={label}>
        {options.map((option) => (
          <MenuRow
            key={option.value}
            option={option}
            selected={option.value === value}
            onPick={() => {
              setValue(option.value);
              setOpen(false);
            }}
          />
        ))}
      </div>
    </Popover>
  );
}

export type FilterGroup = { label: string; options: MenuOption[] };

/**
 * dub's "Filter ▾": a menu of the values a list can be narrowed to, grouped
 * by what they describe. Picks toggle, and the button counts them.
 */
export function FilterMenu({ groups, icon, value, onChange }: { groups: FilterGroup[]; icon: IconComponent; /** Controlled picks, as "Group label:value" keys. */ value?: string[]; onChange?: (value: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [internal, setInternal] = useState<string[]>([]);
  const picked = value ?? internal;
  const setPicked = (next: string[]) => {
    setInternal(next);
    onChange?.(next);
  };
  const Icon = icon;
  const toggle = (key: string) => setPicked(picked.includes(key) ? picked.filter((entry) => entry !== key) : [...picked, key]);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Filtr"
      className="w-64 p-1"
      trigger={(props) => (
        <button type="button" {...props} className={buttonClass("secondary", "toolbar")}>
          <Icon className="size-4 text-graphite" strokeWidth={1.75} aria-hidden />
          Filtr
          {picked.length ? <span className="grid h-5 min-w-5 place-items-center rounded-inputs bg-soft-blue px-1 text-xs font-semibold tabular-nums text-electric-blue">{picked.length}</span> : null}
          <ChevronDown className={cn("size-4 text-fog transition-transform duration-150", open && "rotate-180")} strokeWidth={1.75} aria-hidden />
        </button>
      )}
    >
      <div role="menu" aria-label="Filtr" className="max-h-80 overflow-y-auto overscroll-contain">
        {groups.map((group, index) => (
          <div key={group.label} className={cn(index > 0 && "mt-1 border-t border-ash pt-1")}>
            <p className="px-2.5 pb-1 pt-2 text-xs font-medium text-fog">{group.label}</p>
            {group.options.map((option) => {
              const key = `${group.label}:${option.value}`;
              return <MenuRow key={key} option={option} selected={picked.includes(key)} onPick={() => toggle(key)} />;
            })}
          </div>
        ))}
        {picked.length ? (
          <div className="mt-1 border-t border-ash p-1 pt-2">
            <button type="button" onClick={() => setPicked([])} className="w-full rounded-md px-2 py-1.5 text-left text-sm text-fog outline-none transition-colors hover:bg-ash/50 hover:text-charcoal focus-visible:bg-ash/50">
              Wyczyść filtry
            </button>
          </div>
        ) : null}
      </div>
    </Popover>
  );
}

export type MoreAction = { label: string; icon: IconComponent };

/**
 * The toolbar's "⋮" — the page's secondary actions. None of them is wired to
 * an account yet, so each answers with the preview's toast.
 */
export function MoreMenu({ actions }: { actions: MoreAction[] }) {
  const { notify } = useDashboard();
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Więcej opcji"
      className="w-56 p-1"
      trigger={(props) => (
        <button type="button" {...props} aria-label="Więcej opcji" className={buttonClass("secondary", "icon")}>
          <EllipsisVertical className="size-4 text-graphite" strokeWidth={1.75} aria-hidden />
        </button>
      )}
    >
      <div role="menu" aria-label="Więcej opcji">
        {actions.map(({ label, icon: Icon }) => (
          <button
            key={label}
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              notify(`${label}: jeszcze niedostępne w podglądzie panelu.`);
            }}
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-charcoal outline-none transition-colors duration-75 hover:bg-ash/50 focus-visible:bg-ash/50 active:bg-ash/80"
          >
            <Icon className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
            {label}
          </button>
        ))}
      </div>
    </Popover>
  );
}

/** The toolbar's search box: a 40px field with a leading glass. */
export function SearchField({ label, placeholder, className, value, onChange }: { label: string; placeholder: string; className?: string; value?: string; onChange?: (value: string) => void }) {
  return (
    <label className={cn("relative block", className)}>
      <span className="sr-only">{label}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fog" strokeWidth={1.75} aria-hidden />
      <input
        type="search"
        name="search"
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        {...(value !== undefined ? { value, onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange?.(event.target.value) } : {})}
        className="h-10 w-full rounded-lg border border-ash bg-white pl-9 pr-3 text-sm text-charcoal outline-none transition-[border-color,box-shadow] placeholder:text-fog hover:border-smoke focus-visible:border-graphite focus-visible:ring-4 focus-visible:ring-ash"
      />
    </label>
  );
}

/* ── Surfaces ────────────────────────────────────────────────────────────── */

/** dub's dashboard card: white, a hairline, 12px corners, no shadow. */
/**
 * Frosted glass, for whatever rests on the frost — a nameplate, a note, the
 * notification card: translucent white, blurred, a bright rim and a soft
 * grey lift. The dark theme turns the white token near-black, so its twins
 * are literal rgb.
 */
export const GLASS = "border border-white/80 bg-white/60 shadow-[0_10px_28px_-14px_rgb(0_0_0/0.22),inset_0_1px_0_rgb(255_255_255/0.6)] backdrop-blur-md [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.08)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.05)] [html[data-dashboard-theme=dark]_&]:shadow-none";

/** The kit's card: white on its hairline, or with `glass` a pane of frosted glass for a frosted board (FrostBoard). */
export function Card({ className, children, glass = false, as: As = "div" }: { className?: string; children: React.ReactNode; glass?: boolean; as?: "div" | "section" | "article" }) {
  return <As className={cn("rounded-cards", glass ? GLASS : "border border-ash bg-white", className)}>{children}</As>;
}

/**
 * The empty state: a short column of ghost cards drifting upwards
 * forever behind a fade, then the title, a line of copy and the actions.
 * `card` draws one ghost; it gets its index, so neighbours can differ.
 */
export function EmptyState({
  title,
  description,
  card,
  actions,
  pill,
  bordered = true,
  className,
}: {
  title: string;
  description: React.ReactNode;
  card: (index: number) => React.ReactNode;
  actions?: React.ReactNode;
  /** A small badge over the title (dub's "blue gradient" pill). */
  pill?: string;
  bordered?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("grid content-center justify-items-center gap-6 px-4 py-10 md:min-h-[500px]", bordered && "rounded-cards border border-ash", className)}>
      <div aria-hidden className="h-36 w-full max-w-64 overflow-hidden px-4 mask-y-from-90% mask-y-to-100%">
        <div className="animate-infinite-scroll-y flex flex-col [--scroll-duration:40s] [--scroll:-50%]">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="mt-4 flex items-center gap-3 rounded-lg border border-ash bg-white p-4 shadow-[0_4px_12px_0_rgba(0,0,0,0.05)]">
              {card(index % 3)}
            </div>
          ))}
        </div>
      </div>
      {pill ? <span className="rounded-full bg-gradient-to-r from-soft-blue to-soft-violet px-2.5 py-1 text-xs font-medium text-deep-sapphire">{pill}</span> : null}
      <div className="max-w-sm text-center">
        <p className="text-base font-medium text-charcoal">{title}</p>
        <div className="mt-2 text-pretty text-sm text-fog">{description}</div>
      </div>
      {actions ? <div className="flex flex-wrap items-center justify-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** A card's own empty state, for the small cards of an overview: a ringed icon over one line. */
export function MiniEmpty({ icon: Icon, children }: { icon: IconComponent; children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-6 text-center">
      <span aria-hidden className="grid size-10 place-items-center rounded-full border border-ash bg-canvas-muted">
        <Icon className="size-4 text-fog" strokeWidth={1.75} />
      </span>
      <p className="max-w-56 text-pretty text-sm text-fog">{children}</p>
    </div>
  );
}

/** The usual ghost card: an icon, a grey bar for its label, and a second glyph at the end. */
export function GhostCard({ icon: Icon, end: End }: { icon: IconComponent; end?: IconComponent }) {
  return (
    <>
      <Icon className="size-4 shrink-0 text-steel" strokeWidth={1.75} aria-hidden />
      <span className="h-2.5 w-24 min-w-0 rounded-full bg-ash" />
      {End ? <End className="ml-auto size-4 shrink-0 text-silver" strokeWidth={1.75} aria-hidden /> : null}
    </>
  );
}

/**
 * The list's footer: "Wyświetlasz 0 …" and Poprzednia / Następna, only when
 * the list runs over more than one page: a count alone is decoration. `floating`
 * is the links page's pill pinned to the bottom of the sheet; otherwise it
 * closes a card under a hairline, as the tables do. `busy`: a page is on its way, so a click turns none.
 */
export function ListFooter({ summary, floating = false, page = 0, pages = 1, busy = false, onPage }: { summary: React.ReactNode; floating?: boolean; page?: number; pages?: number; busy?: boolean; onPage?: (page: number) => void }) {
  const pagerButton = "h-8 rounded-lg border border-ash bg-white px-3 text-sm text-charcoal outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-not-allowed disabled:text-silver disabled:hover:bg-white";
  if (pages <= 1) return null;
  const pager = (
    <div className="flex gap-2">
      <button type="button" disabled={page <= 0} aria-disabled={busy || undefined} onClick={() => !busy && onPage?.(page - 1)} className={pagerButton}>
        Poprzednia
      </button>
      <button type="button" disabled={page >= pages - 1} aria-disabled={busy || undefined} onClick={() => !busy && onPage?.(page + 1)} className={pagerButton}>
        Następna
      </button>
    </div>
  );
  if (floating) {
    return (
      // It stops short of the tutor launcher on the right (56px at right-4, plus a gap).
      <div className="pointer-events-none sticky bottom-4 z-20 mt-6 flex justify-center pr-[76px]">
        <div className="pointer-events-auto flex w-full max-w-[52rem] items-center justify-between gap-4 rounded-cards border border-ash bg-white px-4 py-3 text-sm text-charcoal shadow-[0_8px_24px_-6px_rgba(0,0,0,0.12)]">
          <p className="min-w-0 truncate">{summary}</p>
          {pager}
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-4 border-t border-ash px-4 py-3 text-sm text-charcoal">
      <p className="min-w-0 truncate">{summary}</p>
      {pager}
    </div>
  );
}

/**
 * Tabs that are links, so the tab lives in the URL: charcoal text and
 * a 2px ink rule under the current one.
 */
export function LinkTabs({ tabs, current, className }: { tabs: Array<{ id: string; label: string; href: string }>; current: string; className?: string }) {
  return (
    <nav aria-label="Widok" className={cn("flex gap-1 border-b border-ash", className)}>
      {tabs.map((tab) => {
        const selected = tab.id === current;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            scroll={false}
            aria-current={selected ? "page" : undefined}
            className={cn(
              "relative -mb-px rounded-t-md px-3 pb-3 pt-1.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50",
              selected ? "font-medium text-charcoal" : "text-fog hover:text-charcoal",
            )}
          >
            {tab.label}
            <span aria-hidden className={cn("absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-midnight-ink transition-opacity", selected ? "opacity-100" : "opacity-0")} />
          </Link>
        );
      })}
    </nav>
  );
}

/** A segmented pair ("Aktywne / Zarchiwizowane", "Miesięcznie / Rocznie") — local state, a white tile on the current one. */
export function Segmented({ options, defaultValue, label, onChange, className }: { options: Array<{ value: string; label: React.ReactNode }>; defaultValue: string; label: string; onChange?: (value: string) => void; className?: string }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex items-center gap-0.5 rounded-lg border border-ash bg-canvas-muted p-0.5", className)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => {
              setValue(option.value);
              onChange?.(option.value);
            }}
            className={cn(
              "inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm outline-none transition-[background-color,box-shadow,color] duration-150 focus-visible:ring-2 focus-visible:ring-black/50",
              selected ? "bg-white font-medium text-charcoal shadow-subtle ring-1 ring-ash" : "text-steel hover:text-charcoal",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The toggle: a grey tray with
 * a white tile that slides to the chosen option over a quarter of a second.
 * Controlled — the page owns the value, so it can live in the URL.
 *
 * `stretch` is the full-width form of the same control (dub's "Profile Type"
 * in its partner onboarding): the options share the row, 36px tall, 14px type.
 * An option's `mark` (a subject's chip, say) sits before its label; a
 * `disabled` one stays visible and can't be chosen.
 */
export function ToggleGroup<T extends string>({ options, value, onChange, label, className, stretch = false }: { options: Array<{ value: T; label: string; badge?: React.ReactNode; mark?: React.ReactNode; disabled?: boolean }>; value: T; onChange: (value: T) => void; label: string; className?: string; stretch?: boolean }) {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <LayoutGroup id={id}>
      <div
        role="radiogroup"
        aria-label={label}
        // ← → ↑ ↓ move the choice and the focus with it, as a radio group does.
        onKeyDown={(event) => {
          const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
          if (!step) return;
          event.preventDefault();
          let index = options.findIndex((option) => option.value === value);
          // Past any option the plan doesn't allow; all of them off leaves the choice where it is.
          for (let tries = 0; tries < options.length; tries++) {
            index = (index + step + options.length) % options.length;
            if (!options[index].disabled) break;
          }
          if (options[index].disabled) return;
          onChange(options[index].value);
          event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")[index]?.focus();
        }}
        className={cn("relative z-0 items-center gap-1 rounded-lg border border-smoke bg-paper-mist p-0.5", stretch ? "flex w-full" : "inline-flex", className)}
      >
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={option.disabled}
              onClick={() => onChange(option.value)}
              className={cn(
                "relative z-10 flex items-center gap-2 rounded-md leading-none text-graphite outline-none focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-not-allowed disabled:text-silver",
                stretch ? "h-9 min-w-0 flex-1 justify-center px-2 text-sm font-medium" : "h-8 px-3 text-xs font-medium",
                !selected && "transition-colors enabled:hover:text-steel",
              )}
            >
              {option.mark}
              {option.label}
              {option.badge}
              {selected ? <motion.span layoutId={id} aria-hidden className="absolute inset-0 -z-[1] rounded-md border border-ash bg-white" transition={{ duration: reduce ? 0 : 0.25 }} /> : null}
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
