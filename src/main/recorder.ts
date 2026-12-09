/**
 * For checks only (`--record-host <folder>`, unpackaged builds): the system's dialogs and file manager replaced by a
 * recorder, so a check can see which host function the engine's request reached and with what, without a dialog on
 * the screen. Every call is appended to `<folder>/host-calls.jsonl`; answers come from `<folder>/answers.json`
 * (`{ "pickFiles": [paths] | null, "pickSavePath": path | null, "confirm": 0 | 1, "openPath": error text }`), read
 * at each call. Nothing is opened, shown or launched.
 */
import fs from "node:fs";
import path from "node:path";
import type { Native } from "./host.ts";

type Answers = { pickFiles?: string[] | null; pickSavePath?: string | null; confirm?: number; openPath?: string };

export function recordingNative(folder: string): Native & { note(entry: Record<string, unknown>): void } {
  fs.mkdirSync(folder, { recursive: true });
  const log = path.join(folder, "host-calls.jsonl");
  const answers = (): Answers => {
    try {
      return JSON.parse(fs.readFileSync(path.join(folder, "answers.json"), "utf8"));
    } catch {
      return {};
    }
  };
  const note = (entry: Record<string, unknown>) => fs.appendFileSync(log, JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
  return {
    note,
    async showOpenDialog(o) {
      note({ native: "showOpenDialog", args: o });
      const files = answers().pickFiles;
      return files?.length ? { canceled: false, filePaths: files } : { canceled: true, filePaths: [] };
    },
    async showSaveDialog(o) {
      note({ native: "showSaveDialog", args: o });
      const file = answers().pickSavePath;
      return file ? { canceled: false, filePath: file } : { canceled: true };
    },
    async showMessageBox(o) {
      note({ native: "showMessageBox", args: o });
      return { response: answers().confirm ?? 0 };
    },
    async openPath(p) {
      note({ native: "openPath", args: p });
      return answers().openPath ?? "";
    },
    showItemInFolder(p) {
      note({ native: "showItemInFolder", args: p });
    },
    async openExternal(url) {
      note({ native: "openExternal", args: url });
    },
  };
}
