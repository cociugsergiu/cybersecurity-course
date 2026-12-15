// Names that belong to the open course: its kinds of session, its ranks, what its hidden finds are called.
import { state } from "./state.js";

export const kindName = (id: string | undefined): string => state.course.kinds[id ?? ""]?.name ?? "";
export const kindShort = (id: string): string => state.course.kinds[id]?.short ?? id;
export const kindWhat = (id: string): string => state.course.kinds[id]?.what ?? "";
/** "build and break": the two kinds of session that end in a piece of work, as they read inside a sentence. */
export const workKinds = () => `${kindShort("build").toLowerCase()} and ${kindShort("break").toLowerCase()}`;
export const ranks = (): string[] => state.course.ranks;
export const find = (): string => state.course.labels.find;
export const finds = (): string => state.course.labels.finds;
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** True where a mentor in chat works in the same folder: this repository's own course, opened with npm start. */
export const chatMentor = () => state.courseId === "main" && !state.app?.desktop;
/** What to do when no AI engine is ready. HTML. */
export const aiHelp = () => `No AI is connected yet. <a href="#settings">Settings</a> shows how.`;
