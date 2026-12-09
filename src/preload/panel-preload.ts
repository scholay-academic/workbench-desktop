/**
 * The panel's preload. At document start it leaves the served door's token in the page's session storage under
 * `scholay.sessionToken`, where the door's own sign-in page leaves it and where the panel reads it; the token is
 * never in an address. It exposes nothing to the page: nothing of Node, and no bridge to the system's dialogs or
 * file manager. Those come back only with workbench-web W5, and then only to answer a host request the engine has
 * sent on the panel's own connection and that is still waiting (docs/decisions.md, 4).
 */
import { ipcRenderer } from "electron";

const pageTokenKey = "scholay.sessionToken";

try {
  const token = ipcRenderer.sendSync("desktop:panel-token");
  if (typeof token === "string" && token) window.sessionStorage.setItem(pageTokenKey, token);
} catch {
  // A page at another origin gets no token; the main process refuses it.
}
