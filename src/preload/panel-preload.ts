/**
 * The panel's preload. At document start it leaves the served door's token in the page's session storage under
 * `scholay.sessionToken`, where the door's own sign-in page leaves it and where the panel reads it; the token is
 * never in an address. It also offers the system's dialogs as `scholayDesktop.host`, for the panel to answer the
 * engine's host requests with once it takes a host's handlers (workbench-web W5). Nothing of Node reaches the page.
 */
import { contextBridge, ipcRenderer } from "electron";

const pageTokenKey = "scholay.sessionToken";

try {
  const token = ipcRenderer.sendSync("desktop:panel-token");
  if (typeof token === "string" && token) window.sessionStorage.setItem(pageTokenKey, token);
} catch {
  // A page at another origin gets no token; the main process refuses it.
}

const call = (name: string) => (params: unknown) => ipcRenderer.invoke("desktop:host", name, params);

contextBridge.exposeInMainWorld("scholayDesktop", {
  host: {
    pickFiles: call("pickFiles"),
    pickSavePath: call("pickSavePath"),
    confirm: call("confirm"),
    open: call("open"),
    reveal: call("reveal"),
    openVault: call("openVault"),
  },
});
