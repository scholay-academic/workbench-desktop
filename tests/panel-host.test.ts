/**
 * The panel's host requests (src/main/panel-host.ts): a call the page makes to `window.scholayHost` is carried out
 * only for a host request the engine lists as waiting on the connection the page names, with that connection's key
 * (`host.pending`), once, with the engine's params.
 *
 * The first tests give the check a scripted engine. The last run the engine the build carries (SCHOLAY_ENGINE_DIR):
 * the application's own door 1 connection asks `host.pending`, and a page's WebSocket to the served door is the
 * panel, whose host functions pass their requests to the check as the preload passes them to the main process.
 */
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { connectWebSocket } from "@scholay-workbench/protocol/websocket";
import { checkBeforeOpening } from "@scholay-workbench/protocol/open-check/node";
import { PanelHostCheck, insideAny, panelPathRequest, type Pending } from "../src/main/panel-host.ts";
import { EngineLink, readLock } from "../src/main/engine-link.ts";
import { hostHandlers, type Native } from "../src/main/host.ts";
import { translator } from "../src/main/i18n.ts";
import { readOptions } from "../src/main/options.ts";
import { readPlan } from "../src/main/capture.ts";
import { scriptBody, scriptExtension, scriptName, scriptPattern } from "./system.ts";

/** A scripted engine: the requests waiting per connection, behind the connection's key. */
function scripted(waiting: Record<string, { key: string; requests: Omit<Pending, "connection" | "sentAt">[] }>) {
  const asked: { connection: string; key: string }[] = [];
  const ask = async (connection: string, key: string): Promise<Pending[]> => {
    asked.push({ connection, key });
    const c = waiting[connection];
    if (!c || c.key !== key) throw Object.assign(new Error("No connection has that id and key"), { code: "refused" });
    return c.requests.map((r, i) => ({ ...r, connection, sentAt: i }));
  };
  return { ask, asked, waiting };
}

