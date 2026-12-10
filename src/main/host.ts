/**
 * The host functions the engine may ask this application for (protocol README, "Host requests"): pick files,
 * pick a save path, confirm, open with the system's application, show in the file manager, open a folder as an
 * Obsidian vault. Each answers one request and decides nothing; the text a confirmation shows is the engine's,
 * translated here.
 *
 * The system's side is behind `Native` so the routing runs under Node in the tests; in the application it is
 * Electron's `dialog` and `shell` (`systemNative` in main.ts). Brought from the earlier application's
 * `desktop/host/electron.ts` (the dialogs, open and reveal), cleaned.
 *
 * `open`, `reveal` and `openVault` hand a path to the system. Each first checks it again with the protocol's
 * `checkBeforeOpening` (protocol README, "A host checks again, immediately before it opens or reveals"), as its last
 * step, with nothing awaited between the check and the system's call, and hands over only the path the check
 * answers. A program, a Finder alias, a file bound to one application or a missing path is refused with the engine's
 * own message, translated; the application holds no list of program files of its own (the rule is the protocol's
 * `open-check`).
 *
 * A caller may hold the checked path to a narrower rule of its own (`accept`, the panel's route: only a path in the
 * engine's folders), applied synchronously to the path the check answers, between the check and the system's call.
 * `openVault` hands Obsidian a folder only: a file, which is no vault, is refused.
 */
import fs from "node:fs";
import { checkBeforeOpening, type OpenCheck } from "@scholay-workbench/protocol/open-check/node";
import type { MessageVars } from "./i18n.ts";

export type OpenDialogOptions = { properties: ("openFile" | "openDirectory" | "multiSelections" | "createDirectory")[] };
export type SaveDialogOptions = { defaultPath?: string; filters?: { name: string; extensions: string[] }[] };
export type MessageBoxOptions = {
  type: "none" | "info" | "warning" | "question";
  message: string;
  detail?: string;
  buttons: string[];
  defaultId: number;
  cancelId: number;
};

/** The system's dialogs and file manager, as Electron offers them. */
export interface Native {
  showOpenDialog(o: OpenDialogOptions): Promise<{ canceled: boolean; filePaths: string[] }>;
  showSaveDialog(o: SaveDialogOptions): Promise<{ canceled: boolean; filePath?: string }>;
  showMessageBox(o: MessageBoxOptions): Promise<{ response: number }>;
  /** Resolves to an error message, empty when the file opened. */
  openPath(path: string): Promise<string>;
  showItemInFolder(path: string): void;
  openExternal(url: string): Promise<void>;
}

/** The names this application answers, given to the engine at `initialize`. */
export const hostNames = ["pickFiles", "pickSavePath", "confirm", "open", "reveal", "openVault"] as const;

/**
 * One handler per host function. Each takes the engine's params alone: the request it answers (protocol 1.1's
 * second argument) changes nothing in what it does. Assignable to the protocol's `HostHandlers`.
 */
export type Handlers = { [K in (typeof hostNames)[number]]: (params: any) => Promise<unknown> | unknown };

const isFolder = (p: string) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};

const isPath = (p: unknown): p is string => typeof p === "string" && p.length > 0 && !p.includes("\0");

/** Checks a path immediately before it is opened or shown: the protocol's `checkBeforeOpening`, or a test's. */
export type OpenChecker = (path: string) => Promise<OpenCheck>;
/** What a refused check answers. */
export type Refused = Exclude<OpenCheck, { ok: true }>;

type PathFunction = "open" | "reveal" | "openVault";

/** Why a path was refused: the check's answer, or a rule applied after it to the path the check answered. */
export type RefusedEntry =
  | { function: PathFunction; path: string; check: Refused }
  | { function: PathFunction; path: string; realPath: string; rule: "not accepted" | "not a folder" };

export type HostOptions = {
  /** The check made immediately before a path goes to the system. */
  check?: OpenChecker;
  /**
   * A further test of the path the check answered (every link followed), made synchronously after the check and
   * before the system's call; false refuses the request with "Only a file in the data, library or project folders
   * is opened from the panel".
   */
  accept?: (fn: PathFunction, realPath: string) => boolean;
  /** Told of every path refused (a check's recorder), before the request is answered with an error. */
  refused?: (entry: RefusedEntry) => void;
};

/**
 * The text a refusal is answered with: the engine's own messages for the same refusals (its open guard), so the
 * main catalogues translate them.
 */
