// Run the built application on a fresh temporary data folder (or SCHOLAY_DATA_DIR when set), and stop the engine
// it used when the application quits. The default data folder is never used here.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electron = createRequire(path.join(root, "package.json"))("electron");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "scholay-desktop-dev-"));
const data = process.env.SCHOLAY_DATA_DIR ?? path.join(temp, "data");
const profile = path.join(temp, "profile");
console.log(`data folder: ${data}\nprofile: ${profile}`);
const child = spawn(electron, [".", "--data-dir", data, "--profile-dir", profile, ...process.argv.slice(2)], { cwd: root, stdio: "inherit" });
child.on("exit", (code) => {
  try {
    const lock = JSON.parse(fs.readFileSync(path.join(data, "engine.lock"), "utf8"));
    if (!process.env.SCHOLAY_DATA_DIR) process.kill(lock.pid, "SIGTERM");
  } catch {}
  process.exit(code ?? 0);
});
