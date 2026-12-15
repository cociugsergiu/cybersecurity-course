export function day(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset); // calendar days, so clock changes do not shift the result
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export const today = () => day(0);
