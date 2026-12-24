"use client";

import { dropUnownedCopy, flushSave, releaseOwner } from "@/lib/dashboard/store";
import { endLocalPreview } from "@/lib/dashboard/sync";

/*
 * The sample account (brief D2, 9 Dec 2026), development and localhost only: the dev panel opens the dashboard as one
 * fixed account on examax-dev, with no sign-in, and closes it again. It is an ordinary account (23 Dec 2026): its
 * onboarding, saves, payments and plan are the server's, as a student's are. While it is open it wins over a signed-in
 * Main account, whose cookies stay as they are (app/api/dev/sample-account). Imported only from dev code and from
 * dev-only branches, so it never reaches the production build.
 */

const ROUTE = "/api/dev/sample-account";

/** Whether the sample account (or a test's dev student) is open in this browser: its cookie, readable by the page. */
export const sampleAccountOpen = () => process.env.NODE_ENV === "development" && document.cookie.split("; ").includes("examax-dev-student=1");

/**
 * This browser between two accounts: a local preview ends and its copy goes, and nobody owns the next page, so neither
 * account adopts or clears what the other keeps here. Every account's own copy (keyed by its id) is untouched.
 */
function leaveCopies() {
  // Any pending save first, under its own account's key.
  flushSave();
  releaseOwner();
  dropUnownedCopy();
  endLocalPreview();
}

/** Opens it: the cookies, then one full navigation so the server reads the new identity. */
export async function openSampleAccount() {
  const response = await fetch(ROUTE, { method: "POST", credentials: "same-origin" });
  if (!response.ok) throw new Error(`sample account: ${response.status}`);
  leaveCopies();
  window.location.assign("/dashboard");
}

/** Closes it: the cookies cleared, then to `to`, or without one back to the dashboard when a Main session is still here, otherwise to "/". */
export async function closeSampleAccount(to?: "/login") {
  const response = await fetch(ROUTE, { method: "DELETE", credentials: "same-origin" });
  if (!response.ok) throw new Error(`sample account: ${response.status}`);
  leaveCopies();
  const signedIn = document.cookie.split("; ").some((pair) => /^sb-.+-auth-token(\.\d+)?$/.test(pair.split("=")[0]));
  window.location.assign(to ?? (signedIn ? "/dashboard" : "/"));
}
