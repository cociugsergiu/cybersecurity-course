/** A moment as a date on this computer's calendar, YYYY-MM-DD. */
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function day(offset = 0, from = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + offset); // calendar days, so clock changes do not shift the result
  return ymd(d);
}
export const today = () => day(0);

/** A calendar date moved by whole days. Date-only strings are counted in UTC, so no clock change can shift them. */
export function addDays(d: string, n: number): string {
  return new Date(Date.parse(d + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
}
/** The date on this computer's calendar of a moment saved as an ISO timestamp (those are in UTC). */
export function localDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso).slice(0, 10) : ymd(d);
}
/** The Monday that starts a date's calendar week. */
export const weekOf = (d: string) => addDays(d, -((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7));
