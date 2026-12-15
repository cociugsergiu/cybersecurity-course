// Paths built from course files. A course can come from someone else (an imported file, a pack folder), so every path
// read from it is resolved here and must stay inside the folder it belongs to.
import path from "node:path";
import { AppError } from "./errors.ts";

/** The absolute path of rel inside dir, or an error when it would leave dir or is not a .md or .json file (any case, as
 * the course file patterns allow). exts are given in lower case. */
export function inside(dir: string, rel: unknown, exts: string[] = [".md", ".json"]): string {
  const root = path.resolve(dir);
  if (typeof rel !== "string" || !rel || rel.includes("\0") || path.isAbsolute(rel) || rel.includes("\\")) throw new AppError(400, "A course file path is not allowed");
  const file = path.resolve(root, rel);
  if (!file.startsWith(root + path.sep) || !exts.includes(path.extname(file).toLowerCase())) throw new AppError(400, "A course file path is outside its folder");
  return file;
}
