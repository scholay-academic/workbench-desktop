/**
 * The panel's preload. At document start it leaves the served door's token in the page's session storage under
 * `scholay.sessionToken`, where the door's own sign-in page leaves it and where the panel reads it; the token is
 * never in an address.
 *
 * It puts `window.scholayHost` in the page, the host interface workbench-web's docs/embedding.md defines:
 * `sessionToken()`, and in an unpackaged build the six host functions (docs/decisions.md, 4). Each host function
 * passes on only the name and the request it says it answers (`{ id, name, connection }`), never the page's params:
 * the main process answers only a host request the engine sent on the panel's own connection and is still waiting
 * on, with the params the engine sent (src/main/panel-host.ts). Nothing of Node or of Electron reaches the page.
 */
import { contextBridge, ipcRenderer } from "electron";

const pageTokenKey = "scholay.sessionToken";

try {
  const token = ipcRenderer.sendSync("desktop:panel-token");
  if (typeof token === "string" && token) window.sessionStorage.setItem(pageTokenKey, token);
} catch {
  // A page at another origin gets no token; the main process refuses it.
}

/** Only plain values of the request cross: an id, a name, a connection id. */
function plainRequest(r: unknown) {
  const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
  const plain = (v: unknown) => (typeof v === "string" || typeof v === "number" ? v : null);
  return { id: plain(o.id), name: plain(o.name), connection: plain(o.connection) };
}

/** The main process answers `{ value }` or `{ error }`; an error is thrown with its text alone (already translated). */
const ask = (name: string) => async (_params: unknown, request: unknown) => {
  const r = await ipcRenderer.invoke("desktop:host", name, plainRequest(request));
  if (r && typeof r === "object" && "value" in r) return r.value;
  throw new Error(typeof r?.error === "string" ? r.error : "Not allowed");
};

let bridge = false;
try {
  bridge = ipcRenderer.sendSync("desktop:host-bridge") === true;
} catch {
  bridge = false;
}

contextBridge.exposeInMainWorld("scholayHost", {
  ...(bridge
    ? {
        pickFiles: ask("pickFiles"),
        pickSavePath: ask("pickSavePath"),
        confirm: ask("confirm"),
        open: ask("open"),
        reveal: ask("reveal"),
        openVault: ask("openVault"),
      }
    : {}),
  /** The door's token as the main process holds it now: after the engine came back, its door's fresh one. */
  sessionToken: () => ipcRenderer.invoke("desktop:panel-token-now"),
});
