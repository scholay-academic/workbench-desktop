/**
 * The application checks a path again immediately before it opens or shows it (src/main/host.ts, with the
 * protocol's `checkBeforeOpening`; protocol README, "A host checks again, immediately before it opens or reveals").
 *
 * Against the engine the build carries (SCHOLAY_ENGINE_DIR), on temporary folders, with the check's recorder
 * (src/main/recorder.ts) in place of the system: the application's own connection imports a document and a script
 * into the library, then asks the engine to open them. A plain document reaches the recorder at the path the check
 * answered. A program is refused, by the engine before it asks, and by the application when a document turns into one
 * after the engine's check (a link to a script, a file given an application's type), with the engine's own message in
 * the person's language; the recorder is never asked to open it.
 */
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkBeforeOpening } from "@scholay-workbench/protocol/open-check/node";
import { EngineLink, readLock } from "../src/main/engine-link.ts";
import { hostHandlers, refusalMessage, type Refused } from "../src/main/host.ts";
import { recordingNative } from "../src/main/recorder.ts";
import { translate, translator } from "../src/main/i18n.ts";
import { scriptBody, scriptExtension, scriptName, scriptPattern } from "./system.ts";

const enginePath = path.join(path.resolve(process.env.SCHOLAY_ENGINE_DIR ?? "../workbench/dist/plugin"), "engine.mjs");
const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(process.env.SCHOLAY_TEST_TMP ?? os.tmpdir(), "desktop-open-check-")));
const links: EngineLink[] = [];
let pid: number | undefined;
after(async () => {
  for (const l of links) await l.close().catch(() => {});
  if (pid) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {}
  }
  await new Promise((r) => setTimeout(r, 300));
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});

describe("the refusal's text", () => {
  test("each refusal is answered with the engine's own message, translated in Chinese and Japanese", () => {
    const refusals: Refused[] = [
      { ok: false, missing: true, path: "/x/notes.md" },
      { ok: false, missing: false, path: "/x/run.command", reason: { kind: "type", name: "run.command", extension: "command" } },
      { ok: false, missing: false, path: "/x/a.pdf", reason: { kind: "alias", name: "a.pdf" } },
      { ok: false, missing: false, path: "/x/b.pdf", reason: { kind: "bound", name: "b.pdf" } },
      { ok: false, missing: false, path: "/x/c.md", reason: { kind: "executable", name: "c.md" } },
    ];
    for (const r of refusals) {
      const en = refusalMessage(r, translator("en"));
      for (const locale of ["zh", "ja"] as const) {
        const shown = refusalMessage(r, (text, vars) => translate(locale, text, vars));
        assert.notEqual(shown, en, `${locale}: ${en}`);
        assert.ok(!/\{\w+\}/.test(shown), `${locale}: every placeholder filled: ${shown}`);
        assert.ok(shown.includes(r.missing ? r.path : r.reason.name), shown);
      }
    }
  });
});

