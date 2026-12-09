import { type OpenTarget, type ProgramReason, type System } from "./open-check.ts";
/** This machine's system, as the rule knows it. */
export declare const thisSystem: () => System;
/** What macOS's own marks say of a file or folder: an alias, an application's file type, a per-file Open With binding. */
export type FinderMarks = {
    alias: boolean;
    application: boolean;
    openWith: boolean;
};
/**
 * Read a file's or folder's macOS marks with the system's own xattr: whether it is a Finder alias (its Finder
 * information marks it so or gives it an alias's type, or a plain file holds bookmark data), whether its Finder
 * information gives it an application's file type, and whether it carries a per-file Open With binding.
 * `fs.realpath` follows none of these and the system honours all of them when it opens the path, so they are looked
 * for here. Where the attributes cannot be listed, a file is judged by its content alone.
 */
export declare function finderMarks(file: string, directory: boolean): Promise<FinderMarks>;
/** Whether a file or folder is a macOS Finder alias (`finderMarks`). */
export declare function isFinderAlias(file: string, directory: boolean): Promise<boolean>;
/**
 * What a path is, with its links followed, and the path it resolves to; null when there is nothing there (a link
 * that leads nowhere, or whose target goes while it is read, is nothing).
 */
export declare function readOpenTarget(target: string): Promise<(OpenTarget & {
    realPath: string;
}) | null>;
/** What a check found: the path to open (every link followed), or why it must not be opened. */
export type OpenCheck = {
    ok: true;
    path: string;
} | {
    ok: false;
    missing: true;
    path: string;
} | {
    ok: false;
    missing: false;
    path: string;
    reason: ProgramReason;
};
/**
 * Check a path with the rule, here and now. A host calls it immediately before it opens or shows a path the engine
 * sent, and opens only the `path` it answers when `ok`; anything else it refuses. `system` is for tests: the rule
 * judged as on another system, the file read on this one.
 */
export declare function checkBeforeOpening(target: string, system?: System): Promise<OpenCheck>;
