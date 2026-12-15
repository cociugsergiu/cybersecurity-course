// How an exercise looks in every state: open, answered, hinted, solved.
import { esc, pill } from "./html.js";
import { canSpeak, micButton } from "./speech.js";
import { markdown } from "./markdown.js";

export const TYPE_LABEL: Record<string, string> = {
  text: "Written answer", explain: "Explain it back", speak: "Say it aloud", predict: "Predict, then check", choice: "Choose", number: "Calculate",
  classify: "Classify", order: "Put in order", output: "Paste your output", bug: "Find the bug", flag: "Capture the flag",
};
const VERDICT: Record<string, [string, string]> = {
  correct: ["done", "Correct"], partly: ["warn", "Partly right"], incorrect: ["warn", "Not yet"], pending: ["pending", "Not assessed yet"],
};
export const EX_STATUS: Record<string, [string, string]> = {
  todo: ["pending", "To do"], doing: ["current", "In progress"], pending: ["warn", "Not assessed yet"], done: ["done", "Done"], shown: ["warn", "Solution shown"],
};
export const AI_KINDS = ["text", "explain", "predict", "speak"];
const CONFIDENCE: [string, string][] = [["low", "Guessing"], ["medium", "Fairly sure"], ["high", "Certain"]];

function confidenceField(v: any): string {
  if (!v.needsConfidence) return "";
  return `<fieldset class="conf"><legend>How sure are you?</legend>${CONFIDENCE.map(([val, lab]) =>
    `<label><input type="radio" name="confidence" value="${val}" required> ${lab}</label>`).join("")}</fieldset>`;
}

function showAnswer(a: any, v: any): string {
  if (typeof a.answer === "string") return esc(a.answer);
  if (v.type === "choice") return esc((a.answer as number[]).map((i) => v.options[i]).join("; "));
  if (v.type === "order") return esc((a.answer as string[]).map((k) => v.items.find((i: any) => i.key === k)?.text).join(" → "));
  if (v.type === "bug") return "Line " + esc(a.answer);
  return esc(Array.isArray(a.answer) ? a.answer.join(", ") : a.answer);
}

function attemptsBlock(v: any): string {
  return v.attempts.map((a: any, n: number) => {
    const [cls, label] = VERDICT[a.verdict] || ["pending", a.verdict];
    const sure = CONFIDENCE.find(([k]) => k === a.confidence)?.[1];
    return `<div class="attempt">
      <div class="row">${pill(cls, label)}<span class="muted">Attempt ${n + 1}${sure ? " · you said: " + esc(sure.toLowerCase()) : ""}</span></div>
      ${a.question && a.question !== v.prompt && AI_KINDS.includes(v.type) && n > 0 ? `<p class="muted">Question: ${esc(a.question)}</p>` : ""}
      <details><summary>Your answer</summary><p class="pre">${showAnswer(a, v)}</p></details>
      ${a.feedback ? `<p class="fb">${esc(a.feedback)}</p>` : ""}
      ${a.reteach ? `<div class="reteach"><p class="label">Another way to see it</p><p>${esc(a.reteach)}</p></div>` : ""}
    </div>`;
  }).join("");
}

// Written answers can be spoken instead; the Speak button sits in the row with the send button.
const SPOKEN = ["text", "explain", "speak", "predict"];

/** The ids inside one exercise that its fields point at, for their names and descriptions. */
export const exIds = (id: string) => {
  const b = "ex-" + id;
  return { title: b + "-title", prompt: b + "-prompt", note: b + "-note", say: b + "-say", item: (i: number) => `${b}-item-${i}` };
};
/** A field named by a short hidden word plus the exercise title ("Your answer, Ports and services"), described by its question.
 *  The word is `hidden`: aria-labelledby still reads it, and browse mode does not read it a second time as loose text. */
function named(v: any, key: string, word: string, describedBy: string[]): [string, string] {
  const ids = exIds(v.id), own = `ex-${v.id}-${key}`;
  return [`<span id="${esc(own)}" hidden>${esc(word)},</span>`, `aria-labelledby="${esc(own)} ${esc(ids.title)}" aria-describedby="${esc(describedBy.join(" "))}"`];
}

