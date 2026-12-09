/**
 * The panel's host requests, answered by the application's own handlers only when the engine asked for them.
 *
 * The panel calls `window.scholayHost.<name>(params, request)` (workbench-web docs/embedding.md), where `request`
 * is `{ id, name, connection }`: the JSON-RPC id of the host request the engine sent on the panel's connection, its
 * name and that connection's id. Any script in the panel's page can make the same call with values of its choosing,
 * and the engine's ids are predictable, so the page's word is not taken (docs/decisions.md, 4).
 *
 * Instead the main process watches the panel's own WebSocket traffic with the view's debugger (Chromium's Network
 * domain): every text frame the served door sends on a WebSocket to its `/rpc` and every frame the page sends back.
 * A frame from the door with a `host/<name>` method and an id is a host request the engine is waiting on, until the
 * page sends an answer with that id or the socket closes. The page's call is answered only when it names such a
 * request, by id, name and connection (known from the answer to the socket's `initialize`), and only
 * once; and the handler is given **the engine's params, as the door sent them**, never the page's. So the engine
 * stays the only one that decides what is picked, confirmed, opened or shown.
 *
 * What the page can still do: answer a request the engine is waiting on early, with the system's dialog or the
 * engine's own path, which is what the engine asked for. It cannot make the application open a path the engine did
 * not name. Kept free of Electron so it is tested in Node.
 */
import { hostNames } from "./host.ts";

export type HostName = (typeof hostNames)[number];
type Id = string | number;

/** A host request the engine sent on one of the panel's sockets and is still waiting on. */
export type Waiting = { socket: string; id: Id; name: HostName; params: unknown };

/** What the page said its call answers (`scholayHost.<name>(params, request)`'s second argument). */
export type PageRequest = { id?: unknown; name?: unknown; connection?: unknown };

const isId = (v: unknown): v is Id => (typeof v === "string" && v.length > 0 && v.length <= 200) || (typeof v === "number" && Number.isFinite(v));
const key = (socket: string, id: Id) => `${socket}\u0000${typeof id}:${id}`;

function parse(payload: unknown): any {
  if (typeof payload !== "string" || payload.length > 4_000_000) return null;
  try {
    const m = JSON.parse(payload);
    return m && typeof m === "object" && !Array.isArray(m) ? m : null;
  } catch {
    return null;
  }
}

export class PanelHostRequests {
  /** The panel's sockets to the door's `/rpc`, by the debugger's request id, with the connection id once known. */
  private sockets = new Map<string, { connection: string | null; initializeId: Id | null }>();
  private waiting = new Map<string, Waiting>();
  private listeners = new Set<() => void>();

  /** `rpcUrl` gives the door's WebSocket address (`ws://127.0.0.1:<port>/rpc`), or null when no door is open. */
  constructor(private rpcUrl: () => string | null) {}

  /** Network.webSocketCreated: only a socket to the door's `/rpc` is watched. */
  socketCreated(socket: string, url: string) {
    const rpc = this.rpcUrl();
    let same = false;
    try {
      const u = new URL(url);
      same = rpc !== null && `${u.protocol}//${u.host}${u.pathname}` === rpc && !u.search && !u.hash;
    } catch {
      same = false;
    }
    if (same) this.sockets.set(socket, { connection: null, initializeId: null });
  }

  /** Network.webSocketFrameReceived: a text frame the door sent to the page. */
  frameReceived(socket: string, opcode: number, payload: unknown) {
    const s = this.sockets.get(socket);
    if (!s || opcode !== 1) return;
    const m = parse(payload);
    if (!m) return;
    if (typeof m.method === "string") {
      const name = m.method.startsWith("host/") ? m.method.slice(5) : "";
      if (!(hostNames as readonly string[]).includes(name) || !isId(m.id)) return;
      this.waiting.set(key(socket, m.id), { socket, id: m.id, name: name as HostName, params: m.params ?? {} });
      for (const l of [...this.listeners]) l();
      return;
    }
    // The answer to the page's own `initialize` names the connection the engine recorded it under.
    if (s.initializeId !== null && m.id === s.initializeId && typeof m.result?.connection === "string") {
      s.connection = m.result.connection;
      s.initializeId = null;
    }
  }

  /** Network.webSocketFrameSent: a text frame the page sent to the door. */
  frameSent(socket: string, opcode: number, payload: unknown) {
    const s = this.sockets.get(socket);
    if (!s || opcode !== 1) return;
    const m = parse(payload);
    if (!m || !isId(m.id)) return;
    if (m.method === "initialize") s.initializeId = m.id;
    // An answer (no method) to a host request: the engine waits on it no more.
    else if (m.method === undefined && ("result" in m || "error" in m)) this.waiting.delete(key(socket, m.id));
  }

  /** Network.webSocketClosed: the engine waits on nothing it sent on that socket. */
  socketClosed(socket: string) {
    this.sockets.delete(socket);
    for (const [k, w] of this.waiting) if (w.socket === socket) this.waiting.delete(k);
  }

  /** The debugger went away, or the panel was loaded again: nothing is known any more. */
  clear() {
    this.sockets.clear();
    this.waiting.clear();
  }

  /** The request the page's call answers, taken so it is answered once; null when the engine is waiting on none such. */
  take(name: unknown, request: PageRequest): Waiting | null {
    if (typeof name !== "string" || !(hostNames as readonly string[]).includes(name) || !request || !isId(request.id)) return null;
    // The socket's connection is known from its `initialize` answer; the page must name that one.
    const matches = [...this.waiting.entries()].filter(([, w]) => {
      const connection = this.sockets.get(w.socket)?.connection ?? null;
      return w.name === name && w.id === request.id && connection !== null && request.connection === connection;
    });
    if (matches.length !== 1) return null;
    const [k, w] = matches[0];
    this.waiting.delete(k);
    return w;
  }

  /**
   * As `take`, waiting up to `ms` for the door's frame: the debugger's event and the page's call travel by different
   * channels, so the call may arrive first by a little.
   */
  async takeWhenSeen(name: unknown, request: PageRequest, ms = 2000): Promise<Waiting | null> {
    const now = this.take(name, request);
    if (now || !isId(request?.id)) return now;
    return new Promise((resolve) => {
      const done = (w: Waiting | null) => {
        clearTimeout(timer);
        this.listeners.delete(check);
        resolve(w);
      };
      const check = () => {
        const w = this.take(name, request);
        if (w) done(w);
      };
      const timer = setTimeout(() => done(null), ms);
      this.listeners.add(check);
    });
  }

  /** For checks: the requests waiting now. */
  get pending(): Waiting[] {
    return [...this.waiting.values()];
  }
}

/** The door's WebSocket address for its origin (`http://127.0.0.1:<port>` gives `ws://127.0.0.1:<port>/rpc`). */
export const rpcUrlOf = (doorOrigin: string | null) => (doorOrigin ? `${doorOrigin.replace(/^http:/, "ws:")}/rpc` : null);
