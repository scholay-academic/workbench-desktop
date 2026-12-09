# Scholay Workbench: the desktop application

学术工作台的桌面应用。

A desktop application for [Scholay Workbench](https://github.com/scholay-workbench/workbench), for people who do not use Obsidian: one window with the library, the projects, the manuscript and its versions, outputs and the assistant.

## State

D1 to D3's first part are built. This is an unsigned, local build.

- **D1.** The earlier application was taken stock of (`docs/stocktaking.md`), and the shell stays Electron (`docs/decisions.md`, 1).
- **D2.** The application is a shell over the engine. On start it finds the one engine for its data folder, or starts one on its own Node (Electron's, run as Node), and connects over door 1. It opens the served door when none is open and shows the panel the door serves in its window. The door's token reaches the panel in a header and in session storage, never in an address. When the engine goes away, the application drops the link and its door and connects again, starting a new engine if none runs. The engine's host requests on the application's own connection are routed to the system's dialogs. It holds no rule.
- **D3, first part.** On the left is a project's files in a side tree (projects, one folder page at a time, the first lines of a text file), read through the engine's operations. There is an application menu, and the application's own text is in English, Chinese and Japanese.

What it does not do yet:

- **The panel's own host requests are not native yet.** A `pickFiles`, `pickSavePath` or `confirm` that the engine sends on the panel's connection opens the browser's own dialog (a file input, `window.confirm`), not a system dialog. The application offers the panel no bridge to the system's dialogs or file manager. One comes with workbench-web W5, and then only to answer a host request the engine has sent on the panel's connection and that is still waiting (`docs/decisions.md`, 4).
- **The system's dialogs were never shown in a test.** The tests route the engine's host requests to a recorder in place of Electron's `dialog` and `shell`. That the real dialogs appear and answer was not checked.
- Links the panel opens in a new window go to the system's browser when they lead off this machine (http and https only). The panel's view itself never leaves the door's origin, so a link that would navigate the view in place does nothing.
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
npm run package:mac    # an unsigned macOS application in release/mac-arm64/ (Electron fuses set; ad hoc signature only)
npm run sync:locales -- <main repository> # copy the main repository's catalogues
```

The build takes the engine from `SCHOLAY_ENGINE_DIR` (a built engine's folder, holding `engine.mjs`) and the panel from `SCHOLAY_PANEL_DIR` (a built panel's folder; the default is `../scholay-workbench-web/dist`). The tests take the engine from `SCHOLAY_ENGINE_DIR` as well.

Run the application:

```sh
electron . --data-dir <folder> [--profile-dir <folder>] [--locale en|zh|ja] [--panel <folder>] [--engine <engine.mjs>] [--node <node>]
```

With no `--data-dir` and no `SCHOLAY_DATA_DIR`, the application uses the engine's default data folder. That is the person's real data, so every test and check names a temporary one.

> **Warning.** The packaged application in `release/` is the real application. Opened by a double-click, or with no `--data-dir`, it uses the default data folder (`~/Library/Application Support/Scholay Workbench` on macOS), attaches to an engine already running there and opens its served door on that data. During checks, always start it from a terminal with a temporary folder:
>
> ```sh
> "release/mac-arm64/Scholay Workbench.app/Contents/MacOS/Scholay Workbench" --data-dir "$(mktemp -d)/data" --profile-dir "$(mktemp -d)"
> ```
>
> or with `SCHOLAY_DATA_DIR` set. Stop the engine it started when done.

`--engine`, `--node` and `--panel` (and `SCHOLAY_ENGINE`, `SCHOLAY_NODE`, `SCHOLAY_PANEL`) are taken only by an unpackaged build (`electron .`). A packaged application runs the engine and the panel it carries and says on its standard error which of these it ignored.

The application runs once per profile. A second launch with the same profile brings the first window forward; if it named another data folder, a message says the window still shows the first one. To run two data folders side by side, give each its own `--profile-dir`. The application's own profile (`--profile-dir`, by default `Scholay Workbench Desktop` beside the data folder) is never the data folder.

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
