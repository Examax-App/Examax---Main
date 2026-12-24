/*
 * Two tabs of one student changed the browser's copy at once: a three-way merge. `base` is the copy both started from.
 * What only one side changed is taken as it is; what both changed is merged inside (by key, or by a record's `id` in a
 * list), down to the single value, where this tab's own wins: the student is looking at it.
 */

type Rec = Record<string, unknown>;
const plain = (value: unknown): value is Rec => typeof value === "object" && value !== null && !Array.isArray(value);
const records = (value: unknown): value is Array<Rec & { id: string }> => Array.isArray(value) && value.every((item) => plain(item) && typeof item.id === "string");
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

function merge(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (same(mine, base)) return theirs;
  if (same(theirs, base) || same(mine, theirs)) return mine;
  if (plain(mine) && plain(theirs)) {
    const from = plain(base) ? base : {};
    const out: Rec = {};
    for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const value = merge(from[key], mine[key], theirs[key]);
      if (value !== undefined) out[key] = value;
    }
    return out;
  }
  if (records(mine) && records(theirs) && (base === undefined || records(base))) {
    const byId = (list: Array<Rec & { id: string }>) => new Map(list.map((item) => [item.id, item]));
    const [was, here, there] = [byId(base ?? []), byId(mine), byId(theirs)];
    const out: unknown[] = [];
    // This tab's order, with the other's new records where they stood: before the first one both hold, or at the end.
    const added = theirs.filter((item) => !here.has(item.id) && !was.has(item.id));
    const firstShared = theirs.findIndex((item) => here.has(item.id));
    const early = added.filter((item) => firstShared >= 0 && theirs.indexOf(item) < firstShared);
    out.push(...early);
    for (const item of mine) {
      // Deleted there and unchanged here: it stays deleted.
      if (!there.has(item.id) && was.has(item.id) && same(item, was.get(item.id))) continue;
      out.push(there.has(item.id) ? merge(was.get(item.id), item, there.get(item.id)) : item);
    }
    out.push(...added.filter((item) => !early.includes(item)));
    return out;
  }
  return mine;
}

export const mergeCopies = <T extends object>(base: T, mine: T, theirs: T): T => merge(base, mine, theirs) as T;