// The inner groups (options, lines, items) get a short name of their own: the card around them is already named by the
// exercise title, so naming them by it too would read the title two or three times on the way in.

/** Selectors, best first, that find the same control again after its exercise is repainted: the same option of a radio
 *  group (else the checked one, else the first), the same category box, the same ↑/↓ button. */
export function sameControl(el: { getAttribute(n: string): string | null }, itemKey: string | null = null): string[] {
  const q = (s: string) => `"${s.replace(/["\\]/g, "\\$&")}"`;
  const name = el.getAttribute("name"), value = el.getAttribute("value"), item = el.getAttribute("data-item"), move = el.getAttribute("data-move");
  if (name && value != null && /^(radio|checkbox)$/.test(el.getAttribute("type") || "")) return [`[name=${q(name)}][value=${q(value)}]`, `[name=${q(name)}]:checked`, `[name=${q(name)}]`];
  if (name) return [`[name=${q(name)}]`];
  if (item != null) return [`[data-item=${q(item)}]`];
  if (move && itemKey != null) return [`li[data-key=${q(itemKey)}] [data-move=${q(move)}]`];
  return [];
}

/** What a screen reader hears after moving an item in an ordering exercise. */
export function orderSay(text: string, pos: number, total: number, moved: boolean): string {
  if (moved) return `${text} is now ${pos} of ${total}.`;
  return `${text} is already ${pos === 1 ? "first" : "last"}, ${pos} of ${total}.`;
}

/** One short line for screen readers on what changed between two versions of an exercise: a result, a hint, a check.
 *  Empty when nothing new arrived, so a plain repaint says nothing. */
export function resultSay(before: any, after: any): string {
  if (!before || !after || before === after) return "";
  const hints = after.hints ?? [], had = before.hints ?? [];
  if (hints.length > had.length) return `Hint ${hints.length}: ${hints.at(-1)}`;
  const disputes = after.disputes ?? [];
  if (disputes.length > (before.disputes ?? []).length) {
    return disputes.at(-1).verdict === "learner_right" ? "You were right: the exercise was corrected." : "Checked: the answer key stands.";
  }
  const last = after.attempts?.at(-1), prev = before.attempts?.at(-1);
  if (last && (after.attempts.length !== (before.attempts ?? []).length || last.verdict !== prev?.verdict)) {
    const fb = last.feedback ? `: ${last.feedback}` : ".";
    const shown = after.status === "shown" ? " The solution is shown below." : "";
    if (last.verdict === "correct") return `Correct.${shown}`;
    if (last.verdict === "partly") return `Partly right${fb}${shown}`;
    if (last.verdict === "pending") return "Saved. It is not assessed yet.";
    return `Not yet${fb}${shown}`;
  }
  if (after.prediction != null && before.prediction == null) return "Prediction locked in. What actually happens is shown below.";
  return "";
}

