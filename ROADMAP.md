# Roadmap: the desktop application

No dates are promised.

## Depends on

- The platform layer and the local service of the main repository (lines A and B of [workbench/ROADMAP.md](https://github.com/scholay-workbench/workbench/blob/main/ROADMAP.md)).
- The panel ([workbench-web](https://github.com/scholay-workbench/workbench-web)), at least its read-only pages (W2).

## D1. Take stock of the earlier application

- What is kept: the shell (window and menu handling, preload boundary, packaging), the PDF reader, the CodeMirror editor set-up.
- What goes: its engine, importers and stores, which the workbench engine replaces; its page layouts.
- What comes out cleaned: anything brought here is brought one module at a time, with its tests, without private data or history.
- The shell's technology is decided here: keep Electron, which the earlier application is built on, or move to a lighter shell. The decision is recorded with its reasons.

## D2. A shell over the engine

The application starts or attaches to the one engine for its data folder, shows the panel, and answers the engine's host requests (open a file, pick a folder, show a notice). No rule in the application.

## D3. The revision

- Layout, interaction and style follow the Obsidian version, page by page.
- The manuscript editor and the reader from the earlier application, fitted to the panel (W4).
- A project's files in a side tree, since there is no vault to show them.

## D4. Installers

macOS (signed and notarised), Windows, Linux; updates; the engine and its tools set up on first run.
