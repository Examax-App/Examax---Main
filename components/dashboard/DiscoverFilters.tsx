"use client";

import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check, ChevronDown, ChevronLeft } from "lucide-react";
import { useStudy } from "@/components/dashboard/pieces";
import { LEVEL_LABEL, MODE_FILTER_LABEL, catalogFor, type CatalogFilters, type CatalogItem, type CatalogLevel, type CatalogSort } from "@/lib/dashboard/catalog";
import { CATEGORIES, categoriesFor, type LibraryCategoryId } from "@/lib/dashboard/library";
import type { PracticeMode } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * Odkrywaj's state and its sidebar.
 *
 * Everything the marketplace is narrowed by lives in the URL
 * (?kategoria=math,readings&poziom=basic&tryb=test&q=…&sort=short&strona=2),
 * so the sidebar's filters and the page's toolbar stay in step, and a
 * category box on Rozpocznij trening can link straight to its list.
 *
 * The sidebar holds the marketplace's filters: a back row to the marketplace home, then folding
 * groups of checkbox rows, each with how many trainings it holds. While
 * Odkrywaj is open it takes the Trening panel's place, sliding in as the
 * sections do. Escape clears every filter, as on dub.
 */

export const DISCOVER_PATH = "/dashboard/training/discover";

const MODES: PracticeMode[] = ["learning", "test", "review"];
const LEVELS: CatalogLevel[] = ["e8", "basic", "extended"];
const SORTS: CatalogSort[] = ["recommended", "short", "long", "az"];

type FilterKey = "tryb" | "kategoria" | "poziom";

export function useDiscoverParams() {
  const params = useSearchParams();
  const router = useDashboardRouter();
  const { profile } = useStudy();
  // With no "poziom" in the address the list starts at the student's own exam (a Matura student doesn't see Ósma klasa first); "-" means cleared.
  const ownLevel: CatalogLevel | null = profile.exam === "e8" ? "e8" : profile.exam === "matura" ? profile.level : null;

  const list = (key: string) => (params.get(key) ?? "").split(",").filter(Boolean);
  const filters: CatalogFilters = {
    categories: list("kategoria").filter((value): value is LibraryCategoryId => CATEGORIES.some((category) => category.id === value)),
    levels: params.has("poziom") ? list("poziom").filter((value): value is CatalogLevel => LEVELS.includes(value as CatalogLevel)) : ownLevel ? [ownLevel] : [],
    modes: list("tryb").filter((value): value is PracticeMode => MODES.includes(value as PracticeMode)),
    query: params.get("q") ?? "",
  };
  const sortParam = params.get("sort") as CatalogSort | null;
  const sort: CatalogSort = sortParam && SORTS.includes(sortParam) ? sortParam : "recommended";
  const page = Math.max(0, (Number(params.get("strona")) || 1) - 1);

  /** Sets (or, with null or an empty list, removes) params; anything but a page change goes back to the first page. */
  const update = useCallback(
    (patch: Record<string, string | string[] | null>) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(patch)) {
        const text = Array.isArray(value) ? value.join(",") : value;
        if (text) next.set(key, text);
        else next.delete(key);
      }
      if (!("strona" in patch)) next.delete("strona");
      const query = next.toString();
      router.replace(query ? `${DISCOVER_PATH}?${query}` : DISCOVER_PATH, { scroll: false });
    },
    [params, router],
  );

  const toggle = (key: FilterKey, value: string) => {
    const current = key === "poziom" ? filters.levels : list(key);
    const next = current.includes(value as never) ? current.filter((entry) => entry !== value) : [...current, value];
    update({ [key]: key === "poziom" && !next.length ? "-" : next });
  };

  const active = filters.categories.length + filters.levels.length + filters.modes.length;
  const clear = () => update({ kategoria: null, poziom: "-", tryb: null });

  return { filters, sort, page, update, toggle, active, clear };
}

/** The panel's contents while Odkrywaj is open. Search params need a Suspense boundary of their own. */
export function DiscoverFilters() {
  return (
    <Suspense fallback={null}>
      <Filters />
    </Suspense>
  );
}

type Option = { value: string; label: string; count: number };

function count(items: CatalogItem[], test: (item: CatalogItem) => boolean) {
  return items.filter(test).length;
}

function Filters() {
  const { profile } = useStudy();
  const { filters, toggle, active, clear } = useDiscoverParams();
  const items = catalogFor(profile);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "Escape" || document.querySelector("[role=dialog]") || (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      clear();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, clear]);

  const groups: Array<{ key: FilterKey; label: string; selected: string[]; options: Option[] }> = [
    { key: "tryb", label: "Tryb", selected: filters.modes, options: MODES.map((mode) => ({ value: mode, label: MODE_FILTER_LABEL[mode], count: count(items, (item) => item.mode === mode) })) },
    { key: "kategoria", label: "Kategoria", selected: filters.categories, options: categoriesFor(profile.subjects).map((category) => ({ value: category.id, label: category.label, count: count(items, (item) => item.categories.includes(category.id)) })) },
    { key: "poziom", label: "Poziom", selected: filters.levels, options: LEVELS.map((level) => ({ value: level, label: LEVEL_LABEL[level], count: count(items, (item) => item.levels.includes(level)) })) },
  ];

  return (
    <div className="mb-2 flex flex-col gap-2">
      <Link
        href="/dashboard/training"
        className="group flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-sm font-medium text-graphite outline-none transition-colors duration-75 hover:bg-black/5 active:bg-black/10 focus-visible:ring-2 focus-visible:ring-black/50"
      >
        <ChevronLeft className="size-3 text-silver transition-transform group-hover:-translate-x-0.5" strokeWidth={2.25} aria-hidden />
        Rozpocznij trening
      </Link>
      <div className="flex flex-col gap-1">
        {groups.map((group) => (
          <FilterSection key={group.key} label={group.label}>
            {group.options.map((option) => (
              <OptionRow key={option.value} option={option} checked={group.selected.includes(option.value)} onToggle={() => toggle(group.key, option.value)} />
            ))}
          </FilterSection>
        ))}
      </div>
    </div>
  );
}

/** A folding group: its name and a chevron, open from the start. */
function FilterSection({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-md px-2 py-2 text-sm font-semibold text-steel outline-none transition-colors duration-75 hover:bg-black/5 focus-visible:ring-2 focus-visible:ring-black/50"
      >
        {label}
        <ChevronDown className={cn("size-4 text-silver transition-transform duration-200", open && "rotate-180")} strokeWidth={2} aria-hidden />
      </button>
      <div className={cn("grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div inert={!open} className="overflow-hidden">
          <div role="group" aria-label={label} className="flex flex-col gap-1 pb-2">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/** dub's filter row: a checkbox, the name, and how many trainings it holds. */
function OptionRow({ option, checked, onToggle }: { option: Option; checked: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onToggle}
      className="flex w-full items-center gap-3 whitespace-nowrap rounded-md px-2 py-2 text-left text-[13px] font-medium text-steel outline-none transition-colors duration-75 hover:bg-black/5 active:bg-black/10 focus-visible:ring-2 focus-visible:ring-black/50"
    >
      <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded border transition-colors duration-75", checked ? "border-charcoal bg-charcoal" : "border-smoke bg-white")}>
        {checked ? <Check className="size-3 text-white" strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0 flex-1 truncate">{option.label}</span>
      <span className="shrink-0 text-xs font-medium tabular-nums text-silver">{option.count}</span>
    </button>
  );
}
