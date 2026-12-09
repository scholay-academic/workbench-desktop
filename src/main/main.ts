/**
 * The application's main process: one window over the engine. On start it finds or starts the one engine for
 * its data folder, opens the served door through door 1, and shows two views: the project's files (its own page,
 * read through operations) and the panel the door serves, behind the door's token. It answers the engine's host
 * requests with the system's dialogs. It holds no rule.
 */
import fs from "node:fs";
import path from "node:path";
import { BaseWindow, Menu, WebContentsView, app, dialog, ipcMain, nativeImage, nativeTheme, session, shell, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from "electron";
import { EngineLink, type Runtime } from "./engine-link.ts";
import { filesBridge, filesRequests } from "./files.ts";
import { hostHandlers, hostNames, type Native } from "./host.ts";
import { resolveLocale, translator } from "./i18n.ts";
import { menuTemplate } from "./menu.ts";
import { readOptions, placeOfProcess, type Options } from "./options.ts";
import { doorRoot, mayNavigate, takesToken } from "./served.ts";

const resourcesRoot = app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), "build");
const bundled = {
  engine: path.join(resourcesRoot, "engine", "engine.mjs"),
  panel: fs.existsSync(path.join(resourcesRoot, "panel", "index.html")) ? path.join(resourcesRoot, "panel") : null,
};

let options: Options;
try {
  options = readOptions(process.argv, placeOfProcess(), bundled);
} catch (e: any) {
  console.error(e?.message ?? String(e));
  process.exit(2);
}
// Electron's own user data lives in the application's profile, never in the engine's data folder.
app.setPath("userData", options.profileDir);
app.setPath("sessionData", path.join(options.profileDir, "session"));
app.setName("Scholay Workbench");

const locale = resolveLocale(options.locale ? [options.locale] : app.getPreferredSystemLanguages());
// A language named for a check reaches the panel's pages too (navigator.language).
if (options.locale) app.commandLine.appendSwitch("lang", options.locale);
const t = translator(locale);

if (!app.requestSingleInstanceLock()) app.quit();

let win: BaseWindow | null = null;
let filesView: WebContentsView | null = null;
let panelView: WebContentsView | null = null;
let filesShown = true;
let link: EngineLink | null = null;
let quitting = false;
let startError = "";
const filesWidth = 260;

const native = (): Native => ({
  showOpenDialog: (o) => (win ? dialog.showOpenDialog(win, o) : dialog.showOpenDialog(o)),
  showSaveDialog: (o) => (win ? dialog.showSaveDialog(win, o) : dialog.showSaveDialog(o)),
  showMessageBox: (o) => (win ? dialog.showMessageBox(win, o) : dialog.showMessageBox(o)),
  openPath: (p) => shell.openPath(p),
  showItemInFolder: (p) => shell.showItemInFolder(p),
  openExternal: (url) => shell.openExternal(url),
});
const host = hostHandlers(native(), t);

/** The engine runs on the application's own Node (Electron's, run as Node), unless a Node is named. */
const runtime = (): Runtime =>
  options.nodePath ? { command: options.nodePath } : { command: process.execPath, env: { ELECTRON_RUN_AS_NODE: "1" } };

const doorOrigin = () => link?.door?.origin ?? null;

function layout() {
  if (!win || !filesView || !panelView) return;
  const { width, height } = win.getContentBounds();
  const left = filesShown ? Math.min(filesWidth, Math.max(0, width - 200)) : 0;
  filesView.setVisible(filesShown);
  filesView.setBounds({ x: 0, y: 0, width: left, height });
  panelView.setBounds({ x: left, y: 0, width: Math.max(0, width - left), height });
}

