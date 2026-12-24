/*
 * A first or last name (16 Dec 2026), checked the same on the screens and the server: letters of any alphabet with
 * their accents, spaces, hyphens, apostrophes and full stops; a letter first, two at least. Whether a name is a real
 * one is never guessed.
 */

export const tidyName = (value: string) => value.trim().replace(/\s+/g, " ");

export function isPersonName(value: string) {
  const name = tidyName(value);
  return /^\p{L}[\p{L}\p{M} '’.-]*$/u.test(name) && (name.match(/\p{L}/gu)?.length ?? 0) >= 2;
}
