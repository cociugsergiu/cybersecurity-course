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

/**
 * The fingerprint of the code on disk, read again at most once every `everyMs`: the page asks for the state often,
 * and hashing every file each time is wasted work. A code change still shows within a few seconds.
 */
export function diskCode(root: string, everyMs = 5000, now = Date.now) {
  let last: { at: number; hash: Promise<string> } | null = null;
  return () => {
    if (!last || now() - last.at >= everyMs) {
      const hash = codeHash(root);
      last = { at: now(), hash };
      hash.catch(() => { if (last?.hash === hash) last = null; }); // a failed read is tried again next time
    }
    return last.hash;
  };
}