/** A view that loads nothing but its own page, opens no window, attaches no webview and is granted nothing. */
function lockDown(contents: WebContents, allowed: (url: string) => boolean) {
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  const guard = (event: { preventDefault(): void }, url: string) => {
    if (!allowed(url)) event.preventDefault();
  };
  contents.on("will-navigate", guard);
  contents.on("will-redirect", guard);
  contents.on("will-frame-navigate", (event) => {
    if (!allowed(event.url)) event.preventDefault();
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
}

const filesPage = () => path.join(app.getAppPath(), "dist", "files", "index.html");
const filesUrl = () => new URL(`file://${filesPage()}`).href;

function createWindow() {
  win = new BaseWindow({
    width: 1360,
    height: 880,
    minWidth: 900,
    minHeight: 600,
    title: "Scholay Workbench",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1e1e1e" : "#ffffff",
    show: !options.capture,
  });
  const secure = {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    webviewTag: false,
    spellcheck: false,
  };
  filesView = new WebContentsView({
    webPreferences: { ...secure, preload: path.join(app.getAppPath(), "dist", "files-preload.cjs") },
  });
  panelView = new WebContentsView({
    webPreferences: { ...secure, partition: "scholay-panel", preload: path.join(app.getAppPath(), "dist", "panel-preload.cjs") },
  });
  lockDown(filesView.webContents, (url) => url === filesUrl());
  lockDown(panelView.webContents, (url) => mayNavigate(url, doorOrigin()));
  win.contentView.addChildView(filesView);
  win.contentView.addChildView(panelView);
  win.on("resize", layout);
  win.on("close", (event) => {
    // On macOS the window hides; the application stays until it quits.
    if (process.platform === "darwin" && !quitting) {
      event.preventDefault();
      win?.hide();
    }
  });
  win.on("closed", () => {
    win = filesView = panelView = null;
  });
  layout();
  // A check's window is drawn but not seen and never takes the focus: a hidden window gives no picture.
  if (options.capture) {
    win.setOpacity(0);
    win.showInactive();
  }
  void filesView.webContents.loadFile(filesPage());
}

function loadPanel() {
  const door = link?.door;
  if (!panelView || !door) return;
  // The address carries no token: the header and the session storage do (panel-preload).
  void panelView.webContents.loadURL(doorRoot(door.url));
}

function tellFiles(message: unknown) {
  filesView?.webContents.send("desktop:event", message);
}

function buildMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      menuTemplate(t, {
        toggleFiles: () => {
          filesShown = !filesShown;
          layout();
        },
        reloadPanel: () => loadPanel(),
        toggleDevTools: app.isPackaged ? undefined : () => panelView?.webContents.toggleDevTools(),
      }),
    ),
  );
}

/** The state the files view shows: where the engine is and what the door serves. */
const viewState = () => ({
  locale,
  dataDir: options.dataDir,
  connected: !!link?.door,
  door: link?.door ? { url: link.door.url, staticDir: link.door.staticDir, openedHere: link.door.openedHere } : null,
  panelBuilt: !!link?.door?.staticDir,
  error: startError,
});

async function connect() {
  link = new EngineLink({
    dataDir: options.dataDir,
    enginePath: options.enginePath,
    runtime: runtime(),
    host,
    name: "desktop",
    logFile: path.join(options.profileDir, "logs", "engine.log"),
  });
  await link.connect();
  await link.openDoor(options.panelDir);
  link.onEvent((e) => {
    if (e.type === "projects/changed" || e.type === "project/changed") tellFiles({ type: e.type });
  });
  link.onClose(() => {
    if (quitting) return;
    startError = "The engine stopped";
    tellFiles({ type: "state" });
    setTimeout(() => void reconnect(), 2000);
  });
  startError = "";
}

async function reconnect() {
  if (quitting) return;
  try {
    await connect();
    loadPanel();
    tellFiles({ type: "state" });
  } catch (e: any) {
    startError = e?.message ?? String(e);
    tellFiles({ type: "state" });
    setTimeout(() => void reconnect(), 5000);
  }
}

/** The sender is this view's main frame, at the address it may be at. */
function from(event: IpcMainEvent | IpcMainInvokeEvent, view: WebContentsView | null, allowed: (url: string) => boolean) {
  return !!view && event.sender === view.webContents && event.senderFrame === view.webContents.mainFrame && allowed(event.senderFrame.url);
}

