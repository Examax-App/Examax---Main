/*
 * Billing dates, everywhere they're shown (PAY5, 16 Dec 2026): always with the year, always in Warsaw time. A yearly
 * plan ends a year from now, and "15 grudnia" alone read as yesterday. Subskrypcja, its lines, the sidebar and Faktury
 * all format through here.
 */

const LONG = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" });
const SHORT = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Warsaw" });

/** "15 grudnia 2027", in a sentence. */
export const billingDate = (iso: string) => LONG.format(new Date(iso));

/** "15 gru 2027", where a line or a table column is short (the sidebar, Faktury). */
export const billingDateShort = (iso: string) => SHORT.format(new Date(iso));
