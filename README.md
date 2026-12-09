# Scholay Workbench: the desktop application

学术工作台的桌面应用。

A desktop application for [Scholay Workbench](https://github.com/scholay-workbench/workbench), for people who do not use Obsidian: one window with the library, the projects, the manuscript and its versions, outputs and the assistant.

## State

D1 to D3's first part are built. This is an unsigned, local build.

- **D1.** The earlier application was taken stock of (`docs/stocktaking.md`), and the shell stays Electron (`docs/decisions.md`, 1).
- **D2.** The application is a shell over the engine. On start it finds the one engine for its data folder, or starts one on its own Node (Electron's, run as Node), and connects over door 1. It opens the served door when none is open and shows the panel the door serves in its window. The door's token reaches the panel in a header and in session storage, never in an address. The application answers the engine's host requests with the system's dialogs. It holds no rule.
- **D3, first part.** On the left is a project's files in a side tree (projects, one folder page at a time, the first lines of a text file), read through the engine's operations. There is an application menu, and the application's own text is in English, Chinese and Japanese.

What it does not do yet:

- The panel's own calls are still answered with the panel's browser dialogs. The system's dialogs reach the panel once the panel takes a host's handlers (workbench-web W5); the preload already offers them as `window.scholayDesktop.host`.
- The panel shown is whatever the served door serves. The application carries the panel built from workbench-web when one is found at build time (`SCHOLAY_PANEL_DIR`). Without one, the door answers "Not found" at its root, and the files view says so.
- There is no manuscript editor and no PDF reader yet (D3's second part, after W4). There is no icon, signing, notarising, installer, update, Windows or Linux build (D4).

## Build and run

Node 23.3 or later.

```sh
npm install
npm run check          # type check, i18n check, tests (against a real built engine on temporary folders)
npm run build          # dist/ (main process, preloads, files view); build/ gathers the engine and the panel
npm run dev            # build, then run on a fresh temporary data folder; the engine is stopped on quit
npm run capture -- <folder> [en zh ja]   # launch once on a temporary folder and write the window's picture
npm run package:mac    # an unsigned macOS application in release/mac-arm64/
npm run sync:locales -- <main repository> # copy the main repository's catalogues
```

The build takes the engine from `SCHOLAY_ENGINE_DIR` (a built engine's folder, holding `engine.mjs`) and the panel from `SCHOLAY_PANEL_DIR` (a built panel's folder; the default is `../scholay-workbench-web/dist`). The tests take the engine from `SCHOLAY_ENGINE_DIR` as well.

Run the application:

```sh
electron . --data-dir <folder> [--profile-dir <folder>] [--panel <folder>] [--engine <engine.mjs>] [--node <node>] [--locale en|zh|ja]
```

With no `--data-dir` and no `SCHOLAY_DATA_DIR`, the application uses the engine's default data folder. That is the person's real data, so every test and check names a temporary one. The application's own profile (`--profile-dir`, by default `Scholay Workbench Desktop` beside the data folder) is never the data folder.

The protocol package is taken from a local build for now (`package.json`). It moves to the published `@scholay-workbench/protocol` once that is published.

## The family

| Repository | What it is |
| --- | --- |
| [workbench](https://github.com/scholay-workbench/workbench) | The engine, its rules and its protocol; the command line and the local service |
| [workbench-web](https://github.com/scholay-workbench/workbench-web) | The panel: one interface for the browser, the desktop application and VS Code |
| [workbench-obsidian](https://github.com/scholay-workbench/workbench-obsidian) | The Obsidian plugin |
| [workbench-desktop](https://github.com/scholay-workbench/workbench-desktop) | The desktop application |
| [workbench-vscode](https://github.com/scholay-workbench/workbench-vscode) | The VS Code extension |
| [workbench-examples](https://github.com/scholay-workbench/workbench-examples) | Sample projects |

The whole plan, with the order the lines depend on each other in, is in [workbench/ROADMAP.md](https://github.com/scholay-workbench/workbench/blob/main/ROADMAP.md).

## Licence

MIT. See `LICENSE`.
