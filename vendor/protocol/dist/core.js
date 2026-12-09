/**
 * A client of the engine over any transport: it calls operations by name, hears events, and answers the host
 * requests the engine sends back with a table of handlers. It knows nothing of the operations. A transport carries
 * whole messages as text; `socket.ts` (Node) and `websocket.ts` (a browser or a webview) are the two there are.
 * Nothing here imports Node.
 */
import { rpcCodes } from "./wire.js";
export class EngineCallError extends Error {
    code;
    detail;
    constructor(message, 
    /** The engine's code (`invalid_input`, `not_found`, `refused`, `unavailable`, ...) or, for an error of the door, `internal`. */
    code, detail) {
        super(message);
        this.code = code;
        this.detail = detail;
    }
}
export class EngineConnection {
    transport;
    host;
    next = 1;
    pending = new Map();
    listeners = new Set();
    closed = new Set();
    ended = false;
    constructor(transport, host = {}) {
        this.transport = transport;
        this.host = host;
        transport.onMessage((text) => {
            let m;
            try {
                m = JSON.parse(text);
            }
            catch {
                return;
            }
            this.receive(m);
        });
        transport.onClose(() => {
            if (this.ended)
                return;
            this.ended = true;
            for (const p of this.pending.values())
                p.reject(new EngineCallError("The engine went away", "unavailable"));
            this.pending.clear();
            for (const fn of this.closed)
                fn();
        });
    }
    /**
     * Say who this client is and which host functions it answers. Door 1 needs the engine token here; the served
     * door took its token when the connection opened, so `token` is left out there.
     */
    async initialize(options = {}) {
        const init = await this.call("initialize", {
            ...(options.token !== undefined ? { token: options.token } : {}),
            client: { name: options.name ?? "client" },
            host: Object.keys(this.host),
        });
        return { engine: init.engine, protocol: init.protocol ?? "", connection: init.connection ?? "", key: init.key ?? "" };
    }
    receive(m) {
        if ("method" in m) {
            if (m.method === "event" && !("id" in m)) {
                for (const l of this.listeners)
                    l(m.params);
                return;
            }
            if ("id" in m)
                void this.answerHost(m);
            return;
        }
        // An error with no id is the engine refusing an answer it did not ask for; it settles none of this client's calls.
        if (m.id === null)
            return;
        const waiting = this.pending.get(m.id);
        if (!waiting)
            return;
        this.pending.delete(m.id);
        if ("error" in m) {
            const data = (m.error.data ?? {});
            waiting.reject(new EngineCallError(m.error.message, data.code ?? "internal", data.detail));
        }
        else
            waiting.resolve(m.result);
    }
    write(message) {
        if (!this.ended)
            this.transport.send(JSON.stringify(message));
    }
    async answerHost(req) {
        const fn = req.method.replace(/^host\//, "");
        const handler = Object.hasOwn(this.host, fn) ? this.host[fn] : undefined;
        if (!handler) {
            this.write({ jsonrpc: "2.0", id: req.id, error: { code: rpcCodes.methodNotFound, message: `No host function ${fn}` } });
            return;
        }
        try {
            const result = await handler(req.params, { id: req.id, name: fn });
            this.write({ jsonrpc: "2.0", id: req.id, result: result ?? null });
        }
        catch (e) {
            this.write({ jsonrpc: "2.0", id: req.id, error: { code: rpcCodes.operation, message: e?.message ?? String(e) } });
        }
    }
    /** Call an operation by its catalogue name. Rejects with an EngineCallError carrying the engine's code. */
    call(method, params = {}) {
        if (this.ended)
            return Promise.reject(new EngineCallError("The engine went away", "unavailable"));
        const id = this.next++;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            this.write({ jsonrpc: "2.0", id, method, params });
        });
    }
    onEvent(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    onClose(fn) {
        this.closed.add(fn);
    }
    close() {
        this.transport.close();
    }
}
