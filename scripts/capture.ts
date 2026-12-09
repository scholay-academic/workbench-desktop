// Launch the built application once on a temporary data folder and write a picture of its window, taken with the
// window's own capturePage (never a picture of the screen): npm run capture -- <folder for the pictures> [locale...]
// With SCHOLAY_APP=<a packaged application's executable>, that application is launched instead of `electron .`.
//
// An engine is started on the temporary folder first and given a sample project (through door 1, as any client),
// so the application attaches to a running engine, opens the served door and shows the project's files. Every
// process started here is stopped at the end, and the temporary folders are removed.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { EngineLink, readLock } from "../src/main/engine-link.ts";

const out = path.resolve(process.argv[2] ?? "captures");
const locales = process.argv.slice(3).length ? process.argv.slice(3) : ["en"];
const root = process.cwd();
const electron = createRequire(path.join(root, "package.json"))("electron") as unknown as string;
const scratch = fs.mkdtempSync(path.join(process.env.SCHOLAY_TEST_TMP ?? os.tmpdir(), "desktop-capture-"));
const data = path.join(scratch, "data");
const enginePath = path.join(root, "build", "engine", "engine.mjs");

const seed = new EngineLink({
  dataDir: data,
  enginePath,
  runtime: { command: electron, env: { ELECTRON_RUN_AS_NODE: "1" } },
  host: {},
  name: "capture-seed",
  logFile: path.join(scratch, "engine.log"),
  env: { SCHOLAY_IDLE_MS: "20000", SCHOLAY_LIBRARY_ROOT: path.join(scratch, "Library") },
});
async function main() {
let pid: number | undefined;
try {
  await seed.connect();
  pid = readLock(data)?.pid;
  const project = await seed.call<{ id: string; root: string }>("projects.create", { name: "Sample project", folder: path.join(scratch, "projects", "sample") });
  fs.writeFileSync(path.join(project.root, "notes", "reading.md"), "# Reading notes\n\nWhat to read next.\n");
  await seed.close();

  for (const locale of locales) {
    const file = path.join(out, `desktop-${process.env.SCHOLAY_APP ? "packaged-" : ""}${locale}.png`);
    // SCHOLAY_APP: a packaged application's executable, checked the same way.
    const app = process.env.SCHOLAY_APP;
    const r = spawnSync(app ?? electron, [...(app ? [] : ["."]), "--data-dir", data, "--profile-dir", path.join(scratch, `profile-${locale}`), "--locale", locale, "--capture", file], {
      cwd: root,
      encoding: "utf8",
      timeout: 60_000,
      env: { ...process.env, SCHOLAY_LIBRARY_ROOT: path.join(scratch, "Library") },
    });
    process.stdout.write(r.stdout);
    if (r.status !== 0 || !fs.existsSync(file)) {
      process.stderr.write(r.stderr);
      throw new Error(`the application did not write ${file} (exit ${r.status})`);
    }
    if (readLock(data)?.pid !== pid) throw new Error("the application started a second engine instead of attaching");
  }
  if (fs.existsSync(path.join(data, "serve.json"))) throw new Error("the served door the application opened is still open after it quit");
} finally {
  const running = readLock(data)?.pid ?? pid;
  if (running) {
    try {
      process.kill(running, "SIGTERM");
    } catch {}
  }
  await new Promise((r) => setTimeout(r, 500));
  fs.rmSync(scratch, { recursive: true, force: true });
}
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