describe("which calls of the page are carried out", () => {
  test("a request the engine lists is carried out once, with the engine's params", async () => {
    const engine = scripted({ c7: { key: "k7", requests: [{ id: "engine-1", name: "open", params: { path: "/projects/p/out.pdf" } }] } });
    const check = new PanelHostCheck(engine.ask);
    const got = await check.take("open", { id: "engine-1", name: "open", connection: "c7", key: "k7" });
    assert.ok("request" in got);
    assert.deepEqual(got.request.params, { path: "/projects/p/out.pdf" });
    assert.deepEqual(await check.take("open", { id: "engine-1", name: "open", connection: "c7", key: "k7" }), { refused: "not-waiting" }, "not twice");
    assert.deepEqual(engine.asked, [{ connection: "c7", key: "k7" }, { connection: "c7", key: "k7" }]);
  });

  test("another name, another id, nothing waiting: not carried out", async () => {
    const engine = scripted({
      c7: { key: "k7", requests: [{ id: "engine-1", name: "pickFiles", params: {} }] },
      c8: { key: "k8", requests: [] },
    });
    const check = new PanelHostCheck(engine.ask);
    assert.deepEqual(await check.take("open", { id: "engine-1", connection: "c7", key: "k7" }), { refused: "not-waiting" });
    assert.deepEqual(await check.take("pickFiles", { id: "engine-2", connection: "c7", key: "k7" }), { refused: "not-waiting" });
    assert.deepEqual(await check.take("pickFiles", { id: "engine-1", connection: "c8", key: "k8" }), { refused: "not-waiting" }, "a connection where nothing waits");
  });

  test("another connection's id with the page's key, an unknown connection, a wrong key: the engine refuses", async () => {
    const engine = scripted({ c7: { key: "k7", requests: [] }, c8: { key: "k8", requests: [{ id: "engine-1", name: "open", params: { path: "/x" } }] } });
    const check = new PanelHostCheck(engine.ask);
    for (const r of [
      { id: "engine-1", connection: "c8", key: "k7" },
      { id: "engine-1", connection: "c9", key: "k7" },
      { id: "engine-1", connection: "c8", key: "guess" },
    ]) {
      const got = await check.take("open", r);
      assert.equal("refused" in got && got.refused, "refused", JSON.stringify(r));
    }
  });

  test("a call without a key, a connection, a string id, or naming another function is not even asked about", async () => {
    const engine = scripted({ c7: { key: "k7", requests: [{ id: "engine-1", name: "open", params: { path: "/x" } }] } });
    const check = new PanelHostCheck(engine.ask);
    for (const [name, r] of [
      ["open", { id: "engine-1", connection: "c7" }],
      ["open", { id: "engine-1", key: "k7" }],
      ["open", { id: 1, connection: "c7", key: "k7" }],
      ["open", { id: "engine-1", name: "reveal", connection: "c7", key: "k7" }],
      ["launch", { id: "engine-1", connection: "c7", key: "k7" }],
      ["open", null],
    ] as const)
      assert.deepEqual(await check.take(name, r as any), { refused: "malformed" });
    assert.equal(engine.asked.length, 0);
  });

  test("an engine that cannot be asked refuses everything", async () => {
    const check = new PanelHostCheck(async () => {
      throw new Error("The engine went away");
    });
    const got = await check.take("open", { id: "engine-1", connection: "c7", key: "k7" });
    assert.equal("refused" in got && got.refused, "unreachable");
  });

  test("an id the engine stops listing is forgotten; two calls at once with one id: one is carried out", async () => {
    const engine = scripted({ c7: { key: "k7", requests: [{ id: "engine-1", name: "confirm", params: { message: "Remove?" } }] } });
    const check = new PanelHostCheck(engine.ask);
    const both = await Promise.all([
      check.take("confirm", { id: "engine-1", connection: "c7", key: "k7" }),
      check.take("confirm", { id: "engine-1", connection: "c7", key: "k7" }),
    ]);
    assert.equal(both.filter((r) => "request" in r).length, 1);
    engine.waiting.c7.requests = [];
    assert.deepEqual(await check.take("confirm", { id: "engine-1", connection: "c7", key: "k7" }), { refused: "not-waiting" });
    assert.equal((check as any).carried.size, 0, "nothing kept once the engine lists nothing");
  });

  test("only so many checks are with the engine at once; more are refused at once", async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const check = new PanelHostCheck(async () => {
      await gate;
      return [];
    });
    const held = Array.from({ length: PanelHostCheck.maxChecks }, (_, i) => check.take("pickFiles", { id: `engine-${i}`, connection: "c7", key: "k7" }));
    assert.deepEqual(await check.take("pickFiles", { id: "engine-99", connection: "c7", key: "k7" }), { refused: "busy" });
    release();
    assert.ok((await Promise.all(held)).every((r) => "refused" in r && r.refused === "not-waiting"));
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
    assert.throws(() => readPlan(JSON.stringify([{ detachWatch: true }])), /Not a capture step/);
    assert.equal(readPlan(JSON.stringify([{ route: "#/projects" }, { waitFor: ".x", timeoutMs: 5 }])).length, 2);
  });

  test("a path is inside the engine's folders only when it lies under one of them", () => {
    const roots = ["/data", "/Library", "/projects/paper"];
    assert.equal(insideAny("/projects/paper/out/report.pdf", roots), true);
    assert.equal(insideAny("/data", roots), true);
    assert.equal(insideAny("/projects/paper-2/run.command", roots), false, "a sibling whose name starts the same");
    assert.equal(insideAny("/projects/paper/../../Applications/Calculator.app", roots), false);
    assert.equal(insideAny("relative/file.pdf", roots), false);
    assert.equal(insideAny("/Applications/Calculator.app", roots), false);
  });
});

// ── Against a real engine ──
const enginePath = path.join(path.resolve(process.env.SCHOLAY_ENGINE_DIR ?? "../workbench/dist/plugin"), "engine.mjs");
const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(process.env.SCHOLAY_TEST_TMP ?? os.tmpdir(), "desktop-panel-host-")));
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
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});

