# Scholay Workbench: the desktop application

学术工作台的桌面应用。

A desktop application for [Scholay Workbench](https://github.com/scholay-workbench/workbench), for people who do not use Obsidian: one window with the library, the projects, the manuscript and its versions, outputs and the assistant.

## State

D1 and D2 are built, and D3 in part. This is an unsigned, local build.

- **D1.** The earlier application was taken stock of (`docs/stocktaking.md`), and the shell stays Electron (`docs/decisions.md`, 1).
- **D2.** The application is a shell over the engine. On start it finds the one engine for its data folder, or starts one on its own Node (Electron's, run as Node), and connects over door 1. It opens the served door when none is open and shows the panel the door serves in its window. The door's token reaches the panel in a header and in session storage, never in an address. When the engine goes away, the application drops the link and its door and connects again, starting a new engine if none runs. It holds no rule.
- **Host requests.** The engine's host requests reach the application's handlers (the system's dialogs, the file manager, Obsidian) on its own connection, and on the panel's, in the packaged application too. There the panel calls `window.scholayHost`, the host interface of workbench-web's `docs/embedding.md`, which the preload puts in the page, with the request it answers and its connection's key. The main process asks the engine over its own connection which host requests wait on that connection (`host.pending`, protocol 1.1, with the key) and carries out the call only when the engine lists that request, once, with the engine's params, never the page's. It opens or shows only paths in the engine's own folders, and the engine has already refused a program file before it asks. Immediately before it opens or shows a path, on either connection, the application checks it again with the protocol's `checkBeforeOpening` and opens only the path that answers, so a file swapped after the engine's check is refused too (`docs/decisions.md`, 4).
- **D3, in part.** On the left is a project's files in a side tree (projects, one folder page at a time, the first lines of a text file), read through the engine's operations. There is an application menu, and the application's own text is in English, Chinese and Japanese. The panel the application carries is workbench-web's package (`vendor/panel`), with its chapter editor (W4), which opens a chapter in the window.

What it does not do yet:

- **The system's dialogs were never shown in a test.** The tests and the window's check route the engine's host requests to a recorder in place of Electron's `dialog` and `shell`. That the real dialogs appear and answer was not checked.
- **The editor was seen opening a chapter, not saving one, in this window.** Saving goes through the engine as in the browser (workbench-web W4); it was not driven here.
- Links the panel opens in a new window go to the system's browser when they lead off this machine (http and https only). The panel's view itself never leaves the door's origin, so a link that would navigate the view in place does nothing.
- The panel shown is whatever the served door serves. When the application opened the door, that is the panel it carries; a door another client opened serves what that client gave it.
- There is no PDF reader yet, and the pages do not yet follow the Obsidian version one by one (D3). There is no icon, signing, notarising, update or Linux build (D4).
- **Windows, unsigned.** `npm run package:win` makes an unsigned installer (NSIS) and a zip in `release/`. The CI (`.github/workflows/ci.yml`) runs the checks on Windows, macOS and Linux against an engine built from the main repository's source, launches the application from source and the packaged one on Windows and macOS on temporary folders (`npm run capture`), and keeps the Windows package as an artifact. On Windows the application finds the engine's default data folder under `%APPDATA%` as the engine does, starts the engine it carries on its own Node with no console window, and reaches it on the loopback port of door 1 as on the other systems. Windows SmartScreen warns about an unsigned installer; what a person sees there, the installer's own pages and the system's dialogs were not seen in a test.

## Build and run

Node 23.3 or later.

```sh
npm install
npm run check          # type check, i18n check, tests (against a real built engine on temporary folders)
npm run build          # dist/ (main process, preloads, files view); build/ gathers the engine and the panel
npm run dev            # build, then run on a fresh temporary data folder; the engine is stopped on quit
npm run capture -- <folder> [en zh ja]   # launch on a temporary folder and write pictures of the window (see below)
npm run package:mac    # an unsigned macOS application in release/mac-arm64/ (Electron fuses set; ad hoc signature only)
npm run package:win    # on Windows: an unsigned NSIS installer and a zip in release/ (Electron fuses set; no signature)
npm run sync:locales -- <main repository> # copy the main repository's catalogues
npm run sync:protocol -- <public workbench checkout>   # rebuild vendor/protocol from packages/protocol
npm run sync:panel -- <scholay-workbench-panel-<version>.tgz> --source <workbench-web checkout>   # copy workbench-web's packed panel into vendor/panel
```

The build and the tests take the engine from `SCHOLAY_ENGINE_DIR` (a built engine's folder, holding `engine.mjs`; by default `../workbench/dist/plugin`, the main repository checked out beside this one as `workbench` and built). The engine must speak protocol 1.1 (`host.pending`); with an older one every host request from the panel is refused. A checkout under another name, or an engine built elsewhere, needs `SCHOLAY_ENGINE_DIR` set for `npm run check`, `npm run build`, `npm run capture` and `npm run package:mac` alike. The build stops if there is no built panel. The panel is `vendor/panel/dist`, the package workbench-web's `npm run pack:panel` makes; `SCHOLAY_PANEL_DIR` names another built panel's folder. The protocol is `vendor/protocol`. Both are local dependencies (`file:vendor/…`), so `npm ci` needs nothing outside the repository but the registry (`docs/decisions.md`, 7).

`npm run capture` seeds a temporary engine with a paper and its Markdown chapter, then launches the application on it with a hidden window (never shown, never focused) whose views render off the screen, so the pictures need no display (a locked screen gives none), and writes pictures from the views' own pixels. Off the screen each view is drawn at the window's whole width, so a picture shows the files view and the panel side by side, each 1360 points wide. The launch exits with 1 when a picture fails. From source, the first language's launch also takes steps in the panel and replaces the system's dialogs with a recorder: the Projects page (`desktop-projects.png`), the chapter open in the editor (`desktop-editor.png`), and "Import files…" answered by the recorder through `scholayHost` after the main process found the request with `host.pending` (`desktop-host-request.png`, with the recorder's log in `host-calls.jsonl`). Every launch, packaged or not, checks that the page has the six host functions and `sessionToken`, no Node or Electron, that an injected inline script does not run, and that a forged `open` from the page (a connection the engine does not know) is refused. `--capture-plan` and `--record-host` do the steps and the recorder; like `--engine`, a packaged application ignores them, so in a packaged application a genuine request from the panel is not driven by the check.

Run the application:

```sh
electron . --data-dir <folder> [--profile-dir <folder>] [--locale en|zh|ja] [--panel <folder>] [--engine <engine.mjs>] [--node <node>]
```

With no `--data-dir` and no `SCHOLAY_DATA_DIR`, the application uses the engine's default data folder. That is the person's real data, so every test and check names a temporary one.

> **Warning.** The packaged application in `release/` is the real application. Opened by a double-click, or with no `--data-dir`, it uses the default data folder (`~/Library/Application Support/Scholay Workbench` on macOS, `%APPDATA%\Scholay Workbench` on Windows), attaches to an engine already running there and opens its served door on that data. During checks, always start it from a terminal with a temporary folder:
>
> ```sh
> "release/mac-arm64/Scholay Workbench.app/Contents/MacOS/Scholay Workbench" --data-dir "$(mktemp -d)/data" --profile-dir "$(mktemp -d)"
> ```
>
> or with `SCHOLAY_DATA_DIR` set. Stop the engine it started when done.

`--engine`, `--node` and `--panel` (and `SCHOLAY_ENGINE`, `SCHOLAY_NODE`, `SCHOLAY_PANEL`) are taken only by an unpackaged build (`electron .`). A packaged application runs the engine and the panel it carries and says on its standard error which of these it ignored.

The application runs once per profile. A second launch with the same profile brings the first window forward; if it named another data folder, a message says the window still shows the first one. To run two data folders side by side, give each its own `--profile-dir`. The application's own profile (`--profile-dir`, by default `Scholay Workbench Desktop` beside the data folder) is never the data folder.

The protocol and the panel are vendored for now (`vendor/`). They move to the published `@scholay-workbench/protocol` and `@scholay-workbench/panel` once those are published.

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
