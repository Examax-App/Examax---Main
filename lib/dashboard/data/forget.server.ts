import "server-only";

/*
 * An account deleted on Main takes its examax-dev copy with it (E4): the user (every row of theirs cascades) and the
 * photo folder. Idempotent and keyed on the same id. Only an examax-dev user made for a Main account
 * (user_metadata.main_account) whose Main account no longer exists is removed; anything else changes nothing.
 * Returns false only when a removal was due and failed.
 */
export async function forgetDevCopy(id: string): Promise<boolean> {
  const [{ createAdminClient }, { devClient }] = await Promise.all([import("@/lib/supabase/admin"), import("@/scripts/cke/env")]);
  const main = await createAdminClient().auth.admin.getUserById(id);
  if (main.data.user || main.error?.status !== 404) return true;
  const dev = devClient();
  const copy = await dev.auth.admin.getUserById(id);
  if (copy.data.user?.user_metadata?.main_account !== true) return true;
  const { data: files } = await dev.storage.from("avatars").list(id);
  if (files?.length) await dev.storage.from("avatars").remove(files.map((file) => `${id}/${file.name}`));
  const { error } = await dev.auth.admin.deleteUser(id);
  if (error) return false;
  console.info(`[account] examax-dev copy removed ${id.slice(0, 8)}`);
  return true;
}
