/**
 * Keeps the application's one link to the engine: connects (finding or starting the engine) and opens the served
 * door, and when the engine goes away, closes what is left and tries again. Only one attempt runs at a time, a
 * link that failed halfway is closed before the next one is made, and nothing else ever connects or starts an
 * engine. It holds no rule.
 *
 * Nothing here imports Electron, so the same code runs under Node in the tests, against a real engine.
 */
import type { EngineEvent } from "@scholay-workbench/protocol";
import type { Door, EngineLink } from "./engine-link.ts";

export type SupervisorOptions = {
  /** Make a fresh, unconnected link. */
  make: () => EngineLink;
  /** The panel's folder for a door opened here. */
  panelDir: string | null;
  /** The state changed: connected, lost, failed. */
  onChange: () => void;
  onEvent?: (event: EngineEvent) => void;
  /** Wait before trying again after a failed attempt. */
  retryMs?: number;
  /** Wait before reconnecting after the engine went away. */
  restartMs?: number;
  /** Try again by itself after a failure or a loss (off for a one-shot check). */
  retry?: boolean;
};

export class EngineSupervisor {
  link: EngineLink | null = null;
  /** The last failure, empty while connected. */
  error = "";
  private attempt: Promise<boolean> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  constructor(private readonly o: SupervisorOptions) {}

  /** The served door while the engine is reached, else null. */
  get door(): Door | null {
    return this.link?.door ?? null;
  }

  /** Connect now, or join the attempt already running. Resolves to whether the door is open. */
  start(): Promise<boolean> {
    if (this.stopped) return Promise.resolve(false);
    if (this.attempt) return this.attempt;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.attempt = this.connect().finally(() => (this.attempt = null));
    return this.attempt;
  }

  private schedule(ms: number) {
    if (this.stopped || this.o.retry === false || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.start();
    }, ms);
  }

  private async drop() {
    const old = this.link;
    this.link = null;
    if (old) await old.close().catch(() => {});
  }

  private async connect(): Promise<boolean> {
    await this.drop();
    const l = this.o.make();
    l.onClose(() => {
      if (this.link !== l || this.stopped) return;
      this.link = null;
      this.error = "The engine stopped";
      this.o.onChange();
      this.schedule(this.o.restartMs ?? 2000);
    });
    if (this.o.onEvent) l.onEvent(this.o.onEvent);
    try {
      await l.connect();
      await l.openDoor(this.o.panelDir);
    } catch (e: any) {
      // A link that connected but could not open the door is closed, so no connection is left behind.
      await l.close().catch(() => {});
      this.error = e?.message ?? String(e);
      this.o.onChange();
      this.schedule(this.o.retryMs ?? 5000);
      return false;
    }
    if (this.stopped) {
      await l.close().catch(() => {});
      return false;
    }
    this.link = l;
    this.error = "";
    this.o.onChange();
    return true;
  }

  /** Stop trying, close the door if it was opened here, and close the link. */
  async stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.attempt?.catch(() => {});
    await this.drop();
  }
}
