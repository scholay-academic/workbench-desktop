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
/**
 * Per system, the types that run something when the system opens them. `folders` are bundles, folders the file
 * manager treats as one program; `files` are plain files. Compared with the extension, in lower case.
 *
 * Windows programs, installers and shortcuts are listed on macOS and Linux too: where Wine or CrossOver is
 * installed it registers them, and the system then runs them through it when they are opened.
 *
 * Left out on purpose: documents that can hold macros (.docm, .xlsm) and web pages (.html, .svg) open in an
 * application that asks before it runs anything or runs it in a browser's sandbox; a type that runs only when a
 * rarely installed program registers itself is listed where that program is common (Python, which analyses need;
 * Perl and Ruby on Windows, whose installers register them).
 */
/** The Windows types Wine registers on macOS and Linux, so that opening one runs it there. */
const wineTypes = ["exe", "com", "bat", "cmd", "msi", "msp", "lnk", "scr", "pif"];
export const programTypes = {
    darwin: {
        folders: ["app", "workflow", "action", "pkg", "mpkg", "prefpane", "saver", "qlgenerator", "osax", "sparsebundle"],
        files: [
            // Opened in Terminal and run.
            "command", "tool", "terminal", "sh", "bash", "zsh", "csh", "tcsh", "ksh",
            // Run by Python Launcher, which python.org's installer binds to them.
            "py", "pyw",
            // Installers and disk images (an image is mounted and may open what it holds).
            "pkg", "mpkg", "dmg", "iso", "img", "sparseimage", "cdr",
            // Run by Java where it is installed.
            "jar", "jnlp",
            // Finder's location files: opening one opens what it points at, which may be a program.
            "fileloc", "inetloc", "webloc",
            "workflow",
            // Run through Wine or CrossOver where either is installed.
            ...wineTypes,
        ],
    },
    win32: {
        folders: [],
        files: [
            "exe", "com", "bat", "cmd", "ps1", "psm1", "ps1xml", "psc1", "msh", "msh1", "vbs", "vbe", "js", "jse",
            "ws", "wsf", "wsc", "wsh", "hta", "scr", "pif", "cpl", "msc", "chm", "inf", "reg", "xll", "mde", "shb", "shs",
            "msi", "msp", "mst", "msu", "msix", "msixbundle", "appx", "appxbundle", "appinstaller", "appref-ms", "application",
            "gadget", "diagcab",
            // A Windows Sandbox configuration starts the sandbox and may run a command in it.
            "wsb",
            // Shortcuts and search or library descriptions: opening one opens what it points at.
            "lnk", "url", "scf", "settingcontent-ms", "library-ms", "search-ms",
            // Disk images, mounted when opened.
            "iso", "img", "vhd", "vhdx",
            // Run by an interpreter that registers itself: Python's launcher, Perl, Ruby, Java.
            "py", "pyw", "pl", "rb", "jar", "jnlp",
        ],
    },
    linux: {
        folders: [],
        files: ["desktop", "sh", "bash", "zsh", "csh", "tcsh", "ksh", "run", "bin", "appimage", "jar", "jnlp", ...wineTypes],
    },
};
/**
 * Documents that a system opens by their type in a viewer or an editor even when an execute bit is set: a file
 * copied from a FAT or exFAT drive or a network share often has every bit set. An execute bit on any other plain
 * file (one with no extension, or one no viewer claims) is refused.
 */
export const documentTypes = [
    "pdf", "doc", "docx", "odt", "rtf", "txt", "md", "markdown", "tex", "bib", "csv", "tsv", "xls", "xlsx", "ods",
    "ppt", "pptx", "odp", "epub", "png", "jpg", "jpeg", "gif", "tif", "tiff", "bmp", "webp", "heic", "svg", "eps",
    "mp3", "m4a", "wav", "mp4", "mov", "zip", "json", "yaml", "yml", "xml", "html", "htm", "log",
];
/**
 * The extensions a system reads from a name, in lower case. Windows drops trailing dots and spaces and treats what
 * follows a colon as a stream, so only the part before the first colon counts there. On macOS and Linux a colon is
 * an ordinary character (Finder shows it as a slash), so the whole name counts, and on macOS every colon-separated
 * part's own extension is taken as well, since Finder shows each part as if it were a folder.
 */
export function extensionsOf(name, system) {
    // Windows reads ".bat" as a batch file, and Linux's shared MIME globs (*.desktop) match a name that is only an
    // extension; on macOS a leading dot marks a hidden file and gives no type (".command" is plain data there).
    const first = system === "darwin" ? 1 : 0;
    const last = (s) => {
        const at = s.lastIndexOf(".");
        return at >= first && at < s.length - 1 ? s.slice(at + 1).toLowerCase() : "";
    };
    if (system === "win32") {
        const one = last(name.replace(/:.*$/, "").replace(/[. ]+$/, ""));
        return one ? [one] : [];
    }
    const all = [last(name)];
    if (system === "darwin")
        for (const part of name.split(":"))
            all.push(last(part));
    return [...new Set(all.filter(Boolean))];
}
/** The extension Windows reads from a name: the last one, without trailing dots and spaces or an NTFS stream. */
export function extensionOf(name) {
    return extensionsOf(name, "win32")[0] ?? "";
}
/**
 * Why opening or showing a target would run something on this system, or null when it would not. Both the name
 * the operation gave and the name the links resolve to are compared: a link named `report.pdf` that leads to a
 * `.command` is refused, and so is a link named `.command` whatever it leads to.
 */
export function programReason(target, system) {
    if (target.alias && system === "darwin")
        return { kind: "alias", name: target.name };
    // A per-file binding overrides the type, so neither a document's extension nor a folder vouches for it.
    if (target.openWith && system === "darwin")
        return { kind: "bound", name: target.name };
    const types = programTypes[system];
    const list = target.directory ? types.folders : types.files;
    for (const name of [target.name, target.realName]) {
        for (const extension of extensionsOf(name, system))
            if (list.includes(extension))
                return { kind: "type", name: target.name, extension };
    }
    // On Windows a link's name decides what is started even when it leads to a folder.
    if (target.directory && target.name !== target.realName) {
        for (const extension of extensionsOf(target.name, system))
            if (types.files.includes(extension))
                return { kind: "type", name: target.name, extension };
    }
    if (!target.directory && target.application && system === "darwin")
        return { kind: "executable", name: target.name };
    if (!target.directory && target.executable && system !== "win32") {
        // A document with an execute bit is opened by its type; anything else marked so is a program.
        const known = [target.name, target.realName].every((n) => {
            const exts = extensionsOf(n, system);
            return exts.length > 0 && exts.every((e) => documentTypes.includes(e));
        });
        if (!known)
            return { kind: "executable", name: target.name };
    }
    return null;
}
