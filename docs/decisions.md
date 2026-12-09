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

The panel's preload exposes `window.scholayHost` (4: `sessionToken()` and the six host functions) and nothing else: no Node, no Electron. Its `sessionToken()` gives the door's token as the main process holds it now, for a panel whose kept token the door refused.

**Content security policy.** The served door sends only `frame-ancestors 'self'`. The application adds a second policy to every response from the door's origin in the panel's session (`panelCsp` in `src/main/served.ts`): scripts, fonts and connections from the door's own origin and its WebSocket only, no inline or evaluated script, no plugins, no `<base>`, and forms posted only to the door. Inline styles stay allowed, since the panel sets them. Both policies apply. This is hardening, not a product rule. The engine and web teams are asked to send such a policy from the door itself, so a browser gets it too. Checked on the packaged application: an inline script injected into the panel's page does not run (`npm run capture` prints `injectedRan: false`). The door's own sign-in page needs an inline handler and no longer works in the window. It is not needed there, because the token travels in a header.

**Links out.** A link the panel opens in a new window (`target="_blank"`, `window.open`) goes to the system's browser when it is an http or https address off this machine (`externalLink`). Any other address is refused. A link that would navigate the panel's view in place is refused without a message. The view never leaves the door's origin.

## 4. Host requests: the system's dialogs, answered in the main process

The application answers `pickFiles`, `pickSavePath`, `confirm`, `open`, `reveal` and `openVault` with Electron's dialogs and shell (`src/main/host.ts`). A confirmation shows the engine's text, translated. They reach those handlers two ways:

- **On the application's own door 1 connection**, from the engine directly.
- **On the panel's WebSocket connection**, in the packaged application as in an unpackaged build (since 2026-12-09, protocol 1.1 and workbench-web `bed9c5a`): the panel calls `window.scholayHost.<name>(params, request)`, the host interface of workbench-web's `docs/embedding.md`, which the panel's preload puts in the page. `request` is `{ id, name, connection, key }`: the engine's JSON-RPC id, the name, the id the engine recorded the panel's connection under, and the key the engine gave that connection in `initialize`.

**The page's word is not taken.** Any script in the panel's origin can call `scholayHost` with values of its choosing, and the engine's request ids are predictable (`engine-1`, `engine-2`, …). `open` is `shell.openPath`, which would launch a program. So the preload passes on only the name and the request, never the page's params, and the main process (`src/main/panel-host.ts`, `PanelHostCheck`):

1. refuses at once a call with no string id, connection or key, or whose request names another function;
2. asks the engine, over **its own** door 1 connection, `host.pending { connection, key }`. The engine refuses a wrong key and an unknown connection alike;
3. carries the call out only when exactly one request the engine lists has the page's id and name and was not carried out already, and then with **the params `host.pending` gave**. It keeps the ids it carried out until the engine stops listing them, so each is carried out once, also when two calls with one id come at once;
4. checks again, after the engine's answer, that the sender is still the panel's main frame at the same door.

Anything else is answered with an error the page shows in the person's language ("The engine is not waiting for this answer", "The engine does not know this connection", "The engine could not be reached", "Not allowed"). At most 16 checks are with the engine at once; more are refused at once. This is the check `embedding.md` ("What the host must check") asks of a host before its bridge ships, so the bridge ships.

The earlier check watched the panel view's WebSockets with the view's debugger and was given in unpackaged builds only, until the engine could list waiting requests (`a7f208b`). It is gone with its reconnect-after-detach logic and the capture step that drove it: the engine now says what waits, which needs no debugger and does not break when the developer tools take it.

**What the page can still do.** It can answer a request the engine is waiting on, through the system's dialog or on the engine's own path. That is what the engine asked for. It cannot make the application pick with other options, show other text, or open, show or hand to Obsidian a path the engine did not name. Its word on which connection is its own stays its word: the page holds the door's token (in session storage), so a script in the panel's origin can open a socket of its own, start an operation that ends in `host/open`, and pass that connection, its key and the request on. Every request it can name that way is one the engine really sent, for an operation the engine ran and checked.

