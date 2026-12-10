/**
 * Which files run something when they are opened: the rule behind the engine's `open` and `reveal` host requests,
 * with no I/O. A program, a script, an installer, a shortcut to one or a bundle that is an application is never
 * handed to the system to open or to show, whatever operation names it; a person who means to run one opens it
 * themselves in the file manager. Each system's list is stated here so it can be checked on any other.
 *
 * This is the one copy of the rule: the engine applies it before it sends `open` or `reveal`
 * (`packages/engine/kernel/open-guard.ts`, through `packages/core/program-files.ts`), and a host applies it again
 * immediately before it opens or shows the path (`./open-check-node.ts` reads what the rule needs). Nothing here
 * imports Node.
 */
/** The systems the rule knows (Node's `process.platform`; any other Unix is judged as Linux). */
export type System = "darwin" | "linux" | "win32";
/** What the engine found of a path before asking a host to open or show it. */
export type OpenTarget = {
    /** The last segment of the path as the operation named it. */
    name: string;
    /** The last segment of what the path resolves to, with every link followed. */
    realName: string;
    /** What it resolves to is a folder (a bundle on macOS is one). */
    directory: boolean;
    /**
     * What it resolves to is a plain file that can be run: an execute bit is set (POSIX mode & 0o111), or this
     * account may execute it (an access control entry can allow that with no bit set).
     */
    executable: boolean;
    /**
     * What it resolves to is a plain file whose macOS Finder information gives it an application's file type
     * (`APPL` and the like): the system may launch it as an application whatever its name or bits. Refused as a
     * program, with no document exemption. Absent where the system has none.
     */
    application?: boolean;
    /**
     * What it resolves to is a macOS Finder alias (its Finder information says so, or it holds bookmark data). The
     * system opens what an alias points at, which may be a program, and the engine cannot follow one as it follows a
     * link, so an alias is never opened or shown. Absent where the system has none.
     */
    alias?: boolean;
    /**
     * What it resolves to carries a macOS per-file Open With binding (the `com.apple.LaunchServices.OpenWith`
     * extended attribute). The system then opens it in the application bound to this one file, not in the one its
     * type names, and that application may run it (Terminal runs a script, Python Launcher runs any file it is
     * given), so a bound file is never opened or shown, whatever its type. Absent where the system has none.
     */
    openWith?: boolean;
};
/** Why a target is refused: a bundle or file of a type that runs, or a plain file marked as a program. */
export type ProgramReason = {
    kind: "type";
    name: string;
    extension: string;
} | {
    kind: "executable";
    name: string;
} | {
    kind: "alias";
    name: string;
} | {
    kind: "bound";
    name: string;
};
export declare const programTypes: Record<System, {
    folders: readonly string[];
    files: readonly string[];
}>;
/**
 * Documents that a system opens by their type in a viewer or an editor even when an execute bit is set: a file
 * copied from a FAT or exFAT drive or a network share often has every bit set. An execute bit on any other plain
 * file (one with no extension, or one no viewer claims) is refused.
 */
export declare const documentTypes: readonly string[];
/**
 * The extensions a system reads from a name, in lower case. Windows drops trailing dots and spaces and treats what
 * follows a colon as a stream, so only the part before the first colon counts there. On macOS and Linux a colon is
 * an ordinary character (Finder shows it as a slash), so the whole name counts, and on macOS every colon-separated
 * part's own extension is taken as well, since Finder shows each part as if it were a folder.
 */
export declare function extensionsOf(name: string, system: System): string[];
/** The extension Windows reads from a name: the last one, without trailing dots and spaces or an NTFS stream. */
export declare function extensionOf(name: string): string;
/**
 * Why opening or showing a target would run something on this system, or null when it would not. Both the name
 * the operation gave and the name the links resolve to are compared: a link named `report.pdf` that leads to a
 * `.command` is refused, and so is a link named `.command` whatever it leads to.
 */
export declare function programReason(target: OpenTarget, system: System): ProgramReason | null;
