"use client";

import { LIMITED_LINE, NO_PLAN_LINE } from "@/lib/dashboard/planChange";
import { UNCONFIRMED } from "@/lib/dashboard/confirmCheckout";
import { isPersonName, tidyName } from "@/lib/dashboard/personName";
import { NameField } from "@/components/dashboard/NameField";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { ChangeEmailDialog, ChangePasswordDialog, DeleteAccountDialog, DisconnectProviderDialog } from "@/components/account/AccountModals";
import { PasskeysCard } from "@/components/account/PasskeysCard";
import type { ToastTone } from "@/components/ui/Toast";
import { useAccount, type DashboardAccount } from "@/lib/dashboard/account";
import { sampleAccountOpen } from "@/lib/dashboard/sampleAccount";
import { signOutHere } from "@/lib/dashboard/session";
import { Suspense, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { DataErrorLine, SKELETON_BAR } from "@/components/dashboard/DashboardSkeleton";
import { SettingsSkeleton } from "@/components/dashboard/SettingsSkeleton";
import { useData, type DataState } from "@/lib/dashboard/data/useData";
import { flushSync } from "react-dom";
import { useCheckoutReturn } from "@/components/dashboard/CheckoutNotice";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlignLeft, Bell, Check, CloudUpload, Compass, EllipsisVertical, Layers, Lightbulb, ListOrdered, LoaderCircle, Brain, Eye, EyeOff, Mail, PencilLine, FileBarChart, Fingerprint, KeyRound, Map as MapIcon, Megaphone, MessageSquare, Monitor, Moon, Plus, ShieldCheck, Signpost, Sparkles, Sun, Timer, Trash2, Zap } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { BillingNotice, billingNoticeOf, scheduledChangeLine } from "@/components/dashboard/BillingNotice";
import { fetchBilling, openPortal, retryBilling, useBillingRead } from "@/lib/dashboard/billing";
import { useSettledChange } from "@/lib/dashboard/stripeSync";
import { ReportSheet } from "@/components/dashboard/HelpDialogs";
import { ProfilePopup } from "@/components/dashboard/ProfilePopup";
import { ExamMark, StudentAvatar } from "@/components/dashboard/RailMenus";
import { Popover } from "@/components/dashboard/Floating";
import { TimeChart } from "@/components/dashboard/charts";
import { Badge, type BadgeTone, ChoiceCards, ConfirmDialog, Dialog, FIELD, FIELD_BORDER, Field, Select, ProgressBar, SettingsRow, SettingsSplit, SettingsStack, SettingsTray, SettingsTrayRow, UpgradeLink, field, SELECTED, SELECTABLE } from "@/components/dashboard/kit";
import { BRAND_WASH, MenuItem, WashPanel, useStudy } from "@/components/dashboard/pieces";
import { Button, ButtonLink, Card, PageContent, Spinner, ToggleGroup } from "@/components/dashboard/ui";
import { GoogleGlyph, MicrosoftGlyph } from "@/components/auth/pieces";
import { Toggle } from "@/components/ui/Toggle";
import { accentStyles } from "@/components/ui/FeaturePill";
import { SUBJECT_DATA, examName, profileName } from "@/lib/dashboard/curriculum";
import { usePracticeUsage } from "@/lib/dashboard/data/practiceUsage";
import { useSimulationUsage } from "@/lib/dashboard/data/simulationUsage";
import { todayOf, usagePerDay } from "@/lib/dashboard/limits";
import { useChatCount } from "@/lib/dashboard/chats";
import { clearChatHistory, clearMemoryOnServer, followServerPlan, nextAvatarResult, refreshAiUsage, removeProfile } from "@/lib/dashboard/sync";
import { disablePush, enablePush, pushBlockedLine, usePushStatus } from "@/lib/dashboard/push";
import { BANK_MODE } from "@/lib/dashboard/bankMode";
import { billingDate, billingDateShort } from "@/lib/billing/dates";
import { DIFFICULTY_LABEL, TRAINING_LEVELS, dayKey, daysAgo, formatDate, formatDateTime, limitMessage, sessionsLeft, simulationsUsed, trainingLength } from "@/lib/dashboard/engine";
import { pluralWord } from "@/lib/dashboard/content";
import { PLAN_LIMITS, TRAINING_LENGTHS, planForLength } from "@/lib/dashboard/plans";
import { PlanBadge } from "@/components/dashboard/PlanBadge";
import {
  addPasskey,
  changePassword,
  clearMemory,
  removePasskey,
  MAX_EXAM_PROFILES,
  resetAll,
  setActiveProfile,
  setNotification,
  setProvider,
  setTour,
  updateAccount,
  updateSettings,
  upgradeHref,
} from "@/lib/dashboard/store";
import type { Appearance, ExamProfile, NotificationKey, PlanTier, Settings } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";
import { useAccountEmail } from "@/lib/dashboard/accountEmail";
import { AVATAR_ACCEPT, AVATAR_ERRORS, AvatarError, avatarFromFile } from "@/lib/dashboard/avatar";

/*
 * Ustawienia (fullPlatform.md §78–82) — dub's settings pages (screenshots
 * "image copy 7" to 15). Ogólne, Bezpieczeństwo, Preferencje nauki, Wygląd
 * and Prywatność follow its split card ("image copy 15"): rows on
 * hairlines, the title and a line of help on the left, the control on the
 * right. The other pages keep a card per setting with a grey footer strip.
 *
 * UI only: every change is kept in this browser (lib/dashboard/store.ts) —
 * nothing reaches an account, and passwords, passkeys and connected
 * accounts are recorded, not enrolled. That is enough to design and try
 * each flow end to end.
 */

/* ── The page's one frost ─────────────────────────────────────────────────── */

/**
 * Every settings page opens on Start's hero (WashPanel on the brand blue):
 * the page's subject on the left — a title, one line, sometimes its one
 * action — and its mark on a glass tile over the frost on the right. It is
 * the page's only frost; the cards under it stay white on their hairline.
 */
function SettingsHero({ title, line, mark, children }: { title: React.ReactNode; line: React.ReactNode; mark: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="relative mb-6 overflow-hidden rounded-cards border border-ash bg-white">
      <WashPanel colors={BRAND_WASH}>{mark}</WashPanel>
      <div className="relative flex min-h-44 flex-col justify-center px-6 py-7 md:max-w-[52%] sm:px-8">
        <h2 className="text-xl font-semibold text-charcoal">{title}</h2>
        <div className="mt-1 text-pretty text-sm text-steel">{line}</div>
        {children ? <div className="mt-5">{children}</div> : null}
      </div>
    </section>
  );
}

/** A page's mark for its hero tile: its icon at the tile's size. */
/* ── Ogólne ──────────────────────────────────────────────────────────────── */

const NAME_LIMIT = 32;
const NAME_TOO_LONG = "Maksymalnie 32 znaki.";

/** The plan's badge in the hero: Free quiet, Pro the brand blue, Max in ink (its dark checkout tile). */
const PLAN_BADGE: Record<PlanTier, BadgeTone> = { free: "neutral", pro: "blue", max: "ink" };

export function GeneralSettingsView() {
  const email = useAccountEmail();
  const id = useId();
  const router = useDashboardRouter();
  const { notify } = useDashboard();
  const { state } = useStudy();
  const [first, setFirst] = useState(state.profile.firstName);
  const [last, setLast] = useState(state.profile.lastName);
  const fullName = [state.profile.firstName, state.profile.lastName].filter(Boolean).join(" ");
  const file = useRef<HTMLInputElement>(null);
  // The photo's own pending state (E4): the toast follows the server's answer, not the click.
  const [photoBusy, setPhotoBusy] = useState(false);
  const savePhoto = async (avatar: string | null) => {
    if (avatar === state.profile.avatar) return notify(avatar ? "Zdjęcie profilowe zmienione." : "Zdjęcie profilowe usunięte.");
    setPhotoBusy(true);
    const result = nextAvatarResult();
    updateAccount({ avatar });
    // A write that never answers ends as a failure, never a button stuck on its spinner.
    const saved = await Promise.race([result, new Promise<false>((resolve) => window.setTimeout(() => resolve(false), 20_000))]);
    setPhotoBusy(false);
    if (saved === false) notify(avatar ? "Nie udało się zapisać zdjęcia. Spróbuj ponownie." : "Nie udało się usunąć zdjęcia. Spróbuj ponownie.", "error");
    else notify(avatar ? "Zdjęcie profilowe zmienione." : "Zdjęcie profilowe usunięte.");
  };
  const firstInput = useRef<HTMLInputElement>(null);
  const lastInput = useRef<HTMLInputElement>(null);
  // Only a name being changed is checked: an older odd one never stands in the way of the other.
  const firstChanged = tidyName(first) !== state.profile.firstName;
  const lastChanged = tidyName(last) !== state.profile.lastName;
  const firstWrong = firstChanged && tidyName(first) !== "" && !isPersonName(first);
  const lastWrong = lastChanged && tidyName(last) !== "" && !isPersonName(last);
  const nameDirty = (firstChanged || lastChanged) && first.trim().length > 0 && first.trim().length <= NAME_LIMIT && last.trim().length <= NAME_LIMIT;

  const pick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    let avatar: string;
    try {
      avatar = await avatarFromFile(chosen);
    } catch (error) {
      return notify(error instanceof AvatarError ? error.message : AVATAR_ERRORS.unreadable, "error");
    }
    await savePhoto(avatar);
  };

  return (
    <PageContent title="Ogólne">
      <SettingsHero
        title={fullName || email || "Twoje konto"}
        line={
          <span className="flex flex-wrap items-center gap-2">
            {/* With no name the address is the title already: once is enough (E9c). */}
            {fullName ? email : null}
            <Badge tone={PLAN_BADGE[state.plan]}>Plan {PLAN_LIMITS[state.plan].name}</Badge>
          </span>
        }
        mark={
          // The picture is the upload itself (the frost is pointer-free; this tile takes the pointer back).
          <button type="button" tabIndex={-1} aria-hidden onClick={() => file.current?.click()} className="group pointer-events-auto relative block size-28 overflow-hidden rounded-full outline-none">
            <StudentAvatar size="fill" className="text-3xl! font-medium text-charcoal! transition-opacity group-hover:opacity-25" />
            <span className="absolute inset-0 grid place-items-center text-xs font-medium text-charcoal opacity-0 transition-opacity group-hover:opacity-100">
              <CloudUpload className="size-5" strokeWidth={1.75} />
            </span>
          </button>
        }
      >
        {/* One home for the picture: here, with its two quiet actions. */}
        <input ref={file} type="file" accept={AVATAR_ACCEPT} onChange={pick} className="sr-only" tabIndex={-1} aria-hidden />
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" icon={photoBusy ? undefined : CloudUpload} disabled={photoBusy} aria-busy={photoBusy} onClick={() => file.current?.click()}>
            {photoBusy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            Zmień zdjęcie
          </Button>
          {state.profile.avatar ? (
            <button type="button" disabled={photoBusy} onClick={() => void savePhoto(null)} className="rounded-md disabled:opacity-50 text-sm font-medium text-steel outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
              Usuń
            </button>
          ) : null}
          <span className="hidden text-xs text-fog sm:inline">Kwadratowe, do 4 MB</span>
        </div>
      </SettingsHero>
      <SettingsSplit>
        <SettingsRow title="Imię i nazwisko" description="Tak będziemy się do Ciebie zwracać.">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!nameDirty) return;
              if (firstWrong) return firstInput.current?.focus();
              if (lastWrong) return lastInput.current?.focus();
              updateAccount({ ...(firstChanged ? { firstName: tidyName(first) } : {}), ...(lastChanged ? { lastName: tidyName(last) } : {}) });
              notify("Zapisano imię.");
            }}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <NameField ref={firstInput} id={`${id}-first`} kind="first" value={first} onValue={setFirst} wrong={firstWrong} error={first.trim().length > NAME_LIMIT ? NAME_TOO_LONG : null} />
              <NameField ref={lastInput} id={`${id}-last`} kind="last" value={last} onValue={setLast} wrong={lastWrong} error={last.trim().length > NAME_LIMIT ? NAME_TOO_LONG : null} />
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={!nameDirty}>
                Zapisz zmiany
              </Button>
            </div>
          </form>
        </SettingsRow>

        <SettingsRow title="Przewodnik po panelu" description="Krótkie oprowadzenie po panelu." layout="end">
          <Button
            variant="secondary"
            icon={MapIcon}
            onClick={() => {
              setTour("running");
              router.push("/dashboard");
            }}
          >
            Uruchom ponownie
          </Button>
        </SettingsRow>
      </SettingsSplit>
      <GeneralFooter />
    </PageContent>
  );
}

