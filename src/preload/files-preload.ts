/**
 * The files view's preload: three questions to the engine through the main process (the projects, one page of a
 * folder, the first lines of a file), the application's state, and the events that say to read again.
 */
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("desktopFiles", {
  state: () => ipcRenderer.invoke("desktop:files", "state"),
  projects: () => ipcRenderer.invoke("desktop:files", "projects"),
  list: (projectId: string, dir: string, page: number) => ipcRenderer.invoke("desktop:files", "list", { projectId, dir, page }),
  read: (projectId: string, path: string) => ipcRenderer.invoke("desktop:files", "read", { projectId, path }),
  onEvent: (listener: (event: { type: string }) => void) => {
    const handler = (_e: unknown, payload: { type: string }) => listener(payload);
    ipcRenderer.on("desktop:event", handler);
    return () => ipcRenderer.removeListener("desktop:event", handler);
  },
});
