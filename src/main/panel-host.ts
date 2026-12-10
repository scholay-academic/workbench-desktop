/**
 * The panel's host requests, answered by the application's own handlers only when the engine says it is waiting
 * for them (docs/decisions.md, 4).
 *
 * The panel calls `window.scholayHost.<name>(params, request)` (workbench-web docs/embedding.md), where `request` is
 * `{ id, name, connection, key }`: the JSON-RPC id of the host request the engine sent on the panel's connection, its
 * name, the id the engine recorded that connection under, and the key the engine gave that connection in
 * `initialize` (protocol 1.1). Any script in the panel's page can make the same call with values of its choosing, and
 * the engine's ids are predictable, so the page's word is not taken.
 *
 * Instead the main process asks the engine, over its own door 1 connection, with `host.pending { connection, key }`
 * which host requests wait on that connection. The engine refuses a wrong key and an unknown connection alike. The
 * call is carried out only when exactly one waiting request has the page's id and name, only once, and **with the
 * params `host.pending` gave, never the page's**: so the engine stays the only one that decides what is picked,
 * confirmed, opened or shown, and an `open` or `reveal` names the path the engine checked (no program: protocol
 * README, "No program is opened or shown").
 *
 * What the page can still do: answer a request the engine is waiting on, through the system's dialog or on the
 * engine's own path, which is what the engine asked for. Its word on which connection is its own stays its word: a
 * script that opens a connection of its own with the door's token can pass that connection and its key, but then
 * every request it can name is one the engine really sent, for an operation the engine ran and checked. `open`,
 * `reveal` and `openVault` are further held to the engine's own folders (`insideAny`).
 *
 * Kept free of Electron so it is tested in Node, against a real engine.
 */
import fs from "node:fs";
import path from "node:path";
import { hostHandlers, hostNames, type HostOptions, type Native } from "./host.ts";
import type { MessageVars } from "./i18n.ts";

export type HostName = (typeof hostNames)[number];

/** A host request the engine lists as waiting (`host.pending`'s output). */
export type Pending = { id: string; name: HostName; params: Record<string, unknown>; connection: string; sentAt: number };

/** What the page said its call answers (`scholayHost.<name>(params, request)`'s second argument). */
export type PageRequest = { id?: unknown; name?: unknown; connection?: unknown; key?: unknown };

/** Why a call is not carried out: the page gave no usable request, the engine refused the key, or nothing waits. */
export type Refusal = "malformed" | "refused" | "not-waiting" | "busy" | "unreachable";

const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;

/**
 * Checks a page's call against the engine. `ask` is `host.pending` with `{ connection, key }` over the application's
 * own connection; it throws with `code` `refused` when the engine refuses the key, anything else when the engine
 * could not be asked.
 */
export class PanelHostCheck {
  /** The ids carried out, per connection, until the engine stops listing them; so each is carried out once. */
  private carried = new Map<string, Set<string>>();
  private asking = 0;
  /** At most this many checks are with the engine at once; more are refused at once (a page cannot pile them up). */
  static readonly maxChecks = 16;

  constructor(private ask: (connection: string, key: string) => Promise<Pending[]>) {}

  /** The waiting request the page's call answers, taken so it is carried out once; or why it is not. */
  async take(name: unknown, request: PageRequest | null | undefined): Promise<{ request: Pending } | { refused: Refusal; detail?: string }> {
    const r = request ?? {};
    if (typeof name !== "string" || !(hostNames as readonly string[]).includes(name)) return { refused: "malformed" };
    if (!text(r.id, 200) || !text(r.connection, 100) || !text(r.key, 200)) return { refused: "malformed" };
    if (r.name !== undefined && r.name !== null && r.name !== name) return { refused: "malformed" };
    if (this.asking >= PanelHostCheck.maxChecks) return { refused: "busy" };
    this.asking++;
    let pending: Pending[];
    try {
      pending = await this.ask(r.connection, r.key);
    } catch (e: any) {
      const code = e?.code ?? e?.data?.code;
      return code === "refused" ? { refused: "refused", detail: String(e?.message ?? e) } : { refused: "unreachable", detail: String(e?.message ?? e) };
    } finally {
      this.asking--;
    }
    if (!Array.isArray(pending)) return { refused: "unreachable" };
    // Forget what the engine no longer lists: those requests were answered (ids are not used twice on a connection).
    const listed = new Set(pending.filter((p) => p && p.connection === r.connection).map((p) => p.id));
    const done = this.carried.get(r.connection) ?? new Set<string>();
    for (const id of done) if (!listed.has(id)) done.delete(id);
    const matches = pending.filter((p) => p && p.connection === r.connection && p.id === r.id && p.name === name && !done.has(p.id));
    if (matches.length !== 1) {
      this.keep(r.connection, done);
      return { refused: "not-waiting" };
    }
    // Taken before any await, so a second call with the same id, checked meanwhile, finds it carried out.
    done.add(matches[0].id);
    this.keep(r.connection, done);
    return { request: matches[0] };
  }

