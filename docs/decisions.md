# Decisions

## 1. The shell stays Electron (D1, 2026-12-09)

**Decided.** The application keeps Electron, which the earlier application is built on (Electron 45.6.2 at the time of writing). The engine runs on Electron's own Node: the application starts its own executable with `ELECTRON_RUN_AS_NODE=1` and the engine's `engine.mjs`. A Node named with `--node` or `SCHOLAY_NODE` is used instead, in an unpackaged build only (6).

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

The window loads the door's root. Its view may navigate to the door's origin and nowhere else. It opens no window of its own, attaches no webview and is granted no permission. Both views run with `contextIsolation`, `sandbox` and without `nodeIntegration`. The door's `--origin` is not needed: the panel is loaded from the door's own origin.

The panel's preload exposes nothing to the page. Only the token is put into session storage.

**Content security policy.** The served door sends only `frame-ancestors 'self'`. The application adds a second policy to every response from the door's origin in the panel's session (`panelCsp` in `src/main/served.ts`): scripts, fonts and connections from the door's own origin and its WebSocket only, no inline or evaluated script, no plugins, no `<base>`, and forms posted only to the door. Inline styles stay allowed, since the panel sets them. Both policies apply. This is hardening, not a product rule. The engine and web teams are asked to send such a policy from the door itself, so a browser gets it too. Checked on the packaged application: an inline script injected into the panel's page does not run (`npm run capture` prints `injectedRan: false`). The door's own sign-in page needs an inline handler and no longer works in the window. It is not needed there, because the token travels in a header.

**Links out.** A link the panel opens in a new window (`target="_blank"`, `window.open`) goes to the system's browser when it is an http or https address off this machine (`externalLink`). Any other address is refused. A link that would navigate the panel's view in place is refused without a message. The view never leaves the door's origin.

## 4. Host requests: the system's dialogs, answered in the main process

The application's door 1 connection answers `pickFiles`, `pickSavePath`, `confirm`, `open`, `reveal` and `openVault` with Electron's dialogs and shell (`src/main/host.ts`). A confirmation shows the engine's text, translated. The tests route these to a recorder. That the real dialogs appear was not checked in a test.

The panel's own WebSocket connection still answers with the panel's browser handlers (a file input, `window.confirm`), because the panel takes a host's handlers only from W5. So a host request reaches the system's dialogs today when a call is made on the application's own connection, and not when the panel makes it.

**The panel gets no bridge of its own choosing.** An earlier build offered the panel `window.scholayDesktop.host.{pickFiles, pickSavePath, confirm, open, reveal, openVault}` and passed the page's name and parameters straight to the handlers. That reversed the host-request model. The page, not the engine, chose what was opened. `open` is `shell.openPath`, which launches an `.app` or `.command` file. Any script in the panel's origin could then run a program, including injected content or a door another client opened on a folder of its own. The bridge was removed from the preload and from the main process. When it returns with W5, the main process answers a panel call only if it matches a host request the engine has sent on the panel's connection and is still waiting on (same request id and name). The engine stays the only one that decides what is opened.

## 5. A window of two views

One `BaseWindow` holds two `WebContentsView`s. On the left is the files view, the application's own page, reading a project's files through `projects.list`, `project.files` and `project.readFile` via the main process; it never holds a token. On the right is the panel, served by the door. The files view can be hidden from the View menu. Keeping the two pages apart keeps the panel's origin to itself and the application's page free of the door's token.

## 6. The data folder

The default data folder (the engine's own, `~/Library/Application Support/Scholay Workbench` on macOS) is used only when the person runs the application and names none. Tests and checks name a temporary one (`--data-dir`, `SCHOLAY_DATA_DIR`). `npm run dev` makes a temporary one unless one is named. Electron's own user data goes to a separate profile folder (`Scholay Workbench Desktop`, or `--profile-dir`), which may not lie inside the data folder. The packaged application in `release/` therefore opens the person's real data when it is double-clicked. The README warns about this.

The application runs once per profile (Electron's single-instance lock, which is keyed to the profile). A second launch hands its data folder to the first. If the folders differ, the first says so in a message and keeps its own folder. Two data folders side by side need two profiles.

**Development options.** `--engine`, `--node` and `--panel`, and their environment variables, replace the engine's script, the Node it runs on and the panel's folder. They are taken only when the application is not packaged. In a signed application they would let an environment variable run any program under the application's identity, or serve other pages in its window. A packaged application ignores them and says so on its standard error. `--data-dir`, `--profile-dir`, `--locale` and `--capture` stay.

**Keeping the link** (`src/main/supervisor.ts`). One attempt to connect runs at a time. A link that connected but could not open the door is closed before the next attempt, so retries leave no connections behind to keep the engine from going idle. When the engine goes away, the link and its door are dropped at once. The files view then says the engine stopped instead of using a dead door, and the application connects again, starting an engine if none runs. A link never connects or starts an engine by itself when it is called, so the files view cannot race the reconnection. A new door has a new token and perhaps a new port, so the panel is loaded again. `tests/engine-link.test.ts` ("keeping the link") kills a real engine and checks this.

## 7. The protocol package comes from a local build for now

`@scholay-workbench/protocol` is installed from a local build (`package.json`). It moves to the published npm package once that is published. esbuild bundles it into the main process, so the packaged application carries no `node_modules`.

## 8. Electron's fuses (2026-12-09)

The package sets Electron's fuses (`build.electronFuses` in `package.json`, written by electron-builder through `@electron/fuses` before signing):

| Fuse | Set | Why |
| --- | --- | --- |
| `RunAsNode` | on | The engine runs on the application's own executable with `ELECTRON_RUN_AS_NODE` (1). Whether it stays on is D4's question. |
| `EnableNodeOptionsEnvironmentVariable` | off | `NODE_OPTIONS` could load code into the application. This also turns off `NODE_EXTRA_CA_CERTS`, for the engine as well. If a person behind a proxy with its own certificate needs it, the engine has to take certificates another way. |
| `EnableNodeCliInspectArguments` | off | No `--inspect` debugger, no `SIGUSR1` inspector in the shipped application. |
| `EnableEmbeddedAsarIntegrityValidation` | on | `app.asar` must match the hash in `Info.plist`. |
| `OnlyLoadAppFromAsar` | on | The application's code is loaded from `app.asar` only. |
| `EnableCookieEncryption` | on | The panel's session keeps no cookie, but none would be stored in plain text. |
| `LoadBrowserProcessSpecificV8Snapshot` | off | Electron's default. |
| `GrantFileProtocolExtraPrivileges` | on, for now | The files view is loaded from `file://`. Moving it to a custom protocol would let this fuse go off. |

`resetAdHocDarwinSignature` is on. Changing the fuses breaks the executable's ad hoc signature, and on Apple silicon macOS then kills the unsigned application at start. This was seen: the first package with fuses was killed at once. D4's real signing replaces the ad hoc signature.

Checked on the packaged application (`npx @electron/fuses read`, then a launch on a temporary folder): the fuses read as above. The application started its own engine as Node, opened the door, showed the panel and ignored `SCHOLAY_ENGINE`.
