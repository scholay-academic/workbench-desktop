/**
 * The panel's host requests (src/main/panel-host.ts): a call the page makes to `window.scholayHost` is answered only
 * for a host request the engine sent on the panel's own socket and still waits on, once, with the engine's params.
 *
 * The first tests feed the watcher frames by hand. The last runs a real engine and a real WebSocket to its served
 * door; the frames reach the watcher from a WebSocket class that taps them, standing for the view's debugger (which
 * only the launched application has: npm run capture shows that path).
 */
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { connectWebSocket } from "@scholay-workbench/protocol/websocket";
import { PanelHostRequests, PanelWatch, insideAny, rpcUrlOf, type Debugger } from "../src/main/panel-host.ts";
import { EngineLink, readLock } from "../src/main/engine-link.ts";
import { hostHandlers, type Native } from "../src/main/host.ts";
import { translator } from "../src/main/i18n.ts";
import { readOptions } from "../src/main/options.ts";
import { readPlan } from "../src/main/capture.ts";

const door = "http://127.0.0.1:41000";
const rpc = rpcUrlOf(door)!;

function watcher() {
  const w = new PanelHostRequests(() => rpc);
  w.socketCreated("s1", rpc);
  w.frameSent("s1", 1, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }));
  w.frameReceived("s1", 1, JSON.stringify({ jsonrpc: "2.0", id: 1, result: { connection: "c7" } }));
  return w;
}
const hostRequest = (id: string, method: string, params: unknown) => JSON.stringify({ jsonrpc: "2.0", id, method, params });

describe("which calls of the page are answered", () => {
  test("a request the engine sent is answered once, with the engine's params", () => {
    const w = watcher();
    w.frameReceived("s1", 1, hostRequest("engine-1", "host/open", { path: "/projects/p/out.pdf" }));
    assert.equal(w.take("open", { id: "engine-1", name: "open", connection: "c8" }), null, "another connection");
    assert.equal(w.take("reveal", { id: "engine-1", name: "reveal", connection: "c7" }), null, "another name");
    assert.equal(w.take("open", { id: "engine-2", name: "open", connection: "c7" }), null, "another id");
    const got = w.take("open", { id: "engine-1", name: "open", connection: "c7" });
    assert.deepEqual(got?.params, { path: "/projects/p/out.pdf" });
    assert.equal(w.take("open", { id: "engine-1", name: "open", connection: "c7" }), null, "not twice");
  });

  test("nothing the engine did not send is answered: no request, a name it does not have, another socket, a binary frame", () => {
    const w = watcher();
    assert.equal(w.take("open", { id: "engine-1", name: "open", connection: "c7" }), null);
    w.frameReceived("s1", 1, hostRequest("engine-2", "host/launch", { path: "/x" }));
    assert.equal(w.take("launch", { id: "engine-2", connection: "c7" }), null);
    w.socketCreated("s2", "ws://127.0.0.1:41001/rpc");
    w.frameReceived("s2", 1, hostRequest("engine-3", "host/open", { path: "/x" }));
    assert.equal(w.take("open", { id: "engine-3", connection: "c7" }), null, "a socket to another port is not watched");
    w.socketCreated("s3", `${rpc}?x=1`);
    w.frameReceived("s3", 1, hostRequest("engine-4", "host/open", { path: "/x" }));
    assert.equal(w.pending.length, 0);
    w.frameReceived("s1", 2, hostRequest("engine-5", "host/open", { path: "/x" }));
    assert.equal(w.pending.length, 0, "a binary frame is not read");
    // A page's own frame sent to the door is not a request from the engine.
    w.frameSent("s1", 1, hostRequest("engine-6", "host/open", { path: "/x" }));
    assert.equal(w.take("open", { id: "engine-6", connection: "c7" }), null);
  });

  test("a socket whose initialize answer was not seen answers nothing", () => {
    const w = new PanelHostRequests(() => rpc);
    w.socketCreated("s1", rpc);
    w.frameReceived("s1", 1, hostRequest("engine-1", "host/pickFiles", {}));
    assert.equal(w.take("pickFiles", { id: "engine-1", connection: null }), null);
  });

  test("a request answered by the page, or on a socket that closed, waits no more", () => {
    const w = watcher();
    w.frameReceived("s1", 1, hostRequest("engine-1", "host/confirm", { message: "Remove?" }));
    w.frameSent("s1", 1, JSON.stringify({ jsonrpc: "2.0", id: "engine-1", result: false }));
    assert.equal(w.take("confirm", { id: "engine-1", connection: "c7" }), null);
    w.frameReceived("s1", 1, hostRequest("engine-2", "host/confirm", { message: "Remove?" }));
    w.socketClosed("s1");
    assert.equal(w.take("confirm", { id: "engine-2", connection: "c7" }), null);
  });

  test("a call that comes a little before the door's frame is answered once the frame is seen; otherwise refused in time", async () => {
    const w = watcher();
    const early = w.takeWhenSeen("pickFiles", { id: "engine-9", connection: "c7" }, 1000);
    setTimeout(() => w.frameReceived("s1", 1, hostRequest("engine-9", "host/pickFiles", { multiple: false })), 50);
    assert.deepEqual((await early)?.params, { multiple: false });
    const t0 = Date.now();
    assert.equal(await w.takeWhenSeen("pickFiles", { id: "engine-10", connection: "c7" }, 200), null);
    assert.ok(Date.now() - t0 < 1000);
  });

  test("a check's steps and recorder are taken by an unpackaged build only", () => {
    const place = { platform: "darwin" as const, home: "/Users/someone", env: {} };
    const carried = { engine: "/App/engine.mjs", panel: "/App/panel" };
    const argv = ["app", "--data-dir", "/tmp/d", "--capture-plan", "/tmp/plan.json", "--record-host", "/tmp/rec"];
    const packaged = readOptions(argv, place, carried, false);
    assert.equal(packaged.capturePlan, null);
    assert.equal(packaged.recordHost, null);
    assert.deepEqual(packaged.ignored, ["--capture-plan", "--record-host"]);
    const dev = readOptions(argv, place, carried, true);
    assert.equal(dev.capturePlan, "/tmp/plan.json");
    assert.equal(dev.recordHost, "/tmp/rec");
    assert.throws(() => readPlan(JSON.stringify([{ eval: "alert(1)" }])), /Not a capture step/);
    assert.equal(readPlan(JSON.stringify([{ route: "#/projects" }, { waitFor: ".x", timeoutMs: 5 }])).length, 2);
  });
});

