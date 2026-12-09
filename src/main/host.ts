/**
 * The host functions the engine may ask this application for (protocol README, "Host requests"): pick files,
 * pick a save path, confirm, open with the system's application, show in the file manager, open a folder as an
 * Obsidian vault. Each answers one request and decides nothing; the text a confirmation shows is the engine's,
 * translated here.
 *
 * The system's side is behind `Native` so the routing runs under Node in the tests; in the application it is
 * Electron's `dialog` and `shell` (`electronNative` in main.ts). Brought from the earlier application's
 * `desktop/host/electron.ts` (the dialogs, open and reveal), cleaned.
 */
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

const isPath = (p: unknown): p is string => typeof p === "string" && p.length > 0 && !p.includes("\0");

export function hostHandlers(native: Native, t: (text: string, vars?: MessageVars) => string): Handlers {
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
      const error = await native.openPath(p.path);
      if (error) throw new Error(error);
      return true;
    },
    reveal(p: { path: string }) {
      if (!isPath(p?.path)) throw new Error("No path to show");
      native.showItemInFolder(p.path);
      return true;
    },
    /** Open a folder as a vault in Obsidian, as Obsidian's own address does. */
    async openVault(p: { path: string }) {
      if (!isPath(p?.path)) throw new Error("No folder to open");
      await native.openExternal(`obsidian://open?path=${encodeURIComponent(p.path)}`);
      return true;
    },
  };
}
