/**
 * The application's link to the engine: the one engine for its data folder, found through the lock the engine
 * writes there (`engine.lock`) or started when there is none, and reached over door 1 with the token in that
 * lock. Through door 1 it opens the served door for the panel (`engine.serve`) when no door listens, and reads
 * the served door's own token from `serve.json`. It holds no rule: it calls operations by name and answers the
 * engine's host requests with the handlers it is given.
 *
 * Nothing here imports Electron, so the same code runs under Node in the tests, against a real engine.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { EngineEvent, EngineLock, HostHandlers, ServeLock } from "@scholay-workbench/protocol";
import { EngineClient } from "@scholay-workbench/protocol/socket";

/** How the engine's JavaScript is run: a Node executable, its leading arguments and its environment. */
export type Runtime = { command: string; args?: string[]; env?: Record<string, string> };

export type LinkOptions = {
  /** The data folder: one engine per folder. */
  dataDir: string;
  /** The engine's entry, `engine.mjs` of a built engine. */
  enginePath: string;
  runtime: Runtime;
  /** The host functions this application answers. */
  host: HostHandlers;
  /** The name this client gives the engine (`engine.connections`). */
  name?: string;
  /** Where the engine's output goes when this application starts it; never the data folder. */
  logFile: string;
  /** Extra environment for an engine this application starts (a test's short idle time). */
  env?: Record<string, string>;
  /** How long to wait for a started engine's lock. */
  startTimeoutMs?: number;
};

/** The served door as this application uses it. */
export type Door = {
  url: string;
  origin: string;
  token: string;
  /** This application opened the door, so it closes it when it quits. */
  openedHere: boolean;
  /** The folder of static files the door serves, as the engine reports it; null when it serves none. */
  staticDir: string | null;
};

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e: any) {
    return e?.code === "EPERM";
  }
};

/** The running engine's lock, or null when none runs for the folder (no lock, or its process is gone). */
export function readLock(dataDir: string): EngineLock | null {
  try {
    const lock = JSON.parse(fs.readFileSync(path.join(dataDir, "engine.lock"), "utf8")) as EngineLock;
    return typeof lock.port === "number" && typeof lock.token === "string" && alive(lock.pid) ? lock : null;
  } catch {
    return null;
  }
}

/** The served door's record, or null when no door listens. */
export function readServe(dataDir: string): ServeLock | null {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(dataDir, "serve.json"), "utf8")) as ServeLock;
    return typeof s.url === "string" && typeof s.token === "string" && alive(s.pid) ? s : null;
  } catch {
    return null;
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Start an engine for the folder and wait for its lock. Another client may start one at the same moment: the
 * engine itself refuses a second one for a folder, and the lock then names the one that runs.
 */
export async function startEngine(o: Pick<LinkOptions, "dataDir" | "enginePath" | "runtime" | "logFile" | "env" | "startTimeoutMs">): Promise<{ lock: EngineLock; pid: number }> {
  fs.mkdirSync(o.dataDir, { recursive: true });
  fs.mkdirSync(path.dirname(o.logFile), { recursive: true });
  const log = fs.openSync(o.logFile, "a");
  const child = spawn(
    o.runtime.command,
    [...(o.runtime.args ?? []), "--experimental-sqlite", "--no-warnings=ExperimentalWarning", o.enginePath, o.dataDir],
    {
      detached: true,
      // On Windows a detached process gets a console window of its own: the engine runs with none shown.
      windowsHide: true,
      stdio: ["ignore", log, log],
      env: { ...process.env, ...o.runtime.env, ...o.env },
    },
  );
  fs.closeSync(log);
  let exited: number | null | undefined;
  let failed: Error | null = null;
  child.on("exit", (code) => (exited = code));
  child.on("error", (e) => (failed = e));
  child.unref();
  const until = Date.now() + (o.startTimeoutMs ?? 15_000);
  while (Date.now() < until) {
    const lock = readLock(o.dataDir);
    if (lock) return { lock, pid: child.pid ?? lock.pid };
    if (failed) throw failed;
    if (exited !== undefined) {
      const lockAfter = readLock(o.dataDir);
      if (lockAfter) return { lock: lockAfter, pid: lockAfter.pid };
      throw new Error(lastLines(o.logFile) || `The engine exited with code ${exited}`);
    }
    await wait(100);
  }
  throw new Error(lastLines(o.logFile) || "The engine did not start within 15 seconds");
}

function lastLines(file: string) {
  try {
    return fs.readFileSync(file, "utf8").trim().split("\n").slice(-12).join("\n");
  } catch {
    return "";
  }
}

export class EngineLink {
  private client: EngineClient | null = null;
  private listeners = new Set<(event: EngineEvent) => void>();
  private closedListeners = new Set<() => void>();
  /** What the engine said of itself at `initialize`. */
  info: any = null;
  /** The engine was started by this application (it still stops by itself once no client is connected). */
  startedHere = false;
  door: Door | null = null;

  constructor(private readonly o: LinkOptions) {}

  get dataDir() {
    return this.o.dataDir;
  }

  /** Find the running engine or start one, and connect over door 1. */
  async connect(): Promise<this> {
    if (this.client) return this;
    let lock = readLock(this.o.dataDir);
    if (!lock) {
      lock = (await startEngine(this.o)).lock;
      this.startedHere = true;
    }
    const { client, engine } = await EngineClient.connect(lock.port, lock.token, this.o.host, this.o.name ?? "desktop");
    this.info = engine;
    client.onEvent((e) => {
      for (const l of this.listeners) l(e);
    });
    client.onClose(() => {
      if (this.client !== client) return;
      // The engine is gone: its door went with it.
      this.client = null;
      this.door = null;
      for (const l of this.closedListeners) l();
    });
    this.client = client;
    return this;
  }

  /**
   * The served door for the panel. When a door listens already (opened by another shell or by hand), it is
   * used as it is, whatever it serves; otherwise it is opened here with the panel's folder (or none, when this
   * application carries no built panel: the door then answers "Not found" at its root).
   */
  async openDoor(panelDir: string | null): Promise<Door> {
    const state = await this.call<{ listening: boolean; url?: string; staticDir?: string | null }>("engine.serveState");
    let openedHere = false;
    let staticDir = state.staticDir ?? null;
    if (!state.listening) {
      const opened = await this.call<{ listening: boolean; url?: string; staticDir?: string | null }>("engine.serve", {
        ...(panelDir ? { staticDir: panelDir } : {}),
      });
      openedHere = true;
      staticDir = opened.staticDir ?? null;
    }
    const serve = readServe(this.o.dataDir);
    if (!serve) throw new Error("The served door listens but serve.json cannot be read");
    const origin = new URL(serve.url).origin;
    this.door = { url: serve.url, origin, token: serve.token, openedHere, staticDir };
    return this.door;
  }

  /** Call an operation on the open connection. It never connects or starts an engine by itself. */
  async call<T = any>(method: string, params: unknown = {}): Promise<T> {
    if (!this.client) throw new Error("The engine could not be reached");
    return this.client.call<T>(method, params);
  }

  onEvent(fn: (event: EngineEvent) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onClose(fn: () => void) {
    this.closedListeners.add(fn);
    return () => this.closedListeners.delete(fn);
  }

  /** Close the served door if it was opened here, then door 1. The engine stops by itself once idle. */
  async close() {
    if (this.door?.openedHere && this.client) {
      try {
        await this.client.call("engine.serveStop");
      } catch {
        // The engine may be gone already.
      }
    }
    this.door = null;
    this.client?.close();
    this.client = null;
  }
}
