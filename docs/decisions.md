# Decisions

## 1. The shell stays Electron (D1, 2026-12-09)

**Decided.** The application keeps Electron, which the earlier application is built on (Electron 45.6.2 at the time of writing). The engine runs on Electron's own Node: the application starts its own executable with `ELECTRON_RUN_AS_NODE=1` and the engine's `engine.mjs`. A Node the person names (`--node`, `SCHOLAY_NODE`) is used instead when given.

**Why.**

- *The engine needs a Node, and Electron carries one.* The engine is a separate Node process that needs `node:sqlite` (the main repository asks for Node 23.3 or later). Electron 45 carries Node 24.23 with `node:sqlite` built in and unflagged (SQLite 3.54.1). This was checked, not assumed: the built engine starts, takes its lock, answers on door 1 and the served door, and stops when idle under `ELECTRON_RUN_AS_NODE`, from `node_modules/electron` and from the packaged application alike (`tests/engine-link.test.ts`, "runs the engine on Electron's own Node"; the packaged launch in the README). So the application depends neither on a Node the person installed nor on a second Node it bundles. A lighter shell (Tauri) would still have to carry a Node for the engine as a sidecar: Node's own binary is about 75 MB on macOS, with libraries of its own to bundle, which takes away most of the size it saves.
- *Webview parity with the panel.* The panel is written once for the browser, the desktop application and VS Code. VS Code's webviews and Obsidian (where layout and interaction are settled first) are Chromium. Electron is Chromium on every system, so what the panel's authors see is what the application shows. Tauri uses the system's webview: WebKit on macOS and Linux, Chromium only on Windows: three engines to test each page against.
- *Signing and notarising later (D4).* One application bundle, signed and notarised by electron-builder with the hardened runtime. The engine runs as that same signed executable, so there is no second binary to sign. Running as Node needs Electron's `RunAsNode` fuse left on. That fuse lets anyone run the signed executable as Node, so a program could borrow the application's code signature and the permissions macOS has given it. D4 decides whether to accept that, or to turn the fuse off and carry a signed Node of its own. With Tauri the sidecar Node would need signing anyway.
- *Size.* The unsigned arm64 application is 263 MB on disk (`release/mac-arm64/Scholay Workbench.app`: 253 MB of Electron's frameworks, 10 MB of resources with the engine and the panel). That is large. It is what Electron costs, and it includes the Node the engine needs. A Tauri shell with a Node sidecar would be roughly a third of that size. The difference was not judged worth three webview engines and a toolchain change.
- *What is already there.* The earlier application's window, menu, dialog and packaging code is Electron (`docs/stocktaking.md`) and is brought over in pieces. Tauri would mean a Rust main process, a second toolchain for contributors and a rewrite of the parts that are kept.

**What was weighed.** Tauri for its size and its memory use. Rejected for the reasons above. The decision would be looked at again if the engine stopped needing Node, or if the panel had to run in WebKit anyway.

## 2. The application is a client of the one engine; it opens the served door through door 1

On start the application reads `engine.lock` in its data folder. If an engine runs, it connects over door 1 with that lock's token. If none runs, it starts one (`engine.mjs <data folder>`, without `--serve`), waits for the lock and connects. If the served door is not open yet, it opens it as a client (`engine.serve` with the panel's folder). If a door is open already (opened by another shell or by hand), the application uses it as it is, whatever it serves. The application closes the door at quit only if it opened it (`engine.serveStop`). It leaves the engine to stop by itself once no client is connected, as the Obsidian plugin does.

It does not start the engine with `--serve`. An engine with an open door stays until it is stopped, so such an engine would outlive the application. A second shell would also find a door it could not tell was the application's.

The engine's output goes to `logs/engine.log` in the application's profile, never in the data folder.

## 3. The token reaches the panel without an address or a cookie

The application reads the served door's token from `serve.json`. It never puts the token in an address and never sets it as a cookie. Two things carry it:

- the panel's session (an in-memory partition of its own) adds `Authorization: Bearer <token>` to every request to the door's origin and to no other address, so the door serves the panel's static files without its sign-in page;
- the panel's preload asks the main process for the token at document start and leaves it in the page's session storage under `scholay.sessionToken`. The door's own sign-in page leaves it in the same place, and the panel reads it there to open its WebSocket. The main process answers only the panel's main frame, and only at the door's origin.

The window loads the door's root. Its view may navigate to the door's origin and nowhere else. It opens no new window, attaches no webview and is granted no permission. Both views run with `contextIsolation`, `sandbox` and without `nodeIntegration`. The door's `--origin` is not needed: the panel is loaded from the door's own origin.

## 4. Host requests: the system's dialogs, answered in the main process

The application's door 1 connection answers `pickFiles`, `pickSavePath`, `confirm`, `open`, `reveal` and `openVault` with Electron's dialogs and shell (`src/main/host.ts`). A confirmation shows the engine's text, translated. The panel's own WebSocket connection still answers with the panel's browser handlers, because the panel takes a host's handlers only from W5. The panel's preload already offers the system's dialogs as `window.scholayDesktop.host` for that step. So a host request reaches the system's dialogs today when a call is made by the application itself, and not yet when the panel makes it.

## 5. A window of two views

One `BaseWindow` holds two `WebContentsView`s. On the left is the files view, the application's own page, reading a project's files through `projects.list`, `project.files` and `project.readFile` via the main process; it never holds a token. On the right is the panel, served by the door. The files view can be hidden from the View menu. Keeping the two pages apart keeps the panel's origin to itself and the application's page free of the door's token.

## 6. The data folder

The default data folder (the engine's own, `~/Library/Application Support/Scholay Workbench` on macOS) is used only when the person runs the application and names none. Tests and checks name a temporary one (`--data-dir`, `SCHOLAY_DATA_DIR`). `npm run dev` makes a temporary one unless one is named. Electron's own user data goes to a separate profile folder (`Scholay Workbench Desktop`, or `--profile-dir`), which may not lie inside the data folder.

## 7. The protocol package comes from a local build for now

`@scholay-workbench/protocol` is installed from a local build (`package.json`). It moves to the published npm package once that is published. esbuild bundles it into the main process, so the packaged application carries no `node_modules`.
