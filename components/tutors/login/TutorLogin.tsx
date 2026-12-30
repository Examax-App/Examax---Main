"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "@/components/ui/Link";
import { AuthButton, AuthField, AuthHeading, FacebookGlyph, GoogleGlyph, MicrosoftGlyph, Separator, Spinner, UNAVAILABLE_DELAY, canAutoFocus, useEmailField } from "@/components/auth/pieces";
import { DottedCard } from "@/components/tutors/login/DottedCard";
import { Toast, useToast } from "@/components/ui/Toast";
import { mainUrl, studentLogin } from "@/lib/tutorsUrl";

/** The students' three, in their order; the buttons of their own page really log in, so these only share the marks. */
const PROVIDERS = [
  { way: "google", name: "Google", Glyph: GoogleGlyph },
  { way: "microsoft", name: "Microsoft", Glyph: MicrosoftGlyph },
  { way: "facebook", name: "Facebook", Glyph: FacebookGlyph },
] as const;
type Way = "email" | "signup" | (typeof PROVIDERS)[number]["way"];

const NEWS = "Nowości znajdziesz w\u00a0Aktualnościach.";
const answer = (way: Way) => `${way === "signup" ? "Rejestracja dla nauczycieli nie jest jeszcze dostępna." : "Logowanie dla nauczycieli nie jest jeszcze dostępne."} ${NEWS}`;

const never = () => () => {};

/** The login form of teachers and tutors. There is no account behind it yet: every way in says so, and what is typed stays in the field. */
export function TutorLogin() {
  const email = useEmailField();
  const { toast, show } = useToast();
  const [busy, setBusy] = useState<Way | null>(null);
  const [told, setTold] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const student = useSyncExternalStore(never, () => studentLogin(window.location), () => studentLogin());

  useEffect(() => {
    if (canAutoFocus()) form.current?.querySelector("input")?.focus();
    return () => window.clearTimeout(timer.current);
  }, []);

  const tryWay = (way: Way) => {
    setBusy(way);
    timer.current = window.setTimeout(() => {
      setBusy(null);
      setTold(true);
      show(answer(way), "error");
    }, UNAVAILABLE_DELAY);
  };
  const blocked = (way: Way) => busy !== null && busy !== way;

  return (
    <div className="w-full max-w-sm">
      <AuthHeading>Zaloguj się do Examax dla{"\u00a0"}nauczycieli</AuthHeading>
      <div className="mt-8 flex flex-col gap-3 p-1">
        <form
          ref={form}
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            if (email.accept()) tryWay("email");
            else form.current?.querySelector("input")?.focus();
          }}
        >
          <AuthField
            {...email.field}
            label="E-mail"
            placeholder="jan@przyklad.pl"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            className="[&_input:focus]:ring-1 [&_input:focus]:ring-charcoal [&_input]:h-[42px] sm:[&_input]:h-[38px]"
          />
          <AuthButton type="submit" loading={busy === "email"} disabled={blocked("email")}>
            Zaloguj się e-mailem
          </AuthButton>
        </form>
        <Separator />
        {PROVIDERS.map(({ way, name, Glyph }) => (
          <AuthButton key={way} type="button" variant="secondary" icon={<Glyph />} loading={busy === way} disabled={blocked(way)} onClick={() => tryWay(way)}>
            Kontynuuj przez {name}
          </AuthButton>
        ))}
      </div>

      <div className="relative mt-6 text-center text-sm font-medium leading-5 text-fog">
        Nie masz konta nauczyciela?&nbsp;
        <span className="relative whitespace-nowrap">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => tryWay("signup")}
            className="focus-ring cursor-pointer rounded-[4px] font-semibold text-slate transition-colors hover:text-charcoal disabled:cursor-not-allowed disabled:text-silver"
          >
            Zarejestruj się
          </button>
          {busy === "signup" && (
            <span className="absolute left-full top-1/2 ml-2 -translate-y-1/2">
              <Spinner />
            </span>
          )}
        </span>
        {/* In the free space above the card, so nothing moves when it comes. */}
        {told && (
          <Link href={mainUrl("/updates")} className="focus-ring animate-auth-rise absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap rounded-[4px] text-xs leading-4 text-electric-blue underline-offset-2 hover:underline">
            Zobacz Aktualności
          </Link>
        )}
      </div>

      <div className="mt-12">
        <DottedCard href={student} question="Szukasz zwykłego konta Examax?">
          Zaloguj się do Examax
        </DottedCard>
      </div>
      <Toast toast={toast} />
    </div>
  );
}
