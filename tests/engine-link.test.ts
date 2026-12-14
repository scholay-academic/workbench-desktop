/**
 * The main process's link to the engine, against a real built engine on temporary folders: finding or starting
 * the one engine for a data folder, opening the served door and reading its token, and answering the engine's
 * host requests through the application's handlers. The system's dialogs are replaced by a recorder that answers
 * as a person would; whether Electron shows them is checked by launching the application (npm run capture).
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { EngineLink, readLock, readServe, startEngine, type Runtime } from "../src/main/engine-link.ts";
import { hostHandlers, hostNames, type Native } from "../src/main/host.ts";
import { filesBridge } from "../src/main/files.ts";
import { EngineSupervisor } from "../src/main/supervisor.ts";
import { translator } from "../src/main/i18n.ts";
import { programFolder, scriptBody, scriptExtension, scriptName, scriptPattern } from "./system.ts";

const enginePath = path.join(path.resolve(process.env.SCHOLAY_ENGINE_DIR ?? "../workbench/dist/plugin"), "engine.mjs");
const node: Runtime = { command: process.execPath };
const scratch = fs.mkdtempSync(path.join(process.env.SCHOLAY_TEST_TMP ?? os.tmpdir(), "desktop-test-"));
const started = new Set<number>();
const links: EngineLink[] = [];

function folder(name: string) {
  const d = path.join(scratch, name);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

type Recorded = { name: string; args: unknown };
function recorder(answers: Partial<{ open: string[] | null; save: string | null; box: number; openPath: string }>) {
  const calls: Recorded[] = [];
  const native: Native = {
    async showOpenDialog(o) {
      calls.push({ name: "showOpenDialog", args: o });
      return answers.open ? { canceled: false, filePaths: answers.open } : { canceled: true, filePaths: [] };
    },
    async showSaveDialog(o) {
      calls.push({ name: "showSaveDialog", args: o });
      return answers.save ? { canceled: false, filePath: answers.save } : { canceled: true };
    },
    async showMessageBox(o) {
      calls.push({ name: "showMessageBox", args: o });
      return { response: answers.box ?? 0 };
    },
    async openPath(p) {
      calls.push({ name: "openPath", args: p });
      return answers.openPath ?? "";
    },
    showItemInFolder(p) {
      calls.push({ name: "showItemInFolder", args: p });
    },
    async openExternal(url) {
      calls.push({ name: "openExternal", args: url });
    },
  };
  return { native, calls };
}

function link(dataDir: string, native: Native, runtime: Runtime = node, locale: "en" | "zh" = "en") {
  const l = new EngineLink({
    dataDir,
    enginePath,
    runtime,
    host: hostHandlers(native, translator(locale)),
    name: "desktop-test",
    logFile: path.join(scratch, "logs", `${path.basename(dataDir)}.log`),
    env: { SCHOLAY_IDLE_MS: "3000", SCHOLAY_LIBRARY_ROOT: path.join(dataDir, "Library") },
  });
  links.push(l);
  return l;
}

async function connect(l: EngineLink) {
  await l.connect();
  const lock = readLock(l.dataDir);
  if (lock) started.add(lock.pid);
  return l;
}

before(() => {
  assert.ok(fs.existsSync(enginePath), `a built engine at ${enginePath}`);
});

after(async () => {
  for (const l of links) await l.close().catch(() => {});
  for (const pid of started) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {}
  }
  await new Promise((r) => setTimeout(r, 300));
  // Windows may hold a file a killed engine had open for a moment longer.
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});

describe("finding or starting the engine", () => {
  test("starts the one engine for a folder when none runs, and a second client finds it", async () => {
    const data = folder("data-start");
    assert.equal(readLock(data), null);
    const first = await connect(link(data, recorder({}).native));
    assert.equal(first.startedHere, true);
    const lock = readLock(data);
    assert.ok(lock, "the engine wrote its lock");
    assert.equal(typeof first.info?.version, "string");

    const second = await connect(link(data, recorder({}).native));
    assert.equal(second.startedHere, false, "the second client attached to the running engine");
    assert.equal(readLock(data)?.pid, lock!.pid, "one engine for the folder");
    const connections = await second.call<{ name: string; closedAt?: number }[]>("engine.connections");
    assert.ok(connections.filter((c) => c.name === "desktop-test" && !c.closedAt).length >= 2, "both clients are recorded");
  });

  test("runs the engine on Electron's own Node, as the application does", async () => {
    const electron = createRequire(path.join(process.cwd(), "package.json"))("electron") as unknown as string;
    const data = folder("data-electron-node");
    const l = await connect(link(data, recorder({}).native, { command: electron, env: { ELECTRON_RUN_AS_NODE: "1" } }));
    assert.equal(l.startedHere, true);
    const info = await l.call<{ version: string }>("engine.info");
    assert.equal(typeof info.version, "string");
  });

  /** A port nothing listens on, as the one in a lock left by an engine that is gone. */
  const closedPort = () =>
    new Promise<number>((resolve) => {
      const probe = net.createServer().listen(0, "127.0.0.1", () => {
        const { port } = probe.address() as net.AddressInfo;
        probe.close(() => resolve(port));
      });
    });

  test("a lock left by an engine that is gone, its process number in use again, gives way to the engine started", async () => {
    // An engine ended by the system leaves its lock and its claim on the folder, and Windows soon gives its process
    // number to another program: here this test's own.
    const data = folder("data-left-behind");
    fs.writeFileSync(path.join(data, "engine.lock"), JSON.stringify({ pid: process.pid, port: await closedPort(), token: "left-behind", version: "0", protocol: "0", startedAt: 0 }));
    fs.writeFileSync(path.join(data, "engine.claim"), JSON.stringify({ pid: process.pid, nonce: "left-behind", at: 0 }));
    assert.equal(readLock(data)?.token, "left-behind", "the process it names is alive");
    const from = Date.now();
    const l = link(data, recorder({}).native);
    await l.connect();
    const lock = readLock(data);
    // This process's own number must never be among those stopped after the tests.
    if (lock && lock.pid !== process.pid) started.add(lock.pid);
    console.log(`an engine took the place of the one gone in ${Date.now() - from} ms`);
    assert.equal(l.startedHere, true);
    assert.ok(lock && lock.token !== "left-behind" && lock.pid !== process.pid, "the new engine's lock took its place");
    assert.equal(typeof (await l.call<{ version: string }>("engine.info")).version, "string");
  });

  test("a lock taken for one left behind that was a running engine's after all: the running engine is used", async () => {
    // A door can refuse for a moment (Windows refuses when too many connections wait). The engine then started finds
    // the running one and exits: the running one is the answer, not a failure to start.
    const data = folder("data-refused-once");
    const first = await connect(link(data, recorder({}).native));
    const running = readLock(data)!;
    const got = await startEngine(
      { dataDir: data, enginePath, runtime: node, logFile: path.join(scratch, "logs", "refused-once.log"), env: { SCHOLAY_LIBRARY_ROOT: path.join(data, "Library") } },
      running,
    );
    assert.equal(got.started, false);
    assert.equal(got.lock.token, running.token);
    assert.equal(readLock(data)?.pid, running.pid, "still one engine for the folder");
    assert.equal(typeof (await first.call<{ version: string }>("engine.info")).version, "string");
  });

  test("says why when the engine cannot start", async () => {
    const data = folder("data-broken");
    const l = new EngineLink({
      dataDir: data,
      enginePath: path.join(scratch, "no-such-engine.mjs"),
      runtime: node,
      host: {},
      logFile: path.join(scratch, "logs", "broken.log"),
      startTimeoutMs: 5000,
    });
    await assert.rejects(() => l.connect(), /MODULE_NOT_FOUND|Cannot find module/);
    assert.equal(readLock(data), null);
  });
});