export function refusalMessage(check: Refused, t: (text: string, vars?: MessageVars) => string): string {
  if (check.missing) return t("There is nothing to open at {path}", { path: check.path });
  const { reason } = check;
  if (reason.kind === "type")
    return t(
      "Scholay does not open or show {name}: a file of type .{extension} runs a program when it is opened. If you mean to run it, open it yourself in the file manager.",
      { name: reason.name, extension: reason.extension },
    );
  if (reason.kind === "alias")
    return t(
      "Scholay does not open or show {name}: it is a Finder alias, and opening it would open whatever it points at, which may be a program. If you mean to open it, open it yourself in the Finder.",
      { name: reason.name },
    );
  if (reason.kind === "bound")
    return t(
      "Scholay does not open or show {name}: it is set to open in an application chosen for this one file, which may run it. If you mean to open it, open it yourself in the Finder.",
      { name: reason.name },
    );
  return t(
    "Scholay does not open or show {name}: it is marked as a program that can run, and opening it would run it. If you mean to run it, open it yourself in the file manager.",
    { name: reason.name },
  );
}

export function hostHandlers(native: Native, t: (text: string, vars?: MessageVars) => string, o: HostOptions = {}): Handlers {
  const check = o.check ?? ((p: string) => checkBeforeOpening(p));
  /** The path to hand to the system, checked now; an error with the engine's message when it is refused. */
  // Nothing is awaited after the check: what follows it runs synchronously up to the system's call.
  const checked = async (fn: PathFunction, p: string): Promise<string> => {
    const c = await check(p);
    if (!c.ok) {
      o.refused?.({ function: fn, path: p, check: c });
      throw new Error(refusalMessage(c, t));
    }
    if (o.accept && !o.accept(fn, c.path)) {
      o.refused?.({ function: fn, path: p, realPath: c.path, rule: "not accepted" });
      throw new Error(t("Only a file in the data, library or project folders is opened from the panel"));
    }
    if (fn === "openVault" && !isFolder(c.path)) {
      o.refused?.({ function: fn, path: p, realPath: c.path, rule: "not a folder" });
      throw new Error(t("Only a folder is opened as a vault: {path}", { path: c.path }));
    }
    return c.path;
  };
  return {
    async pickFiles(p: { multiple?: boolean; folders?: boolean } = {}) {
      // With folders, a folder may be chosen as well as a file.
      const properties: OpenDialogOptions["properties"] = ["openFile"];
      if (p.folders) properties.push("openDirectory");
      if (p.multiple !== false) properties.push("multiSelections");
      const r = await native.showOpenDialog({ properties });
      return r.canceled || !r.filePaths.length ? null : r.filePaths;
    },
    async pickSavePath(p: { defaultName?: string; extensions?: string[] } = {}) {
      const r = await native.showSaveDialog({
        defaultPath: p.defaultName,
        filters: p.extensions?.length ? [{ name: p.extensions.join(", "), extensions: p.extensions }] : undefined,
      });
      return r.canceled ? null : (r.filePath ?? null);
    },
    async confirm(p: { message: string; detail?: string; vars?: Record<string, string>; action?: string }) {
      const r = await native.showMessageBox({
        type: "warning",
        message: t(p.message, p.vars),
        detail: p.detail ? t(p.detail, p.vars) : undefined,
        buttons: [t("Cancel"), t(p.action ?? "OK")],
        defaultId: 0,
        cancelId: 0,
      });
      return r.response === 1;
    },
    async open(p: { path: string }) {
      if (!isPath(p?.path)) throw new Error("No path to open");
      // The check is the last step: its path goes to the system with nothing awaited in between.
      const error = await native.openPath(await checked("open", p.path));
      if (error) throw new Error(error);
      return true;
    },
    async reveal(p: { path: string }) {
      if (!isPath(p?.path)) throw new Error("No path to show");
      native.showItemInFolder(await checked("reveal", p.path));
      return true;
    },
    /** Open a folder as a vault in Obsidian, as Obsidian's own address does. */
    async openVault(p: { path: string }) {
      if (!isPath(p?.path)) throw new Error("No folder to open");
      // Obsidian is handed the folder's path: it is checked as a path the system opens is.
      await native.openExternal(`obsidian://open?path=${encodeURIComponent(await checked("openVault", p.path))}`);
      return true;
    },
  };
}
