# Embedding the panel

How a host loads the panel: the desktop application in a window of its own, the VS Code extension in a webview. The panel is the package `@scholay-workbench/panel` (`npm run pack:panel` makes it; it is not published). A host gives it three things: where the engine's served door is, the door's session token, and answers to the engine's host requests. The panel holds no rule and the host decides nothing: the engine asks, the host answers.

## What the package holds

| File | What |
| --- | --- |
| `dist/index.html`, `dist/app.js`, `dist/app.css` | The page the served door serves (`--static <package>/dist`): in a browser, and in a host's window that loads that page (the desktop application) |
| `dist/webview/app.js`, `dist/webview/app.css` | The VS Code webview build. Its page is the extension's, made with `webview-html.js` |
| `dist/webview-html.js`, `dist/webview-html.d.ts` | `webviewHtml()` and `webviewCsp()`, imported as `@scholay-workbench/panel/webview-html`, for the extension's own process |
| `dist/THIRD_PARTY_LICENSES.txt`, `dist/**/app.js.LEGAL.txt` | The licences of the code the bundles hold |
| `docs/` | This file and the panel's decisions |

## The host functions

The engine names six host functions (protocol README, "Host requests"). The panel answers each with the host's function when the host gives one, else with the browser's own (`src/client/host.ts`: in-page dialogs, a typed path, or "a browser cannot do this").

| Name | Params | Answer |
| --- | --- | --- |
| `pickFiles` | `{ multiple?, folders? }` | the chosen paths, or `null` |
| `pickSavePath` | `{ defaultName?, extensions? }` | a path, or `null` |
| `confirm` | `{ message, detail?, vars?, action? }`, English text to translate | `true` or `false` |
| `open` | `{ path }` | `true` once opened with the system's application |
| `reveal` | `{ path }` | `true` once shown in the file manager |
| `openVault` | `{ path }` | `true` once the folder is opened as an Obsidian vault |

A function that throws (or rejects) answers the engine with an error; the engine then refuses the operation with `unavailable`.

Each function is called with two arguments: the params, and **the request it answers**, `{ id, name, connection, key }`: the JSON-RPC id the engine gave the host request, the function's name, the id the engine recorded the panel's connection under (`engine.connections`), and the key the engine gave that connection in `initialize` (protocol 1.1). The id and name are the ones the protocol's client hands the handler from the engine's message (its second argument since protocol 1.1; `withRequest` in `src/client/embed.ts`); `id` is `null` only when a function is called outside the engine's dispatch, which the panel never does. The key lets the host ask the engine which host requests wait on the panel's connection; the panel gives it to the host that showed the page and to no one else.

### What the host must check: `host.pending`

A host function can do what the page cannot: `open` launches a file with its application. So a host answers only what the engine asked (workbench-desktop, `docs/decisions.md`, section 4), and it learns what the engine asked from the engine, never from the page: any script in the page can call the host's functions with any values, and the engine's request ids are predictable (`engine-1`, `engine-2`, …).

Since protocol 1.1 the engine has the operation for it, **`host.pending`** (protocol README, "Which requests wait"): given `{ connection, key }`, it lists the host requests the engine sent on that connection and that have not been answered yet, oldest first, `[{ id, name, params, connection, sentAt }]`. A wrong key and an unknown connection are refused alike (`refused`). A host's bridge checks each call from the page so:

1. The page's call carries `request`: `{ id, name, connection, key }`, as above.
2. The host's own process (the desktop application's main process, the VS Code extension) calls `host.pending` with `{ connection, key }` over **its own** connection to the engine (door 1, or the served door with its token), never through the page.
3. It carries the call out only when one waiting request has that `id` and that `name`, and then with **the params `host.pending` gave**, never the page's. For `open` and `reveal` that is the path the engine checked (every link followed, no program: protocol README, "No program is opened or shown"); the host opens exactly that path.
4. It carries each id out once: it keeps the ids it carried out until the engine no longer lists them, and refuses a second call for the same id.
5. Anything else (no match, the key refused, the engine unreachable) is answered with an error; the engine then refuses the operation with `unavailable`, and the panel says so.

