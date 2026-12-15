// `npm run typecheck`: checks the types of the Node side, the page and the tests. Node runs the .ts files directly, so
// this is the only place types are checked; nothing is built.
//
// TypeScript and the Node types are tooling, not part of the app: they are pinned in tools/typecheck/package.json and its
// lockfile and installed into tools/typecheck/node_modules (not shared) the first time, or when the pin changes.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const here = import.meta.dirname, root = path.join(here, "..", "..");
const PROJECTS = ["tsconfig.json", "ui/tsconfig.json", "tests/tsconfig.json"];

const pinned = JSON.parse(readFileSync(path.join(here, "package.json"), "utf8")).devDependencies as Record<string, string>;
const installed = (name: string) => {
  const file = path.join(here, "node_modules", name, "package.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).version : null;
};
if (Object.entries(pinned).some(([name, version]) => installed(name) !== version)) {
  console.log("Installing the pinned TypeScript into tools/typecheck/node_modules…");
  // npm is a .cmd file on Windows, which only a shell can start.
  execFileSync("npm", ["ci", "--no-audit", "--no-fund", "--loglevel=error"], { cwd: here, stdio: "inherit", shell: process.platform === "win32" });
}

const tsc = path.join(here, "node_modules", "typescript", "bin", "tsc");
let failed = false;
for (const project of PROJECTS) {
  try {
    execFileSync(process.execPath, [tsc, "-p", path.join(root, project)], { cwd: root, stdio: "inherit" });
    console.log(`✔ ${project}`);
  } catch {
    console.log(`✖ ${project}`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
