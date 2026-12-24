import type { NavIconName } from "@/components/dashboard/NavIcon";
import type { SubjectId } from "@/lib/dashboard/types";

/*
 * The dashboard's navigation — every label, route and grouping in one file,
 * so renaming a page or moving it between groups means editing one entry.
 *
 * fullPlatform.md §9: a primary navigation (the rail) with one entry per
 * section — Start, Trening, Roadmapa, Postępy, Symulacje, Korepetytor AI —
 * and Ustawienia at its foot; beside it, the open section's own secondary
 * navigation. The shape is dub.co's app shell: product areas on the rail, the open
 * area's panel next to it, settings sliding in from the right with a back
 * arrow home.
 */

export type NavItem = {
  label: string;
  href: `/dashboard${string}`;
  icon: NavIconName;
  /** Lit only on this exact path (a group's index page). */
  exact?: boolean;
  /** Other paths that light it too — a list row's detail pages. */
  also?: string[];
  /** Shown only when the active exam profile includes this subject. */
  subject?: SubjectId;
};

export type NavGroup = {
  /** Empty for the area's first, unheaded group. */
  heading: string;
  items: NavItem[];
};

export type AreaId = "home" | "training" | "discover" | "roadmap" | "progress" | "simulations" | "tutor" | "settings";

export type Area = {
  title: string;
  /** Renders the title as a back link (settings). */
  backHref?: `/dashboard${string}`;
  /** Which way the panel leaves when another opens: areas sit left of settings, which arrives from the right. */
  direction: "left" | "right";
  groups: NavGroup[];
  /** The rail section it belongs to, when it is a sub-panel of one (Odkrywaj sits under Trening). */
  parent?: Exclude<AreaId, "settings">;
  /** Shows the marketplace's filters (components/dashboard/DiscoverFilters.tsx) instead of links. */
  filters?: true;
  /** Lists Korepetytor AI's conversations under the links, as their own group (components/dashboard/ai/AiShell.tsx). */
  conversations?: true;
};

export const AREAS: Record<AreaId, Area> = {
  home: {
    title: "Start",
    direction: "left",
    groups: [
      {
        heading: "",
        items: [
          { label: "Dziś", href: "/dashboard", icon: "gauge", exact: true },
          { label: "Ostatnia praca", href: "/dashboard/recent", icon: "history" },
        ],
      },
      {
        heading: "Przedmioty",
        items: [
          { label: "Matematyka", href: "/dashboard/subjects/math", icon: "sigma", subject: "math" },
          { label: "Język polski", href: "/dashboard/subjects/polish", icon: "book", subject: "polish" },
          { label: "Język angielski", href: "/dashboard/subjects/english", icon: "languages", subject: "english" },
        ],
      },
    ],
  },
  training: {
    title: "Trening",
    direction: "left",
    groups: [
      {
        heading: "",
        items: [
          { label: "Rozpocznij trening", href: "/dashboard/training", icon: "play", exact: true, also: ["/dashboard/training/new", "/dashboard/training/recommended"] },
          { label: "Odkrywaj", href: "/dashboard/training/discover", icon: "compass" },
          { label: "Historia", href: "/dashboard/training/history", icon: "history", also: ["/dashboard/training/pr_"] },
          { label: "Zapisane", href: "/dashboard/training/custom", icon: "bookmark" },
          { label: "Zaplanowane", href: "/dashboard/training/scheduled", icon: "calendar" },
          { label: "Do powtórki", href: "/dashboard/training/review", icon: "refresh" },
        ],
      },
      {
        heading: "Z Korepetytorem",
        items: [
          { label: "Trening z Korepetytorem", href: "/dashboard/training/agent", icon: "bot" },
        ],
      },
    ],
  },
  discover: {
    title: "Trening",
    direction: "left",
    parent: "training",
    filters: true,
    groups: [],
  },
  roadmap: {
    title: "Roadmapa",
    direction: "left",
    groups: [
      {
        heading: "",
        items: [
          { label: "Przegląd", href: "/dashboard/roadmap", icon: "route", exact: true },
          { label: "Przedmioty", href: "/dashboard/roadmap/subjects", icon: "folder" },
          { label: "Działy", href: "/dashboard/roadmap/chapters", icon: "layers", also: ["/dashboard/roadmap/topics"] },
          { label: "Ukończone tematy", href: "/dashboard/roadmap/completed", icon: "checks" },
        ],
      },
    ],
  },
  progress: {
    title: "Postępy",
    direction: "left",
    groups: [
      {
        heading: "",
        items: [
          { label: "Postępy", href: "/dashboard/progress", icon: "bars", exact: true },
          { label: "Aktywność", href: "/dashboard/progress/activity", icon: "cursor" },
          { label: "Wyniki", href: "/dashboard/progress/performance", icon: "target" },
        ],
      },
    ],
  },
  simulations: {
    title: "Symulacje",
    direction: "left",
    groups: [
      {
        heading: "",
        items: [
          { label: "Symulacje", href: "/dashboard/simulations", icon: "timer", exact: true, also: ["/dashboard/simulations/attempt"] },
          { label: "Historia", href: "/dashboard/simulations/history", icon: "history" },
        ],
      },
    ],
  },
  // Set as Trening's panel: the section's first action, its pages, then the conversations as a group of their own.
  tutor: {
    title: "Korepetytor AI",
    direction: "left",
    conversations: true,
    groups: [
      {
        heading: "",
        items: [
          { label: "Nowa rozmowa", href: "/dashboard/tutor", icon: "compose", exact: true },
          { label: "Korepetytorzy", href: "/dashboard/tutor/agents", icon: "user" },
          { label: "Rutyny", href: "/dashboard/tutor/routines", icon: "calendar" },
          { label: "Materiały", href: "/dashboard/tutor/materials", icon: "library" },
          { label: "Pamięć AI", href: "/dashboard/tutor/memory", icon: "notebook" },
        ],
      },
    ],
  },
  settings: {
    title: "Ustawienia",
    backHref: "/dashboard",
    direction: "right",
    groups: [
      {
        heading: "Konto",
        items: [
          { label: "Ogólne", href: "/dashboard/settings", icon: "gear", exact: true },
          { label: "Bezpieczeństwo", href: "/dashboard/settings/security", icon: "shield" },
          { label: "Powiadomienia", href: "/dashboard/settings/notifications", icon: "bell" },
          { label: "Wygląd", href: "/dashboard/settings/appearance", icon: "sun" },
          { label: "Prywatność i dane", href: "/dashboard/settings/privacy", icon: "lock" },
        ],
      },
      {
        heading: "Nauka",
        items: [
          { label: "Profile egzaminów", href: "/dashboard/settings/exam", icon: "cap" },
          { label: "Preferencje nauki", href: "/dashboard/settings/learning", icon: "sliders" },
        ],
      },
      {
        heading: "Plan",
        items: [
          { label: "Subskrypcja", href: "/dashboard/settings/billing", icon: "card" },
          { label: "Ulepsz plan", href: "/dashboard/settings/upgrade", icon: "sparkles" },
        ],
      },
    ],
  },
};