What this leaves to the page is its word on which connection is its own: a script that opened a connection of its own can pass that connection and its key, but then every request it can name is one the engine really sent, for an operation the engine ran and checked. With this check in place a host bridge may ship. A host may refuse more than the engine does (its own check of a path at the moment it opens it, for instance), never less.

`scripts/check-embedding.mjs` shows the check working against a real engine: the host's `pickFiles` in the page hands the connection and key to the check script, which stands for the main process and asks `host.pending` over a connection of its own; the request is listed, with the engine's params, and is answered only then; a wrong key is refused by the engine; once answered, nothing waits. It is the check's own script, not the desktop application's or the extension's code.

## In a host's window: `window.scholayHost`

The one name is **`window.scholayHost`**. A host that shows the page the door served (the desktop application) puts it in the page before the panel's script runs, from its preload through `contextBridge`. The panel reads it once, when it loads. Every member is optional; a member that is not a function is ignored, and that host function falls back to the browser's.

```ts
interface ScholayHost {
  pickFiles?(params, request): unknown;
  pickSavePath?(params, request): unknown;
  confirm?(params, request): unknown;
  open?(params, request): unknown;
  reveal?(params, request): unknown;
  openVault?(params, request): unknown;
  /** The door's session token, when the host holds it and has not left it in session storage. */
  sessionToken?(): string | null | Promise<string | null>;
}
```

The desktop application's earlier preload exposed `window.scholayDesktop.host` (workbench-desktop `85a9aca`); it was removed in `af902a0` because the host could not check a call against the engine. That check can now be made (`host.pending`, above), so the bridge may return as `window.scholayHost`: the preload passes the params and the request (`{ id, name, connection, key }`) to the main process, and the main process checks the request with `host.pending` and carries out the engine's params, as in "What the host must check". No preload is given here to copy, and one that hands `open`, `reveal` or `openVault` to the main process without that check gives every script in the page a way to launch programs. `sessionToken` alone carries no such power.

### The token

The door never takes its token in an address (protocol README, "The served door"). A host's window gives it one of two ways:

1. **Session storage**, as now: the host leaves it under `scholay.sessionToken` in the page's session storage before the panel loads (the desktop preload does this at document start). This is where the door's own sign-in page leaves it too.
2. **`scholayHost.sessionToken()`**: asked when session storage holds no token, before the first connection, and again whenever the door refuses the token kept (the engine restarted and its door has a fresh token). The answer is kept in session storage like a typed one, and the panel's app comes back without a reload (shown in Chromium by `scripts/check-embedding.mjs`: the engine restarted on the same data folder and port, the host's `sessionToken()` gave the fresh token, the app returned). A token the host gives again after the door refused it is not tried twice; the panel's own token form is shown instead.

Either way the page's static files still need the door's page key, which `POST /session` sets; that is the host's business before it loads the page.

## In a VS Code webview

A webview cannot read `serve.json`, has no session storage the door filled, and has no `window.scholayHost`. The webview build (`dist/webview/app.js`) asks the extension for everything over `acquireVsCodeApi().postMessage`, and the extension answers by posting back to the webview.

### The page

```ts
import { webviewHtml } from "@scholay-workbench/panel/webview-html";
import { randomBytes } from "node:crypto";

const root = vscode.Uri.joinPath(context.extensionUri, "node_modules", "@scholay-workbench", "panel", "dist", "webview");
const panel = vscode.window.createWebviewPanel("scholay.panel", "Scholay Workbench", vscode.ViewColumn.One, {
  enableScripts: true,
  localResourceRoots: [root],
  retainContextWhenHidden: true, // else the panel loads again each time it is shown
});
panel.webview.html = webviewHtml({
  base: panel.webview.asWebviewUri(root).toString() + "/",
  cspSource: panel.webview.cspSource,
  nonce: randomBytes(18).toString("base64url"),
  port, // the door's port, from serve.json's url
  lang: "en", // optional
});
```