function exerciseBody(v: any): string {
  const last = v.attempts.at(-1);
  const sendLabel = AI_KINDS.includes(v.type) ? "Send for assessment" : "Check";
  const ids = exIds(v.id);
  const followUp = v.isFollowUp ? `<div class="followup"><p class="label">Follow-up question</p><p id="${esc(ids.note)}">${esc(v.question)}</p></div>` : "";
  // The question a written answer replies to: the follow-up when there is one, otherwise the exercise's own prompt.
  const asked = v.isFollowUp ? [ids.note] : [ids.prompt];
  let fields = "";
  switch (v.type) {
    case "text": case "explain": {
      const [word, attrs] = named(v, "answer", "Your answer", asked);
      fields = `${followUp}${word}<textarea name="answer" data-draft="${esc(v.id)}" rows="5" placeholder="Write your answer here" required ${attrs}>${esc(v.draft)}</textarea>`;
      break;
    }
    case "speak": {
      const [word, attrs] = named(v, "answer", "Your spoken answer", [...asked, `ex-${v.id}-how`]);
      fields = `${followUp}<p class="muted" id="${esc(`ex-${v.id}-how`)}">${canSpeak() ? "Press Speak and answer aloud. You can correct the text before you send it." : "Say your answer aloud with your computer's dictation (the Speak button shows how), or type what you would say."}</p>
        ${word}<textarea name="answer" data-draft="${esc(v.id)}" rows="4" placeholder="Your spoken answer appears here" required ${attrs}>${esc(v.draft)}</textarea>`;
      break;
    }
    case "predict": {
      if (v.prediction == null) {
        const [word, attrs] = named(v, "prediction", "Your prediction", [ids.prompt, `ex-${v.id}-lock`]);
        return `<form data-form="predict" data-ex="${esc(v.id)}" class="stack">
          ${word}<textarea name="prediction" rows="4" placeholder="Write what you expect to happen, before you run it" required ${attrs}></textarea>
          <div class="row"><button type="submit">Lock in my prediction</button><span class="muted" id="${esc(`ex-${v.id}-lock`)}">You see the real result after this, and your prediction can no longer be changed.</span><span class="error" role="alert"></span></div>
        </form>`;
      }
      const [word, attrs] = named(v, "answer", "Your answer", [ids.note]);
      fields = `<div class="locked"><p class="label">Your prediction, locked</p><p class="pre">${esc(v.prediction)}</p></div>
        <div class="reveal"><p class="label">What actually happens</p><pre><code>${esc(v.reveal)}</code></pre></div>
        ${v.isFollowUp ? followUp : `<p id="${esc(ids.note)}"><b>${esc(v.question)}</b></p>`}
        ${word}<textarea name="answer" data-draft="${esc(v.id)}" rows="5" placeholder="Write your answer here" required ${attrs}>${esc(v.draft)}</textarea>`;
      break;
    }
    case "choice":
      fields = `<div class="options" role="${v.multiple ? "group" : "radiogroup"}" aria-label="Options"${v.multiple ? ` aria-describedby="${esc(`ex-${v.id}-many`)}"` : ""}>${v.options.map((o: string, i: number) =>
        `<label><input type="${v.multiple ? "checkbox" : "radio"}" name="pick" value="${i}"> <span>${esc(o)}</span></label>`).join("")}</div>
        ${v.multiple ? `<p class="muted" id="${esc(`ex-${v.id}-many`)}">More than one can be right.</p>` : ""}`;
      break;
    case "number": {
      const [word, attrs] = named(v, "answer", "Your answer", v.unit ? [`ex-${v.id}-unit`, ids.prompt] : [ids.prompt]);
      fields = `<div class="row">${word}<input type="number" name="answer" step="any" required class="short" ${attrs}><span id="${esc(`ex-${v.id}-unit`)}">${esc(v.unit)}</span></div>`;
      break;
    }
    case "classify": {
      const wrong: number[] = last?.wrong || [];
      const prev: string[] = Array.isArray(last?.answer) ? last.answer : [];
      fields = `<div class="classify" role="group" aria-label="Items to sort">${v.items.map((t: string, i: number) =>
        `<div class="citem ${wrong.includes(i) ? "wrong" : ""}"><span id="${esc(ids.item(i))}">${esc(t)}</span>
          <select data-item="${i}" required aria-labelledby="${esc(ids.item(i))}"${wrong.includes(i) ? ` aria-invalid="true"` : ""}><option value="">Choose…</option>${v.categories.map((c: string) =>
            `<option ${prev[i] === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div>`).join("")}</div>`;
      break;
    }
    case "order":
      fields = `<ol class="order" aria-label="Your order">${v.items.map((i: any) =>
        `<li data-key="${esc(i.key)}"><span>${esc(i.text)}</span><span class="moves"><button type="button" class="quiet" data-move="up" aria-label="${esc(`Move '${i.text}' up`)}">↑</button><button type="button" class="quiet" data-move="down" aria-label="${esc(`Move '${i.text}' down`)}">↓</button></span></li>`).join("")}</ol>
        <p class="sr" role="status" data-order-say></p>`;
      break;
    case "output": {
      const [word, attrs] = named(v, "answer", "Your output", [ids.prompt]);
      fields = `${word}<textarea name="answer" data-draft="${esc(v.id)}" rows="6" class="mono" placeholder="Paste the output from your terminal" required ${attrs}>${esc(v.draft)}</textarea>`;
      break;
    }
    case "bug":
      fields = `<div class="code" role="radiogroup" aria-label="Lines of code" aria-describedby="${esc(`ex-${v.id}-pick`)}">${String(v.code).split("\n").map((line: string, i: number) =>
        `<label class="line"><input type="radio" name="line" value="${i + 1}" required><span class="ln">${i + 1}</span><code>${esc(line) || " "}</code></label>`).join("")}</div>
        <p class="muted" id="${esc(`ex-${v.id}-pick`)}">Select the line where the flaw is.</p>`;
      break;
    case "flag": {
      const [word, attrs] = named(v, "answer", "Flag", [ids.prompt]);
      fields = `${word}<input type="text" name="answer" class="mono" placeholder="flag{...}" autocomplete="off" required ${attrs}>`;
      break;
    }
  }
  return `<form data-form="answer" data-ex="${esc(v.id)}" data-type="${esc(v.type)}" class="stack">${fields}${confidenceField(v)}
    <div class="row"><button type="submit">${sendLabel}</button>${SPOKEN.includes(v.type) ? micButton() : ""}<span class="error" role="alert"></span></div></form>`;
}

/** "This is wrong": earlier checks of the exercise, and a small form while more are allowed. */
function disputeBlock(v: any): string {
  const past = (v.disputes ?? []).map((d: any) => `<div class="dispute ${d.verdict === "learner_right" ? "won" : ""}">
    <p class="label">${d.verdict === "learner_right" ? "You were right: the exercise was corrected" : "Checked: the answer key stands"}</p><p>${esc(d.reason)}</p></div>`).join("");
  const form = v.canDispute ? `<details class="disputeform"><summary>Something wrong with this exercise?</summary>
    <form data-form="dispute" data-ex="${esc(v.id)}" class="stack">
      <label class="field">What is wrong, and why<textarea name="objection" rows="3" minlength="10" maxlength="1500" required placeholder="For example: options B and D are both correct, because…"></textarea></label>
      <p class="muted">A second AI checks the exercise, its answer key and your reasoning. If you are right, the exercise is corrected for you and your misses on it no longer count.</p>
      <div class="row"><button type="submit">Ask for a check</button><span class="error" role="alert"></span></div></form></details>` : "";
  return past || form ? `<div class="disputes">${past}${form}</div>` : "";
}

export function renderExercise(v: any): string {
  const [cls, label] = EX_STATUS[v.status] || EX_STATUS.todo;
  const closed = v.status === "done" || v.status === "shown";
  const hintsLeft = v.hintCount - v.hints.length;
  const hints = v.hints.length || hintsLeft
    ? `<div class="hints">${v.hints.map((h: string, i: number) => `<p><span class="label">Hint ${i + 1}</span> <span class="hinttext">${esc(h)}</span></p>`).join("")}
        ${hintsLeft && !closed ? `<button type="button" class="quiet" data-hint="${esc(v.id)}">Show a hint (${hintsLeft} left)</button>` : ""}</div>` : "";
  let solution = "";
  if (v.solution) {
    const s = v.solution;
    const ans = Array.isArray(s.answer) ? `<ul>${s.answer.map((a: string) => `<li>${esc(a)}</li>`).join("")}</ul>` : s.answer ? `<p>${esc(s.answer)}</p>` : "";
    solution = `<div class="solution">
      ${ans ? `<p class="label">Answer</p>${ans}` : ""}
      ${s.rubric?.length ? `<p class="label">A complete answer covers</p><ul>${s.rubric.map((r: string) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
      ${s.explanation ? `<p class="label">Why</p><p>${esc(s.explanation)}</p>` : ""}</div>`;
  }
  return `<div class="exhead"><span class="label">Exercise · ${esc(TYPE_LABEL[v.type] || v.type)}${v.fixed ? " · corrected" : ""}</span>${pill(cls, label)}</div>
    <h3 id="${esc(exIds(v.id).title)}">${esc(v.title)}</h3>
    <div class="exprompt" id="${esc(exIds(v.id).prompt)}">${markdown(v.prompt || "")}</div>
    ${attemptsBlock(v)}
    ${v.status === "shown" ? `<p class="muted">The solution is shown below. This topic comes back as a review card in a few days.</p>` : ""}
    ${closed ? solution : exerciseBody(v)}
    ${hints}
    ${disputeBlock(v)}`;
}
