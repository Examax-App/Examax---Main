import { dashboardOff, notFound } from "@/lib/dashboard/data/http";

/*
 * GET → a task's figure or recording, streamed from examax-dev. Development
 * only. The URL is signed with the dev test student's own JWT, so the storage
 * policy serves only files of tasks in the student's sessions; anything else
 * is a 404. Same origin, so the CSP stays as it is. Range requests pass
 * through for the audio player.
 */
const PASS = ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"];

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "files", { perIp: 1800, perUser: 300 });
  if (refused) return refused;
  const { id } = await params;
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady()) || !bank.isUuid(id)) return notFound();
  const { openFile } = await import("@/lib/dashboard/data/devBank.server");
  const upstream = await openFile(id, request.headers.get("range")).catch(() => null);
  if (!upstream || !upstream.ok || !upstream.body) return notFound();
  // A picture never changes under its id, so this browser may keep it for a day; tied to the session's cookie, so another account here asks anew.
  const headers = new Headers({ "cache-control": "private, max-age=86400", vary: "Cookie", "x-content-type-options": "nosniff" });
  for (const name of PASS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