`webviewHtml` puts `app.js` and `app.css` at the base (no `<base>` element: the panel's own links are after `#`, and a `<base>` would send them to the resource address) and this policy, with the nonce made fresh for each page:

```
default-src 'none'; script-src 'nonce-N'; style-src <cspSource> 'nonce-N'; img-src <cspSource> data:;
font-src <cspSource>; connect-src http://127.0.0.1:P ws://127.0.0.1:P http://localhost:P ws://localhost:P;
base-uri 'none'; form-action 'none'; frame-src 'none'; object-src 'none'
```

Nothing is `unsafe-inline` or `unsafe-eval`. CodeMirror injects its styles at run time; the chapter editor gives it the page's nonce (`EditorView.cspNonce`, read from the page's nonced script). An image a chapter names at a web address is not loaded under this policy (`img-src` holds no web origin); an edition's page images are `data:` and are. A link to a web page is followed as VS Code follows a webview's links; `window.open` (the Data page's "Open" of a linked dataset) is not shown working in a webview.

`webviewHtml` refuses a nonce shorter than 16 characters or not base64 or hex, a port outside 1024 to 65535, a `cspSource` with a space, quote or separator, and a base that is not an absolute URI ending in `/`.

### The messages

Every message either way is an object with `scholay: "panel/1"`. The panel sends requests with a number `id`; the extension answers each once, by that id, with `result` or `error`. The panel ignores any message without the tag, with an id it is not waiting on, or answered twice, and any message event whose `source` is a window other than the page itself or its parent frame. It does not require a source or check the event's origin: VS Code delivers the extension's messages from the webview's outer frame, whose origin is the same `vscode-webview://` one and whose reported source is not stable across VS Code versions. The page's `frame-src 'none'` and the panel's `noopener` links keep other windows from holding a reference to the page in the first place.

| Panel → extension | Extension → panel |
| --- | --- |
| `{ scholay: "panel/1", id, method: "door", params: { origin } }` | `{ scholay: "panel/1", id, result: { rpc, http, token } }` |
| `{ scholay: "panel/1", id, method: "host/<name>", params, request: { id, name, connection, key } }` | `{ scholay: "panel/1", id, result }` or `{ scholay: "panel/1", id, error: { message } }` |

- **`door`** is sent when the panel loads, and again when the door refuses the token (the extension reads `serve.json` again). `origin` is the webview's own, `location.origin`. The answer must be the loopback door: `rpc` `ws://127.0.0.1:<port>/rpc` (or `localhost`, the two the page's policy names), `http` `http://` the same host and port with path `/`, nothing in either address after the path, and a token with no spaces; anything else is refused and the panel says the extension did not give the engine's address, with the reason in the person's language. `door` times out after 15 seconds.
- **`host/<name>`** carries one of the six host functions. `params` is the engine's; `request` is the engine's request as above. It has no timeout: a dialog takes as long as the person takes. The extension answers with VS Code's own dialogs (`showOpenDialog`, `showSaveDialog`, a modal `showWarningMessage` for `confirm`, `env.openExternal` / `revealFileInOS` for `open` and `reveal`), and checks the request first as in "What the host must check": `host.pending` with the request's `connection` and `key`, over the extension's own door-1 connection, and the params it gives.

When the door moves to another port (the engine restarted), the policy's `connect-src` no longer names it: the extension sets `webview.html` again, which loads the panel afresh. If `door` answers with another address while the panel runs, the panel does not take its token.

Light and dark follow VS Code: the panel reads the body classes VS Code sets (`vscode-light`, `vscode-dark`, `vscode-high-contrast`, `vscode-high-contrast-light`).

### The webview's Origin and the door

The door refuses a WebSocket or `POST /rpc` whose `Origin` is not its own (`http://127.0.0.1:<port>`, `http://localhost:<port>`) or one it was told to take: the engine's `--origin <origin>` (repeatable) or `engine.serve`'s `origins` (at most 16; each a scheme and a host, `^[a-z][a-z0-9+.-]*://[^\s/]+$`, compared exactly as given, after a trailing `/` is dropped). Such an origin also reaches `POST /rpc` across origins: the door answers the preflight and names it in `Access-Control-Allow-Origin`, which the panel needs to tell a refused token from an engine that is down.

A webview's page is at `vscode-webview://<id>/…`, so its requests carry `Origin: vscode-webview://<id>`. VS Code does not give the extension that `<id>` through its API, which is why the panel sends it as `door`'s `origin`. The door's origins are fixed when it opens: `engine.serve` while the door listens is refused ("The served door already listens; stop it first"). So the extension:

