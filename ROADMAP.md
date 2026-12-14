# Roadmap: the desktop application

No dates are promised.

## Depends on

- The platform layer and the local service of the main repository (lines A and B of [workbench/ROADMAP.md](https://github.com/scholay-academic/workbench/blob/main/ROADMAP.md)).
- The panel ([workbench-web](https://github.com/scholay-academic/workbench-web)): its pages (W2), its editor (W4) and its package for hosts (W5), vendored in `vendor/panel`.

## Where it stands (2026-12-14)

D1 to D3 are on `main`. The run on GitHub checks the application on macOS, Linux and Windows, and on macOS and Windows starts it from source, packages it unsigned and starts the package. A lock left by an engine that is gone no longer stops it from connecting (it asks the engine's door first).

Not done: no one has done real work in it; its pages are the panel's, which have not been brought to the Obsidian version's layout as it now is; nothing is signed or published (D4); the hand checklist for a Windows machine (workbench's `docs/testing-on-windows.md`) has not been gone through.

## D1. Take stock of the earlier application

**Status: done (2026-12-09).** `docs/stocktaking.md` lists what is kept and what goes, by path. The shell stays Electron and runs the engine on Electron's own Node (`docs/decisions.md`, 1).

- What is kept: the shell (window and menu handling, preload boundary, packaging), the PDF reader, the CodeMirror editor set-up.
- What goes: its engine, importers and stores, which the workbench engine replaces; its page layouts.
- What comes out cleaned: anything brought here is brought one module at a time, with its tests, without private data or history.
- The shell's technology is decided here: keep Electron, which the earlier application is built on, or move to a lighter shell. The decision is recorded with its reasons.

## D2. A shell over the engine

**Status: built (2026-12-09).** The application finds or starts the one engine for its data folder, opens the served door through door 1, and loads the panel behind the door's token, never with the token in an address. Its window is locked to the door's origin and the panel's documents get a strict content security policy. When the engine goes away, the link and its door are dropped and a new engine and door take their place (tested by killing a real engine). The engine's host requests reach the application's handlers on its own connection, and on the panel's, in the packaged application too (since protocol 1.1): the panel calls `window.scholayHost` (workbench-web W5) with the request and its connection's key, and the main process carries out only a request the engine lists as waiting on that connection (`host.pending`, asked over its own connection), once, with the engine's params, and opens only paths in the engine's folders; the engine refuses a program file before it asks, and the application checks the path again with the protocol's `checkBeforeOpening` immediately before it opens or shows it (`docs/decisions.md`, 4). Tested against a real built engine on temporary folders. The window was launched with a temporary data folder, from source and from the unsigned package (with Electron's fuses set), and pictured with its own `capturePage`; from source, a host request from the panel was routed to a recorder.

Not checked:

- The system's dialogs themselves: the tests and the window's check route host requests to a recorder in place of Electron's `dialog` and `shell`.
- The window's own recovery after the engine stopped was not pictured: the recovery is tested in the main process's logic, not in a launched window.
- A genuine host request from the panel in the packaged application: its page has the six host functions and a forged `open` is refused there, but the check's steps and recorder run from source only.
- The folder limit on `open`, `reveal` and `openVault`, the engine's refusal of a program file, and the application's check before opening (a document swapped for a link to a script, or given an application's type, after the engine's check) were tested in Node against the engine, not driven in the window.
- The file is not checked again at the moment it is opened: between the engine's check and `shell.openPath` it could be replaced (an open question in the protocol README).

The application starts or attaches to the one engine for its data folder, shows the panel, and answers the engine's host requests (open a file, pick a folder, show a notice). No rule in the application.

## D3. The revision

**Status: built in part (2026-12-09).** A project's files in a side tree, read through `projects.list`, `project.files` and `project.readFile`; the application menu; the application's own text in English, Chinese and Japanese. The panel is workbench-web's package (`vendor/panel`) with its chapter editor (W4): a chapter opens in it in the window (pictured); saving from the window was not driven. The reader and the page-by-page fit to the Obsidian version are not started.

- Layout, interaction and style follow the Obsidian version, page by page.
- The manuscript editor and the reader from the earlier application, fitted to the panel (W4).
- A project's files in a side tree, since there is no vault to show them.

## D4. Installers

**Status: unsigned packages only.** `npm run package:mac` makes an unsigned macOS application and `npm run package:win` an unsigned Windows installer and zip, with Electron's fuses set (`docs/decisions.md`, 8); the run on GitHub makes both and keeps the Windows one as an artifact. No Linux package, no signing or notarisation, no updates, nothing published. Whether the `RunAsNode` fuse stays on is decided here (`docs/decisions.md`, 1).

macOS (signed and notarised), Windows, Linux; updates; the engine and its tools set up on first run.