/** Stands for Electron's webContents.debugger: events are emitted by hand; attach may be made to fail. */
class FakeDebugger implements Debugger {
  attached = false;
  failAttach = 0;
  enabled = 0;
  private handlers: Record<string, ((...a: any[]) => void)[]> = {};
  isAttached() {
    return this.attached;
  }
  attach() {
    if (this.failAttach > 0) {
      this.failAttach--;
      throw new Error("Another debugger is already attached");
    }
    this.attached = true;
  }
  async sendCommand(method: string) {
    if (!this.attached) throw new Error("not attached");
    if (method === "Network.enable") this.enabled++;
    return {};
  }
  on(event: string, listener: (...a: any[]) => void) {
    (this.handlers[event] ??= []).push(listener);
    return this;
  }
  emit(method: string, params: unknown) {
    for (const h of this.handlers.message ?? []) h({}, method, params);
  }
  detach(reason = "Replaced with devtools client") {
    this.attached = false;
    for (const h of this.handlers.detach ?? []) h({}, reason);
  }
}
const sleepMs = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("the watch after the debugger detaches", () => {
  /** The panel's page: a socket to the door, its initialize answered with connection c7, opened again on reconnect. */
  function panel(dbg: FakeDebugger) {
    let n = 0;
    const open = () => {
      const s = `sock-${++n}`;
      dbg.emit("Network.webSocketCreated", { requestId: s, url: rpc });
      dbg.emit("Network.webSocketFrameSent", { requestId: s, response: { opcode: 1, payloadData: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }) } });
      dbg.emit("Network.webSocketFrameReceived", { requestId: s, response: { opcode: 1, payloadData: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { connection: `c${n}` } }) } });
      return { socket: s, connection: `c${n}` };
    };
    return { open, get count() { return n; } };
  }
  const ask = (dbg: FakeDebugger, socket: string, id: string) =>
    dbg.emit("Network.webSocketFrameReceived", { requestId: socket, response: { opcode: 1, payloadData: hostRequest(id, "host/pickFiles", { multiple: true }) } });

  test("a detach followed by a re-attach has the panel reconnect, and its new socket's requests are answered", async () => {
    const dbg = new FakeDebugger();
    const requests = new PanelHostRequests(() => rpc);
    const page = panel(dbg);
    let current = { socket: "", connection: "" };
    let reconnects = 0;
    const watch = new PanelWatch(dbg, requests, { reconnect: () => { reconnects++; current = page.open(); }, alive: () => true, firstDelayMs: 10 });
    assert.equal(await watch.attach(), true);
    assert.equal(reconnects, 0, "the first attach comes before the panel loads: nothing to reconnect");
    current = page.open();
    ask(dbg, current.socket, "engine-1");
    assert.ok(requests.take("pickFiles", { id: "engine-1", connection: current.connection }));

    const before = current;
    dbg.detach();
    assert.equal(watch.watching, false);
    // While detached, nothing is answered, even a request the engine sent on the old socket before.
    assert.equal(requests.take("pickFiles", { id: "engine-1", connection: before.connection }), null);
    await sleepMs(60);
    assert.equal(dbg.attached, true, "attached again");
    assert.equal(dbg.enabled, 2, "the Network domain is on again");
    assert.equal(reconnects, 1, "the panel was loaded again");
    assert.equal(watch.watching, true);
    assert.notEqual(current.socket, before.socket);
    ask(dbg, current.socket, "engine-1");
    const got = requests.take("pickFiles", { id: "engine-1", connection: current.connection });
    assert.deepEqual(got?.params, { multiple: true }, "a request on the new socket is answered");
    // Frames still arriving on the old socket (never announced again) are not taken.
    ask(dbg, before.socket, "engine-2");
    assert.equal(requests.take("pickFiles", { id: "engine-2", connection: before.connection }), null);
    watch.stop();
  });

  test("an attach that fails is tried again until it holds, and then the panel reconnects", async () => {
    const dbg = new FakeDebugger();
    dbg.failAttach = 2;
    const requests = new PanelHostRequests(() => rpc);
    let reconnects = 0;
    const logs: string[] = [];
    const watch = new PanelWatch(dbg, requests, { reconnect: () => reconnects++, alive: () => true, firstDelayMs: 10, log: (t) => logs.push(t) });
    assert.equal(await watch.attach(), false);
    await sleepMs(100);
    assert.equal(dbg.attached, true);
    assert.equal(reconnects, 1, "the panel loaded while nothing was watched is loaded again");
    assert.equal(logs.filter((l) => l.includes("did not attach")).length, 2);
    watch.stop();
  });

  test("a view that is gone is not attached again", async () => {
    const dbg = new FakeDebugger();
    let alive = true;
    const watch = new PanelWatch(dbg, new PanelHostRequests(() => rpc), { reconnect: () => {}, alive: () => alive, firstDelayMs: 10 });
    await watch.attach();
    alive = false;
    dbg.detach("target closed");
    await sleepMs(50);
    assert.equal(dbg.attached, false);
  });
});

