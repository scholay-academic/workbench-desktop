/** The shell's own logic: where it looks, what the window may load, to whom the token goes, its menu and language. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultDataDir, readOptions, type Place } from "../src/main/options.ts";
import { doorRoot, externalLink, mayNavigate, originOf, panelCsp, takesToken } from "../src/main/served.ts";
import { resolveLocale, translate } from "../src/main/i18n.ts";
import { menuTemplate } from "../src/main/menu.ts";

const mac: Place = { platform: "darwin", home: "/Users/someone", env: {} };
const carried = { engine: "/App/Resources/engine/engine.mjs", panel: "/App/Resources/panel" };

test("a named data folder wins; the default is the engine's own only when none is named", () => {
  const named = readOptions(["app", "--data-dir", "/tmp/d1", "--profile-dir", "/tmp/p1"], mac, carried);
  assert.equal(named.dataDir, "/tmp/d1");
  assert.equal(named.dataDirNamed, true);
  const env = readOptions(["app"], { ...mac, env: { SCHOLAY_DATA_DIR: "/tmp/d2" } }, carried);
  assert.equal(env.dataDir, "/tmp/d2");
  const real = readOptions(["app"], mac, carried);
  assert.equal(real.dataDir, "/Users/someone/Library/Application Support/Scholay Workbench");
  assert.equal(real.dataDirNamed, false);
  assert.equal(real.profileDir, "/Users/someone/Library/Application Support/Scholay Workbench Desktop");
  assert.equal(real.enginePath, carried.engine);
  assert.equal(real.panelDir, carried.panel);
});

test("the profile and the data folder are never one inside the other", () => {
  assert.throws(() => readOptions(["app", "--data-dir", "/tmp/d", "--profile-dir", "/tmp/d/profile"], mac, carried), /apart/);
  assert.throws(() => readOptions(["app", "--data-dir", "/tmp/d/data", "--profile-dir", "/tmp/d"], mac, carried), /apart/);
  assert.throws(() => readOptions(["app", "--data-dir"], mac, carried), /needs a value/);
});

test("the default data folder follows the engine's convention on each system", () => {
  // Each system's answer is worked out with that system's path rules, whatever system runs the test.
  assert.equal(defaultDataDir({ platform: "linux", home: "/home/a", env: {} }), "/home/a/.local/share/scholay-workbench");
  assert.equal(defaultDataDir({ platform: "linux", home: "/home/a", env: { XDG_DATA_HOME: "/x" } }), "/x/scholay-workbench");
  assert.equal(defaultDataDir({ platform: "linux", home: "/home/a", env: { XDG_DATA_HOME: "relative" } }), "/home/a/.local/share/scholay-workbench", "a relative XDG_DATA_HOME is not a folder");
  const win: Place = { platform: "win32", home: "C:\\Users\\a", env: { APPDATA: "C:\\Users\\a\\AppData\\Roaming" } };
  assert.equal(defaultDataDir(win), "C:\\Users\\a\\AppData\\Roaming\\Scholay Workbench");
  assert.equal(defaultDataDir({ ...win, env: {} }), "C:\\Users\\a\\AppData\\Roaming\\Scholay Workbench");
  assert.equal(defaultDataDir({ ...win, env: { APPDATA: "%APPDATA%" } }), "C:\\Users\\a\\AppData\\Roaming\\Scholay Workbench", "an APPDATA that is not absolute is not used");
  assert.equal(defaultDataDir({ ...win, env: { APPDATA: "\\\\server\\share\\a" } }), "\\\\server\\share\\a\\Scholay Workbench");
});

test("on Windows the options are Windows paths, and a profile inside the data folder is refused whatever its case", () => {
  const win: Place = { platform: "win32", home: "C:\\Users\\a", env: { APPDATA: "C:\\Users\\a\\AppData\\Roaming" } };
  const carriedWin = { engine: "C:\\Program Files\\Scholay Workbench\\resources\\engine\\engine.mjs", panel: null };
  const real = readOptions(["app"], win, carriedWin);
  assert.equal(real.dataDir, "C:\\Users\\a\\AppData\\Roaming\\Scholay Workbench");
  assert.equal(real.profileDir, "C:\\Users\\a\\AppData\\Roaming\\Scholay Workbench Desktop");
  assert.equal(real.enginePath, carriedWin.engine);
  const named = readOptions(["app", "--data-dir", "D:/trial/data", "--profile-dir", "D:\\trial\\profile"], win, carriedWin);
  assert.equal(named.dataDir, "D:\\trial\\data");
  assert.throws(() => readOptions(["app", "--data-dir", "D:\\Trial", "--profile-dir", "d:\\trial\\profile"], win, carriedWin), /apart/);
});

test("the panel's view stays at the served door's origin", () => {
  const door = "http://127.0.0.1:41234";
  assert.equal(mayNavigate("http://127.0.0.1:41234/", door), true);
  assert.equal(mayNavigate("http://127.0.0.1:41234/#/library", door), true);
  for (const bad of ["http://127.0.0.1:41235/", "http://localhost:41234/", "https://example.com/", "file:///etc/passwd", "javascript:alert(1)", "about:blank", ""])
    assert.equal(mayNavigate(bad, door), false, bad);
  assert.equal(mayNavigate("http://127.0.0.1:41234/", null), false);
});

test("the token goes to the served door's origin and nowhere else", () => {
  const door = "http://127.0.0.1:41234";
  assert.equal(takesToken("http://127.0.0.1:41234/app.js", door), true);
  assert.equal(takesToken("http://127.0.0.1:41234/rpc", door), true);
  assert.equal(takesToken("http://127.0.0.1:9999/", door), false, "another server on the loopback address");
  assert.equal(takesToken("https://example.com/", door), false);
  assert.equal(takesToken("http://example.com:41234/", "http://example.com:41234"), false, "only a loopback door");
  assert.equal(originOf("not a url"), null);
});

test("the window loads the door's root: no query, no fragment", () => {
  assert.equal(doorRoot("http://127.0.0.1:41234/?x=1#y"), "http://127.0.0.1:41234/");
});

test("the language: the system's first supported one, catalogues layered", () => {
  assert.equal(resolveLocale(["fr-FR", "zh-Hans-CN"]), "zh");
  assert.equal(resolveLocale(["ja-JP"]), "ja");
  assert.equal(resolveLocale(["de-DE"]), "en");
  assert.equal(translate("zh", "Cancel"), "取消", "from the main repository's catalogue");
  assert.equal(translate("zh", "Show or hide the files"), "显示或隐藏文件", "from the application's own");
  assert.equal(translate("ja", "A message no catalogue holds"), "A message no catalogue holds");
  assert.equal(translate("en", "Only the first {count} lines are shown.", { count: 1400 }), "Only the first 1,400 lines are shown.");
});

test("the menu's labels are translated and its commands are the shell's own", () => {
  let toggled = 0;
  let reloaded = 0;
  const menu = menuTemplate((s) => translate("ja", s), { toggleFiles: () => toggled++, reloadPanel: () => reloaded++ }, "darwin");
  const labels = menu.map((m) => m.label);
  assert.deepEqual(labels, ["Scholay Workbench", "ファイル", "編集", "表示", "ウインドウ"]);
  const view = menu[3].submenu as { label?: string; click?: () => void; accelerator?: string }[];
  view.find((i) => i.accelerator === "CmdOrCtrl+Shift+E")!.click!();
  view.find((i) => i.accelerator === "CmdOrCtrl+R")!.click!();
  assert.equal(toggled, 1);
  assert.equal(reloaded, 1);
  assert.ok(!view.some((i) => i.label === "Developer Tools"), "no developer tools unless asked");
  const other = menuTemplate((s) => s, { toggleFiles() {}, reloadPanel() {} }, "linux");
  assert.equal(other[0].label, "File");
});

test("a packaged application ignores the development options; an unpackaged build takes them", () => {
  const argv = ["app", "--data-dir", "/tmp/d", "--engine", "/x/evil.mjs", "--node", "/x/node", "--panel", "/x/panel"];
  const env = { SCHOLAY_ENGINE: "/y/evil.mjs", SCHOLAY_NODE: "/y/node", SCHOLAY_PANEL: "/y/panel" };
  const packaged = readOptions(argv, { ...mac, env }, carried, false);
  assert.equal(packaged.enginePath, carried.engine);
  assert.equal(packaged.nodePath, null);
  assert.equal(packaged.panelDir, carried.panel);
  assert.deepEqual(packaged.ignored, ["--engine", "--panel", "--node"]);
  assert.equal(packaged.dataDir, "/tmp/d", "the data folder may still be named");
  const fromEnv = readOptions(["app"], { ...mac, env }, carried, false);
  assert.equal(fromEnv.enginePath, carried.engine);
  const dev = readOptions(argv, mac, carried, true);
  assert.equal(dev.enginePath, "/x/evil.mjs");
  assert.equal(dev.nodePath, "/x/node");
  assert.equal(dev.panelDir, "/x/panel");
  assert.deepEqual(dev.ignored, []);
});

test("links the panel opens in a new window: sites off this machine only", () => {
  const door = "http://127.0.0.1:41234";
  assert.equal(externalLink("https://doi.org/10.1000/xyz", door), "https://doi.org/10.1000/xyz");
  assert.equal(externalLink("http://example.com/a?b=1", door), "http://example.com/a?b=1");
  for (const bad of [
    "http://127.0.0.1:41234/x",
    "http://127.0.0.1:9999/",
    "http://localhost:3000/",
    "http://[::1]:80/",
    "http://app.localhost/",
    "file:///Applications/Calculator.app",
    "javascript:alert(1)",
    "obsidian://open?path=/",
    "smb://server/share",
    "https://user:pass@example.com/",
    "not a url",
  ])
    assert.equal(externalLink(bad, door), null, bad);
});

test("the panel's content security policy: own origin and its WebSocket, no inline script", () => {
  const csp = panelCsp("http://127.0.0.1:41234");
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.match(csp, /connect-src 'self' ws:\/\/127\.0\.0\.1:41234/);
  assert.match(csp, /object-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
});
