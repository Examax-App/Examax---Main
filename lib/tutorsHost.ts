/*
 * The teachers' and tutors' own address, written here only: next.config.ts makes its rules from it and lib/tutorsUrl.ts
 * its links. Until 30 Dec 2026 it was korepetycje.examax.app, which now leads to the new one's login page.
 */
export const TUTORS_HOST = "nauczyciele.examax.app";
export const FORMER_TUTORS_HOST = "korepetycje.examax.app";
/** "nauczyciele.examax.app" is nauczyciele.localhost in development. */
export const onLocalhost = (host: string) => `${host.split(".")[0]}.localhost`;
