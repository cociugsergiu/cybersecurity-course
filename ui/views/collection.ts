// The collection book: one card per bonus lab. Finished labs show their true story; the rest stay sealed.
import { get } from "../app/api.js";
import { finds } from "../app/labels.js";
import type { Screen } from "../app/screen.js";
import { style } from "../app/theme.js";
import { desc, esc, pill } from "../components/html.js";
import { icon } from "../components/icons.js";
import { inline } from "../components/markdown.js";
import { pageHead } from "../components/page-head.js";

export async function viewCollection(): Promise<Screen> {
  const d = await get("collection");
  const head = pageHead([["collection"]], "Collection", desc(`The true stories from your bonus labs. Every ${d?.perLab ?? 20} ${finds()} unlock another lab.`));
  if (!d) return `${head}<p class="muted">The collection is not available.</p>`;
  const cards = d.cards.map((c: any) => c.complete
    ? `<article class="card factcard"><p class="label">${icon("bulb")} No. ${esc(c.n)} · ${esc(c.title)}</p><h2>${esc(c.factTitle)}</h2><p>${inline(c.fact)}</p></article>`
    : `<a class="card factcard sealed" href="#bonus/${esc(c.id)}"><p class="label">${icon("lock")} No. ${esc(c.n)} · ${esc(c.title)}</p><p class="muted">${esc(style.sealed)}. ${esc(c.done)} of ${esc(c.total)} exercises done: finish the lab to ${esc(style.open)} it.</p></a>`);
  const waiting = Array.from({ length: d.waiting }, () => `<a class="card factcard sealed" href="#bonus"><p class="label">${icon("lock")} A new lab is unlocked</p><p class="muted">Build it on the bonus page.</p></a>`);
  const next = `<div class="card factcard next"><p class="label">${icon("flag")} Next</p><p class="muted">${esc(d.toNext)} more ${esc(finds())} to unlock the next lab.</p></div>`;
  return `${head}<div class="row">${pill("done", `${d.cards.filter((c: any) => c.complete).length} collected`)}</div><div class="factgrid">${[...cards, ...waiting, next].join("")}</div>`;
}
