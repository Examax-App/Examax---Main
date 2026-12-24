"use client";

import { useEffect, useId, useRef, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { BuilderModal } from "@/components/dashboard/TrainingBuilder";
import { Button } from "@/components/dashboard/ui";
import { finishPasskeyPrompt } from "@/lib/dashboard/store";
import { useAccount } from "@/lib/dashboard/account";
import { passkeyDeviceName } from "@/lib/auth/passkeys";
import { createClient } from "@/lib/supabase/client";
import { ANNOUNCEMENT_LIGHT, AnnouncementDots } from "@/components/dashboard/announcementLight";

/*
 * The passkey announcement the student meets once: in the onboarding, right
 * after "Skąd dowiedziałeś się o Examax?", or on Start if it was missed
 * there. Design/platform/onBoarding/onboardingAnnouncemnt.png, rebuilt
 * from our tokens: a 380px card, a picture band in the blue–lavender wash
 * under a fine dot grid with the key on a white app tile, then a green
 * "Zalecane" chip, the title, two lines and two full-width buttons.
 *
 * It adds a real passkey (F2, 6 Dec 2026; the user prefers it to the onboarding's full-page step, which it replaces):
 * "Dodaj klucz dostępu" opens the device's own sheet through Supabase's registerPasskey, as Settings' passkeys card
 * does. Added (or already on the device) → it closes; a cancelled sheet leaves it open and quiet. An account that
 * already has a passkey never sees it. Off examax.app (localhost) the sheet can't make a key: "Dodaj klucz dostępu"
 * closes it, as "Może później" does (O2, 13 Dec 2026: one screen, never a second). The store marks it shown
 * (`passkeyPrompt`) the moment it appears, so a reload or another browser never offers it again.
 */

/** Passkeys are created only on examax.app: Supabase's relying party (lib/auth/passkeys.ts). */
const passkeyHost = () => /(^|\.)examax\.app$/.test(window.location.hostname);

export type PasskeyOutcome = "added" | "existing" | null;

/** The same light for the dark theme: the hues kept, deeper and dimmer, so the band sits in a dark card. */
const ANNOUNCEMENT_DARK =
  "radial-gradient(60% 90% at 12% 18%, rgba(165,180,252,0.22), transparent 60%), radial-gradient(45% 70% at 92% 8%, rgba(196,181,253,0.2), transparent 70%), radial-gradient(70% 60% at 70% 100%, rgba(139,92,246,0.35), transparent 70%), linear-gradient(118deg, #1e1b4b 0%, #312e81 30%, #3730a3 52%, #4c1d95 70%, #4c1d95 88%, #2e1065 100%)";


export function PasskeyAnnouncement({ onClose }: { /** After it closes, with what happened (the onboarding's summary shows it). */ onClose?: (outcome: PasskeyOutcome) => void }) {
  const id = useId();
  const { account, loaded } = useAccount();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const closed = useRef(false);
  const offered = useRef(false);

  const close = (outcome: PasskeyOutcome = null) => {
    if (closed.current) return;
    closed.current = true;
    // Shown once; a real key lives on the account (Settings reads it from there), never a local stand-in.
    finishPasskeyPrompt(false);
    onClose?.(outcome);
  };

  // An account that already has a passkey is never asked (F2).
  const hasKey = !!account?.passkeys.length;
  // Offered once per account, ever (O2): marked the moment the card shows, not when it closes.
  useEffect(() => {
    if (!loaded || hasKey || offered.current) return;
    offered.current = true;
    finishPasskeyPrompt(false);
  }, [loaded, hasKey]);
  useEffect(() => {
    if (!hasKey) return;
    const timer = window.setTimeout(() => close("existing"), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- close is stable in effect (guarded by a ref)
  }, [hasKey]);

  const add = async () => {
    if (running.current) return;
    if (!passkeyHost()) return close(null);
    running.current = true;
    setBusy(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.registerPasskey();
      if (data && !error) {
        // Named after this device, as Settings names it.
        await supabase.auth.passkey.update({ passkeyId: data.id, friendlyName: passkeyDeviceName() }).catch(() => undefined);
        close("added");
        return;
      }
      if ((error as { code?: string } | null)?.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") close("existing");
    } catch {
      // A cancelled or failed sheet: the card stays, quiet.
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  // Until the account is read, nothing: a student who has a key never sees the card flash.
  if (!loaded || hasKey) return null;

  return (
    <BuilderModal open onClose={() => !busy && close(null)} labelledBy={`${id}-title`} className="max-w-[380px]">
      {/* The band and tile keep the screenshot's ratios: 164px of a 380px card, a 112px tile, a 60px key disc. */}
      <div aria-hidden className="relative flex h-[164px] items-center justify-center overflow-hidden">
        <div className="absolute inset-0 [html[data-dashboard-theme=dark]_&]:hidden" style={{ background: ANNOUNCEMENT_LIGHT }} />
        <div className="absolute inset-0 hidden [html[data-dashboard-theme=dark]_&]:block" style={{ background: ANNOUNCEMENT_DARK }} />
        <AnnouncementDots className="[html[data-dashboard-theme=dark]_&]:opacity-20" />
        <div className="relative flex size-[112px] items-center justify-center rounded-3xl bg-white shadow-[0_29px_29px_rgb(0_0_0/0.09),0_7px_16px_rgb(0_0_0/0.1),inset_0_-4px_2px_#ffffff] [html[data-dashboard-theme=dark]_&]:bg-[#1c1c1c] [html[data-dashboard-theme=dark]_&]:shadow-[0_7px_16px_rgb(0_0_0/0.45),inset_0_1px_0_rgb(255_255_255/0.07)]">
          <div className="flex size-[70px] items-center justify-center rounded-full bg-[#f0f0f0] [html[data-dashboard-theme=dark]_&]:bg-[#2a2a2a]">
            <div className="flex size-[60px] items-center justify-center rounded-full bg-electric-blue shadow-[0_2px_2px_rgb(0_0_0/0.08),inset_0_4px_6px_rgb(255_255_255/0.25),inset_0_-3px_10px_rgb(0_0_0/0.25)] [html[data-dashboard-theme=dark]_&]:bg-[#3b82f6]">
              <KeyRound className="size-7 text-[#ffffff]" strokeWidth={2.25} />
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-col p-7">
        <span className="w-fit rounded-md bg-soft-mint px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]">Zalecane</span>
        <h2 id={`${id}-title`} className="mt-3 text-lg font-semibold text-midnight-ink">
          Dodaj klucz dostępu
        </h2>
        <p className="mt-1.5 text-sm leading-5 text-steel">
          Logowanie jest bezpieczniejsze i szybsze. Klucz możesz usunąć w każdej chwili.
        </p>
        <Button size="lg" className="mt-6 w-full" data-autofocus="" disabled={busy} aria-busy={busy} onClick={() => void add()}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Dodaj klucz dostępu
        </Button>
        <button type="button" disabled={busy} onClick={() => close(null)} className="mt-2 h-9 w-full rounded-lg text-sm font-medium text-steel outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 disabled:opacity-60">
          Może później
        </button>
      </div>
    </BuilderModal>
  );
}
