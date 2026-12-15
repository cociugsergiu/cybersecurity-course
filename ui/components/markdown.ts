// Markdown, small subset: headings, lists, code, quotes, tables, links, bold, italic.
import { esc } from "./html.js";

export function inline(s: string): string {
  // Code spans are lifted out first, so nothing inside them is read as emphasis or a link.
  const codes: string[] = [];
  const text = esc(s).replace(/`([^`]+)`/g, (_m, c) => `\u0001${codes.push(c) - 1}\u0001`);
  return text
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/(^|[\s(>])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
    .replace(/\[([^\]]+)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\u0001(\d+)\u0001/g, (_m, n) => `<code>${codes[Number(n)]}</code>`);
}

// Split a table row on the pipes that are outside code spans.
function tableCells(row: string): string[] {
  const cells: string[] = [];
  let cell = "", inCode = false;
  for (const ch of row.trim().replace(/^\|/, "").replace(/\|$/, "")) {
    if (ch === "`") inCode = !inCode;
    if (ch === "|" && !inCode) { cells.push(cell.trim()); cell = ""; } else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

/** The place an exercise is painted into. The card is named by the exercise title, and only its small status line is
 *  live: a repaint replaces the body, never the status line, so a screen reader hears the result and not the whole card. */
export function exerciseSlot(id: string): string {
  const i = esc(id);
  return `<div class="ex card" id="ex-${i}" data-ex="${i}" tabindex="-1" role="group" aria-labelledby="ex-${i}-title"><div class="exbody" data-ex-body></div><p class="sr" role="status" data-ex-say></p></div>`;
}

const LIST_ITEM = /^\s*([-*]|\d+\.) /;

export function markdown(src: string): string {
  const lines = src.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const marker = /^@@exercise:([a-z0-9-]+)@@$/.exec(line);
    if (marker) {
      out.push(exerciseSlot(marker[1]));
      i++;
    } else if (line.startsWith("```")) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++) code.push(lines[i]);
      i++;
      out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
    } else if (/^#{1,4} /.test(line)) {
      const level = line.indexOf(" ");
      out.push(`<h${level}>${inline(line.slice(level + 1))}</h${level}>`);
      i++;
    } else if (LIST_ITEM.test(line)) {
      const first = /^\s*(\d+)\. /.exec(line);
      const items: string[] = [];
      while (i < lines.length && LIST_ITEM.test(lines[i])) {
        let item = lines[i++].replace(LIST_ITEM, "");
        // An indented line that follows belongs to the same item.
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !LIST_ITEM.test(lines[i])) item += " " + lines[i++].trim();
        items.push(`<li>${inline(item)}</li>`);
      }
      // A numbered list that continues after a code block keeps its numbering.
      out.push(first ? `<ol start="${Number(first[1])}">${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
    } else if (line.startsWith(">")) {
      const quote: string[] = [];
      for (; i < lines.length && lines[i].startsWith(">"); i++) quote.push(lines[i].replace(/^> ?/, ""));
      const parts = quote.join("\n").split(/\n\s*\n/).map((p) => inline(p.replace(/\n/g, " ").trim())).filter(Boolean);
      out.push(`<blockquote>${parts.join("<br>")}</blockquote>`);
    } else if (line.startsWith("|") && /^\|[\s:|-]+\|$/.test((lines[i + 1] || "").trim())) {
      const head = tableCells(line);
      const rows: string[] = [];
      for (i += 2; i < lines.length && lines[i].startsWith("|"); i++) rows.push(`<tr>${tableCells(lines[i]).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`);
      out.push(`<div class="scroll"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`);
    } else if (!line.trim()) {
      i++;
    } else {
      // Always take the current line, whatever it starts with, so the loop cannot stall on text that only looks like a table or a marker.
      const para: string[] = [lines[i++]];
      for (; i < lines.length && lines[i].trim() && !/^(#{1,4} |```|>|\||@@exercise:|\s*([-*]|\d+\.) )/.test(lines[i]); i++) para.push(lines[i]);
      out.push(`<p>${inline(para.join(" "))}</p>`);
    }
  }
  return out.join("\n");
}
