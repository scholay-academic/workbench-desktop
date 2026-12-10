// Launch the built application once on a temporary data folder and write a picture of its window, taken with the
// window's own capturePage (never a picture of the screen): npm run capture -- <folder for the pictures> [locale...]
// With SCHOLAY_APP=<a packaged application's executable>, that application is launched instead of `electron .`.
//
// An engine is started on the temporary folder first and given a sample paper with a Markdown chapter (through
// door 1, as any client), so the application attaches to a running engine, opens the served door and shows the
// project's files. Every process started here is stopped at the end, and the temporary folders are removed.
//
// From source (no SCHOLAY_APP), the first language's launch also takes steps in the panel (--capture-plan) with the
// system's dialogs replaced by a recorder (--record-host): the Projects page, the chapter open in the editor, and
// "Import files…" in the library, where the engine's pickFiles on the panel's connection reaches the application's
// handler through window.scholayHost, the main process finds it waiting with host.pending, and the recorder answers
// with a file. The recorder's log is checked and kept beside the pictures (host-calls.jsonl). A packaged application
// ignores both options, so it gives only the first picture; every launch, packaged or not, checks that the page has
// scholayHost's six host functions and that a forged open from the page is refused.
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
  env: { SCHOLAY_IDLE_MS: "20000", SCHOLAY_LIBRARY_ROOT: path.join(scratch, "Library"), SCHOLAY_PROJECTS_ROOT: path.join(scratch, "projects") },
});
async function main() {
let pid: number | undefined;
try {
  await seed.connect();
  pid = readLock(data)?.pid;
  const project = await seed.call<{ id: string; root: string }>("projects.create", { name: "Sample paper", genre: "paper", folder: path.join(scratch, "projects", "sample") });
  fs.mkdirSync(path.join(project.root, "notes"), { recursive: true });
  fs.writeFileSync(path.join(project.root, "notes", "reading.md"), "# Reading notes\n\nWhat to read next.\n");
  const chapter = (await seed.call<{ chapters: { path: string }[] }>("manuscript.overview", { projectId: project.id })).chapters[0];
  fs.writeFileSync(path.join(project.root, chapter.path), "# Introduction\n\nA chapter opened in the desktop application's editor.\n");
  await seed.call("manuscript.record", { projectId: project.id });
  await seed.close();

  // What the recorder answers when the engine asks for files, and the steps taken in the panel.
  const recordDir = path.join(scratch, "recorder");
  fs.mkdirSync(recordDir, { recursive: true });
  const picked = path.join(scratch, "recorder-picked.pdf");
  writePdf(picked, "Picked by the recorder");
  fs.writeFileSync(path.join(recordDir, "answers.json"), JSON.stringify({ pickFiles: [picked] }));
  const plan = path.join(scratch, "plan.json");
  fs.writeFileSync(
    plan,
    JSON.stringify([
      { route: "#/projects" },
      { waitText: "Sample paper" },
      { sleep: 500 },
      { shot: path.join(out, "desktop-projects.png") },
      { route: `#/editor?project=${project.id}&chapter=${encodeURIComponent(chapter.path)}` },
      { waitFor: ".scholay-editor .cm-content" },
      { waitText: "A chapter opened in the desktop application's editor." },
      { sleep: 500 },
      { probe: ".scholay-editor .cm-content" },
      { shot: path.join(out, "desktop-editor.png") },
      { route: "#/library" },
      { waitFor: '[aria-label="Import files…"]' },
      { click: '[aria-label="Import files…"]' },
      { waitText: "recorder-picked" },
      { sleep: 500 },
      { shot: path.join(out, "desktop-host-request.png") },
    ]),
  );

  for (const locale of locales) {
    const file = path.join(out, `desktop-${process.env.SCHOLAY_APP ? "packaged-" : ""}${locale}.png`);
    // SCHOLAY_APP: a packaged application's executable, checked the same way.
    const app = process.env.SCHOLAY_APP;
    const steps = !app && locale === locales[0] ? ["--capture-plan", plan, "--record-host", recordDir] : [];
    const r = spawnSync(app ?? electron, [...(app ? [] : ["."]), "--data-dir", data, "--profile-dir", path.join(scratch, `profile-${locale}`), "--locale", locale, "--capture", file, ...steps], {
      cwd: root,
      encoding: "utf8",
      timeout: 120_000,
      env: { ...process.env, SCHOLAY_LIBRARY_ROOT: path.join(scratch, "Library"), SCHOLAY_PROJECTS_ROOT: path.join(scratch, "projects") },
    });
    process.stdout.write(r.stdout);
    if (r.status !== 0 || !fs.existsSync(file)) {
      process.stderr.write(r.stderr);
      throw new Error(`the application did not write ${file} (exit ${r.status})`);
    }
    // What the page could reach: the six host functions and sessionToken, nothing else; the forged open refused.
    const report = r.stdout.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((j) => j && j.captured === file);
    const page = report?.page;
    const expected = ["confirm", "open", "openVault", "pickFiles", "pickSavePath", "reveal", "sessionToken"];
    if (!page || JSON.stringify(page.scholayHost) !== JSON.stringify(expected) || page.injectedRan || page.require !== "undefined")
      throw new Error(`the panel's page is not as expected: ${JSON.stringify(page)}`);
    if (typeof page.forged !== "string" || page.forged === "answered") throw new Error(`a forged open from the page was not refused: ${page.forged}`);
    if (readLock(data)?.pid !== pid) throw new Error("the application started a second engine instead of attaching");
    if (steps.length) {
      // The engine's pickFiles reached the application's handler through the panel, and the recorder answered it.
      const log = fs.readFileSync(path.join(recordDir, "host-calls.jsonl"), "utf8");
      fs.copyFileSync(path.join(recordDir, "host-calls.jsonl"), path.join(out, "host-calls.jsonl"));
      const entries = log.trim().split("\n").map((l) => JSON.parse(l));
      const panel = entries.filter((e) => e.panel === "pickFiles");
      const dialog = entries.filter((e) => e.native === "showOpenDialog");
      if (panel.length !== 1 || !panel[0].answered || panel[0].request?.key !== "given" || dialog.length !== 1)
        throw new Error(`the panel's pickFiles did not reach the recorder: ${log}`);
      // The forged call the window's check made (an open on a connection the engine does not know) was refused.
      const forged = entries.find((e) => e.panel === "open");
      if (!forged || forged.answered || forged.refused !== "refused" || entries.some((e) => e.native === "openPath"))
        throw new Error(`a forged open was not refused: ${log}`);
      console.log(JSON.stringify({ hostRequest: { panel, dialog, forged } }));
    }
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

/** A one-page PDF, for the recorder to pick. */
function writePdf(file: string, title: string) {
  const text = `BT /F1 18 Tf 72 720 Td (${title}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [4 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = Buffer.byteLength(pdf);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  fs.writeFileSync(file, pdf);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
