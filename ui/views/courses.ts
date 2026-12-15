// The library: every course on this computer, plans still being made, and the way to a new one.
import { post } from "../app/api.js";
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
    </div>`;
}

export async function openCourse(id: string): Promise<string | null> {
  const error = await post("openCourse", { id });
  // A full reload: every part of the page, its remembered state and its look belong to one course.
  if (!error) { location.hash = "#today"; location.reload(); }
  return error;
}
