// The five designed styles. A course picks one, and may tune its hue and background text. Lightness and contrast belong
// to the design (ui/themes/), so no choice made here can make a page hard to read.
import { strs } from "../validate.ts";

type Style = { suits: string; find: string; finds: string; texture: string };
export const STYLES: Record<string, Style> = {
  terminal: { suits: "security, programming, system administration, data engineering", find: "flag", finds: "flags", texture: "short lines of real code or commands from the subject" },
  manuscript: { suits: "languages, history, writing, literature, philosophy, law", find: "letter", finds: "letters", texture: "single words or very short phrases from the subject, in its own language where that fits" },
  studio: { suits: "art, design, music, photography, film, dance", find: "gold leaf", finds: "gold leaves", texture: "single words or symbols from the craft" },
  lab: { suits: "science, mathematics, medicine, engineering theory, statistics", find: "specimen", finds: "specimens", texture: "short formulas, units or symbols from the subject" },
  workshop: { suits: "trades, cooking, business, sport, gardening, practical skills", find: "token", finds: "tokens", texture: "measurements, part names, quantities or short working notes from the subject" },
};

export type Theme = { style: string; hue: number | null; texture: string[] };

/** Accepts only what the design allows; anything else falls back to a plain, working theme. */
export function cleanTheme(raw: any): Theme {
  const hue = Number(raw?.hue);
  const texture = (Array.isArray(raw?.texture) ? raw.texture : []).filter((t: unknown) => strs([t], 1, 1, 60)).slice(0, 60);
  return {
    style: Object.hasOwn(STYLES, raw?.style) ? raw.style : "workshop",
    hue: raw?.hue != null && Number.isFinite(hue) ? ((Math.round(hue) % 360) + 360) % 360 : null,
    texture,
  };
}

