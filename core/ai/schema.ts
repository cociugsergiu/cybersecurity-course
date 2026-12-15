// The small part of JSON Schema this app uses: types, enums, required fields and arrays.
import type { Json } from "../types.ts";

/** Engines want every object closed. Returns a copy with that filled in. */
export function closed(schema: Json): Json {
  const out: Json = { ...schema };
  if (out.type === "object") {
    out.properties = Object.fromEntries(Object.entries(out.properties ?? {}).map(([k, v]) => [k, closed(v as Json)]));
    out.additionalProperties = false;
  }
  if (out.items) out.items = closed(out.items);
  return out;
}

/** Returns what is wrong with a value, or null when it fits. */
export function mismatch(schema: Json, value: any, at = "reply"): string | null {
  if (schema.enum && !schema.enum.includes(value)) return `${at} is not one of the allowed values`;
  switch (schema.type) {
    case "string": return typeof value === "string" ? null : `${at} is not text`;
    case "boolean": return typeof value === "boolean" ? null : `${at} is not true or false`;
    case "integer": return Number.isInteger(value) ? null : `${at} is not a whole number`;
    case "number": return typeof value === "number" && Number.isFinite(value) ? null : `${at} is not a number`;
    case "array":
      if (!Array.isArray(value)) return `${at} is not a list`;
      for (let i = 0; i < value.length; i++) { const m = mismatch(schema.items, value[i], `${at}[${i}]`); if (m) return m; }
      return null;
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return `${at} is not an object`;
      for (const k of schema.required ?? []) if (!Object.hasOwn(value, k)) return `${at}.${k} is missing`;
      for (const [k, s] of Object.entries(schema.properties ?? {})) if (value[k] !== undefined) { const m = mismatch(s as Json, value[k], `${at}.${k}`); if (m) return m; }
      return null;
    }
  }
  return null;
}

// Short helpers, so the schemas in this app read like the data they describe.
export const S = { type: "string" } as const;
export const I = { type: "integer" } as const;
export const N = { type: "number" } as const;
export const B = { type: "boolean" } as const;
export const list = (items: Json): Json => ({ type: "array", items });
export const oneOf = (...values: string[]): Json => ({ type: "string", enum: values });
export const obj = (properties: Json, optional: string[] = []): Json => ({ type: "object", properties, required: Object.keys(properties).filter((k) => !optional.includes(k)) });
