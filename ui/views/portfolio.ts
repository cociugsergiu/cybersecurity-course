import { state } from "../app/state.js";
import { desc, esc, pill } from "../components/html.js";
import { pageHead } from "../components/page-head.js";

export function viewPortfolio(): string {
  const items = state.progress.portfolio;
  return `${pageHead([["portfolio"]], "Portfolio", desc("Tools you built and write-ups you wrote. This list is private; only what you publish yourself is public."))}
  ${items.length
    ? `<div class="card scroll"><table><thead><tr><th>Item</th><th>Type</th><th>Phase</th><th>Where</th><th>Published</th></tr></thead><tbody>${items.map((i: any) =>
        `<tr><td>${esc(i.title)}</td><td>${esc(i.type || "")}</td><td>${esc(i.phase ?? "")}</td><td class="mono">${esc(i.location || "")}</td><td>${i.published ? pill("done", "Published") : pill("pending", "Private")}</td></tr>`).join("")}</tbody></table></div>`
    : `<div class="card"><p>Nothing yet. Your first tool and first write-up arrive in Phase 1.</p></div>`}`;
}
