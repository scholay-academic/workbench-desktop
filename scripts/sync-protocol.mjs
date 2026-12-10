// Rebuilds the protocol package of the main repository (`packages/protocol`) and copies the built package into
// `vendor/protocol/`, which `package.json` depends on as `file:vendor/protocol`. The application takes the
// protocol from here until `@scholay-workbench/protocol` is published; then the dependency moves to the published
// package and this folder goes. esbuild bundles it into the main process, so nothing of it ships as a module.
//
//   npm run sync:protocol -- <the public workbench checkout, or its packages/protocol>
//
// The path must be a checkout of the public repository, github.com/scholay-workbench/workbench: this repository is
// public, and what it holds is made from public sources only. A checkout none of whose git remotes is that
// repository is refused.
//
// The build uses this repository's TypeScript, writes to a temporary folder (not the main repository's own
// dist/), and copies dist/, package.json (without its build scripts: the vendored copy has no sources) and
// README.md, with a LICENSE that says where it came from. The same as workbench-web's scripts/sync-protocol.mjs.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const given = process.argv[2];
if (!given) {
  console.error("Give the path of the public workbench checkout (or of its packages/protocol).");
  process.exit(1);
}
const from = [path.resolve(given, "packages/protocol"), path.resolve(given)].find(
  (d) => fs.existsSync(path.join(d, "package.json")) && fs.existsSync(path.join(d, "tsconfig.json")),
);
if (!from) {
  console.error(`No protocol package (package.json and tsconfig.json) under ${given}`);
  process.exit(1);
}
const git = (...a) => execFileSync("git", ["-C", from, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
let remotes = [];
let commit = "";
try {
  remotes = git("remote", "-v").split("\n").map((l) => l.split(/\s+/)[1]).filter(Boolean);
  commit = git("rev-parse", "HEAD");
} catch {
  // Not a git checkout: refused below.
}
const publicRepo = /^(?:git@github\.com:|ssh:\/\/git@github\.com\/|https:\/\/github\.com\/)scholay-workbench\/workbench(?:\.git)?\/?$/;
if (!remotes.some((r) => publicRepo.test(r))) {
  console.error(`${from} is not a checkout of the public repository github.com/scholay-workbench/workbench (its remotes: ${[...new Set(remotes)].join(", ") || "none"}). Give the public checkout.`);
  process.exit(1);
}
const pkg = JSON.parse(fs.readFileSync(path.join(from, "package.json"), "utf8"));
if (pkg.name !== "@scholay-workbench/protocol") {
  console.error(`${from} holds ${pkg.name}, not @scholay-workbench/protocol`);
  process.exit(1);
}

const built = fs.mkdtempSync(path.join(os.tmpdir(), "scholay-protocol-"));
try {
  const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
  execFileSync(
    process.execPath,
    [tsc, "-p", path.join(from, "tsconfig.json"), "--outDir", built, "--typeRoots", path.join(root, "node_modules", "@types")],
    { stdio: "inherit" },
  );

  const to = path.join(root, "vendor", "protocol");
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  fs.cpSync(built, path.join(to, "dist"), { recursive: true });
  delete pkg.scripts;
  delete pkg.devDependencies;
  fs.writeFileSync(path.join(to, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
  fs.copyFileSync(path.join(from, "README.md"), path.join(to, "README.md"));

  const licenceFile = [path.join(from, "LICENSE"), path.join(from, "..", "..", "LICENSE")].find((f) => fs.existsSync(f));
  const licence = licenceFile ? fs.readFileSync(licenceFile, "utf8") : "";
  fs.writeFileSync(
    path.join(to, "LICENSE"),
    [
      `This folder is @scholay-workbench/protocol ${pkg.version}, built from packages/protocol of`,
      `https://github.com/scholay-workbench/workbench${commit ? ` (commit ${commit})` : ""} by scripts/sync-protocol.mjs.`,
      "It is that repository's work, under its licence:",
      "",
      licence.trim() || "MIT (see the main repository's LICENSE).",
      "",
    ].join("\n"),
  );
  fs.writeFileSync(
    path.join(to, "VENDORED.txt"),
    [
      `@scholay-workbench/protocol ${pkg.version}, built from packages/protocol of https://github.com/scholay-workbench/workbench`,
      `at commit ${commit}${git("status", "--porcelain", "--untracked-files=no", ".") ? " (with uncommitted changes in packages/protocol)" : ""}, by scripts/sync-protocol.mjs.`,
      "",
    ].join("\n"),
  );
  const files = fs.readdirSync(path.join(to, "dist")).length;
  console.log(`vendor/protocol: ${pkg.name} ${pkg.version}, ${files} files in dist/, from ${from}${commit ? ` at ${commit.slice(0, 7)}` : ""}`);
  console.log("Run npm install so node_modules links the new copy.");
} finally {
  fs.rmSync(built, { recursive: true, force: true });
}
