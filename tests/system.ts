/**
 * What a test needs to know of the system it runs on to make a program file the open check refuses. The rule is the
 * protocol's (`programTypes` in `@scholay-workbench/protocol/open-check`), and it differs by system: `.command` runs a
 * script in Terminal on macOS and is a plain file on Windows, where `.cmd` runs one, and on Linux, where `.sh` does.
 * So each test makes the program the system it runs on would run, and expects the refusal that system gives; the
 * guarantee tested is the same.
 */
import fs from "node:fs";
import path from "node:path";

const win = process.platform === "win32";

/** A script's extension the system runs when the file is opened: `.command` on macOS, `.cmd` on Windows, `.sh` on Linux. */
export const scriptExtension = win ? "cmd" : process.platform === "darwin" ? "command" : "sh";
/** A script's file name with that extension. */
export const scriptName = (stem: string) => `${stem}.${scriptExtension}`;
/** A script's content for the system (it is never run: the tests check that nothing opens it). */
export const scriptBody = win ? "@echo off\r\necho invented\r\n" : "#!/bin/sh\necho invented\n";
/** The extension as the refusal's message names it, as a pattern. */
export const scriptPattern = `\\.${scriptExtension}`;

/**
 * A folder the system treats as a program, at `dir/<stem>.<ext>`: on macOS an application bundle (a folder named
 * `.app`); on Windows and Linux, where no folder is a bundle, a link to a folder under a program's name (Windows
 * starts what a link's name says, `.lnk`; Linux's file manager runs a `.desktop`). Returns its path.
 */
export function programFolder(dir: string, stem: string): string {
  if (process.platform === "darwin") {
    const app = path.join(dir, `${stem}.app`);
    fs.mkdirSync(app);
    return app;
  }
  const target = path.join(dir, `${stem}-target`);
  fs.mkdirSync(target, { recursive: true });
  const link = path.join(dir, `${stem}.${win ? "lnk" : "desktop"}`);
  fs.symlinkSync(target, link, "junction");
  return link;
}
