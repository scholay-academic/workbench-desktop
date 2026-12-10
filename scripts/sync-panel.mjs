// Copies the built panel, the package `@scholay-workbench/panel` that workbench-web's `npm run pack:panel` makes,
// into `vendor/panel/`, which `package.json` depends on as `file:vendor/panel`. The application carries its
// `dist/` (index.html, app.js, app.css and their licences) and has the engine's served door serve it
// (`engine.serve` with that folder; docs/decisions.md, 2). It moves to a published package once there is one.
//
//   npm run sync:panel -- <scholay-workbench-panel-<version>.tgz, or an unpacked package folder> --source <workbench-web checkout>
//
// The package is taken as it is: nothing in it is changed. A package whose name is not @scholay-workbench/panel, or
// that holds no dist/index.html, is refused. VENDORED.txt records the tarball's SHA-256 and the commit the
// workbench-web checkout it was packed in stood at (`--source`, required; a checkout with uncommitted changes is
// refused), so a later copy can be compared with the pack and the sources it came from.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const at = args.indexOf("--source");
const sourceCheckout = at >= 0 ? args[at + 1] : null;
const given = args.filter((_, i) => i !== at && i !== at + 1)[0];
if (!given || !sourceCheckout) {
  console.error("Give the panel's package (the .tgz from workbench-web's `npm run pack:panel`, or an unpacked package folder) and --source <the workbench-web checkout it was packed in>.");
  process.exit(1);
}
const git = (...a) => execFileSync("git", ["-C", path.resolve(sourceCheckout), ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
let commit = "";
let dirty = "";
try {
  commit = git("rev-parse", "HEAD");
  dirty = git("status", "--porcelain", "--untracked-files=no");
} catch {
  console.error(`${sourceCheckout} is not a git checkout`);
  process.exit(1);
}
if (dirty) {
  console.error(`${sourceCheckout} has uncommitted changes; pack the panel from a clean checkout so its commit says what it holds.`);
  process.exit(1);
}
const source = path.resolve(given);
if (!fs.existsSync(source)) {
  console.error(`Nothing at ${source}`);
  process.exit(1);
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "scholay-panel-"));
try {
  let pkgDir = source;
  let digest = null;
  if (fs.statSync(source).isFile()) {
    digest = createHash("sha256").update(fs.readFileSync(source)).digest("hex");
    execFileSync("tar", ["-xzf", source, "-C", temp], { stdio: "inherit" });
    pkgDir = path.join(temp, "package");
  }
  const manifestFile = path.join(pkgDir, "package.json");
  const pkg = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, "utf8")) : {};
  if (pkg.name !== "@scholay-workbench/panel") {
    console.error(`${source} holds ${pkg.name ?? "no package"}, not @scholay-workbench/panel`);
    process.exit(1);
  }
  if (!fs.existsSync(path.join(pkgDir, "dist", "index.html"))) {
    console.error(`${source} holds no dist/index.html`);
    process.exit(1);
  }
  const to = path.join(root, "vendor", "panel");
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(pkgDir, to, { recursive: true });
  fs.writeFileSync(
    path.join(to, "VENDORED.txt"),
    [
      `@scholay-workbench/panel ${pkg.version}, from workbench-web (${String(pkg.repository?.url ?? "").replace(/^git\+/, "")}),`,
      `copied as packed by its scripts/pack.mjs, by scripts/sync-panel.mjs. Nothing in it was changed.`,
      `Packed in a workbench-web checkout at commit ${commit} (no uncommitted changes).`,
      digest ? `Tarball SHA-256: ${digest}` : "Copied from an unpacked package folder (no tarball digest).",
      "",
    ].join("\n"),
  );
  console.log(`vendor/panel: ${pkg.name} ${pkg.version} from ${commit.slice(0, 7)}${digest ? `, tarball sha256 ${digest.slice(0, 12)}…` : ""}`);
  console.log("Run npm install so node_modules links the new copy.");
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