**No program is opened.** Since protocol 1.1 the engine refuses an `open` or `reveal` of a program before it asks any host: an application bundle, a script or installer type, a Finder alias, a file bound to one application, a plain file with an execute bit unless it is a document type (protocol README, "No program is opened or shown"). The application holds no such list (it holds no rule) and checks again with the protocol's own: `open`, `reveal` and `openVault` call `checkBeforeOpening` (`@scholay-workbench/protocol/open-check/node`) as their last step, with nothing awaited between it and `shell.openPath`, `shell.showItemInFolder` or `shell.openExternal`, and hand the system only the path it answers, every link followed (`src/main/host.ts`). A file swapped after the engine's check (a document replaced by a link to a script, a file given an application's type) is refused there, on the application's own connection and the panel's alike, and the host request is answered with an error: the engine's own message, translated by the main catalogues. It still refuses more than the engine: `open`, `reveal` and `openVault` from the panel are held to paths that, with links resolved, lie in the engine's data folder, its library folder or a project's folder (`insideEngineFolders`, asked of the engine with `engine.info` and `projects.list` at each call). What is left is the moment between the check and the system's opening, which no check in the application closes.

**Errors.** The main process answers `{ value }` or `{ error }`, and the preload throws the error's text alone, so the page shows the translated text without Electron's own English wording around it (seen in the window's check in English, Chinese and Japanese).

**Checked.** `tests/panel-host.test.ts`: the check against a scripted engine (once, the engine's params, another name or id, nothing waiting, another connection's id with the page's key, a wrong key, an unknown connection, a malformed request, an unreachable engine, two calls at once, the limit); and against the engine the build carries (`SCHOLAY_ENGINE_DIR`) on temporary folders: a page's WebSocket to the served door whose host functions pass their requests to the check, with `host.pending` asked over the application's door 1 connection. Before anything waited, `open` and `pickFiles` calls from the page were refused. `library.import`'s `pickFiles` was carried out with the engine's params and the file imported; inside it, an `open` with the `pickFiles` id, an id the engine never sent, another connection's id with the page's key (refused by the engine), another connection with its own key, a call without a key, and the same call a second time were all refused. `library.open` of the imported document reached the recorder's `openPath` with a path in the library folder. A script imported as `tidy-up.command` was refused by the engine (`refused`, extension `command`) and never reached the recorder; the document given an execute bit was still opened, as the engine's rule says. In the launched application (`npm run capture`, from source, with `--record-host`): "Import files…" in the panel made the engine send `host/pickFiles` on the panel's connection, the panel called `scholayHost.pickFiles` with its connection and key, the main process found the request with `host.pending` and answered with the recorder, and the library showed the file. In every launch, from source and packaged, the page had the six host functions and `sessionToken` and a forged `open` was refused by the engine. Not checked: the real system dialogs, a genuine request driven in the packaged window (its check runs no steps), and the folder limit in the window.

The earliest bridge (`window.scholayDesktop.host`, `85a9aca`) passed the page's name and parameters straight to the handlers, and was removed in `af902a0`.

## 5. A window of two views

One `BaseWindow` holds two `WebContentsView`s. On the left is the files view, the application's own page, reading a project's files through `projects.list`, `project.files` and `project.readFile` via the main process; it never holds a token. On the right is the panel, served by the door. The files view can be hidden from the View menu. Keeping the two pages apart keeps the panel's origin to itself and the application's page free of the door's token.

## 6. The data folder

The default data folder (the engine's own, `~/Library/Application Support/Scholay Workbench` on macOS) is used only when the person runs the application and names none. Tests and checks name a temporary one (`--data-dir`, `SCHOLAY_DATA_DIR`). `npm run dev` makes a temporary one unless one is named. Electron's own user data goes to a separate profile folder (`Scholay Workbench Desktop`, or `--profile-dir`), which may not lie inside the data folder. The packaged application in `release/` therefore opens the person's real data when it is double-clicked. The README warns about this.

The application runs once per profile (Electron's single-instance lock, which is keyed to the profile). A second launch hands its data folder to the first. If the folders differ, the first says so in a message and keeps its own folder. Two data folders side by side need two profiles.

**Development options.** `--engine`, `--node` and `--panel`, and their environment variables, replace the engine's script, the Node it runs on and the panel's folder. They are taken only when the application is not packaged. In a signed application they would let an environment variable run any program under the application's identity, or serve other pages in its window. A packaged application ignores them and says so on its standard error. `--data-dir`, `--profile-dir`, `--locale` and `--capture` stay.

**Keeping the link** (`src/main/supervisor.ts`). One attempt to connect runs at a time. A link that connected but could not open the door is closed before the next attempt, so retries leave no connections behind to keep the engine from going idle. When the engine goes away, the link and its door are dropped at once. The files view then says the engine stopped instead of using a dead door, and the application connects again, starting an engine if none runs. A link never connects or starts an engine by itself when it is called, so the files view cannot race the reconnection. A new door has a new token and perhaps a new port, so the panel is loaded again. `tests/engine-link.test.ts` ("keeping the link") kills a real engine and checks this.

## 7. The protocol and the panel are vendored for now

`@scholay-workbench/protocol` is `file:vendor/protocol`: the main repository's `packages/protocol`, built by `npm run sync:protocol -- <the public workbench checkout>` (the same script as workbench-web's; a checkout whose remotes are not the public repository is refused). Protocol 1.1.0 (2026-12-09) was built from a clone of the public checkout at `12cfb97` with the 1.1 protocol package of the public export laid over `packages/protocol`, not yet committed there, so `vendor/protocol/VENDORED.txt` says "with uncommitted changes"; it is to be built again from the public commit once that is pushed. The panel is workbench-web `bed9c5a` (branch `panel-w1-w5`), packed in a clean clone of it. The main catalogues (`locales/zh.json`, `ja.json`) were synced from the same public export. esbuild bundles it into the main process, so the packaged application carries no `node_modules`.

`@scholay-workbench/panel` is `file:vendor/panel`: the package workbench-web's `npm run pack:panel` makes, copied in unchanged by `npm run sync:panel -- <its .tgz> --source <the workbench-web checkout>`. `vendor/panel/VENDORED.txt` holds the tarball's SHA-256 and the commit the checkout stood at (a checkout with uncommitted changes is refused); `vendor/protocol/VENDORED.txt` holds the main repository's commit. The build stops when there is no built panel, so no application is packaged without one. The build copies its `dist/` page (not the VS Code webview build) into `build/panel`, and the application has the served door serve that folder (`engine.serve`, 2).

Neither path in `package.json` or `package-lock.json` leaves the repository, so `npm ci` works in a fresh clone. Both move to the published packages once they are published.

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
