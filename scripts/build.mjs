// Build the application into dist/ (main process, preloads, the files view) and gather what it carries into
// build/: the engine (from SCHOLAY_ENGINE_DIR, a built engine's folder; by default ../workbench/dist/plugin, the
// public main repository built beside this one) and the panel (vendor/panel/dist, the package workbench-web
// packs, copied in by `npm run sync:panel`; SCHOLAY_PANEL_DIR names another built panel's folder). Neither is
// changed; both are copied.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
fs.rmSync(dist, { recursive: true, force: true });

const common = { bundle: true, sourcemap: true, logLevel: "warning", legalComments: "none" };
await build({
  ...common,
  entryPoints: { main: "src/main/main.ts", "panel-preload": "src/preload/panel-preload.ts", "files-preload": "src/preload/files-preload.ts" },
  absWorkingDir: root,
  outdir: dist,
  outExtension: { ".js": ".cjs" },
  platform: "node",
  format: "cjs",
  target: "node24",
  external: ["electron"],
});
await build({
  ...common,
  entryPoints: { "files/files": "src/files/files.ts" },
  absWorkingDir: root,
  outdir: dist,
  platform: "browser",
  format: "iife",
  target: "chrome140",
});
for (const f of ["index.html", "files.css"]) fs.copyFileSync(path.join(root, "src/files", f), path.join(dist, "files", f));

// What the application carries: a built engine and a built panel.
const carried = path.join(root, "build");
const engineDir = path.resolve(root, process.env.SCHOLAY_ENGINE_DIR ?? "../workbench/dist/plugin");
const panelDir = path.resolve(root, process.env.SCHOLAY_PANEL_DIR ?? "vendor/panel/dist");
fs.rmSync(carried, { recursive: true, force: true });
if (!fs.existsSync(path.join(engineDir, "engine.mjs"))) {
  console.error(`No built engine at ${engineDir} (set SCHOLAY_ENGINE_DIR)`);
  process.exit(1);
}
// The Obsidian plugin's files in a built engine's folder are left out.
const pluginOnly = new Set(["main.js", "manifest.json", "styles.css"]);
fs.cpSync(engineDir, path.join(carried, "engine"), { recursive: true, filter: (src) => !(path.dirname(src) === engineDir && pluginOnly.has(path.basename(src))) });
if (fs.existsSync(path.join(panelDir, "index.html"))) {
  // The page the served door serves, and the licences of what its bundle holds; not the VS Code webview build.
  const webviewOnly = (rel) => rel === "webview" || rel.startsWith(`webview${path.sep}`) || rel.startsWith("webview-html");
  fs.cpSync(panelDir, path.join(carried, "panel"), { recursive: true, filter: (src) => !webviewOnly(path.relative(panelDir, src)) });
  console.log(`panel from ${panelDir}`);
} else {
  // An application without its panel would show only what a door opened elsewhere serves: never build one.
  console.error(`No built panel at ${panelDir} (run npm run sync:panel, or set SCHOLAY_PANEL_DIR)`);
  process.exit(1);
}
console.log(`engine from ${engineDir}`);
