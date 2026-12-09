# Roadmap: the desktop application

No dates are promised.

## Depends on

- The platform layer and the local service of the main repository (lines A and B of [workbench/ROADMAP.md](https://github.com/scholay-workbench/workbench/blob/main/ROADMAP.md)).
- The panel ([workbench-web](https://github.com/scholay-workbench/workbench-web)), at least its read-only pages (W2).

## D1. Take stock of the earlier application

**Status: done (2026-12-09).** `docs/stocktaking.md` lists what is kept and what goes, by path. The shell stays Electron and runs the engine on Electron's own Node (`docs/decisions.md`, 1).

- What is kept: the shell (window and menu handling, preload boundary, packaging), the PDF reader, the CodeMirror editor set-up.
- What goes: its engine, importers and stores, which the workbench engine replaces; its page layouts.
- What comes out cleaned: anything brought here is brought one module at a time, with its tests, without private data or history.
- The shell's technology is decided here: keep Electron, which the earlier application is built on, or move to a lighter shell. The decision is recorded with its reasons.

## D2. A shell over the engine

**Status: built (2026-12-09).** The application finds or starts the one engine for its data folder, opens the served door through door 1, and loads the panel behind the door's token, never with the token in an address. Its window is locked to the door's origin. It answers host requests with the system's dialogs on its own connection. Tested against a real built engine on temporary folders. The window was launched with a temporary data folder, from source and from the unsigned package, and pictured with its own `capturePage`. Still open: the panel's own host requests go to the system's dialogs only once the panel takes a host's handlers (workbench-web W5).

The application starts or attaches to the one engine for its data folder, shows the panel, and answers the engine's host requests (open a file, pick a folder, show a notice). No rule in the application.

## D3. The revision

**Status: first part built (2026-12-09).** A project's files in a side tree, read through `projects.list`, `project.files` and `project.readFile`; the application menu; the application's own text in English, Chinese and Japanese. The other items below are not started.

- Layout, interaction and style follow the Obsidian version, page by page.
- The manuscript editor and the reader from the earlier application, fitted to the panel (W4).
- A project's files in a side tree, since there is no vault to show them.

## D4. Installers

**Status: not started.** An unsigned macOS application can be built locally (`npm run package:mac`). Whether Electron's `RunAsNode` fuse stays on is decided here (`docs/decisions.md`, 1).

macOS (signed and notarised), Windows, Linux; updates; the engine and its tools set up on first run.