function wireIpc() {
  // The panel's session storage takes the door's token at document start, as the door's sign-in page leaves it.
  ipcMain.on("desktop:panel-token", (event) => {
    event.returnValue = from(event, panelView, (u) => mayNavigate(u, doorOrigin())) ? (link?.door?.token ?? null) : null;
  });
  // The system's dialogs for the panel, once the panel takes a host's handlers (workbench-web W5).
  ipcMain.handle("desktop:host", async (event, name: unknown, params: unknown) => {
    if (!from(event, panelView, (u) => mayNavigate(u, doorOrigin()))) throw new Error("Not allowed");
    if (typeof name !== "string" || !(hostNames as readonly string[]).includes(name)) throw new Error("No such host function");
    return host[name](params);
  });
  const files = () => filesBridge({ call: (m, p) => link!.call(m, p) });
  ipcMain.handle("desktop:files", async (event, kind: unknown, params: unknown) => {
    if (!from(event, filesView, (u) => u === filesUrl())) throw new Error("Not allowed");
    if (kind === "state") return viewState();
    if (!link?.door) throw new Error("The engine could not be reached");
    if (typeof kind !== "string" || !(filesRequests as readonly string[]).includes(kind)) throw new Error("No such request");
    const bridge = files() as Record<string, (p: any) => Promise<unknown>>;
    return bridge[kind]((params ?? {}) as any);
  });
}

/** Send the token to the served door, in a header, on every request to its origin and to no other. */
function wirePanelSession() {
  const s = session.fromPartition("scholay-panel");
  s.webRequest.onBeforeSendHeaders({ urls: ["http://127.0.0.1/*", "http://localhost/*"] }, (details, callback) => {
    const door = link?.door;
    if (door && takesToken(details.url, door.origin)) details.requestHeaders["Authorization"] = `Bearer ${door.token}`;
    callback({ requestHeaders: details.requestHeaders });
  });
  for (const ses of [s, session.defaultSession]) {
    ses.setPermissionRequestHandler((_w, _p, cb) => cb(false));
    ses.setPermissionCheckHandler(() => false);
  }
}

/** For checks: a picture of the whole window (both views side by side) from the views' own pixels. */
async function capture(file: string) {
  if (!win || !filesView || !panelView) throw new Error("No window");
  const shots = [];
  for (const view of filesShown ? [filesView, panelView] : [panelView]) {
    const image = await view.webContents.capturePage();
    shots.push(image);
  }
  const sizes = shots.map((s) => s.getSize());
  const height = Math.max(...sizes.map((s) => s.height));
  const width = sizes.reduce((a, s) => a + s.width, 0);
  const out = Buffer.alloc(width * height * 4);
  let x0 = 0;
  for (const shot of shots) {
    const { width: w, height: h } = shot.getSize();
    const bitmap = shot.toBitmap();
    for (let y = 0; y < h; y++) bitmap.copy(out, (y * width + x0) * 4, y * w * 4, (y + 1) * w * 4);
    x0 += w;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, nativeImage.createFromBitmap(out, { width, height }).toPNG());
}

app.on("second-instance", () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
});
app.on("activate", () => {
  if (!win && !quitting) {
    createWindow();
    loadPanel();
  } else win?.show();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
let closed = false;
app.on("will-quit", (event) => {
  if (closed) return;
  event.preventDefault();
  quitting = true;
  // Close the served door if it was opened here; door 1 closes and the engine stops by itself once idle.
  void (link?.close() ?? Promise.resolve()).finally(() => {
    closed = true;
    app.quit();
  });
});
app.on("before-quit", () => (quitting = true));

app.whenReady().then(async () => {
  wirePanelSession();
  wireIpc();
  buildMenu();
  createWindow();
  try {
    await connect();
    loadPanel();
  } catch (e: any) {
    startError = e?.message ?? String(e);
    if (!options.capture) setTimeout(() => void reconnect(), 5000);
  }
  tellFiles({ type: "state" });
  if (options.capture) {
    const file = options.capture;
    const settle = async () => {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        await capture(file);
        console.log(JSON.stringify({ captured: file, door: link?.door?.url ?? null, error: startError || null }));
      } catch (e: any) {
        console.error(`capture failed: ${e?.message ?? e}`);
        process.exitCode = 1;
      }
      app.quit();
    };
    if (panelView && link?.door && panelView.webContents.isLoading()) panelView.webContents.once("did-stop-loading", () => void settle());
    else void settle();
  }
});
