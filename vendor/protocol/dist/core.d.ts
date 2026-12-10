/**
 * A client of the engine over any transport: it calls operations by name, hears events, and answers the host
 * requests the engine sends back with a table of handlers. It knows nothing of the operations. A transport carries
 * whole messages as text; `socket.ts` (Node) and `websocket.ts` (a browser or a webview) are the two there are.
 * Nothing here imports Node.
 */
import { type EngineEvent, type RpcId } from "./wire.ts";
/** One message in each call of `send` and of the `onMessage` listener; the framing is the transport's. */
export interface Transport {
    send(text: string): void;
    onMessage(listener: (text: string) => void): void;
    onClose(listener: () => void): void;
    close(): void;
}
export declare class EngineCallError extends Error {
    /** The engine's code (`invalid_input`, `not_found`, `refused`, `unavailable`, ...) or, for an error of the door, `internal`. */
    readonly code: string;
    readonly detail?: unknown | undefined;
    constructor(message: string, 
    /** The engine's code (`invalid_input`, `not_found`, `refused`, `unavailable`, ...) or, for an error of the door, `internal`. */
    code: string, detail?: unknown | undefined);
}
/** The host request a handler answers: the id the engine gave it on this connection, and the function's name. */
export type HostRequest = {
    id: RpcId;
    name: string;
};
/**
 * The host functions this client answers, by name (`confirm`, `reveal`, ...). Each answers one request and decides
 * nothing. The second argument is the request answered, for a host that checks it against `host.pending`.
 */
export type HostHandlers = Record<string, (params: any, request: HostRequest) => Promise<unknown> | unknown>;
export type Initialized = {
    /** What the engine said of itself (`engine.info`). */
    engine: any;
    /** The version of the protocol the engine speaks (version.ts); empty from an engine that predates it. */
    protocol: string;
    /** The id the engine recorded this connection under (`engine.connections`); empty when it records none. */
    connection: string;
    /**
     * The connection's key: with `connection`, it lets a host this client trusts ask which host requests wait on this
     * connection (`host.pending`). Empty from an engine before protocol 1.1. Give it to no one else.
     */
    key: string;
};
export declare class EngineConnection {
    protected readonly transport: Transport;
    protected readonly host: HostHandlers;
    private next;
    private pending;
    private listeners;
    private closed;
    private ended;
    constructor(transport: Transport, host?: HostHandlers);
    /**
     * Say who this client is and which host functions it answers. Door 1 needs the engine token here; the served
     * door took its token when the connection opened, so `token` is left out there.
     */
    initialize(options?: {
        token?: string;
        name?: string;
    }): Promise<Initialized>;
    private receive;
    private write;
    private answerHost;
    /** Call an operation by its catalogue name. Rejects with an EngineCallError carrying the engine's code. */
    call<T = any>(method: string, params?: unknown): Promise<T>;
    onEvent(listener: (event: EngineEvent) => void): () => boolean;
    onClose(fn: () => void): void;
    close(): void;
}
