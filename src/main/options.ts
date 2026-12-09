/**
 * Where the application finds what it needs: the data folder, its own profile, the engine and the panel.
 *
 * The default data folder is used only when the person runs the application for real and names none. Every
 * test and check names a temporary one, by `--data-dir <folder>` or `SCHOLAY_DATA_DIR`. The application's own
 * profile (Electron's user data: window state, caches) is never the data folder.
 */
import os from "node:os";
import path from "node:path";

export type Options = {
  dataDir: string;
  /** The data folder was named (flag or environment), not taken by default. */
  dataDirNamed: boolean;
  /** Electron's user data folder for this application. */
  profileDir: string;
  /** The engine's entry (`engine.mjs`). */
  enginePath: string;
  /** The built panel's folder (index.html, app.js, app.css), or null when there is none. */
  panelDir: string | null;
  /** A Node executable to run the engine with instead of the application's own. */
  nodePath: string | null;
  /** Write a picture of the window to this file once it has loaded, then quit (checks only). */
  capture: string | null;
  /** The interface language, instead of the system's (checks only). */
  locale: string | null;
  /**
   * Steps a check takes in the panel after the first picture (a JSON file; src/main/capture.ts). Unpackaged builds
   * only: the steps click in the panel's page.
   */
  capturePlan: string | null;
  /**
   * A folder where the system's dialogs and file manager are replaced by a recorder: every call is written to
   * `host-calls.jsonl` there and answered from `answers.json` (src/main/recorder.ts). Unpackaged builds only.
   */
  recordHost: string | null;
  /** Development-only options given to a packaged application, and so not used. */
  ignored: string[];
};

export type Place = { platform: NodeJS.Platform; home: string; env: Record<string, string | undefined> };

/**
 * The engine's default data folder on this system. It is the engine's convention (`dataDirOf` in the main
 * repository's `packages/core/platform.ts`), repeated here only so the application can find the lock of an
 * engine that already runs.
 */
export function defaultDataDir(p: Place): string {
  if (p.platform === "darwin") return path.join(p.home, "Library", "Application Support", "Scholay Workbench");
  if (p.platform === "win32") return path.join(p.env.APPDATA ?? path.join(p.home, "AppData", "Roaming"), "Scholay Workbench");
  return path.join(p.env.XDG_DATA_HOME ?? path.join(p.home, ".local", "share"), "scholay-workbench");
}

/** The application's own profile, beside but never inside the engine's data folder. */
export function defaultProfileDir(p: Place): string {
  if (p.platform === "darwin") return path.join(p.home, "Library", "Application Support", "Scholay Workbench Desktop");
  if (p.platform === "win32") return path.join(p.env.APPDATA ?? path.join(p.home, "AppData", "Roaming"), "Scholay Workbench Desktop");
  return path.join(p.env.XDG_CONFIG_HOME ?? path.join(p.home, ".config"), "scholay-workbench-desktop");
}

/**
 * Read the options from the command line and the environment; `resources` is where the engine and panel ship.
 *
 * `developer` is true only for an unpackaged build (`app.isPackaged` false). Only then may the engine's script,
 * the Node it runs on and the panel's folder be replaced (`--engine`, `--node`, `--panel` and `SCHOLAY_ENGINE`,
 * `SCHOLAY_NODE`, `SCHOLAY_PANEL`), and may a check script the panel or record the host functions
 * (`--capture-plan`, `--record-host`): a packaged application runs only what it carries, so no flag or environment
 * variable can make it run another program under its identity or serve other pages in its window; such options
 * are ignored and listed in `ignored`. The data
 * folder, the profile, the language and a check's picture may be named in either.
 */
export function readOptions(argv: string[], place: Place, resources: { engine: string; panel: string | null }, developer = false): Options {
  const flag = (name: string) => {
    const i = argv.indexOf(name);
    if (i < 0) return null;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) throw new Error(`${name} needs a value`);
    return v;
  };
  const env = place.env;
  const ignored: string[] = [];
  const dev = (name: string, variable: string) => {
    const v = flag(name) ?? env[variable] ?? null;
    if (v !== null && !developer) {
      ignored.push(name);
      return null;
    }
    return v;
  };
  const named = flag("--data-dir") ?? env.SCHOLAY_DATA_DIR ?? null;
  const dataDir = path.resolve(named ?? defaultDataDir(place));
  const profileDir = path.resolve(flag("--profile-dir") ?? env.SCHOLAY_DESKTOP_PROFILE ?? defaultProfileDir(place));
  const inside = (a: string, b: string) => a === b || a.startsWith(b + path.sep);
  if (inside(profileDir, dataDir) || inside(dataDir, profileDir))
    throw new Error("The application's profile and the data folder must be apart");
  return {
    dataDir,
    dataDirNamed: named !== null,
    profileDir,
    enginePath: path.resolve(dev("--engine", "SCHOLAY_ENGINE") ?? resources.engine),
    panelDir: dev("--panel", "SCHOLAY_PANEL") ?? resources.panel,
    nodePath: dev("--node", "SCHOLAY_NODE"),
    capture: flag("--capture"),
    locale: flag("--locale") ?? env.SCHOLAY_LOCALE ?? null,
    capturePlan: dev("--capture-plan", "SCHOLAY_CAPTURE_PLAN"),
    recordHost: dev("--record-host", "SCHOLAY_RECORD_HOST"),
    ignored,
  };
}

export const placeOfProcess = (): Place => ({ platform: process.platform, home: os.homedir(), env: process.env });
