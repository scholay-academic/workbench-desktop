# Stocktaking: the earlier desktop application (D1)

The earlier desktop application is a private repository, read at its tag `pre-rewrite`. It is a reference, not a source: nothing is copied from it on speculation, and nothing that names a school, a thesis, a person or a private project, and no data, credential or generated runtime file, comes here. A module is brought only when a step here needs it, one at a time, cleaned, with what was brought and from where said in the commit.

Paths below are relative to the root of that repository.

## What it is

An Electron application (Electron 45, a main process in TypeScript bundled by esbuild to CommonJS, a React renderer built by Vite) that held its own engine in the main process: a SQLite store, the library and its importers, project folders and their watchers, a writing workbench, a research runtime spoken to over JSON-RPC, and an MCP server for agents. The renderer reached all of it through one `invoke` bridge.

## What is kept

| Part | Where | What is kept, and how |
| --- | --- | --- |
| Window handling | `desktop/main.ts` (the `window()` function, `app.on("activate")`, `second-instance`, `window-all-closed`) | One main window; hide rather than close on macOS; one instance per profile; restore on a second launch. Rewritten for a window of two views (files, panel). |
| Window security | `desktop/main.ts` (`webPreferences`, `setWindowOpenHandler`, `will-navigate`, `will-attach-webview`, permission handlers) | `contextIsolation`, no `nodeIntegration`, `sandbox`, no new windows, no webviews, every permission refused. Navigation is now limited to the served door's origin instead of a custom scheme. |
| Menu handling | `desktop/main.ts` (`buildMenu`) | The menu template with role items carrying translated labels (Electron's own role labels are English only), rebuilt when the language changes. Brought cleaned into `src/main/menu.ts` (D3). |
| Native dialogs | `desktop/host/electron.ts` (`dialogs`, `openPath`, `reveal`) | Open and save dialogs, a message box for a confirmation, open with the system's application, show in Finder. Brought cleaned into `src/main/host.ts`, answering the engine's host requests (`pickFiles`, `pickSavePath`, `confirm`, `open`, `reveal`). The keychain, clipboard and Trash helpers stay behind: no host request asks for them. |
| Preload boundary | `desktop/preload.ts` | A preload that exposes a small object through `contextBridge` and nothing of Node. Its contents (a bridge to the old engine's handlers) go; the shape stays, narrower: one preload for the files view, one for the panel. |
| Interface language | `desktop/i18n.ts`, `tests/desktop/i18n.test.ts` | English text as the key, catalogues for Chinese and Japanese, `{name}` placeholders, the system's preferred languages picking the locale. Brought cleaned into `src/main/i18n.ts` (D2). |
| Packaging | `package.json` (`build` section, `package:mac`, `package:dmg`), `scripts/verify-package.mjs`, `scripts/smoke-packaged.mjs`, `scripts/make-icon.sh`, `assets/icon/` | electron-builder for macOS, unsigned (`identity: null`) until D4. The icon pipeline is kept in mind; the icon itself is not brought until D4. |
| The PDF reader | `frontend-user/src/shared/components/PdfViewer.tsx`, `frontend-user/src/shared/components/pdf-viewer/`, `frontend-user/src/desktop/LocalPdfReader.tsx` | pdf.js (`pdfjs-dist`, `react-pdf`) with a toolbar, multi-page scroll and a text layer. Kept for D3's second part, fitted to the panel (W4); it is React, so it is rebuilt as plain DOM over pdf.js when brought. |
| The CodeMirror set-up | `frontend-user/src/desktop/TextEditor.tsx` | CodeMirror 6 with line numbers, history, search, the merge view and legacy modes for LaTeX and Python. Kept for D3's second part (the manuscript editor, W4). |

## What goes

| Part | Where | Why |
| --- | --- | --- |
| Its engine | `desktop/engine.ts`, `desktop/engine-api.ts`, `desktop/engine-server.ts`, `desktop/engine-client.ts`, `desktop/engine-host.ts`, `desktop/engine-wire.ts`, `desktop/engine-lock.ts`, `desktop/workspace.ts`, `desktop/workbench/`, `desktop/runtime/` | The workbench engine replaces it. The application is a client of that engine through the protocol and holds no rule. |
| Its stores | `desktop/store.ts`, `desktop/ui-state.ts`, `desktop/drafts.ts`, `desktop/undo.ts` | Records live in the engine's store. |
| Its library and importers | `desktop/library*.ts`, `desktop/importers/`, `desktop/resource*.ts`, `desktop/project-resources.ts`, `desktop/fingerprints.ts`, `desktop/images.ts` | The engine's library operations replace them; the importers were one-off migrations of private data. |
| Its research and agent layer | `desktop/research*.ts`, `desktop/research/`, `desktop/mcp.ts`, `desktop/skills.ts`, `desktop/tool-environment.ts` | An assistant is any agent the engine speaks to; the engine serves Scholay's tools. |
| Its page layouts | `frontend-user/src/desktop/*.tsx` (apart from the reader and the editor above), `frontend-user/src/desktop/*.css`, `frontend-user/src/stores/` | Layout, interaction and style are settled in the Obsidian version and rebuilt in the panel. |
| Its built-in browser panes | `desktop/webpane.ts`, `desktop/web-allow.ts` | Not part of the plan; may be weighed again later with its own reason. |
| Its custom schemes | `desktop/main.ts` (`scholay:` and `scholay-preview:` handlers) | The panel comes from the engine's served door; previews are the engine's to serve. |
| Smoke scripts against its engine | `scripts/smoke-*.mjs`, `scripts/smoke-*.ts`, `scripts/seed-demo.ts`, `scripts/demo/`, `tests/desktop/` (apart from the i18n test) | They test what goes. Several name private projects and data; none is brought. |
| Private material | `docs/` (several studies and migration notes), `resources/`, `artifacts/`, `release/`, `design-qa.md` | Private history, generated output and earlier product resources. Nothing is brought. |

## What comes out cleaned

So far:

- `src/main/i18n.ts` from `desktop/i18n.ts` (D2): the same functions, catalogues layered (the application's own over the main repository's), no plural helper until a string needs one.
- `src/main/host.ts` from `desktop/host/electron.ts` (D2): the dialogs, open and reveal only, behind an interface so the routing is tested in Node.
- `src/main/menu.ts` from the menu template in `desktop/main.ts` (D3): the roles and their labels; the commands that drove the old renderer are replaced by the shell's own (show the files, reload the panel).

Nothing else is brought yet.
