/**
 * What a server log may say about an error (F4, 20 Dec 2026): its code, or its name. Never its message: a database
 * message can quote a student's value ("Key (email)=(…) already exists"). The code is the error's own, or that of the
 * error it wraps (`cause`).
 */
export function errorLabel(error: unknown): string {
  for (let at = error, depth = 0; at && typeof at === "object" && depth < 4; at = (at as { cause?: unknown }).cause, depth++) {
    const code = (at as { code?: unknown }).code;
    if (typeof code === "string" && /^[\w.-]{1,40}$/.test(code)) return code;
  }
  return error instanceof Error ? error.name : "error";
}