describe("limits", () => {
  test("only so many calls wait for their frame at once; more are refused at once", async () => {
    const w = watcher();
    const waiting = Array.from({ length: PanelHostRequests.maxWaitingCalls }, (_, i) => w.takeWhenSeen("pickFiles", { id: `engine-${100 + i}`, connection: "c7" }, 300));
    const t0 = Date.now();
    assert.equal(await w.takeWhenSeen("pickFiles", { id: "engine-999", connection: "c7" }, 300), null);
    assert.ok(Date.now() - t0 < 100, "refused without waiting");
    assert.deepEqual(await Promise.all(waiting), waiting.map(() => null));
  });

  test("a path is inside the engine's folders only when it lies under one of them", () => {
    const roots = ["/data", "/Library", "/projects/paper"];
    assert.equal(insideAny("/projects/paper/out/thesis.pdf", roots), true);
    assert.equal(insideAny("/data", roots), true);
    assert.equal(insideAny("/projects/paper-2/run.command", roots), false, "a sibling whose name starts the same");
    assert.equal(insideAny("/projects/paper/../../Applications/Calculator.app", roots), false);
    assert.equal(insideAny("relative/file.pdf", roots), false);
    assert.equal(insideAny("/Applications/Calculator.app", roots), false);
  });
});

// ── Against a real engine ──
const enginePath = path.join(path.resolve(process.env.SCHOLAY_ENGINE_DIR ?? "../workbench/dist/plugin"), "engine.mjs");
const scratch = fs.mkdtempSync(path.join(process.env.SCHOLAY_TEST_TMP ?? os.tmpdir(), "desktop-panel-host-"));
const toStop: EngineLink[] = [];
let pid: number | undefined;
after(async () => {
  for (const l of toStop) await l.close().catch(() => {});
  if (pid) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {}
  }
  await new Promise((r) => setTimeout(r, 300));
  fs.rmSync(scratch, { recursive: true, force: true });
});