1. On `door`, checks `params.origin` first: it must match `^vscode-webview://[a-z0-9-]+$` exactly. Anything else (an `http:` or `https:` origin, a path, a second origin) is answered with an error and never added to the door. The value comes from script running in the webview, and an origin added to the door is named in `Access-Control-Allow-Origin` and may open a WebSocket: a web origin added there would leave only the token between that site and the engine.
2. Compares it with the door's origins (`engine.serveState`'s `origins`, over the extension's own door-1 connection). If it is there, answers with the door's address and token.
3. If not, and the extension opened the door: `engine.serveStop`, then `engine.serve` with the origins it had plus this one (the door gets a fresh token and may get another port; every other client of the door is disconnected, a browser tab included), then sets `webview.html` again for the new port, and answers the next `door` from the new `serve.json`. It keeps the origin (in `globalState`, by view type) and passes it from the start the next time it opens the door, or starts the engine with `--origin <it>`.
4. It adds at most one origin per view type, replacing the one it kept rather than adding another, and never restarts the door twice for the same webview load (one `webview.html` it set). Otherwise a page that sends a different origin each time could restart the door again and again, and every restart disconnects all its other clients.
5. It passes exactly what `location.origin` gave, nothing added: the door compares strings.

The extension cannot confirm that the origin the page reports is the webview's real one: VS Code's API does not give it. The checks above bound what a false report can do (a `vscode-webview://` origin only, one per view type, one restart per load); they do not make the report true.

What was shown and what was not: the check below loads the webview build from another `http://127.0.0.1` origin that the engine was told to take with `--origin`, and the same page from an origin it was not told to take, which the door refuses. It was not run inside VS Code, and nothing here confirms the origin a webview reports: that VS Code's webview origin is `vscode-webview://<id>`, that Chromium sends it as the `Origin` of a WebSocket from a webview, and that the `<id>` stays the same for a view type across sessions are what VS Code's sources and behaviour say, not something seen here.

## Checked

`tests/embed.test.ts`, `tests/vscode-bridge.test.ts` and `tests/frame-token.test.ts` (in `npm run check`): which function answers each host request, that a host's function is told the engine's request, the connection and its key through the protocol's own client, the token asked again once on refusal, the frame giving way to the app when a host's fresh token opens the connection behind the token form (the panel's `Engine` and `Frame` together, over the protocol's real client and a fake socket), the message format both ways, an answer from another window refused, every error the webview's page can show translated in Chinese and Japanese, the door's address as the panel takes it, and the webview's page and policy.

`scripts/check-embedding.mjs` (`SCHOLAY_ENGINE=… SCHOLAY_PLAYWRIGHT=… node scripts/check-embedding.mjs`), against a real engine on a fresh data folder, in Playwright's headless Chromium:

- A host's window: the page the door served, with `window.scholayHost` put in by an init script (standing for a preload). The token came only from `sessionToken()`. The host's `pickFiles` threw the first time: a notice showed the refusal and nothing was imported. "Import files…" again made the engine ask the panel's connection for `pickFiles`, answered by the host's function with the engine's request id, the panel's connection id and its key; before answering, each request was checked with `host.pending` (the check script standing for the main process, over a connection of its own) and found waiting with the engine's params; a wrong key was refused; the file is in the library. The host gave `confirm` as a string: removing that record, which a project draws on, showed the browser's dialog with the engine's question, and Cancel left the record. Then the engine was stopped and started again on the same data folder and port: the door refused the kept token, `sessionToken()` gave the new one, and the app came back without a reload.
- The webview build: the page `webviewHtml` made, served from another origin the engine was told to take, with a script standing for the extension. The panel asked for the door with its origin, connected, carried `pickFiles` to the "extension" as `host/pickFiles` with the request and the connection's key, imported the file it answered; the chapter editor opened with CodeMirror's style element carrying the nonce; no policy violation but the check's own script without a nonce, which did not run. The same page from an origin the engine was not told to take could not reach the engine.

Neither is the desktop application or VS Code: the host and the extension were scripts in the page.
