import type { SupabaseClient } from "@supabase/supabase-js";

/** Where a student's own files are, each under "<user id>/". */
const STUDENT_BUCKETS = ["avatars", "user-uploads"];
const PAGE = 1000;

/**
 * Every file of a student whose account has just been deleted (23 Dec 2026): the database's rows go with the account,
 * storage files don't. Called after the deletion, with a service-role client. Never throws: the account is gone either
 * way, so a failure is logged (the bucket only, never whose or which file) and answered with false.
 */
export async function removeStudentFiles({ storage }: Pick<SupabaseClient, "storage">, userId: string): Promise<boolean> {
  // Anything but a whole id would name another folder, or the whole bucket.
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(userId)) {
    console.error("[account] files not removed: not a user id");
    return false;
  }
  let ok = true;
  for (const bucket of STUDENT_BUCKETS) {
    try {
      const files = storage.from(bucket);
      const list = async (folder: string): Promise<string[]> => {
        const paths: string[] = [];
        for (let offset = 0; ; offset += PAGE) {
          const { data, error } = await files.list(folder, { limit: PAGE, offset });
          if (error) throw error;
          // A folder has no id.
          for (const entry of data) paths.push(...(entry.id === null ? await list(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`]));
          if (data.length < PAGE) return paths;
        }
      };
      const paths = await list(userId);
      for (let from = 0; from < paths.length; from += PAGE) {
        const { error } = await files.remove(paths.slice(from, from + PAGE));
        if (error) throw error;
      }
    } catch {
      ok = false;
      console.error(`[account] files not removed from ${bucket}`);
    }
  }
  return ok;
}
