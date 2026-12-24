import { dashboardOff, fail, json, notFound, readCapped } from "@/lib/dashboard/data/http";
import { errorLabel } from "@/lib/errorLabel";

/*
 * The student's photo (E2 slice 2), in the private `avatars` bucket on examax-dev. Development only.
 *
 *   GET     the photo's bytes, same-origin (the dev project's storage isn't an origin the CSP allows, and the bucket
 *           stays private: no public or signed address reaches the browser). 404 without one.
 *   POST    the image's raw bytes (≤ 1 MB, png / jpeg / webp by its own first bytes).
 *   DELETE  removes the object and the profile's path.
 *
 * As the dev test student only (RLS decides), same-origin, rate limited per IP and per student (F3).
 */

const NO_STORE = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };

async function ready() {
  const { bankReady } = await import("@/lib/dashboard/data/account.server");
  return bankReady();
}

async function run(work: () => Promise<Response>) {
  try {
    return await work();
  } catch (error) {
    const { OpError } = await import("@/lib/dashboard/data/me.server");
    if (error instanceof OpError && (error.code === "EX413" || error.code === "EX422")) return fail({ code: error.code, message: error.message });
    console.error("[me/avatar]", errorLabel(error));
    return json({ code: "NETWORK", message: "The dev backend did not answer." }, 502);
  }
}

export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "me:avatar:read", { perIp: 600, perUser: 60 });
  if (refused) return refused;
  if (!(await ready())) return notFound();
  return run(async () => {
    const { readAvatar } = await import("@/lib/dashboard/data/me.server");
    const photo = await readAvatar();
    if (!photo) return new Response("Not found", { status: 404, headers: NO_STORE });
    return new Response(photo.bytes, { headers: { ...NO_STORE, "content-type": photo.type, "content-disposition": "inline", "content-length": String(photo.bytes.length) } });
  });
}

export async function POST(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "me:avatar:write", { perIp: 60, perUser: 10 });
  if (refused) return refused;
  const { AVATAR_MAX_BYTES } = await import("@/lib/dashboard/data/me.server");
  // The cap before anything is read: the declared length, then the bytes as they arrive.
  if (Number(request.headers.get("content-length") ?? 0) > AVATAR_MAX_BYTES) return fail({ code: "EX413", message: "photo_too_large" });
  const bytes = await readCapped(request, AVATAR_MAX_BYTES);
  if (!bytes) return fail({ code: "EX413", message: "photo_too_large" });
  if (!(await ready())) return json({ code: "EX503", message: "dev_backend_unavailable" }, 503);
  return run(async () => {
    const { writeAvatar } = await import("@/lib/dashboard/data/me.server");
    await writeAvatar(bytes);
    return new Response(null, { status: 204, headers: NO_STORE });
  });
}

export async function DELETE(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "me:avatar:write", { perIp: 60, perUser: 10 });
  if (refused) return refused;
  if (!(await ready())) return json({ code: "EX503", message: "dev_backend_unavailable" }, 503);
  return run(async () => {
    const { deleteAvatar } = await import("@/lib/dashboard/data/me.server");
    await deleteAvatar();
    return new Response(null, { status: 204, headers: NO_STORE });
  });
}