export type Product = { id: Exclude<AreaId, "settings">; label: string; description: string; href: `/dashboard${string}`; icon: NavIconName };

/** The rail's sections, top to bottom, with what their tooltips say (fullPlatform.md §9). */
export const PRODUCTS: Product[] = [
  { id: "home", label: "Start", description: "Co dziś zrobić: kontynuacja, rekomendacje i Twój postęp.", href: "/dashboard", icon: "house" },
  { id: "training", label: "Trening", description: "Twórz treningi i rozwiązuj zadania z wyjaśnieniami.", href: "/dashboard/training", icon: "pencil" },
  { id: "roadmap", label: "Roadmapa", description: "Twój plan nauki: działy, tematy i ich status.", href: "/dashboard/roadmap", icon: "route" },
  { id: "progress", label: "Postępy", description: "Jak się poprawiasz: dokładność, aktywność, mocne i słabe tematy.", href: "/dashboard/progress", icon: "bars" },
  { id: "simulations", label: "Symulacje", description: "Pełne arkusze w warunkach egzaminu, z raportem.", href: "/dashboard/simulations", icon: "timer" },
  { id: "tutor", label: "Korepetytor AI", description: "Tłumaczy krok po kroku, układa treningi i pomaga zaplanować naukę.", href: "/dashboard/tutor", icon: "brain" },
];

/** The area a path belongs to. */
export function areaFor(pathname: string): AreaId {
  if (pathname.startsWith("/dashboard/settings")) return "settings";
  if (pathname.startsWith("/dashboard/tutor")) return "tutor";
  if (pathname.startsWith("/dashboard/training/discover")) return "discover";
  if (pathname.startsWith("/dashboard/training")) return "training";
  if (pathname.startsWith("/dashboard/roadmap")) return "roadmap";
  if (pathname.startsWith("/dashboard/progress")) return "progress";
  if (pathname.startsWith("/dashboard/simulations")) return "simulations";
  return "home";
}

/** The rail section an area lights: its own, or its parent's for a sub-panel. */
export function productFor(area: AreaId): AreaId {
  return AREAS[area].parent ?? area;
}

/** Whether a sidebar row is the page being shown. */
export function isActive(item: NavItem, pathname: string): boolean {
  if (item.also?.some((prefix) => pathname.startsWith(prefix))) return true;
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/**
 * Pages that take the whole window, without the sidebar: the onboarding, a
 * practice session and a simulation in progress — dub's full-page flows
 * (its "Create partner program"), and the exam's own focus (§16, §52).
 */
export function isFocusPath(pathname: string) {
  return pathname.startsWith("/dashboard/onboarding") || pathname.startsWith("/dashboard/training/session/") || (pathname.startsWith("/dashboard/simulations/attempt/") && !pathname.endsWith("/report"));
}