  private keep(connection: string, done: Set<string>) {
    if (done.size) this.carried.set(connection, done);
    else this.carried.delete(connection);
  }
}

/**
 * Whether `file` lies in one of `roots` (or is one), compared after both are made absolute and normalised. The
 * caller resolves links first (`fs.realpathSync.native`), so a link inside a root that points out of it is not inside.
 */
export function insideAny(file: string, roots: readonly string[]): boolean {
  if (!path.isAbsolute(file)) return false;
  const f = path.resolve(file);
  return roots.some((r) => {
    if (!r || !path.isAbsolute(r)) return false;
    const root = path.resolve(r);
    return f === root || f.startsWith(root.endsWith(path.sep) ? root : root + path.sep);
  });
}

/** A path with every link followed, or null when nothing is there. */
export function realPathOrNull(p: string): string | null {
  try {
    // The system's own resolution, as the check before opening makes it (on Windows it also gives a short 8.3 name
    // its long form, so the two compare alike).
    return fs.realpathSync.native(p);
  } catch {
    return null;
  }
}

/**
 * The engine's folders, links followed: its data folder, its library folder and every project's folder, asked of
 * the engine (`engine.info`, `projects.list`) over the application's own connection.
 */
export async function engineFolders(call: (method: string) => Promise<any>): Promise<string[]> {
  const info = (await call("engine.info")) as { dataDir?: string; libraryRoot?: string };
  const projects = (await call("projects.list")) as { root?: string }[];
  return [info.dataDir ?? "", info.libraryRoot ?? "", ...projects.map((p) => p.root ?? "")]
    .map((r) => (r ? realPathOrNull(r) : null))
    .filter((r): r is string => !!r);
}

/**
 * Whether a path the engine named for the panel's `open`, `reveal` or `openVault` lies in the engine's data folder,
 * its library folder or a project's folder (`engineFolders`, asked at each call). Links are resolved first, so a
 * link in one of those folders that leads out of them is not inside. This is the application refusing more than the
 * engine does, never less: the engine has already refused a program (protocol README, "No program is opened or
 * shown"). The panel's route applies the same test again to the path the check before opening answers (host.ts,
 * `accept`), so a link swapped between the two is held to it too.
 */
export async function insideEngineFolders(file: string, call: (method: string) => Promise<any>, roots?: readonly string[]): Promise<boolean> {
  const target = realPathOrNull(file);
  if (!target) return false;
  return insideAny(target, roots ?? (await engineFolders(call)));
}

/**
 * Carry out the panel's `open`, `reveal` or `openVault` for a request the engine listed as waiting: the path must lie
 * in the engine's folders (`insideEngineFolders`), and the same folders are held again to the path the check before
 * opening answers, synchronously, between that check and the system's call (host.ts, `accept`). Either refusal is
 * answered with "Only a file in the data, library or project folders is opened from the panel".
 */
export async function panelPathRequest(
  fn: "open" | "reveal" | "openVault",
  params: unknown,
  o: {
    call: (method: string) => Promise<any>;
    native: Native;
    t: (text: string, vars?: MessageVars) => string;
    check?: HostOptions["check"];
    refused?: HostOptions["refused"];
    /** Told when the path is refused before the check, as outside the engine's folders. */
    outside?: (path: unknown) => void;
  },
): Promise<unknown> {
  const p = (params as { path?: unknown } | null)?.path;
  const roots = await engineFolders(o.call);
  if (typeof p !== "string" || !(await insideEngineFolders(p, o.call, roots))) {
    o.outside?.(p ?? null);
    throw new Error(o.t("Only a file in the data, library or project folders is opened from the panel"));
  }
  const h = hostHandlers(o.native, o.t, { check: o.check, refused: o.refused, accept: (_fn, real) => insideAny(real, roots) });
  return h[fn](params);
}
