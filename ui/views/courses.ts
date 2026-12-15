// The library: every course on this computer, plans still being made, and the way to a new one.
import { call, get, post } from "../app/api.js";
import { passwordField, strongEnough } from "../components/password.js";
import { view } from "../app/view.js";
import { decryptJson, ENCRYPTED, encryptJson } from "../app/crypto.js";
import { state } from "../app/state.js";
import { desc, esc, pill } from "../components/html.js";
import { icon } from "../components/icons.js";
import { pageHead } from "../components/page-head.js";
import { friendlyDate } from "./dates.js";

const STAGE: Record<string, [string, string]> = {
  running: ["current", "Being prepared"], waiting: ["warn", "Waiting for your answers"], paused: ["warn", "Paused"], failed: ["warn", "Needs attention"], ready: ["done", "Ready to look at"],
};

export function viewCourses(): string {
  const courses = (state.app.courses as any[]).map((c) => {
    const open = c.id === state.courseId;
    // A heading with the button in it; the whole card is the button's target (card.css .cardlink).
    return `<div class="card excard coursecard">${icon("book")}
      <span class="stack"><h2><button type="button" class="cardlink" data-open-course="${esc(c.id)}" ${open ? `aria-current="true"` : ""}>${esc(c.title)}</button></h2><span class="muted">${esc(c.done)} of ${esc(c.sessions)} sessions done</span>
        <span class="meter"><span data-w="${(c.done / Math.max(1, c.sessions)) * 100}"></span></span></span>
      ${open ? pill("current", "Open") : `<span class="go" aria-hidden="true">Open ${icon("arrow")}</span>`}</div>`;
  }).join("");
  const drafts = ((state.app.drafts ?? []) as any[]).map((d) => {
    const [cls, label] = STAGE[d.status] ?? STAGE.paused;
    return `<div class="card excard">${icon("pencil")}<span class="stack"><h2><a class="cardlink" href="#create/${esc(d.id)}">${esc(d.goal)}</a></h2><span class="muted">Course plan, started ${esc(friendlyDate(d.created, state.today))}</span></span>${pill(cls, label)}</div>`;
  }).join("");
  return `${pageHead([["courses"]], "Courses", desc("Each course keeps its own plan, progress and look. Switch whenever you like; nothing is lost."))}
    <div class="stack">${courses}${drafts}
      <div class="card excard newcourse">${icon("plus")}<span class="stack"><h2><a class="cardlink" href="#create">Create a course</a></h2><span class="muted">Describe yourself and what you want to learn. You get a researched plan, checked twice by separate reviewers.</span></span><span class="go" aria-hidden="true">Start ${icon("arrow")}</span></div>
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
    <p class="muted">A backup holds the plan and lessons with everything you did: progress, answers, notes, corrections, chat, boss fights and handed-in work. Keep it private. The course to share holds only the plan and the shared lessons, nothing about you.</p>
    <details class="lockbackup"><summary>Protect the backup with a password</summary>
      <div class="pwpair">${passwordField("Password", `data-backup-pass autocomplete="new-password"`, true)}${passwordField("Repeat it", `data-backup-pass2 autocomplete="new-password"`)}</div>
      <p class="muted note">The backup is locked in this browser before it is saved (AES-GCM). Without the password nobody can open it, and neither can you: a forgotten password cannot be recovered.</p></details>` : ""}
    <label class="field">Bring in a course or a backup<input type="file" accept="application/json,.json" data-import></label>
    <div class="row fields" data-unlock hidden>${passwordField("This backup is locked. Password", `data-unlock-pass autocomplete="current-password"`)}<button type="button" data-unlock-open>Open it</button></div>
    <p class="muted">It always becomes a new course next to the others. Nothing you have is replaced.</p>
    <p class="muted" role="status" data-transfer-busy></p>
    <p class="error" role="alert"></p></div>`;
}

/** Saves the open course as a file. The page builds it from the server's reply, so the download never leaves this computer. */
export async function exportCourse(kind: string): Promise<string | null> {
  const card = view.querySelector(".transfer");
  const pass = kind === "backup" ? card?.querySelector<HTMLInputElement>("[data-backup-pass]")?.value ?? "" : "";
  if (pass) {
    if (!strongEnough(pass)) return "The password does not meet every requirement yet. Leave it empty for a backup without one";
    if (pass !== card?.querySelector<HTMLInputElement>("[data-backup-pass2]")?.value) return "The two passwords differ";
  }
  let data = await get("export?kind=" + encodeURIComponent(kind));
  if (!data) return "The course could not be exported";
  if (pass) data = { ...(await encryptJson(data, pass)), title: "Locked backup" };
  const slug = String(pass ? "course" : data.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "course";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  a.download = `${slug}-${pass ? "locked-" : ""}${kind}-${new Date().toISOString().slice(0, 10)}.json`;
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
  if ((parsed as any)?.format === ENCRYPTED) { locked = parsed; const box = view.querySelector<HTMLElement>("[data-unlock]"); if (box) { box.hidden = false; box.querySelector("input")!.focus(); } return "Enter the backup's password to open it."; }
  return bringIn(parsed);
}

let locked: unknown = null;
/** Opens a locked backup with the password typed under the file field. */
export async function unlockImport(): Promise<string | null> {
  const field = view.querySelector<HTMLInputElement>("[data-unlock-pass]");
  if (!locked || !field) return null;
  const plain = await decryptJson(locked, field.value);
  if (!plain) return "Wrong password, or the file was changed.";
  field.value = "";
  locked = null;
  return bringIn(plain);
}

async function bringIn(parsed: unknown): Promise<string | null> {
  const { data, error } = await call("importCourse", { file: parsed });
  if (error) return error;
  return openCourse(data.id);
}

export async function openCourse(id: string): Promise<string | null> {
  const error = await post("openCourse", { id });
  // A full reload: every part of the page, its remembered state and its look belong to one course.
  if (!error) { location.hash = "#progress"; location.reload(); }
  return error;
}