describe("a real engine's host requests on the panel's connection", () => {
  test("a genuine request goes through; forged ones are refused; a program file is refused by the engine", async () => {
    const data = path.join(scratch, "data");
    const picked = path.join(scratch, "picked.md");
    fs.writeFileSync(picked, "# Picked\n\nA note the recorder picked, about rivers and bridges.\n");
    // A script, named as this system runs it when it is opened (tests/system.ts); imported as a file of the library.
    const script = path.join(scratch, scriptName("tidy-up"));
    fs.writeFileSync(script, scriptBody);
    const calls: { name: string; args: unknown }[] = [];
    const native: Native = {
      async showOpenDialog(o) {
        calls.push({ name: "showOpenDialog", args: o });
        return { canceled: false, filePaths: [calls.filter((c) => c.name === "showOpenDialog").length === 1 ? picked : script] };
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
    // What happens to a file between the engine's check and the application's, set per step.
    let meanwhile: ((p: string) => void) | null = null;
    const check = async (p: string) => {
      meanwhile?.(p);
      return checkBeforeOpening(p);
    };
    const handlers = hostHandlers(native, translator("en"), { check }) as Record<string, (p: unknown) => unknown>;

    // The application's own connection over door 1: it opens the door and asks host.pending.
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
    const rpc = `${opened.origin.replace(/^http:/, "ws:")}/rpc`;
    const pending = new PanelHostCheck((connection, key) => shell.call<Pending[]>("host.pending", { connection, key }));

    /** What the main process does with a page's call (main.ts, desktop:host), with the recorder in place of the system. */
    const main = async (name: string, request: Record<string, unknown>) => {
      const got = await pending.take(name, request);
      if (!("request" in got)) throw Object.assign(new Error(`refused: ${got.refused}`), { refused: got.refused });
      const w = got.request;
      if (w.name === "open" || w.name === "reveal" || w.name === "openVault")
        return panelPathRequest(w.name, w.params, { call: (m) => shell.call(m), native, t: translator("en"), check });
      return handlers[w.name](w.params);
    };
    const refusalOf = async (name: string, request: Record<string, unknown>) => {
      try {
        await main(name, request);
        return "carried out";
      } catch (e: any) {
        return e.refused ?? e.message;
      }
    };

    // Another connection to the door, as a second page or a script with a socket of its own would open.
    const other = await connectWebSocket(rpc, { token: opened.token, name: "other-page" });
    const forged: Record<string, string> = {};
    let page!: Awaited<ReturnType<typeof connectWebSocket>>;
    const link = () => ({ connection: page.connection, key: page.key });
    page = await connectWebSocket(rpc, {
      token: opened.token,
      name: "panel-test",
      host: {
        // As the panel's host functions are called (workbench-web src/client/embed.ts) and the preload passes them on.
        async pickFiles(_params: unknown, request) {
          const r = { id: request.id, name: "pickFiles", ...link() };
          forged.openWithPickFilesId = await refusalOf("open", { ...r, name: "open" });
          forged.unsentId = await refusalOf("pickFiles", { ...r, id: "engine-999" });
          forged.otherConnectionPageKey = await refusalOf("pickFiles", { ...r, connection: other.connection });
          forged.otherConnectionOwnKey = await refusalOf("pickFiles", { ...r, connection: other.connection, key: other.key });
          forged.noKey = await refusalOf("pickFiles", { id: r.id, name: r.name, connection: r.connection });
          const result = await main("pickFiles", r);
          forged.again = await refusalOf("pickFiles", r);
          return result;
        },
        async open(_params: unknown, request) {
          return main("open", { id: request.id, name: "open", ...link() });
        },
      },
    });
    try {
      assert.ok(page.connection && page.key, "the engine gave the page a connection and a key");
      // Nothing waits yet: a call from the page with no request of the engine's is refused.
      assert.equal(await refusalOf("open", { id: "engine-1", name: "open", ...link() }), "not-waiting");
      assert.equal(await refusalOf("pickFiles", { id: "engine-1", name: "pickFiles", ...link() }), "not-waiting");

      // A genuine request: library.import on the page's connection asks it for files.
      const r = await page.client.call<{ itemIds: string[] } | null>("library.import", {});
      assert.ok(r && r.itemIds.length === 1, `the engine imported what the recorder picked: ${JSON.stringify(r)}`);
      assert.equal(calls.filter((c) => c.name === "showOpenDialog").length, 1, "the open dialog was asked once");
      assert.deepEqual(forged, {
        openWithPickFilesId: "not-waiting",
        unsentId: "not-waiting",
        otherConnectionPageKey: "refused",
        otherConnectionOwnKey: "not-waiting",
        noKey: "malformed",
        again: "not-waiting",
      });
      assert.deepEqual(await shell.call("host.pending", link()), [], "nothing waits once answered");

      // A genuine open of the imported file: carried out with the engine's path, inside the library folder.
      const snapshot = await page.client.call<{ assets: { id: string; itemId: string }[] }>("library.snapshot", {});
      const asset = snapshot.assets.find((a) => a.itemId === r!.itemIds[0]);
      assert.ok(asset, "the imported file is in the library");
      assert.deepEqual(await page.client.call("library.open", { assetId: asset!.id }), { ok: true });
      const openedPaths = calls.filter((c) => c.name === "openPath").map((c) => c.args as string);
      assert.equal(openedPaths.length, 1);
      assert.ok(insideAny(fs.realpathSync.native(openedPaths[0]), [fs.realpathSync.native(path.join(scratch, "Library"))]), openedPaths[0]);

      // A program file in the library: the engine refuses to have it opened before it asks any host.
      const second = await page.client.call<{ itemIds: string[] } | null>("library.import", {});
      assert.ok(second && second.itemIds.length === 1, `the script was imported as a file: ${JSON.stringify(second)}`);
      const scriptAsset = (await page.client.call<{ assets: { id: string; itemId: string }[] }>("library.snapshot", {})).assets.find(
        (a) => a.itemId === second!.itemIds[0],
      );
      assert.ok(scriptAsset);
      await assert.rejects(
        page.client.call("library.open", { assetId: scriptAsset!.id }),
        (e: any) => e.code === "refused" && (e.detail as any)?.extension === scriptExtension,
      );
      // A document marked as a program on macOS and Linux (an execute bit, as after a copy from a FAT drive) is still
      // a document the system shows in a viewer: the engine opens it, and the application, through the check.
      fs.chmodSync(openedPaths[0], 0o755);
      assert.deepEqual(await page.client.call("library.open", { assetId: asset!.id }), { ok: true });
      assert.equal(calls.filter((c) => c.name === "openPath").length, 2, "only the documents were opened");
      assert.ok(!calls.some((c) => c.name === "openPath" && String(c.args).endsWith(`.${scriptExtension}`)), "the script was never opened");
      assert.deepEqual(await shell.call("host.pending", link()), []);

      // The document swapped for a link to the script after the engine checked it and sent its open to the panel:
      // the request the engine lists is genuine, but the application's own check, the last step, refuses it.
      const kept = fs.readFileSync(openedPaths[0]);
      meanwhile = (p) => {
        fs.rmSync(p);
        fs.symlinkSync(script, p);
      };
      await assert.rejects(page.client.call("library.open", { assetId: asset!.id }), new RegExp(`Scholay does not open or show .*${scriptPattern}`));
      meanwhile = null;
      assert.equal(calls.filter((c) => c.name === "openPath").length, 2, "the swapped document was not opened");
      assert.deepEqual(await shell.call("host.pending", link()), []);

      // The document swapped, after the application tested the engine's folders and before the check before
      // opening, for a link to a plain document outside the data, library and project folders: no program, so the
      // check passes it, but the folders are held again to the path it answers, and it is refused.
      const outside = path.join(scratch, "elsewhere", "private-notes.md");
      fs.mkdirSync(path.dirname(outside), { recursive: true });
      fs.writeFileSync(outside, "# Private notes\n\nInvented, and outside every folder of the engine's.\n");
      fs.rmSync(openedPaths[0]);
      fs.writeFileSync(openedPaths[0], kept);
      meanwhile = (p) => {
        fs.rmSync(p);
        fs.symlinkSync(outside, p);
      };
      await assert.rejects(
        page.client.call("library.open", { assetId: asset!.id }),
        /Only a file in the data, library or project folders is opened from the panel/,
      );
      meanwhile = null;
      assert.equal(calls.filter((c) => c.name === "openPath").length, 2, "the document outside the folders was not opened");
      assert.ok(!calls.some((c) => c.name === "openPath" && String(c.args).includes("elsewhere")));
      assert.deepEqual(await shell.call("host.pending", link()), []);
      fs.rmSync(openedPaths[0]);
      fs.writeFileSync(openedPaths[0], kept);
      // Restored, it opens again from the panel.
      assert.deepEqual(await page.client.call("library.open", { assetId: asset!.id }), { ok: true });
      assert.equal(calls.filter((c) => c.name === "openPath").length, 3);
    } finally {
      page.client.close();
      other.client.close();
    }
  });
});