const QUIET_LINK = "rounded-sm outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50";

/** Ogólne's foot: the version, the legal pages, and "Zgłoś problem" (the report sheet) — one quiet line. */
function GeneralFooter() {
  const [reporting, setReporting] = useState(false);
  return (
    <footer className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-ash pt-4 text-xs text-fog">
      <span className="tabular-nums">Examax {process.env.NEXT_PUBLIC_APP_VERSION}</span>
      <span className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:ml-auto">
        <button type="button" onClick={() => setReporting(true)} className={QUIET_LINK}>
          Zgłoś problem
        </button>
        <Link href="/legal/terms" className={QUIET_LINK}>
          Regulamin
        </Link>
        <Link href="/legal/privacy" className={QUIET_LINK}>
          Polityka prywatności
        </Link>
      </span>
      <ReportSheet open={reporting} onClose={() => setReporting(false)} />
    </footer>
  );
}

/* ── Bezpieczeństwo ──────────────────────────────────────────────────────── */

/** A password field with dub's show/hide eye inside its right edge. Dashboard-only: nothing here reaches the real account. */
function PasswordInput({ id, autoComplete, value, onChange, ref }: { id: string; autoComplete: string; value: string; onChange: (value: string) => void; ref?: React.Ref<HTMLInputElement> }) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <input ref={ref} id={id} type={shown ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} className={cn(FIELD, "pr-10")} />
      <button type="button" onClick={() => setShown((current) => !current)} aria-label={shown ? "Ukryj hasło" : "Pokaż hasło"} aria-pressed={shown} className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
        {shown ? <EyeOff className="size-4" strokeWidth={1.75} aria-hidden /> : <Eye className="size-4" strokeWidth={1.75} aria-hidden />}
      </button>
    </span>
  );
}

/**
 * Opens and closes its content on height and opacity (the panel's fold, as
 * in the filters and the AI shell). Closed content is inert. The inner
 * padding and its negative margin leave room for a field's focus ring.
 */
function Fold({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div inert={!open} className={cn("grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
      <div className="-m-1 min-h-0 overflow-hidden p-1">{children}</div>
    </div>
  );
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The sign-in address as a tray row, like the password: "Zmień" folds it
 * into one field with Anuluj and Zapisz zmiany. A new address waits for its
 * link, which the preview confirms by hand. Kept in this browser only.
 */
/** The real account's address (E4): the existing account dialog changes it; a change waiting for confirmation shows as /welcome showed it. */
function AccountEmailSetting({ account, notify }: { account: DashboardAccount; notify: (message: string, tone: ToastTone) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <SettingsRow title="Adres e-mail" description="Do logowania i powiadomień.">
      <SettingsTray>
        <SettingsTrayRow
          icon={Mail}
          title={<span className="font-medium text-charcoal">{account.email}</span>}
          end={
            <NeedsConnection>
              <Button variant="secondary" onClick={() => setOpen(true)}>
                Zmień
              </Button>
            </NeedsConnection>
          }
        />
      </SettingsTray>
      {account.pendingEmail ? (
        <div className="mt-3 rounded-lg border border-[#fde68a] bg-soft-amber/60 px-3 py-2 text-sm text-slate [html[data-dashboard-theme=dark]_&]:border-[#f59e0b]/30">
          Czeka na potwierdzenie: <span className="font-medium text-charcoal">{account.pendingEmail}</span>
        </div>
      ) : null}
      <ChangeEmailDialog open={open} onClose={() => setOpen(false)} email={account.email} hasPassword={account.hasPassword} notify={notify} />
    </SettingsRow>
  );
}

const noSubscribe = () => () => {};

/**
 * Logowanie for a real account before its data is in (SEC1, 13 Dec 2026): the real rows' shape, the values as quiet
 * bars and every button disabled, so nothing moves when the account arrives. If the read failed, one line says so.
 */
function PendingLoginRows({ failed }: { failed: boolean }) {
  const value = <span aria-hidden className={cn(SKELETON_BAR, "block h-3.5 w-40 motion-safe:animate-pulse [animation-duration:1.2s]", failed && "motion-safe:animate-none")} />;
  const rows: Array<{ title: string; description: string; icon: IconComponent; action: string }> = [
    { title: "Adres e-mail", description: "Do logowania i powiadomień.", icon: Mail, action: "Zmień" },
    { title: "Hasło", description: "Do logowania adresem e-mail.", icon: KeyRound, action: "Zmień hasło" },
    { title: "Klucze dostępu", description: "Odcisk palca, twarz albo PIN urządzenia zamiast hasła.", icon: Fingerprint, action: "Dodaj klucz" },
  ];
  // A failed read says so in the first row, where the address would be: one line, nothing moves.
  const failure = (
    <span role="alert" className="block text-sm font-normal text-steel">
      Nie udało się wczytać danych konta. Odśwież stronę.
    </span>
  );
  return (
    <>
      {rows.map((row, index) => (
        <SettingsRow key={row.title} title={row.title} description={row.description}>
          <SettingsTray>
            <SettingsTrayRow icon={row.icon} title={failed && index === 0 ? failure : value} end={<Button variant="secondary" disabled>{row.action}</Button>} />
          </SettingsTray>
        </SettingsRow>
      ))}
      <SettingsRow title="Połączone konta" description="Logowanie jednym kliknięciem.">
        <div className="flex flex-col gap-2">
          {[{ name: "Google", glyph: <GoogleGlyph className="size-5 shrink-0" /> }, { name: "Microsoft", glyph: <MicrosoftGlyph className="size-5 shrink-0" /> }].map((provider) => (
            <SettingsTray key={provider.name}>
              <SettingsTrayRow mark={provider.glyph} title={provider.name} detail={value} end={<Button variant="secondary" disabled>Połącz</Button>} />
            </SettingsTray>
          ))}
        </div>
      </SettingsRow>
    </>
  );
}

function EmailSetting() {
  const id = useId();
  const { notify } = useDashboard();
  const current = useAccountEmail() ?? "";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const open = () => {
    flushSync(() => {
      setDraft(current);
      setError(null);
      setEditing(true);
    });
    input.current?.focus();
  };
  /** Folds the form away and hands focus back to "Zmień". */
  const close = () => {
    flushSync(() => {
      setEditing(false);
      setError(null);
    });
    changeButton.current?.focus();
  };

  return (
    <SettingsRow title="Adres e-mail" description="Do logowania i powiadomień.">
      <Fold open={!editing}>
        <SettingsTray>
          <SettingsTrayRow
            icon={Mail}
            title={<span className="font-medium text-charcoal">{current}</span>}
            end={
              <Button ref={changeButton} variant="secondary" onClick={open}>
                Zmień
              </Button>
            }
          />
        </SettingsTray>
      </Fold>
      <Fold open={editing}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const next = draft.trim();
            if (!EMAIL_PATTERN.test(next)) return setError("Wpisz poprawny adres e-mail.");
            if (next.toLowerCase() === current.toLowerCase()) return setError("To jest Twój obecny adres.");
            setPending(next);
            close();
            notify(`Wysłaliśmy link potwierdzający na ${next}.`);
          }}
        >
          <Field label="Nowy adres e-mail" htmlFor={`${id}-email`} error={error}>
            <input
              ref={input}
              id={`${id}-email`}
              type="email"
              autoComplete="email"
              spellCheck={false}
              value={draft}
              aria-invalid={!!error}
              onChange={(event) => {
                setDraft(event.target.value);
                setError(null);
              }}
              className={field({ tone: error ? "border-alert-red focus-visible:border-alert-red" : FIELD_BORDER })}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>
              Anuluj
            </Button>
            <Button type="submit" disabled={draft === current}>
              Zapisz zmiany
            </Button>
          </div>
        </form>
      </Fold>
      {pending ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-[#fde68a] bg-soft-amber/60 px-3 py-2 text-sm text-slate [html[data-dashboard-theme=dark]_&]:border-[#f59e0b]/30">
          <span className="min-w-0 flex-1">
            Czeka na potwierdzenie: <span className="font-medium text-charcoal">{pending}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              updateAccount({ email: pending });
              setPending(null);
              notify("Adres e-mail potwierdzony.");
            }}
            className="rounded-sm text-xs font-medium text-charcoal underline decoration-ash underline-offset-4 outline-none hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50"
          >
            Potwierdź w podglądzie
          </button>
        </div>
      ) : null}
    </SettingsRow>
  );
}

