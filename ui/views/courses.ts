// The library: every course on this computer, plans still being made, and the way to a new one.
import { call, get, post } from "../app/api.js";
import { state } from "../app/state.js";
import { desc, esc, pill } from "../components/html.js";
import { icon } from "../components/icons.js";
import { pageHead } from "../components/page-head.js";

const STAGE: Record<string, [string, string]> = {
  running: ["current", "Being prepared"], waiting: ["warn", "Waiting for your answers"], paused: ["warn", "Paused"], failed: ["warn", "Needs attention"], ready: ["done", "Ready to look at"],
};

export function viewCourses(): string {
  const courses = (state.app.courses as any[]).map((c) => {
    const open = c.id === state.courseId;
    return `<button type="button" class="card excard coursecard" data-open-course="${esc(c.id)}" ${open ? `aria-current="true"` : ""}>${icon("book")}
      <span class="stack"><h3>${esc(c.title)}</h3><span class="muted">${esc(c.done)} of ${esc(c.sessions)} sessions done</span>
        <span class="meter"><span data-w="${(c.done / Math.max(1, c.sessions)) * 100}"></span></span></span>
      ${open ? pill("current", "Open") : `<span class="go">Open ${icon("arrow")}</span>`}</button>`;
  }).join("");
  const drafts = ((state.app.drafts ?? []) as any[]).map((d) => {
    const [cls, label] = STAGE[d.status] ?? STAGE.paused;
    return `<a class="card excard" href="#create/${esc(d.id)}">${icon("pencil")}<span class="stack"><h3>${esc(d.goal)}</h3><span class="muted">Course plan, started ${esc(d.created)}</span></span>${pill(cls, label)}</a>`;
  }).join("");
  return `${pageHead([["courses"]], "Courses", desc("Each course keeps its own plan, progress and look. Switch whenever you like; nothing is lost."))}
    <div class="stack">${courses}${drafts}
      <a class="card excard newcourse" href="#create">${icon("plus")}<span class="stack"><h3>Create a course</h3><span class="muted">Describe yourself and what you want to learn. You get a researched plan, checked twice by separate reviewers.</span></span><span class="go">Start ${icon("arrow")}</span></a>
    </div>
    ${transferCard()}`;
}

/** Backups and sharing for the open course, and bringing one in. */
function transferCard(): string {
  const title = (state.app.courses as any[]).find((c) => c.id === state.courseId)?.title;
  return `<div class="card stack transfer"><h2>Backup and sharing</h2>
    ${title ? `<p class="muted">For <b>${esc(title)}</b>, the open course.</p>
    <div class="row wrap">
      <button type="button" data-export="backup">Download a full backup</button>
      <button type="button" class="quiet" data-export="course">Download the course to share</button></div>
    <p class="muted">A backup holds the plan and lessons with everything you did: progress, answers, notes, corrections, chat and handed-in work. Keep it private. The course to share holds only the plan and the shared lessons, nothing about you.</p>` : ""}
    <label class="field">Bring in a course or a backup<input type="file" accept="application/json,.json" data-import></label>
    <p class="muted">It always becomes a new course next to the others. Nothing you have is replaced.</p>
    <p class="error" role="alert"></p></div>`;
}

/** Saves the open course as a file. The page builds it from the server's reply, so the download never leaves this computer. */
export async function exportCourse(kind: string): Promise<string | null> {
  const data = await get("export?kind=" + encodeURIComponent(kind));
  if (!data) return "The course could not be exported";
  const slug = String(data.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "course";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  a.download = `${slug}-${kind}-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return null;
}

export async function importCourse(input: HTMLInputElement): Promise<string | null> {
  const file = input.files?.[0];
  if (!file) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(await file.text()); } catch { return "This file is not a course file"; }
  const { data, error } = await call("importCourse", { file: parsed });
  if (error) return error;
  return openCourse(data.id);
}

export async function openCourse(id: string): Promise<string | null> {
  const error = await post("openCourse", { id });
  // A full reload: every part of the page, its remembered state and its look belong to one course.
  if (!error) { location.hash = "#today"; location.reload(); }
  return error;
}
