// One way to show a date everywhere on the page: "11 Dec", with the year only when it is not this year's.

/** "2026-12-11" or an ISO time as "11 Dec" ("11 Dec 2025" in another year). today is "YYYY-MM-DD", as the server sends
 *  it; a time is shown on the day it falls on here. Text that is not a date comes back as it is. Plain text: escape it. */
export function friendlyDate(d: string | null | undefined, today: string): string {
  if (!d) return "";
  const s = String(d);
  const at = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + "T00:00:00") : new Date(s);
  if (Number.isNaN(at.getTime())) return s;
  const sameYear = at.getFullYear() === Number(String(today).slice(0, 4));
  return at.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}
