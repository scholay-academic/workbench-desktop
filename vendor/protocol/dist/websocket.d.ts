/**
 * The served door's transport: a WebSocket to `scholay serve` on the loopback address, one message per text frame.
 * It uses the global WebSocket of a browser, a webview or Node 22 and later; nothing here imports Node.
 *
 * The token is offered as a second subprotocol, `scholay-token.<token>`, since a browser cannot set a header on a
 * WebSocket and a token never goes in an address. A page the door served itself finds it in its session storage
 * under `scholay.sessionToken`, where the door's sign-in page left it.
 */
import { EngineConnection, type HostHandlers, type Transport } from "./core.ts";
type WebSocketLike = {
    readonly readyState: number;
    readonly protocol: string;
    send(data: string): void;
    close(code?: number, reason?: string): void;
    addEventListener(type: string, listener: (event: any) => void): void;
};
type WebSocketConstructor = new (url: string, protocols?: string | string[]) => WebSocketLike;
export declare function webSocketTransport(ws: WebSocketLike): Transport;
export type WebSocketOptions = {
    /** The served door's session token (`serve.json`; on a page the door served, session storage's `scholay.sessionToken`). */
    token?: string | null;
    host?: HostHandlers;
    /** What this client calls itself in the engine's record of connections. */
    name?: string;
    /** A WebSocket class other than the global one. */
    WebSocket?: WebSocketConstructor;
};
/** Open a connection to the served door at `url` (ws://127.0.0.1:<port>/rpc) and initialize it. */
export declare function connectWebSocket(url: string, options?: WebSocketOptions): Promise<{
    client: EngineConnection;
    engine: any;
    protocol: string;
    connection: string;
    key: string;
}>;
export {};
