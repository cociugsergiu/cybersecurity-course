// The browser always gets the page code from disk, but the server keeps running the code it started with.
// Both fingerprints go out with the state, so the page can say "restart" after the server code changed.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

export async function codeHash(root: string): Promise<string> {
  const hash = createHash("sha256");
  for (const dir of ["core", "server"]) {
    const files = (await readdir(path.join(root, dir), { recursive: true })).filter((f) => f.endsWith(".ts")).sort();
    for (const f of files) hash.update(f + "\0").update(await readFile(path.join(root, dir, f)));
  }
  return hash.digest("hex").slice(0, 12);
}