describe("a real engine's host request on the panel's socket", () => {
  test("library.import's pickFiles reaches the recorder with the engine's params; a forged call does not", async () => {
    const data = path.join(scratch, "data");
    const file = path.join(scratch, "picked.md");
    fs.writeFileSync(file, "# Picked\n\nA note the recorder picked.\n");
    const calls: { name: string; args: unknown }[] = [];
    const native: Native = {
      async showOpenDialog(o) {
        calls.push({ name: "showOpenDialog", args: o });
        return { canceled: false, filePaths: [file] };
      },
      async showSaveDialog() {
        throw new Error("not in this test");
      },
      async showMessageBox() {
        throw new Error("not in this test");
      },
      async openPath(p) {
        calls.push({ name: "openPath", args: p });
        return "";
      },
      showItemInFolder() {},
      async openExternal() {},
    };
    const app = hostHandlers(native, translator("en"));
    const shell = new EngineLink({
      dataDir: data,
      enginePath,
      runtime: { command: process.execPath },
      host: {},
      name: "desktop-test",
      logFile: path.join(scratch, "engine.log"),
      env: { SCHOLAY_IDLE_MS: "3000", SCHOLAY_LIBRARY_ROOT: path.join(scratch, "Library"), SCHOLAY_PROJECTS_ROOT: path.join(scratch, "Projects") },
    });
    toStop.push(shell);
    await shell.connect();
    pid = readLock(data)?.pid;
    const opened = await shell.openDoor(null);

    const watch = new PanelHostRequests(() => rpcUrlOf(opened.origin));
    // Stands for the view's debugger: the frames of the page's socket, seen before the page's own listeners.
    class Tapped extends WebSocket {
      constructor(url: string, protocols?: string | string[]) {
        super(url, protocols);
        watch.socketCreated("s1", url);
        this.addEventListener("message", (e) => watch.frameReceived("s1", 1, e.data));
        this.addEventListener("close", () => watch.socketClosed("s1"));
      }
      send(data: string) {
        watch.frameSent("s1", 1, data);
        super.send(data);
      }
    }
    let connection = "";
    const answered: unknown[] = [];
    const refused: string[] = [];
    // The page's pickFiles: as the panel calls scholayHost.pickFiles(params, request), through the main process's check.
    const asMain = async (name: string, request: { id: unknown; connection: unknown }) => {
      const w = await watch.takeWhenSeen(name, request, 1000);
      if (!w) throw new Error("The engine is not waiting for this answer");
      return (app as Record<string, (p: unknown) => unknown>)[w.name](w.params);
    };
    const page = await connectWebSocket(rpcUrlOf(opened.origin)!, {
      token: opened.token,
      name: "panel-test",
      WebSocket: Tapped as any,
      host: {
        async pickFiles(params: unknown) {
          const waiting = watch.pending.find((w) => w.name === "pickFiles");
          // A forged call first: a request the engine did not send, and an "open" of a path the page chose.
          try {
            await asMain("open", { id: waiting?.id, connection });
          } catch (e: any) {
            refused.push(`open: ${e.message}`);
          }
          try {
            await asMain("pickFiles", { id: "engine-999", connection });
          } catch (e: any) {
            refused.push(`pickFiles engine-999: ${e.message}`);
          }
          const r = await asMain("pickFiles", { id: waiting?.id, connection });
          answered.push({ pageParams: params, result: r });
          return r;
        },
      },
    });
    connection = page.connection;
    try {
      const r = await page.client.call<{ itemIds: string[] } | null>("library.import", {});
      assert.ok(r && r.itemIds.length === 1, `the engine imported what the recorder picked: ${JSON.stringify(r)}`);
      assert.equal(calls.filter((c) => c.name === "showOpenDialog").length, 1, "the open dialog was asked once");
      assert.equal(calls.filter((c) => c.name === "openPath").length, 0, "nothing was opened");
      assert.equal(refused.length, 2, refused.join("; "));
      assert.equal(watch.pending.length, 0, "nothing waits once answered");
    } finally {
      page.client.close();
    }
  });
});
