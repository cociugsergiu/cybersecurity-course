// A small notice at the bottom left of every page once most of the month's AI budget is used, so it never surprises.
import { esc } from "./html.js";

export function budgetNotice(b: any) {
  let box = document.getElementById("budget");
  const show = b && b.limit > 0 && (b.warn || b.over);
  if (!show) { box?.remove(); return; }
  if (!box) {
    box = document.createElement("div");
    box.id = "budget";
    box.setAttribute("role", "status");
    document.body.append(box);
  }
  box.className = b.over ? "over" : "";
  box.innerHTML = b.over
    ? `<b>AI paused.</b> This month's budget of $${esc(Number(b.limit).toFixed(2))} is used up. <a href="#settings">Settings</a>`
    : `${esc(Math.round(b.share * 100))}% of this month's AI budget used${b.allowedToday ? ", allowed for today" : ""}. <a href="#settings">Settings</a>`;
}
