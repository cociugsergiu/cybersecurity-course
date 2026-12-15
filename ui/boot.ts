// Runs before the first paint, as a plain script in <head>, so the page does not change look or layout once main.js
// starts. It only repeats what this browser saw last time; the real values follow from the server a moment later.
(() => {
  const root = document.documentElement;
  const read = (key: string) => { try { return JSON.parse(localStorage.getItem("course-tracker-" + key) || "null"); } catch { return null; } };
  if (read("motion") === "reduced") root.dataset.motion = "reduced"; // written by the Motion card in components/motion.ts
  const look = read("look"); // written by wear() in app/theme.ts
  if (look && typeof look.style === "string" && /^[a-z]+$/.test(look.style)) {
    root.dataset.style = look.style;
    if (Array.isArray(look.hues) && look.hues.every((h: unknown) => typeof h === "number")) {
      root.dataset.tuned = "";
      look.hues.forEach((h: number, i: number) => root.style.setProperty(`--hue-${i + 1}`, String(h)));
    }
  }
})();
