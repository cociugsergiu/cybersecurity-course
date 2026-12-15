import { style } from "../app/theme.js";
import { crumbLabel, esc } from "./html.js";

// Every page opens with the same header, always the same height, so switching pages never moves the content:
// a path line (its parts link back up, in words: "Phase 2", not "phase-2"), the title on one line, and a description slot two lines tall. aside is an
// optional item on the right, such as the gaps radar. sub is HTML: callers escape what goes in it. The title can take
// focus (tabindex -1, not in the tab order): the router moves focus there when a new page opens.
export function pageHead(path: [string, string?][], title: string, sub: string, aside = ""): string {
  const crumbs = path.map(([part, href]) => { const label = crumbLabel(part); return href ? `<a href="${esc(href)}">${esc(label)}</a>` : `<span>${esc(label)}</span>`; }).join("<i>/</i>");
  return `<header class="pagehead"><div class="ph-main"><p class="ph-path"><span class="ph-root">${style.root}</span><i>/</i>${crumbs}</p>
    <h1 tabindex="-1" title="${esc(title)}">${esc(title)}</h1><div class="ph-sub">${sub}</div></div>${aside ? `<div class="ph-aside">${aside}</div>` : ""}</header>`;
}