const RULES: Array<{ label: string; test: (value: string) => boolean }> = [
  { label: "Co najmniej 8 znaków", test: (value) => value.length >= 8 },
  { label: "Wielka litera", test: (value) => /[A-ZĄĆĘŁŃÓŚŹŻ]/.test(value) },
  { label: "Mała litera", test: (value) => /[a-ząćęłńóśźż]/.test(value) },
  { label: "Cyfra", test: (value) => /\d/.test(value) },
  { label: "Znak specjalny", test: (value) => /[^A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż]/.test(value) },
];

/**
 * Google or Microsoft on the real account (E4): "Połącz" links it through the provider, "Odłącz" unlinks it in place.
 * The last way to sign in can't be unlinked. With the provider's site flag on (A2), Połącz goes through our own
 * /auth/<provider>?mode=link, so the provider's screen names examax.app; otherwise through Supabase's linkIdentity,
 * back via /auth/callback. Both come back here with ?linked=… or ?link_error=….
 */
function ProviderLink({ provider, name, connected, last, prove, ownRoute, notify, onError }: { provider: "google" | "azure"; name: string; connected: boolean; last: boolean; /** Its only identity for Supabase, though there is a password: the password is asked for first (SIGN). */ prove: boolean; ownRoute: string | null; notify: (message: string, tone: ToastTone) => void; onError: (message: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [proving, setProving] = useState(false);
  const act = async (proved = false) => {
    onError(null);
    if (connected && prove && !proved) return setProving(true);
    setBusy(true);
    if (!connected && ownRoute) {
      // A full page load: the route handler redirects to the provider. The page stays busy until the browser leaves.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`${ownRoute}?mode=link`);
      return;
    }
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      if (!connected) {
        const next = `/dashboard/settings/security?linked=${provider}`;
        const { error } = await supabase.auth.linkIdentity({ provider, options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
        // On success the browser is on its way to the provider.
        if (error) {
          onError(error.code === "manual_linking_disabled" ? "Łączenie kont jest teraz niedostępne." : `Nie udało się połączyć konta ${name}.`);
          setBusy(false);
        }
        return;
      }
      const { data, error } = await supabase.auth.getUserIdentities();
      const identity = data?.identities.find((candidate: { provider: string }) => candidate.provider === provider);
      const unlinked = identity && !error ? await supabase.auth.unlinkIdentity(identity) : { error: error ?? new Error("missing") };
      if (unlinked.error) onError((unlinked.error as { code?: string }).code === "single_identity_not_deletable" ? "To jedyny sposób logowania na to konto." : `Nie udało się odłączyć konta ${name}.`);
      else notify(`Odłączono konto ${name}.`, "success");
      setBusy(false);
    } catch {
      onError(`Nie udało się ${connected ? "odłączyć" : "połączyć"} konta ${name}.`);
      setBusy(false);
    }
  };
  return (
    <>
    <Button
      variant="secondary"
      aria-label={`${connected ? "Odłącz" : "Połącz"} ${name}`}
      title={last ? "To jedyny sposób logowania na to konto." : undefined}
      disabled={busy || last}
      aria-busy={busy}
      onClick={() => void act()}
    >
      {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
      {connected ? "Odłącz" : "Połącz"}
    </Button>
      <DisconnectProviderDialog open={proving} onClose={() => setProving(false)} name={name} onProved={() => act(true)} notify={notify} />
    </>
  );
}

/** Settings' line for a link that came back unfinished (lib/auth/siteOAuthFlow.ts, `?link_error=`). */
const LINK_ERRORS: Record<string, (name: string) => string> = {
  taken: (name) => `To konto ${name} jest już połączone z innym kontem Examax.`,
  unavailable: () => "Łączenie kont jest teraz niedostępne.",
  failed: (name) => `Nie udało się połączyć konta ${name}.`,
};

/** The line a link through our own route leaves when it comes back unfinished, read from the address in render. */
function ReturnedLinkError() {
  const params = useSearchParams();
  const reason = params.get("link_error");
  if (!reason) return null;
  const name = params.get("provider") === "microsoft" ? "Microsoft" : "Google";
  return (
    <p role="alert" className="text-sm text-alert-red">
      {(LINK_ERRORS[reason] ?? LINK_ERRORS.failed)(name)}
    </p>
  );
}

/** Which providers link through our own routes (A2): read on the server by the page, from the same flags as sign-in. */
export type SiteLinkFlags = { googleViaSite: boolean; azureViaSite: boolean };

export function SecuritySettingsView({ viaSite = { googleViaSite: false, azureViaSite: false } }: { viaSite?: SiteLinkFlags }) {
  const email = useAccountEmail();
  const id = useId();
  const router = useDashboardRouter();
  const { notify } = useDashboard();
  const { state } = useStudy();
  // The signed-in account (E4): its real dialogs and data. The local preview below is the dev tool student's only,
  // known from its cookie; a real account still loading, or whose read failed, never sees it (SEC1, 13 Dec 2026).
  const { account, loaded, failed, refresh } = useAccount();
  const devPreview = useSyncExternalStore(noSubscribe, sampleAccountOpen, () => false);
  const pending = !account && !devPreview;
  const offline = useOffline();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [accountDeleting, setAccountDeleting] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  // Back from the provider after "Połącz" (/auth/callback → here with ?linked=…): one toast, then a clean address.
  useEffect(() => {
    const url = new URL(window.location.href);
    const linked = url.searchParams.get("linked");
    if (!linked) return;
    url.searchParams.delete("linked");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    notify(`Połączono konto ${linked === "azure" ? "Microsoft" : "Google"}.`, "success");
  }, [notify]);
  // A new Połącz/Odłącz replaces the line a returning link left (?link_error=…), and takes it off the address.
  const onLinkError = (message: string | null) => {
    setLinkError(message);
    if (new URLSearchParams(window.location.search).has("link_error")) router.replace(window.location.pathname, { scroll: false });
  };
  // The account dialogs report through the dashboard's toast; a success reads the account again, so the rows update in place.
  const accountNotify = (message: string, tone: ToastTone) => {
    notify(message, tone);
    if (tone === "success") void refresh();
  };
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [naming, setNaming] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const passed = RULES.filter((rule) => rule.test(next)).length;
  const strong = passed === RULES.length;
  const valid = current.length > 0 && strong && next === repeat;
  const security = state.security;
  const [changing, setChanging] = useState(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  const currentField = useRef<HTMLInputElement>(null);
  const openPassword = () => {
    flushSync(() => setChanging(true));
    currentField.current?.focus();
  };
  /** Folds the form away with its fields emptied, and hands focus back to the button that opened it. */
  const closePassword = () => {
    flushSync(() => {
      setChanging(false);
      setCurrent("");
      setNext("");
      setRepeat("");
    });
    changeButton.current?.focus();
  };
  const addKey = (
    <NeedsConnection>
      <Button variant="secondary" onClick={() => { setKeyName(""); setNaming(true); }}>
        Dodaj klucz
      </Button>
    </NeedsConnection>
  );

  return (
    <PageContent title="Bezpieczeństwo">
      {/* Account security needs the server and is never queued (E8): offline every control here is disabled. */}
      <fieldset disabled={offline || pending} className="contents">
      <SettingsStack>
        <SettingsSplit title="Logowanie">
          {pending ? <PendingLoginRows failed={loaded && failed} /> : <>
          {account ? <AccountEmailSetting account={account} notify={accountNotify} /> : <EmailSetting />}

          {account ? (
            <SettingsRow title="Hasło" description={account.hasPassword ? "Do logowania adresem e-mail." : "Logujesz się przez Google lub Microsoft. Hasło pozwoli też na logowanie adresem e-mail."}>
              <SettingsTray>
                <SettingsTrayRow
                  icon={KeyRound}
                  title={account.hasPassword ? "Hasło ustawione" : "Nie ustawiono"}
                  end={
                    <NeedsConnection>
                      <Button variant="secondary" onClick={() => setPasswordOpen(true)}>
                        {account.hasPassword ? "Zmień hasło" : "Ustaw hasło"}
                      </Button>
                    </NeedsConnection>
                  }
                />
              </SettingsTray>
              <ChangePasswordDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} email={account.email} hasPassword={account.hasPassword} notify={accountNotify} />
            </SettingsRow>
          ) : (
          <SettingsRow title="Hasło" description={security.passwordChangedAt ? `Ostatnia zmiana: ${formatDateTime(security.passwordChangedAt)}.` : "Ustawione przy zakładaniu konta."}>
            <Fold open={!changing}>
              <SettingsTray>
                <SettingsTrayRow
                  icon={KeyRound}
                  title="Hasło ustawione"
                  end={
                    <NeedsConnection>
                      <Button ref={changeButton} variant="secondary" onClick={openPassword}>
                        Zmień hasło
                      </Button>
                    </NeedsConnection>
                  }
                />
              </SettingsTray>
            </Fold>
            <Fold open={changing}>
              <form
                className="flex flex-col gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!valid) return;
                  changePassword();
                  closePassword();
                  notify("Hasło zostało zmienione.");
                }}
              >
                <Field label="Obecne hasło" htmlFor={`${id}-current`}>
                  <PasswordInput ref={currentField} id={`${id}-current`} autoComplete="current-password" value={current} onChange={setCurrent} />
                </Field>
                <div>
                  <Field label="Nowe hasło" htmlFor={`${id}-next`}>
                    <PasswordInput id={`${id}-next`} autoComplete="new-password" value={next} onChange={setNext} />
                  </Field>
                  {next ? (
                    <div className="mt-3">
                      <ProgressBar value={(passed / RULES.length) * 100} tone={passed <= 1 ? "red" : passed === 2 ? "orange" : strong ? "deepGreen" : "green"} />
                      <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                        {RULES.map((rule) => {
                          const ok = rule.test(next);
                          return (
                            <li key={rule.label} className={cn("flex items-center gap-1.5 text-xs", ok ? "text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : "text-fog")}>
                              <Check className={cn("size-3", ok ? "opacity-100" : "opacity-30")} strokeWidth={3} aria-hidden />
                              {rule.label}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : null}
                </div>
                <Field label="Powtórz nowe hasło" htmlFor={`${id}-repeat`} error={repeat && repeat !== next ? "Hasła się różnią." : null}>
                  <PasswordInput id={`${id}-repeat`} autoComplete="new-password" value={repeat} onChange={setRepeat} />
                </Field>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={closePassword}>
                    Anuluj
                  </Button>
                  <Button type="submit" disabled={!valid}>
                    Zapisz hasło
                  </Button>
                </div>
              </form>
            </Fold>
          </SettingsRow>
          )}

          {account ? (
            <SettingsRow title="Klucze dostępu" description="Odcisk palca, twarz albo PIN urządzenia zamiast hasła.">
              <PasskeysCard passkeys={account.passkeys} notify={accountNotify} />
            </SettingsRow>
          ) : (
          <SettingsRow title="Klucze dostępu" description="Odcisk palca, twarz albo PIN urządzenia zamiast hasła.">
            <SettingsTray>
              {security.passkeys.map((passkey) => (
                <SettingsTrayRow
                  key={passkey.id}
                  icon={Fingerprint}
                  title={passkey.name}
                  detail={`Dodany ${formatDate(passkey.createdAt)}`}
                  end={
                    <Button variant="ghost" size="sm" aria-label={`Usuń klucz ${passkey.name}`} onClick={() => removePasskey(passkey.id)}>
                      Usuń
                    </Button>
                  }
                />
              ))}
              {!security.passkeys.length ? <SettingsTrayRow icon={Fingerprint} title="Brak kluczy dostępu" end={addKey} /> : null}
            </SettingsTray>
            {security.passkeys.length ? <div className="mt-3 flex justify-end">{addKey}</div> : null}
          </SettingsRow>
          )}

          <SettingsRow title="Połączone konta" description="Logowanie jednym kliknięciem.">
            <div className="flex flex-col gap-2">
              {(
                [
                  { key: "google", name: "Google", glyph: <GoogleGlyph className="size-5 shrink-0" /> },
                  { key: "microsoft", name: "Microsoft", glyph: <MicrosoftGlyph className="size-5 shrink-0" /> },
                ] as const
              ).map((provider) => {
                const connected = account ? account.methods.includes(provider.key === "microsoft" ? "azure" : "google") : security.providers[provider.key];
                return (
                  <SettingsTray key={provider.key}>
                    <SettingsTrayRow
                      mark={provider.glyph}
                      title={provider.name}
                      detail={connected ? (account?.email ?? email ?? "") : "Niepołączone"}
                      end={account ? (
                        <ProviderLink
                          provider={provider.key === "microsoft" ? "azure" : "google"}
                          name={provider.name}
                          connected={connected}
                          last={connected && account.methods.filter((method) => method !== "passkey").length <= 1}
                          prove={connected && account.hasPassword && !!account.soleIdentity}
                          ownRoute={provider.key === "microsoft" ? (viaSite.azureViaSite ? "/auth/microsoft" : null) : viaSite.googleViaSite ? "/auth/google" : null}
                          notify={accountNotify}
                          onError={onLinkError}
                        />
                      ) : (
                        <Button
                          variant="secondary"
                          aria-label={`${connected ? "Odłącz" : "Połącz"} ${provider.name}`}
                          onClick={() => {
                            setProvider(provider.key, !connected);
                            notify(connected ? `Odłączono konto ${provider.name}.` : `Połączono konto ${provider.name}.`);
                          }}
                        >
                          {connected ? "Odłącz" : "Połącz"}
                        </Button>
                      )}
                    />
                  </SettingsTray>
                );
              })}
              {linkError ? (
                <p role="alert" className="text-sm text-alert-red">
                  {linkError}
                </p>
              ) : (
                <Suspense fallback={null}>
                  <ReturnedLinkError />
                </Suspense>
              )}
            </div>
          </SettingsRow>
          </>}
        </SettingsSplit>

        {/* "Aktywność" (sessions and the sign-in history) was removed on 2026-11-21 (C7): the real data needs Supabase's
            paid audit features (Auth audit logs / session management). It comes back from there, in place of the
            preview data it showed. */}

        <SettingsSplit>
          <SettingsRow title="Usuń konto" description="Usuwa wszystkie Twoje dane. Nie da się tego cofnąć.">
            <div className="flex md:justify-end">
              <NeedsConnection>
                <button type="button" onClick={() => (account && state.plan === "free" ? setAccountDeleting(true) : setDeleting(true))} className="inline-flex h-9 items-center rounded-lg border border-ash bg-white px-4 text-sm text-alert-red outline-none transition-colors hover:bg-alert-red/5 focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-default disabled:opacity-50 disabled:hover:bg-white">
                  Usuń konto
                </button>
              </NeedsConnection>
            </div>
          </SettingsRow>
        </SettingsSplit>
      </SettingsStack>
      </fieldset>

      <Dialog
        open={naming}
        onClose={() => setNaming(false)}
        title="Dodaj klucz dostępu"
        description="Nazwij urządzenie, żeby łatwo je rozpoznać na liście."
        footer={
          <>
            <Button variant="secondary" onClick={() => setNaming(false)}>
              Anuluj
            </Button>
            <Button
              onClick={() => {
                addPasskey(keyName);
                setNaming(false);
                notify("Dodano klucz dostępu.");
              }}
            >
              Dodaj
            </Button>
          </>
        }
      >
        <Field label="Nazwa" htmlFor={`${id}-key`}>
          <input id={`${id}-key`} value={keyName} onChange={(event) => setKeyName(event.target.value)} placeholder={security.sessions[0]?.device} className={FIELD} />
        </Field>
      </Dialog>

      {account ? (
        <DeleteAccountDialog
          open={accountDeleting}
          onClose={() => setAccountDeleting(false)}
          email={account.email}
          onDeleted={() => void afterAccountDeleted()}
        />
      ) : null}

      {state.plan !== "free" ? (
        <Dialog
          open={deleting}
          onClose={() => setDeleting(false)}
          title="Najpierw zakończ subskrypcję"
          description={`Masz aktywny plan ${PLAN_LIMITS[state.plan].name}. Zakończ go w ustawieniach subskrypcji — dopiero potem usuniesz konto, bez kolejnej płatności.`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDeleting(false)}>
                Zamknij
              </Button>
              <ButtonLink href="/dashboard/settings/billing">Subskrypcja</ButtonLink>
            </>
          }
        />
      ) : (
        <ConfirmDialog
          open={deleting}
          onClose={() => setDeleting(false)}
          title="Usunąć konto?"
          description="Usunięcie konta usuwa Twoje postępy i dane. W podglądzie panelu czyści dane w tej przeglądarce i zaczyna od nowa."
          confirmLabel="Usuń konto na zawsze"
          confirmText="usuń konto"
          danger
          onConfirm={() => {
            setDeleting(false);
            resetAll();
            router.push("/dashboard/onboarding");
          }}
        />
      )}
    </PageContent>
  );
}

/** After the account is deleted on Main (lib/auth's deleteAccount, which also ends the session): its examax-dev copy and this browser's data go, then straight to "/", a clean slate (never /account-deleted, which is for removals by us). */
async function afterAccountDeleted() {
  let id: string | null = null;
  try {
    id = window.localStorage.getItem("examax:dashboard:owner");
  } catch {}
  if (id && process.env.NODE_ENV === "development") await fetch("/api/dashboard/account/forget", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => undefined);
  signOutHere();
  window.location.replace("/");
}

/* ── Powiadomienia ───────────────────────────────────────────────────────── */

/*
 * Only what really sends (round E3, lib/notify): Supabase Auth's own account mails (e-mail only), and Examax's notices
 * by e-mail and push. "Zmiana hasła" is hidden while Supabase Auth's password-changed mail is off (1 Dec 2026, director);
 * it comes back once that's switched on in Supabase Auth › Notifications. "Alerty logowania", "Propozycje zmian w roadmapie" and "Rutyny" are hidden until those events
 * exist (no login alerts are sent; roadmap proposals live only inside a chat; Rutyny are a preview).
 */
const NOTIFICATION_GROUPS: Array<{ heading: string; required?: boolean; rows: Array<{ key: NotificationKey; icon: IconComponent; title: string; description: string }> }> = [
  {
    heading: "Bezpieczeństwo",
    required: true,
    rows: [
      { key: "verification", icon: ShieldCheck, title: "Weryfikacja konta", description: "Linki potwierdzające adres e-mail i jego zmianę." },
    ],
  },
  {
    heading: "Nauka",
    rows: [
      { key: "practice", icon: Check, title: "Ukończony trening", description: "Krótkie podsumowanie po każdym treningu." },
      { key: "progress", icon: FileBarChart, title: "Postępy", description: "Co tydzień: co poszło dobrze i co czeka w nowym tygodniu." },
      { key: "reminders", icon: Bell, title: "Przypomnienia o nauce", description: "W wybrane dni, o wybranej godzinie." },
    ],
  },
  {
    heading: "Examax",
    rows: [
      { key: "features", icon: Sparkles, title: "Nowe funkcje", description: "Nowe przedmioty, arkusze i możliwości platformy." },
      { key: "announcements", icon: Megaphone, title: "Ogłoszenia", description: "Ważne informacje o Examaksie." },
    ],
  },
];

const WEEKDAYS = ["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"];

export function NotificationSettingsView() {
  const { state } = useStudy();
  const reminders = state.settings.reminders;
  // Weekly summaries are a Max promise (the pricing page): below Max the row says so and its switches rest.
  const maxOnly = (key: NotificationKey) => key === "progress" && state.plan !== "max";
  // Push is this browser's: a switch is on only while the setting is on and this browser is subscribed. Turning one on
  // asks the permission (only here); where push can't work, the row says why in one line and the switch stays off.
  const push = usePushStatus();
  const [blocked, setBlocked] = useState<{ key: NotificationKey; line: string } | null>(null);
  const togglePush = async (key: NotificationKey, on: boolean) => {
    setBlocked(null);
    if (!on) {
      setNotification(key, "push", false);
      const anyLeft = (Object.keys(state.settings.notifications) as NotificationKey[]).some((other) => other !== key && state.settings.notifications[other].push);
      if (!anyLeft) await disablePush();
      return;
    }
    const result = push === "on" ? "on" : await enablePush();
    if (result === "on") setNotification(key, "push", true);
    else setBlocked({ key, line: pushBlockedLine(result) ?? "Nie udało się włączyć powiadomień push." });
  };
  return (
    <PageContent title="Powiadomienia">
      <SettingsStack>
        {NOTIFICATION_GROUPS.map((group) => (
          <Card as="section" key={group.heading} className="overflow-hidden">
            <div className="grid grid-cols-[minmax(0,1fr)_56px_56px] items-center border-b border-ash px-5 py-3">
              <h2 className="text-base font-semibold text-charcoal">{group.heading}</h2>
              <span className="text-center text-xs font-medium text-fog">E-mail</span>
              <span className="text-center text-xs font-medium text-fog">Push</span>
            </div>
            {group.rows.map((row) => {
              const value = state.settings.notifications[row.key];
              const locked = maxOnly(row.key);
              return (
                <div key={row.key} className="border-b border-ash/70 last:border-b-0">
                <div className="grid grid-cols-[minmax(0,1fr)_56px_56px] items-center gap-y-1 px-5 py-4">
                  <span className="flex min-w-0 items-center gap-3.5">
                    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full border border-ash bg-white text-charcoal">
                      <row.icon className="size-4" strokeWidth={1.7} />
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-sm font-medium text-charcoal">
                        {row.title}
                        {locked ? (
                          <Link href="/dashboard/settings/upgrade" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-black/50">
                            <Badge tone="violet">Max</Badge>
                          </Link>
                        ) : null}
                      </span>
                      <span className="block text-sm text-fog">{row.description}</span>
                    </span>
                  </span>
                  <span className="grid place-items-center">
                    <Toggle label={`${row.title}: e-mail`} checked={group.required ? true : !locked && value.email} disabled={group.required || locked} onChange={(on) => setNotification(row.key, "email", on)} />
                  </span>
                  <span className="grid place-items-center">
                    {group.required ? null : <Toggle label={`${row.title}: push`} checked={!locked && value.push && push === "on"} disabled={locked} onChange={(on) => void togglePush(row.key, on)} />}
                  </span>
                </div>
                {blocked?.key === row.key ? (
                  <p role="status" className="px-5 pb-3 text-[13px] text-steel sm:pl-[4.25rem]">
                    {blocked.line}
                  </p>
                ) : null}
                {/* dub's expanding row: the reminder's days and hour open under it while either switch is on — the one place they are set. */}
                {row.key === "reminders" && (value.email || (value.push && push === "on")) ? (
                  <div className="flex flex-wrap items-center gap-3 px-5 pb-4 sm:pl-[4.25rem] motion-safe:animate-rise [--offset:4px]">
                    <div role="group" aria-label="Dni przypomnień" className="flex gap-1">
                      {WEEKDAYS.map((label, index) => {
                        const day = index + 1;
                        const on = reminders.days.includes(day);
                        return (
                          <button key={label} type="button" aria-pressed={on} onClick={() => updateSettings({ reminders: { ...reminders, days: on ? reminders.days.filter((candidate) => candidate !== day) : [...reminders.days, day].sort() } })} className={cn("grid size-10 place-items-center rounded-lg text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", on ? "bg-soft-blue text-deep-sapphire" : "bg-paper-mist text-fog hover:text-charcoal")}>
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <input type="time" aria-label="Godzina przypomnienia" value={reminders.time} onChange={(event) => updateSettings({ reminders: { ...reminders, time: event.target.value } })} className={field({ size: "h-10 w-28 px-3 text-sm", className: "tabular-nums" })} />
                  </div>
                ) : null}
                </div>
              );
            })}
          </Card>
        ))}
      </SettingsStack>
    </PageContent>
  );
}

/* ── Wygląd ──────────────────────────────────────────────────────────────── */

/**
 * The dashboard drawn in one theme, filling its frame: the canvas, the
 * sidebar with its four lines, and the sheet with a title and a panel. Every
 * part is placed in percentages, so the drawing scales with the tile. The
 * colours are literal on purpose: it depicts a theme, whichever is active.
 */
function ThemeWindow({ dark, style }: { dark: boolean; style?: React.CSSProperties }) {
  const ink = dark ? "#3a3a3a" : "#e5e5e5";
  // The real app's surfaces: a grey canvas, then white (or #111) panels on a hairline.
  const panel = { background: dark ? "#111111" : "#ffffff", borderColor: dark ? "#222222" : "#e5e5e5" };
  return (
    <span className="absolute inset-0 block" style={{ background: dark ? "#000000" : "#f5f5f5", ...style }}>
      <span className="absolute bottom-[8%] left-[5%] top-[8%] block w-[21%] rounded-[4px] border" style={panel}>
        {[60, 80, 50, 70].map((width, index) => (
          <span key={index} className="absolute left-[16%] block h-[7%] rounded-full" style={{ top: `${14 + index * 15}%`, width: `${width * 0.68}%`, background: index === 0 ? "#2563eb" : ink }} />
        ))}
      </span>
      <span className="absolute bottom-[8%] left-[30%] right-[5%] top-[8%] block rounded-[4px] border" style={panel}>
        <span className="absolute left-[9%] top-[13%] block h-[8%] w-[34%] rounded-full" style={{ background: ink }} />
        <span className="absolute bottom-[12%] left-[9%] right-[9%] top-[32%] block rounded-[3px] border" style={{ borderColor: dark ? "#222222" : "#e5e5e5" }} />
      </span>
    </span>
  );
}

/**
 * A theme card's picture: 16:7 (16:8 on a phone), at most 112px tall. "Systemowy" is one window split down the
 * middle: light on the left, dark on the right. A hairline inside the frame
 * keeps the light one from melting into the white card.
 */
function ThemePreview({ mode }: { mode: Appearance }) {
  return (
    <span aria-hidden className="relative block aspect-[16/8] max-h-28 w-full overflow-hidden rounded-lg sm:aspect-[16/7]">
      <ThemeWindow dark={mode === "dark"} />
      {mode === "system" ? <ThemeWindow dark style={{ clipPath: "inset(0 0 0 50%)" }} /> : null}
      <span className="absolute inset-0 rounded-lg shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)] [html[data-dashboard-theme=dark]_&]:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]" />
    </span>
  );
}

export function AppearanceSettingsView() {
  const { state } = useStudy();
  const options: Array<{ value: Appearance; title: string; icon: IconComponent }> = [
    { value: "light", title: "Jasny", icon: Sun },
    { value: "dark", title: "Ciemny", icon: Moon },
    { value: "system", title: "Systemowy", icon: Monitor },
  ];
  return (
    <PageContent title="Wygląd">
      <SettingsSplit>
        <SettingsRow title="Motyw" description="Jasny, ciemny albo systemowy." layout="stack">
          <div role="radiogroup" aria-label="Motyw" className="grid grid-cols-3 gap-2 sm:gap-4">
            {options.map((option) => {
              const selected = state.settings.appearance === option.value;
              return (
                <button key={option.value} type="button" role="radio" aria-checked={selected} onClick={() => updateSettings({ appearance: option.value })} className={cn("flex min-w-0 flex-col gap-2 rounded-cards border p-2.5 text-left outline-none transition-[border-color,background-color] focus-visible:ring-2 focus-visible:ring-electric-blue/50", selected ? SELECTED : SELECTABLE)}>
                  <ThemePreview mode={option.value} />
                  <span className="flex items-center gap-2 text-[13px] font-medium text-charcoal">
                    <option.icon className="hidden size-4 text-steel sm:block" strokeWidth={1.75} aria-hidden />
                    {option.title}
                    {selected ? <Check className="ml-auto size-4 text-charcoal" strokeWidth={2.5} aria-hidden /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </SettingsRow>
        <SettingsRow title="Rozmiar tekstu" description="Dla długich zadań CKE." layout="end">
          <ToggleGroup<"standard" | "large">
            label="Rozmiar tekstu"
            value={state.settings.textSize ?? "standard"}
            onChange={(textSize) => updateSettings({ textSize })}
            options={[
              // Each option previews itself: "Aa" at the size it sets.
              { value: "standard", label: "Standardowy", mark: <span aria-hidden className="text-[13px] font-semibold leading-none">Aa</span> },
              { value: "large", label: "Większy", mark: <span aria-hidden className="text-base font-semibold leading-none">Aa</span> },
            ]}
          />
        </SettingsRow>
        <SettingsRow title="Ogranicz animacje" description="Mniej ruchu na ekranie." layout="end">
          <Toggle label="Ogranicz animacje" checked={state.settings.reduceMotion ?? false} onChange={(reduceMotion) => updateSettings({ reduceMotion })} />
        </SettingsRow>
      </SettingsSplit>
    </PageContent>
  );
}

/* ── Profile egzaminów ───────────────────────────────────────────────────── */

/** "4 maja 2027": the exam's day in the genitive with its year, as the rest of the panel writes it. */
const EXAM_DAY = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric" });
const PACE_LABEL: Record<ExamProfile["pace"], string> = { 3: "3 dni w tygodniu", 5: "5 dni w tygodniu", 7: "codziennie" };

/**
 * Profile egzaminów as dub's list of workspaces: a row per profile — the
 * exam's own mark, its name, one grey line (subjects, date, pace), the
 * "Aktywny" badge and a ⋯ menu. Choosing lives in the app's side sheet
 * (ProfileSheet), so the page shows the profiles at a glance.
 */
export function ExamProfilesView() {
  const { notify } = useDashboard();
  const { state, profile: active } = useStudy();
  const [editing, setEditing] = useState<ExamProfile | "new" | null>(null);
  const [removing, setRemoving] = useState<ExamProfile | null>(null);

  return (
    <PageContent title="Profile egzaminów" info="Każdy profil ma własną roadmapę, wyniki, postępy i rekomendacje. Aktywny wybierasz też w lewym górnym rogu." controls={state.profiles.length < MAX_EXAM_PROFILES ? <Button icon={Plus} onClick={() => setEditing("new")}>Dodaj profil</Button> : undefined}>
      {/* With one profile the hero is the profile; the rows appear once there are two to choose between. */}
      <section aria-labelledby="exam-profile" className="relative mb-6 overflow-hidden rounded-cards border border-ash bg-white">
        <WashPanel colors={BRAND_WASH} />
        <div className="relative flex flex-col gap-5 px-6 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="min-w-0">
            <h2 id="exam-profile" className="text-xl font-semibold text-charcoal">
              {examName(active)}
            </h2>
            <p className="mt-1 text-pretty text-sm text-steel">{`Aktywny profil · egzamin ${EXAM_DAY.format(new Date(active.examDate))}`}</p>
          </div>
          <div className="shrink-0 max-sm:[&>*]:w-full">
        {state.profiles.length === 1 ? (
          <Button variant="secondary" size="sm" icon={PencilLine} onClick={() => setEditing(active)}>
            Edytuj profil
          </Button>
        ) : null}
          </div>
        </div>
      </section>
      {state.profiles.length > 1 ? (
        <ul className="flex flex-col gap-3">
          {state.profiles.map((profile) => (
            <ProfileRow key={profile.id} profile={profile} active={profile.id === active.id} canRemove={state.profiles.length > 1} onEdit={() => setEditing(profile)} onRemove={() => setRemoving(profile)} />
          ))}
        </ul>
      ) : null}
      <ProfilePopup editing={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Usunąć profil „${removing ? profileName(removing) : ""}”?`}
        description="Usuniesz też jego roadmapę, treningi, symulacje, rutyny i rozmowy. Tej operacji nie da się cofnąć."
        confirmLabel="Usuń profil"
        danger
        needsConnection
        onConfirm={async () => {
          const removed = !!removing && (await removeProfile(removing.id));
          setRemoving(null);
          if (removed) notify("Usunięto profil egzaminu.");
          else notify("Nie udało się usunąć profilu. Spróbuj ponownie.", "error");
        }}
      />
    </PageContent>
  );
}

/** One profile as dub's workspace row: the mark, the name and its line, the badge, the menu; the row opens the sheet. */
function ProfileRow({ profile, active, canRemove, onEdit, onRemove }: { profile: ExamProfile; active: boolean; canRemove: boolean; onEdit: () => void; onRemove: () => void }) {
  const { notify } = useDashboard();
  const [menu, setMenu] = useState(false);
  const line = [profile.subjects.map((subject) => SUBJECT_DATA[subject].name).join(", "), EXAM_DAY.format(new Date(profile.examDate)), PACE_LABEL[profile.pace]].join(" · ");
  return (
    <li className="group relative flex items-center gap-4 rounded-xl border border-ash bg-white px-4 py-3.5 transition-[border-color,box-shadow] hover:border-smoke hover:shadow-[0_4px_14px_-8px_rgba(0,0,0,0.12)]">
      <button type="button" onClick={onEdit} aria-label={`Edytuj: ${profileName(profile)}`} className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-black/50" />
      <ExamMark exam={profile.exam} size="lg" />
      <span className="pointer-events-none min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold text-charcoal">{examName(profile)}</span>
          {active ? <Badge tone="blue">Aktywny</Badge> : null}
        </span>
        <span className="mt-0.5 block truncate text-[13px] text-fog">{line}</span>
      </span>
      <Popover
        open={menu}
        onOpenChange={setMenu}
        label={`Opcje: ${profileName(profile)}`}
        className="w-52 p-1"
        trigger={(props) => (
          <button type="button" {...props} aria-label={`Opcje: ${profileName(profile)}`} className="relative grid size-8 shrink-0 place-items-center rounded-lg text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            <EllipsisVertical className="size-4" aria-hidden />
          </button>
        )}
      >
        <div role="menu">
          <MenuItem icon={PencilLine} onClick={() => { setMenu(false); onEdit(); }}>
            Edytuj
          </MenuItem>
          {active ? null : (
            <MenuItem icon={Check} onClick={() => { setMenu(false); setActiveProfile(profile.id); notify(`Aktywny profil: ${profileName(profile)}.`); }}>
              Ustaw jako aktywny
            </MenuItem>
          )}
          {canRemove ? (
            <MenuItem icon={Trash2} danger onClick={() => { setMenu(false); onRemove(); }}>
              Usuń
            </MenuItem>
          ) : null}
        </div>
      </Popover>
    </li>
  );
}

/* ── Preferencje nauki ───────────────────────────────────────────────────── */

/** An option's mark: the tinted blue chip (AccentTile's treatment) at 32px. */
function ChoiceChip({ icon: Icon }: { icon: IconComponent }) {
  return (
    <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-lg border border-black/5", accentStyles.blue.chip)}>
      <Icon className="size-4" strokeWidth={2} />
    </span>
  );
}

const PREVIEW_HINTS = ["Zacznij od przeniesienia 6 na prawą stronę.", "Potem podziel obie strony przez 2.", "Plan: 2x = 8, więc x = 4. Sprawdź, podstawiając."];
const PREVIEW_EXPLANATION: Record<Settings["explanationStyle"], string[]> = {
  short: ["Odejmij 6 i podziel przez 2: x = 4."],
  steps: ["1. 2x = 14 − 6 = 8", "2. x = 8 : 2 = 4"],
  examples: ["Np. 3x + 3 = 9 → 3x = 6 → x = 2. Tutaj tak samo: x = 4."],
};

/** One sample task with the hints and the explanation the two choices above give it; each part fades when its choice changes. */
function HelpPreview({ hintLevel, style }: { hintLevel: Settings["hintLevel"]; style: Settings["explanationStyle"] }) {
  const fade = "motion-safe:animate-fade-in motion-safe:[animation-duration:150ms]";
  return (
    <div className="rounded-cards bg-canvas-muted p-4 text-sm text-charcoal">
      <p className="text-[13px] text-fog">Rozwiąż równanie 2x + 6 = 14.</p>
      <ul key={hintLevel} className={cn("mt-3 flex flex-col gap-2", fade)}>
        {PREVIEW_HINTS.slice(0, hintLevel).map((hint) => (
          <li key={hint} className="flex items-start gap-2">
            <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-steel" strokeWidth={1.75} aria-hidden />
            {hint}
          </li>
        ))}
      </ul>
      <div key={style} className={cn("mt-3 border-t border-ash pt-3 tabular-nums", fade)}>
        {PREVIEW_EXPLANATION[style].map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </div>
  );
}

export function LearningSettingsView() {
  const { state } = useStudy();
  const settings = state.settings;
  const set = (patch: Partial<Settings>) => updateSettings(patch);
  const router = useDashboardRouter();
  // Every length on every plan; one above the student's shows the plan it needs and leads there. A saved length that
  // isn't one of the list's keeps its own row.
  const lengths = [...new Set([...TRAINING_LENGTHS, trainingLength(state)])].sort((a, b) => a - b).map((value) => {
    const needs = planForLength(value, state.plan);
    return { value: String(value), label: `${value} zadań`, ...(needs ? { locked: { name: `plan ${PLAN_LIMITS[needs].name}`, badge: <PlanBadge plan={state.plan} needs={needs} />, open: () => router.push(upgradeHref({ plan: needs, period: "monthly" })) } } : {}) };
  });
  return (
    <PageContent title="Preferencje nauki">
      <SettingsSplit>
        <SettingsRow title="Ile pomocy w zadaniach" description="Jak szczegółowe są podpowiedzi.">
          <ChoiceCards<"1" | "2" | "3">
            label="Poziom podpowiedzi"
            layout="rows"
            value={String(settings.hintLevel) as "1" | "2" | "3"}
            onChange={(value) => set({ hintLevel: Number(value) as Settings["hintLevel"] })}
            options={[
              { value: "1", title: "Kierunek", detail: "Jedna wskazówka, od czego zacząć", mark: <ChoiceChip icon={Compass} /> },
              { value: "2", title: "Więcej wskazówek", detail: "Dwa kroki naprowadzenia", mark: <ChoiceChip icon={Signpost} /> },
              { value: "3", title: "Szczegółowo", detail: "Trzy poziomy, aż po plan rozwiązania", mark: <ChoiceChip icon={Layers} /> },
            ]}
          />
        </SettingsRow>
        <SettingsRow title="Styl wyjaśnień" description="Jak Korepetytor tłumaczy rozwiązanie.">
          <ChoiceCards<Settings["explanationStyle"]>
            label="Styl wyjaśnień"
            layout="rows"
            value={settings.explanationStyle}
            onChange={(value) => set({ explanationStyle: value })}
            options={[
              { value: "short", title: "Krótko", detail: "Sedno w dwóch zdaniach", mark: <ChoiceChip icon={AlignLeft} /> },
              { value: "steps", title: "Krok po kroku", detail: "Kolejne ruchy po kolei", mark: <ChoiceChip icon={ListOrdered} /> },
              { value: "examples", title: "Na przykładach", detail: "Najpierw przykład, potem zasada", mark: <ChoiceChip icon={Lightbulb} /> },
            ]}
          />
        </SettingsRow>
        <SettingsRow title="Podgląd" description="Tak będzie wyglądać pomoc w zadaniu.">
          <HelpPreview hintLevel={settings.hintLevel} style={settings.explanationStyle} />
        </SettingsRow>
        <SettingsRow title="Domyślny trening" description="Ustawienia nowego treningu.">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Poziom trudności" htmlFor="pref-difficulty">
              <Select id="pref-difficulty" value={settings.difficulty} onChange={(value) => set({ difficulty: value as Settings["difficulty"] })} options={TRAINING_LEVELS.map((value) => ({ value, label: DIFFICULTY_LABEL[value] }))} />
            </Field>
            <Field label="Liczba zadań" htmlFor="pref-length">
              <Select id="pref-length" value={String(trainingLength(state))} onChange={(value) => set({ length: Number(value) })} options={lengths} />
            </Field>
          </div>
        </SettingsRow>
        <SettingsRow title="Cel nauki" description="Ile minut dziennie.">
          <Select
            label="Cel nauki"
            value={String(state.settings.dailyGoal ?? 0)}
            onChange={(next) => updateSettings({ dailyGoal: Number(next) || null })}
            options={[{ value: "0", label: "Bez celu" }, ...[15, 30, 45, 60].map((minutes) => ({ value: String(minutes), label: `${minutes} minut` }))]}
          />
        </SettingsRow>
      </SettingsSplit>
    </PageContent>
  );
}

/* ── Prywatność i dane ───────────────────────────────────────────────────── */

/** What is kept and what can go: the export (coming), the conversations, the Korepetytor's memory (Max). Each asks first. */
export function PrivacySettingsView() {
  const { notify } = useDashboard();
  const { state } = useStudy();
  const [asking, setAsking] = useState<"chats" | "memory" | null>(null);
  const memory = PLAN_LIMITS[state.plan].memory;
  const chats = useChatCount(state.chats);
  return (
    <PageContent title="Prywatność i dane">
      <SettingsSplit>
        <SettingsRow title="Historia rozmów" description="Rozmowy z Korepetytorem AI.">
          <SettingsTray>
            <SettingsTrayRow
              icon={MessageSquare}
              title={chats ? `${chats} ${pluralWord(chats, "rozmowa", "rozmowy", "rozmów")}` : "Brak rozmów"}
              end={
                <Button variant="secondary" disabled={!chats} onClick={() => setAsking("chats")}>
                  Wyczyść historię
                </Button>
              }
            />
          </SettingsTray>
        </SettingsRow>
        <SettingsRow title="Pamięć Korepetytora" description={memory ? "To bierze pod uwagę w każdej odpowiedzi." : undefined}>
          <SettingsTray>
            {memory ? (
              <SettingsTrayRow
                icon={Brain}
                title={`${state.memory.length} ${pluralWord(state.memory.length, "wpis", "wpisy", "wpisów")}`}
                detail={
                  <Link href="/dashboard/tutor/memory" className="rounded-sm underline decoration-ash underline-offset-4 outline-none hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
                    Zobacz, co pamięta
                  </Link>
                }
                end={
                  <Button variant="secondary" onClick={() => setAsking("memory")}>
                    Wyczyść pamięć
                  </Button>
                }
              />
            ) : (
              <SettingsTrayRow title="W planie Max" end={<UpgradeLink>Przejdź na Max</UpgradeLink>} />
            )}
          </SettingsTray>
        </SettingsRow>
      </SettingsSplit>
      <ConfirmDialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking === "memory" ? "Wyczyścić pamięć Korepetytora?" : "Wyczyścić historię rozmów?"}
        description={asking === "memory" ? "Korepetytor zapomni, czego się o Tobie dowiedział. Wyniki i roadmapa zostają." : "Usuniesz wszystkie rozmowy, także z innych profili egzaminu. Wyniki i roadmapa zostają."}
        confirmLabel={asking === "memory" ? "Wyczyść pamięć" : "Wyczyść rozmowy"}
        danger
        needsConnection
        onConfirm={async () => {
          const kind = asking;
          // The server's rows first; this browser's copy goes only once they are gone.
          const cleared = await (kind === "memory" ? clearMemoryOnServer() : clearChatHistory());
          setAsking(null);
          if (!cleared) return notify("Nie udało się wyczyścić. Spróbuj ponownie.", "error");
          if (kind === "memory") clearMemory();
          notify(kind === "memory" ? "Pamięć wyczyszczona." : "Historia rozmów wyczyszczona.");
        }}
      />
    </PageContent>
  );
}

/* ── Subskrypcja ─────────────────────────────────────────────────────────── */

export function BillingSettingsView() {
  const { notify } = useDashboard();
  const { state } = useStudy();
  const [focus, setFocus] = useState<"questions" | "ai" | "simulations">("questions");
  const { paid, unknown: unconfirmed, retry: confirmAgain } = useCheckoutReturn();
  const [portalOpening, setPortalOpening] = useState(false);
  const offline = useOffline();
  // Back from Stripe, the browser can restore this page as it was left: mid-redirect.
  useEffect(() => {
    const reset = () => setPortalOpening(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  const manage = async () => {
    setPortalOpening(true);
    const result = await openPortal();
    if (result === "opened") return;
    setPortalOpening(false);
    // The server looked for the customer in Stripe too (PAY7): none means nothing was ever paid on this account.
    if (result === "none") notify(paid ? "Subskrypcja jeszcze się aktywuje. Spróbuj za chwilę." : NO_PLAN_LINE);
    else notify(result === "limited" ? LIMITED_LINE : "Nie udało się otworzyć ustawień płatności. Spróbuj ponownie.", "error");
  };
  const limits = PLAN_LIMITS[state.plan];
  // The subscription's real period end, and whether it is cancelled at that end (Stripe or the stored subscription).
  const billing = useData(fetchRenewal, [], "renewal");
  // Read here, with the renewal, so the page waits for both behind one loading screen (D1).
  const invoices = useData(fetchInvoices, [], "invoices");
  // The shared read follows a change made here or in the sidebar (PAY6); the page's own covers the first paint.
  const latest = useBillingRead();
  // After a failed read nothing dated is shown as current: the error line stands there instead.
  const renewal = latest.failed ? null : (latest.billing ?? (billing.status === "ready" ? billing.data : null));
  const processing = useSettledChange() === "processing";
  // The line under the plan's name. Every date comes from the read subscription, never from this device's month (PAY3 5).
  const planLine = paid
    ? state.plan === "free"
      ? "Dziękujemy. Plan włączy się po potwierdzeniu."
      : `Dziękujemy. Plan ${limits.name} jest aktywny.`
    : state.plan === "free"
      ? "Bezpłatny, bez karty płatniczej."
      : !renewal?.periodEnd
        ? null
        : renewal.cancelAtPeriodEnd
          ? `Plan aktywny do ${billingDate(renewal.periodEnd)}.`
          : (scheduledChangeLine(renewal) ?? `Następna płatność: ${billingDate(renewal.periodEnd)}.`);
  const ai = sessionsLeft(state);
  // The month's AI budget as a share, read again when the page opens (the server's, SCHEMA.md §4c; never tokens).
  useEffect(() => {
    void refreshAiUsage();
  }, []);
  const month = state.ai ? (state.ai.monthExhausted ? limitMessage("month", state) : `Limit miesięczny: ${state.ai.monthPercent}% wykorzystano`) : null;

  // Study sessions per day, from the conversations themselves: the day each was opened (one from before sessions, the day it was started).
  const aiSeries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const chat of state.chats) {
      const opened = chat.session?.startedAt ?? (chat.messages.some((message) => message.role === "user") ? chat.createdAt : null);
      if (opened) counts.set(dayKey(opened), (counts.get(dayKey(opened)) ?? 0) + 1);
    }
    return Array.from({ length: 30 }, (_, index) => counts.get(dayKey(daysAgo(29 - index))) ?? 0);
  }, [state.chats]);
  // Per Warsaw day, from the server's record. Today's bar is the "Zadania dziś" card, the sidebar's own count.
  const days = useMemo(() => usagePerDay(state), [state]);
  const today = todayOf(state, usePracticeUsage().data).questions;
  const sittings = useSimulationUsage().data;
  const simSeries = days.map((day) => day.sittings);
  const questionSeries = [...days.slice(0, -1).map((day) => day.questions), today];
  const series = focus === "questions" ? questionSeries : focus === "ai" ? aiSeries : simSeries;
  const chartLabel = focus === "questions" ? "Zadania" : focus === "ai" ? "Sesje nauki" : "Arkusze";
  const max = Math.max(4, Math.ceil(Math.max(...series) / 4) * 4);

  const cards = [
    // The same counters as the sidebar's Wykorzystanie panel.
    { key: "questions" as const, icon: PencilLine, label: "Zadania dziś", used: today, limit: limits.questionsDaily },
    { key: "ai" as const, icon: Zap, label: "Sesje nauki dziś", used: ai.used, limit: ai.limit },
    { key: "simulations" as const, icon: Timer, label: limits.simulationsPer === "total" ? "Arkusze" : "Arkusze w tym miesiącu", used: sittings ? sittings.used : simulationsUsed(state), limit: sittings ? sittings.limit : limits.simulations },
  ];

  // D1: the first reads show the section's loading screen, the same as settings/loading.tsx, so it never hands over to another shape.
  // The plan heading and its limits wait for a known plan too (E5): never a default Free over a real plan.
  // The plan read failed with no plan known yet (nit 2): the quiet error line in the skeleton's place, never a default Free.
  if (BANK_MODE && !state.planKnown && state.planReadFailed && !billing.initial && !invoices.initial) {
    return (
      <PageContent title="Subskrypcja" wide>
        <Card className="px-6 py-5">
          <DataErrorLine onRetry={() => void followServerPlan()} />
        </Card>
      </PageContent>
    );
  }
  if (billing.initial || invoices.initial || (BANK_MODE && !state.planKnown)) return <SettingsSkeleton />;
  return (
    <PageContent title="Subskrypcja" wide>
      <section aria-labelledby="billing-plan" className="relative mb-6 overflow-hidden rounded-cards border border-ash bg-white">
        <WashPanel colors={BRAND_WASH} />
        <div className="relative flex flex-col gap-5 px-6 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="min-w-0">
            <h2 id="billing-plan" className="flex items-center gap-2 text-xl font-semibold text-charcoal">
              {paid ? (
                <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-[#16a34a] text-white">
                  <Check className="size-3" strokeWidth={3} />
                </span>
              ) : null}
              {paid ? "Płatność przyjęta" : `Plan ${limits.name}`}
            </h2>
            {/* A failed renewal or a cancellation at the end replaces "Następna płatność" (PAY, 13 Dec 2026). */}
            {unconfirmed ? (
              <p role="alert" className="mt-1 text-pretty text-sm text-steel">
                {UNCONFIRMED.title}. {UNCONFIRMED.text}{" "}
                <button type="button" onClick={confirmAgain} className="rounded-sm font-medium text-charcoal underline decoration-ash underline-offset-4 outline-none transition-colors hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
                  Sprawdź ponownie
                </button>
              </p>
            ) : !paid && billingNoticeOf(state.plan, renewal, processing) ? (
              <BillingNotice billing={renewal} className="mt-1" />
            ) : (
              // Only a read subscription gives a date (PAY3 5): when the read fails, a paid plan says so and can be asked again.
              latest.failed && !paid && state.plan !== "free" ? <DataErrorLine onRetry={() => void retryBilling()} className="mt-1" /> : planLine ? <p className="mt-1 text-pretty text-sm text-steel">{planLine}</p> : null
            )}
          </div>
          {/* The subscription itself; the plans and their comparison are on Ulepsz plan, one link away (Free and Pro). */}
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
            {/* Payments off and already cancelled: Stripe has nothing to open, and the line says when the plan ends. */}
            {(paid || state.plan !== "free") && !(renewal?.limited && renewal.cancelAtPeriodEnd) ? (
              <NeedsConnection className="inline-flex rounded-lg max-sm:w-full">
                <Button variant="secondary" className="max-sm:w-full" disabled={portalOpening || offline} aria-busy={portalOpening} onClick={manage}>
                  {portalOpening ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
                  Zarządzaj subskrypcją
                </Button>
              </NeedsConnection>
            ) : null}
            {state.plan !== "max" ? (
              <ButtonLink href="/dashboard/settings/upgrade" variant={state.plan === "free" && !paid ? "primary" : "secondary"} className="max-sm:w-full">
                Ulepsz plan
              </ButtonLink>
            ) : null}
          </div>
        </div>
      </section>
      <Card className="overflow-hidden">
        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3 sm:p-6">
          {cards.map((card) => {
            const selected = focus === card.key;
            return (
              <button key={card.key} type="button" aria-pressed={selected} onClick={() => setFocus(card.key)} className={cn("flex flex-col rounded-cards border p-5 text-left outline-none transition-[border-color,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-electric-blue/50", selected ? SELECTED : SELECTABLE)}>
                <card.icon className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
                <span className="mt-3 block text-sm text-steel">{card.label}</span>
                <span className="mt-1 block text-2xl font-medium tabular-nums text-charcoal">{card.used}</span>
                <ProgressBar value={card.limit ? (card.used / card.limit) * 100 : 0} className="mt-4" />
                <span className="mt-2 block text-xs tabular-nums text-steel">{card.limit === null ? "Bez limitu" : `Zostało ${Math.max(0, card.limit - card.used)} z ${card.limit}`}</span>
                {card.key === "ai" && month ? <span className="mt-0.5 block text-xs tabular-nums text-steel">{month}</span> : null}
              </button>
            );
          })}
        </div>

        <div className="border-t border-ash px-5 py-5 sm:px-6">
          <p className="mb-4 text-sm font-medium text-charcoal">{chartLabel} · ostatnie 30 dni</p>
          <TimeChart key={focus} values={series} max={max} ticks={[max, (max * 3) / 4, max / 2, max / 4, 0].map((tick) => String(Math.round(tick)))} label={chartLabel} color={focus === "questions" ? "#16a34a" : focus === "ai" ? "#ca8a04" : "#7c3aed"} />
        </div>
      </Card>

      <Invoices invoices={invoices} />
    </PageContent>
  );
}

/* ── Odnowienie ──────────────────────────────────────────────────────────── */

/** The subscription's period end, scheduled cancellation and status (lib/dashboard/billing.ts), read fresh when the page opens. */
const fetchRenewal = async () => {
  const { billing, failed } = await fetchBilling(true);
  // Thrown, so useData never keeps a failure as this page's answer.
  if (failed) throw new Error("subscription not read");
  return billing;
};

/* ── Faktury ─────────────────────────────────────────────────────────────── */

type InvoiceRow = { id: string; number: string | null; created: string; total: number; status: "paid" | "open" | "uncollectible"; hostedInvoiceUrl: string | null; invoicePdf: string | null };

const INVOICE_STATUS: Record<InvoiceRow["status"], { label: string; tone: BadgeTone }> = {
  paid: { label: "Opłacona", tone: "green" },
  open: { label: "Do zapłaty", tone: "amber" },
  uncollectible: { label: "Nieopłacona", tone: "red" },
};
const PLN = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });

/**
 * The student's invoices (POST /api/stripe/invoices), on every plan. Signed out (401) there are none to show; any other
 * refusal, too many reads included, is a failed read, never "no invoices".
 */
async function fetchInvoices(): Promise<InvoiceRow[]> {
  const response = await fetch("/api/stripe/invoices", { method: "POST" });
  if (response.status === 401) return [];
  if (!response.ok) throw new Error(`invoices ${response.status}`);
  const body = (await response.json()) as { invoices?: InvoiceRow[] };
  return body.invoices ?? [];
}

/** "Pobieranie…" stays at least this long, so a quick answer doesn't flicker. */
const DOWNLOAD_MIN_MS = 500;
const DOWNLOAD_LIMITED = "Zbyt wiele prób. Spróbuj ponownie za kilka minut.";
const DOWNLOAD_FAILED = "Nie udało się pobrać faktury. Spróbuj ponownie.";

/** The invoice's PDF and its file name, or the line that says why there is none. Anything but a PDF is a failure, never a file. */
async function fetchInvoicePdf(url: string, invoice: InvoiceRow): Promise<{ file: Blob; name: string } | { failure: string }> {
  try {
    const response = await fetch(url);
    if (response.status === 429) return { failure: DOWNLOAD_LIMITED };
    if (!response.ok || !response.headers.get("content-type")?.startsWith("application/pdf")) return { failure: DOWNLOAD_FAILED };
    const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1];
    return { file: await response.blob(), name: name ?? `Faktura-Examax-${invoice.number ?? invoice.id}.pdf` };
  } catch {
    return { failure: DOWNLOAD_FAILED };
  }
}

function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  // Revoked once the click has been handed to the browser's download.
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Faktury: a table of the student's Stripe invoices with a "Pobierz" link each; three skeleton rows while loading. Read
 * once per visit. The PDF takes a few seconds (our route asks Stripe for it first), so a plain click fetches it here and
 * the row says "Pobieranie…" until the file is saved; a click with a modifier key stays the browser's.
 */
function Invoices({ invoices }: { invoices: DataState<InvoiceRow[]> }) {
  // The ref blocks a second click before the state has rendered.
  const started = useRef(new Set<string>());
  const [downloading, setDownloading] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const download = async (event: React.MouseEvent, url: string, invoice: InvoiceRow) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (started.current.has(invoice.id)) return;
    started.current.add(invoice.id);
    setDownloading([...started.current]);
    setFailure(null);
    const [result] = await Promise.all([fetchInvoicePdf(url, invoice), new Promise((resolve) => window.setTimeout(resolve, DOWNLOAD_MIN_MS))]);
    if ("failure" in result) setFailure(result.failure);
    else saveFile(result.file, result.name);
    started.current.delete(invoice.id);
    setDownloading([...started.current]);
  };
  const loading = invoices.status === "loading";
  const rows = invoices.status === "ready" ? invoices.data : null;
  // On a phone the whole row fits at 360 px, "Pobierz" included: tighter cells and slightly smaller type.
  const cell = "px-5 py-3 first:pl-6 last:pr-6 max-sm:px-1 max-sm:first:pl-4 max-sm:last:pr-4";
  return (
    <Card className="mt-4 overflow-hidden" as="section">
      <h2 className="px-6 pt-5 max-sm:px-4 text-base font-semibold text-charcoal">Faktury</h2>
      {!loading && !rows ? (
        <DataErrorLine onRetry={invoices.retry} className="px-6 pb-5 pt-2 max-sm:px-4" />
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm max-sm:text-[13px] sm:min-w-[560px]">
            <thead>
              <tr className="border-b border-ash text-charcoal">
                <th scope="col" className={cn(cell, "font-medium")}>Data</th>
                <th scope="col" className={cn(cell, "font-medium max-sm:hidden")}>Numer</th>
                <th scope="col" className={cn(cell, "font-medium")}>Kwota</th>
                <th scope="col" className={cn(cell, "font-medium")}>Status</th>
                <th scope="col" className={cn(cell, "w-0")}>
                  <span className="sr-only">Pobierz</span>
                </th>
              </tr>
            </thead>
            <tbody aria-busy={loading}>
              {loading ? (
                Array.from({ length: 3 }, (_, index) => (
                  <tr key={index} className="border-b border-ash/70 last:border-b-0">
                    <td colSpan={5} className={cell}>
                      <span aria-hidden className={cn("block h-4 w-full", SKELETON_BAR)} />
                    </td>
                  </tr>
                ))
              ) : rows!.length ? (
                rows!.map((invoice, index) => (
                  <tr key={invoice.number ?? index} className="border-b border-ash/70 last:border-b-0">
                    <td className={cn(cell, "whitespace-nowrap tabular-nums text-steel")}>{billingDateShort(invoice.created)}</td>
                    <td className={cn(cell, "tabular-nums text-steel max-sm:hidden")}>{invoice.number ?? "—"}</td>
                    <td className={cn(cell, "whitespace-nowrap tabular-nums text-charcoal")}>{PLN.format(invoice.total / 100)}</td>
                    <td className={cell}>
                      <Badge tone={INVOICE_STATUS[invoice.status].tone}>{INVOICE_STATUS[invoice.status].label}</Badge>
                    </td>
                    <td className={cn(cell, "text-right")}>
                      {invoice.invoicePdf ? (
                        // The unseen copy of the wider label keeps the column's width; on a phone only the spinner shows, in the width of "Pobierz".
                        <span className="inline-grid justify-items-end whitespace-nowrap font-medium *:col-start-1 *:row-start-1">
                          <span aria-hidden className="invisible sm:pl-5">
                            <span className="sm:hidden">Pobierz</span>
                            <span className="max-sm:hidden">Pobieranie…</span>
                          </span>
                          <a
                            href={invoice.invoicePdf}
                            download
                            aria-busy={downloading.includes(invoice.id) || undefined}
                            onClick={(event) => void download(event, invoice.invoicePdf!, invoice)}
                            className={cn("rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-black/50", downloading.includes(invoice.id) ? "relative inline-flex cursor-default items-center gap-1.5 text-steel" : "text-charcoal underline decoration-ash underline-offset-4 hover:decoration-charcoal")}
                          >
                            {downloading.includes(invoice.id) ? (
                              <>
                                <Spinner className="size-3.5" />
                                <span className="max-sm:sr-only">Pobieranie…</span>
                              </>
                            ) : (
                              "Pobierz"
                            )}
                          </a>
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className={cn(cell, "py-5 text-fog")}>
                    Brak faktur.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <p role="status" className="sr-only">
        {downloading.length ? "Pobieranie faktury…" : ""}
      </p>
      {failure ? (
        <p role="alert" className="border-t border-ash/70 px-6 py-3 max-sm:px-4 text-sm text-alert-red">
          {failure}
        </p>
      ) : null}
    </Card>
  );
}