describe("the served door", () => {
  test("is opened with the panel's folder, its token read from serve.json, and closed by whoever opened it", async () => {
    const data = folder("data-door");
    const panel = folder("panel");
    fs.writeFileSync(path.join(panel, "index.html"), "<!doctype html><title>panel</title><p>the panel</p>");
    const l = await connect(link(data, recorder({}).native));
    const door = await l.openDoor(panel);
    assert.equal(door.openedHere, true);
    assert.equal(door.staticDir, fs.realpathSync.native(panel));
    assert.match(door.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal(door.token, readServe(data)?.token);

    const withToken = await fetch(door.url, { headers: { Authorization: `Bearer ${door.token}` } });
    assert.equal(withToken.status, 200);
    assert.match(await withToken.text(), /the panel/);
    const without = await fetch(door.url);
    assert.equal(without.status, 401, "no token, the sign-in page");
    const wrong = await fetch(door.url, { headers: { Authorization: "Bearer not-the-token" } });
    assert.equal(wrong.status, 401);

    // Another client uses the open door as it is, and does not close it.
    const other = await connect(link(data, recorder({}).native));
    const same = await other.openDoor(null);
    assert.equal(same.openedHere, false);
    assert.equal(same.url, door.url);
    await other.close();
    assert.ok(readServe(data), "still open");

    await l.close();
    assert.equal(readServe(data), null, "serve.json is gone once the door closed");
  });

  test("with no built panel the door serves nothing at its root", async () => {
    const data = folder("data-no-panel");
    const l = await connect(link(data, recorder({}).native));
    const door = await l.openDoor(null);
    assert.equal(door.staticDir, null);
    const r = await fetch(door.url, { headers: { Authorization: `Bearer ${door.token}` } });
    assert.equal(r.status, 404);
  });
});

describe("host requests", () => {
  test("the engine's pickFiles reaches the open dialog, and the file chosen is the one imported", async () => {
    const data = folder("data-pick");
    const draft = path.join(folder("drafts"), "draft.md");
    fs.writeFileSync(draft, "# A draft\n\nSome text written elsewhere.\n");
    const { native, calls } = recorder({ open: [draft] });
    const l = await connect(link(data, native));
    const project = await l.call<{ id: string }>("projects.create", { name: "Pick test", folder: path.join(scratch, "projects", "pick") });
    const imported = await l.call<{ id: string } | null>("drafts.import", { projectId: project.id });
    assert.ok(imported, "the engine imported the file the dialog gave");
    const open = calls.find((c) => c.name === "showOpenDialog");
    assert.deepEqual(open?.args, { properties: ["openFile"] }, "one file, no folders");
  });

  test("a cancelled open dialog answers null, and the engine imports nothing", async () => {
    const data = folder("data-pick-cancel");
    const { native } = recorder({ open: null });
    const l = await connect(link(data, native));
    const project = await l.call<{ id: string }>("projects.create", { name: "Cancel test", folder: path.join(scratch, "projects", "cancel") });
    assert.equal(await l.call("drafts.import", { projectId: project.id }), null);
  });

  test("the engine's pickSavePath reaches the save dialog, and the file is written where it says", async () => {
    const data = folder("data-save");
    const target = path.join(folder("exports"), "library.bib");
    const { native, calls } = recorder({ save: target });
    const l = await connect(link(data, native));
    const r = await l.call<{ path: string; entries: number } | null>("library.exportBibtex", { ids: [] });
    assert.equal(r?.path, target);
    assert.ok(fs.existsSync(target));
    assert.deepEqual(calls.find((c) => c.name === "showSaveDialog")?.args, {
      defaultPath: "library.bib",
      filters: [{ name: "bib", extensions: ["bib"] }],
    });
  });

  test("the engine's confirm shows its text translated, and Cancel refuses the operation", async () => {
    const data = folder("data-confirm");
    const { native, calls } = recorder({ box: 0 });
    const l = await connect(link(data, native, node, "zh"));
    const tools = await l.call<{ id: string }[]>("tools.status");
    assert.ok(tools.length > 0);
    await assert.rejects(() => l.call("tools.install", { id: tools[0].id }), (e: any) => e.code === "cancelled");
    const box = calls.find((c) => c.name === "showMessageBox")?.args as { message: string; buttons: string[]; cancelId: number };
    assert.ok(box, "a message box was asked for");
    assert.equal(box.buttons[0], "取消");
    assert.equal(box.cancelId, 0);
    assert.ok(!/^Install this/.test(box.message), `the message is translated: ${box.message}`);
  });

  test("every host function the protocol names is answered", async () => {
    const { native, calls } = recorder({ openPath: "" });
    const h = hostHandlers(native, translator("en"));
    assert.deepEqual(Object.keys(h).sort(), [...hostNames].sort());
    // reveal and openVault hand the system the path the check before opening answers: every link followed.
    const dir = fs.realpathSync.native(folder("host-functions"));
    const file = path.join(dir, "x.md");
    fs.writeFileSync(file, "# x\n");
    const vault = path.join(dir, "a vault");
    fs.mkdirSync(vault);
    await h.reveal({ path: file });
    await h.openVault({ path: vault });
    assert.deepEqual(calls.at(-2), { name: "showItemInFolder", args: file });
    assert.deepEqual(calls.at(-1), { name: "openExternal", args: `obsidian://open?path=${encodeURIComponent(vault)}` });
    await assert.rejects(async () => h.reveal({ path: "" }));
    // Nothing there: refused before the system is asked.
    const before = calls.length;
    await assert.rejects(async () => h.reveal({ path: path.join(dir, "gone.md") }), /There is nothing to open at/);
    await assert.rejects(async () => h.openVault({ path: path.join(dir, "no vault") }), /There is nothing to open at/);
    assert.equal(calls.length, before);
  });

  test("reveal and openVault refuse a path the check before opening refuses, and hand the system nothing", async () => {
    const { native, calls } = recorder({});
    const told: unknown[] = [];
    const dir = fs.realpathSync.native(folder("host-refused"));
    // With the default check: a link to a script for reveal, a folder named as an application for openVault.
    const script = path.join(dir, scriptName("tidy-up"));
    fs.writeFileSync(script, scriptBody);
    const link = path.join(dir, "notes.md");
    fs.symlinkSync(script, link);
    const app = programFolder(dir, "Notes");
    const h = hostHandlers(native, translator("en"), { refused: (e) => told.push(e) });
    await assert.rejects(async () => h.reveal({ path: link }), new RegExp(`Scholay does not open or show notes\\.md: a file of type ${scriptPattern}`));
    await assert.rejects(async () => h.openVault({ path: app }), new RegExp(`Scholay does not open or show ${path.basename(app).replace(".", "\\.")}`));
    assert.deepEqual(calls, [], "neither showItemInFolder nor openExternal was called");
    assert.deepEqual(
      told.map((e: any) => [e.function, e.path, e.check?.missing]),
      [
        ["reveal", link, false],
        ["openVault", app, false],
      ],
    );

    // With an injected check that refuses a path as a program, whatever is there.
    const refusedCheck = async (p: string) =>
      ({ ok: false, missing: false, path: p, reason: { kind: "type", name: path.basename(p), extension: scriptExtension } }) as const;
    const told2: unknown[] = [];
    const h2 = hostHandlers(native, translator("en"), { check: refusedCheck, refused: (e) => told2.push(e) });
    const plain = path.join(dir, "plain.md");
    fs.writeFileSync(plain, "# plain\n");
    await assert.rejects(async () => h2.reveal({ path: plain }), /Scholay does not open or show plain\.md/);
    await assert.rejects(async () => h2.openVault({ path: dir }), /Scholay does not open or show/);
    assert.deepEqual(calls, [], "neither showItemInFolder nor openExternal was called");
    assert.deepEqual(
      told2.map((e: any) => [e.function, e.check.reason.kind]),
      [
        ["reveal", "type"],
        ["openVault", "type"],
      ],
    );
  });

  test("openVault hands Obsidian a folder only; accept holds the checked path to the caller's rule", async () => {
    const { native, calls } = recorder({ openPath: "" });
    const dir = fs.realpathSync.native(folder("host-accept"));
    const inside = path.join(dir, "inside");
    const elsewhere = path.join(dir, "elsewhere");
    fs.mkdirSync(inside);
    fs.mkdirSync(elsewhere);
    const doc = path.join(inside, "x.md");
    fs.writeFileSync(doc, "# x\n");
    const told: any[] = [];
    const h = hostHandlers(native, translator("en"), { refused: (e) => told.push(e) });
    // A document is no vault.
    await assert.rejects(async () => h.openVault({ path: doc }), /Only a folder is opened as a vault/);
    assert.deepEqual(calls, []);
    assert.deepEqual(told.at(-1), { function: "openVault", path: doc, realPath: doc, rule: "not a folder" });

    // accept is asked with the path the check answered, every link followed.
    const out = path.join(elsewhere, "y.md");
    fs.writeFileSync(out, "# y\n");
    const linkToOut = path.join(inside, "y.md");
    fs.symlinkSync(out, linkToOut);
    const asked: string[] = [];
    const held = hostHandlers(native, translator("en"), {
      refused: (e) => told.push(e),
      accept: (_fn, real) => (asked.push(real), real.startsWith(inside + path.sep) || real === inside),
    });
    for (const fn of ["open", "reveal", "openVault"] as const)
      await assert.rejects(async () => held[fn]({ path: fn === "openVault" ? elsewhere : linkToOut }), /Only a file in the data, library or project folders/);
    assert.deepEqual(calls, [], "nothing outside reached the system");
    assert.deepEqual(asked, [out, out, elsewhere]);
    assert.deepEqual(told.slice(-3).map((e) => [e.function, e.rule]), [
      ["open", "not accepted"],
      ["reveal", "not accepted"],
      ["openVault", "not accepted"],
    ]);
    await held.open({ path: doc });
    await held.reveal({ path: doc });
    await held.openVault({ path: inside });
    assert.deepEqual((calls as Recorded[]).map((c) => c.name), ["openPath", "showItemInFolder", "openExternal"]);
  });

  test("open says when the system could not open the file", async () => {
    const { native } = recorder({ openPath: "No application knows this file" });
    const h = hostHandlers(native, translator("en"));
    const file = path.join(folder("host-open"), "x.unknown");
    fs.writeFileSync(file, "invented");
    await assert.rejects(async () => h.open({ path: file }), /No application/);
  });
});

describe("the files view's questions", () => {
  test("lists the projects, one folder at a time, and reads a file's first lines", async () => {
    const data = folder("data-files");
    const l = await connect(link(data, recorder({}).native));
    const root = path.join(scratch, "projects", "files");
    const project = await l.call<{ id: string }>("projects.create", { name: "Files test", folder: root });
    const files = filesBridge(l);
    const projects = await files.projects();
    assert.deepEqual(projects, [{ id: project.id, name: "Files test" }]);
    const top = await files.list({ projectId: project.id });
    assert.ok(top.entries.some((e) => e.name === "manuscript" && e.kind === "folder"));
    const manuscript = await files.list({ projectId: project.id, dir: "manuscript" });
    const yaml = manuscript.entries.find((e) => e.name === "manuscript.yaml");
    assert.ok(yaml);
    const text = await files.read({ projectId: project.id, path: yaml!.path });
    assert.equal(text.lines, fs.readFileSync(path.join(root, yaml!.path), "utf8"));
    await assert.rejects(() => files.list({ projectId: "" }), /not valid/);
  });
});

describe("keeping the link", () => {
  const until = async (what: string, ok: () => boolean | Promise<boolean>, ms = 20_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await ok()) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`timed out waiting: ${what}`);
  };
  // Open connections by name; `since` leaves out records a killed engine could not close.
  const openNamed = async (watcher: EngineLink, name: string, since = 0) =>
    (await watcher.call<{ name: string; openedAt: number; closedAt?: number }[]>("engine.connections")).filter(
      (c) => c.name === name && !c.closedAt && c.openedAt >= since,
    ).length;

  test("when the engine is killed, the link is dropped with its door, and a new engine and door take their place", async () => {
    const data = folder("data-recover");
    const panel = folder("panel-recover");
    fs.writeFileSync(path.join(panel, "index.html"), "<!doctype html><p>the panel</p>");
    let changes = 0;
    const sup = new EngineSupervisor({
      make: () => link(data, recorder({}).native),
      panelDir: panel,
      onChange: () => changes++,
      restartMs: 200,
      retryMs: 500,
    });
    try {
      assert.equal(await sup.start(), true);
      const first = readLock(data)!;
      started.add(first.pid);
      const firstDoor = sup.door!;
      assert.equal(firstDoor.openedHere, true);
      const before = changes;

      const killedAt = Date.now();
      process.kill(first.pid, "SIGKILL");
      await until("the link to notice", () => sup.door === null);
      assert.equal(sup.link, null, "no stale link or door is kept");
      assert.equal(sup.error, "The engine stopped");
      assert.ok(changes > before, "the window was told");

      await until("a new engine and door", () => !!sup.door && readLock(data)?.pid !== first.pid);
      const second = readLock(data)!;
      started.add(second.pid);
      const door = sup.door!;
      assert.notEqual(door.token, firstDoor.token, "the new door has a new token");
      assert.equal(door.token, readServe(data)?.token);
      const r = await fetch(door.url, { headers: { Authorization: `Bearer ${door.token}` } });
      assert.equal(r.status, 200);
      assert.equal(sup.error, "");
      // One connection of the application's, not one per attempt.
      assert.equal(await openNamed(sup.link!, "desktop-test", killedAt), 1);
    } finally {
      await sup.stop();
    }
    assert.equal(readServe(data), null, "the door opened here is closed at stop");
  });

  test("a link that connected but could not open the door is closed, not left open on every retry", async () => {
    const data = folder("data-no-door");
    // A panel folder inside the data folder: the engine refuses to serve it.
    const inside = path.join(data, "panel");
    fs.mkdirSync(inside, { recursive: true });
    fs.writeFileSync(path.join(inside, "index.html"), "<p>x</p>");
    const watcher = await connect(link(data, recorder({}).native));
    const sup = new EngineSupervisor({ make: () => link(data, recorder({}).native), panelDir: inside, onChange() {}, retryMs: 150 });
    try {
      assert.equal(await sup.start(), false);
      assert.ok(sup.error, "the failure is said");
      assert.equal(sup.door, null);
      // Let it retry several times.
      await new Promise((r) => setTimeout(r, 1200));
      const watcherOwn = 1;
      assert.equal(await openNamed(watcher, "desktop-test"), watcherOwn, "only the watcher's own connection is open");
    } finally {
      await sup.stop();
    }
  });

  test("the link never connects or starts an engine by itself when called", async () => {
    const data = folder("data-no-autostart");
    const l = link(data, recorder({}).native);
    await assert.rejects(() => l.call("projects.list"), /could not be reached/);
    assert.equal(readLock(data), null, "no engine was started");
  });
});
