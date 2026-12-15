// Checks for values that come from outside. Each returns the cleaned value or throws a message for the learner.
import { AppError } from "./errors.ts";

export function text(v: unknown, max: number, name: string): string {
  if (typeof v !== "string" || v.length > max) throw new AppError(400, `${name} must be text of at most ${max} characters`);
  return v.trim();
}
export function num(v: unknown, min: number, max: number, name: string): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new AppError(400, `${name} must be a number from ${min} to ${max}`);
  return v;
}
export function realDate(v: unknown): string {
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  if (!m || !d || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) throw new AppError(400, "date must be a real date, written YYYY-MM-DD");
  return m[0];
}

// For text written by an AI model: null when it does not fit, so the caller can drop it.
export const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);
export const strs = (v: unknown, min: number, max: number, each = 400) => {
  if (!Array.isArray(v) || v.length < min || v.length > max) return null;
  const out = v.map((x) => str(x, each));
  return out.every(Boolean) ? (out as string[]) : null;
};