describe("a real engine's open requests, checked again by the application", () => {
  test("a plain document reaches the recorder; a program and a document swapped after the engine's check do not", async () => {
    const data = path.join(scratch, "data");
    const record = path.join(scratch, "record");
    const doc = path.join(scratch, "field-notes.md");
    fs.writeFileSync(doc, "# Field notes\n\nInvented notes about a river crossing, for a test.\n");
    const script = path.join(scratch, scriptName("tidy-up"));
    fs.writeFileSync(script, scriptBody);
    fs.chmodSync(script, 0o755);
    const answer = (a: Record<string, unknown>) => fs.writeFileSync(path.join(record, "answers.json"), JSON.stringify(a));
    const native = recordingNative(record);
    const calls = () =>
      fs
        .readFileSync(path.join(record, "host-calls.jsonl"), "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as Record<string, any>);

    // What happens to the file between the engine's check and the application's, set per step.
    let meanwhile: ((p: string) => void) | null = null;
    const host = hostHandlers(native, translator("zh"), {
      check: async (p) => {
        meanwhile?.(p);
        return checkBeforeOpening(p);
      },
      // As main.ts notes a refusal with the recorder.
      refused: (e) => "check" in e && native.note({ refusedBeforeOpening: e.function, path: e.path, missing: e.check.missing, reason: "reason" in e.check ? e.check.reason : null }),
    });
    const shell = new EngineLink({
      dataDir: data,
      enginePath,
      runtime: { command: process.execPath },
      host,
      name: "desktop-test",
      logFile: path.join(scratch, "engine.log"),
      env: { SCHOLAY_IDLE_MS: "3000", SCHOLAY_LIBRARY_ROOT: path.join(scratch, "Library"), SCHOLAY_PROJECTS_ROOT: path.join(scratch, "Projects") },
    });
    links.push(shell);
    await shell.connect();
    pid = readLock(data)?.pid;

    const importOne = async (file: string) => {
      answer({ pickFiles: [file] });
      const r = await shell.call<{ itemIds: string[] } | null>("library.import", {});
      assert.ok(r && r.itemIds.length === 1, `imported ${file}: ${JSON.stringify(r)}`);
      const snapshot = await shell.call<{ assets: { id: string; itemId: string }[] }>("library.snapshot", {});
      const asset = snapshot.assets.find((a) => a.itemId === r!.itemIds[0]);
      assert.ok(asset, `${file} is in the library`);
      return asset!.id;
    };
    const docAsset = await importOne(doc);
    const scriptAsset = await importOne(script);
    answer({});
    const opened = () => calls().filter((c) => c.native === "openPath").map((c) => c.args as string);

    // A plain document: opened, at the path the application's check answered, inside the library folder.
    assert.deepEqual(await shell.call("library.open", { assetId: docAsset }), { ok: true });
    assert.equal(opened().length, 1);
    const stored = opened()[0];
    assert.equal(stored, fs.realpathSync.native(stored), "the path handed to the system has every link followed");
    assert.ok(stored.startsWith(path.join(scratch, "Library") + path.sep), stored);
    assert.ok(stored.endsWith(".md"), stored);

    // A program: the engine refuses it before any host is asked; the recorder never sees it.
    await assert.rejects(shell.call("library.open", { assetId: scriptAsset }), (e: any) => e.code === "refused" && e.detail?.extension === scriptExtension);
    assert.equal(opened().length, 1);

    // The document swapped for a link to the script after the engine's check: the application refuses it, in the
    // person's language, with the engine's own message, and hands nothing to the system.
    const original = fs.readFileSync(stored);
    meanwhile = (p) => {
      fs.rmSync(p);
      fs.symlinkSync(script, p);
    };
    await assert.rejects(shell.call("library.open", { assetId: docAsset }), (e: any) => {
      assert.match(String(e.message), /Scholay 不会打开或显示/);
      assert.match(String(e.message), new RegExp(scriptPattern));
      return true;
    });
    meanwhile = null;
    assert.equal(opened().length, 1, "the swapped document was not opened");
    const refused = calls().filter((c) => c.refusedBeforeOpening);
    assert.equal(refused.length, 1);
    assert.equal(refused[0].refusedBeforeOpening, "open");
    assert.equal(refused[0].path, stored, "the engine checked and sent the document's own path");
    assert.deepEqual(refused[0].reason, { kind: "type", name: path.basename(stored), extension: scriptExtension });

    // The document again, then given an application's file type after the engine's check (macOS launches such a
    // file as a program whatever its name): refused by the application.
    fs.rmSync(stored);
    fs.writeFileSync(stored, original);
    if (process.platform === "darwin") {
      meanwhile = (p) => execFileSync("/usr/bin/xattr", ["-wx", "com.apple.FinderInfo", "4150504C3F3F3F3F" + "00".repeat(24), p]);
      await assert.rejects(shell.call("library.open", { assetId: docAsset }), (e: any) => /Scholay 不会打开或显示/.test(String(e.message)));
      meanwhile = null;
      assert.equal(opened().length, 1, "the file with an application's type was not opened");
      const last = calls().filter((c) => c.refusedBeforeOpening).at(-1)!;
      assert.equal(last.reason.kind, "executable");
      execFileSync("/usr/bin/xattr", ["-d", "com.apple.FinderInfo", stored]);
    }

    // Restored, the document opens again.
    assert.deepEqual(await shell.call("library.open", { assetId: docAsset }), { ok: true });
    assert.deepEqual(opened(), [stored, stored]);
  });
});
