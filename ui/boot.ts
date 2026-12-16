// Runs before the first paint, as a plain script in <head>, so the page does not change once main.js starts. It only
// repeats what this browser saw last time.
(() => {
  const root = document.documentElement;
  const read = (key: string) => { try { return JSON.parse(localStorage.getItem("course-tracker-" + key) || "null"); } catch { return null; } };
  if (read("motion") === "reduced") root.dataset.motion = "reduced"; // written by the Motion card in components/motion.ts
})();
