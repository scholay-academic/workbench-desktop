/**
 * The served door's transport: a WebSocket to `scholay serve` on the loopback address, one message per text frame.
 * It uses the global WebSocket of a browser, a webview or Node 22 and later; nothing here imports Node.
 *
 * The token is offered as a second subprotocol, `scholay-token.<token>`, since a browser cannot set a header on a
 * WebSocket and a token never goes in an address. A page the door served itself finds it in its session storage
 * under `scholay.sessionToken`, where the door's sign-in page left it.
 */
import { EngineConnection } from "./core.js";
import { servedSubprotocol, tokenSubprotocolPrefix } from "./wire.js";
export function webSocketTransport(ws) {
    return {
        send: (text) => {
            if (ws.readyState === 1)
                ws.send(text);
        },
        onMessage: (l) => ws.addEventListener("message", (event) => {
            if (typeof event.data === "string")
                l(event.data);
        }),
        onClose: (l) => ws.addEventListener("close", () => l()),
        close: () => ws.close(1000),
    };
}
/** Open a connection to the served door at `url` (ws://127.0.0.1:<port>/rpc) and initialize it. */
export async function connectWebSocket(url, options = {}) {
    const Ctor = options.WebSocket ?? globalThis.WebSocket;
    if (!Ctor)
        throw new Error("There is no WebSocket here");
    const protocols = [servedSubprotocol];
    if (options.token)
        protocols.push(tokenSubprotocolPrefix + options.token);
    const ws = new Ctor(url, protocols);
    await new Promise((resolve, reject) => {
        ws.addEventListener("open", () => resolve());
        ws.addEventListener("error", () => reject(new Error(`Could not open ${url}`)));
        ws.addEventListener("close", (e) => reject(new Error(`The engine closed the connection${e?.reason ? `: ${e.reason}` : ""}`)));
    });
    const client = new EngineConnection(webSocketTransport(ws), options.host ?? {});
    try {
        const init = await client.initialize({ name: options.name });
        return { client, engine: init.engine, protocol: init.protocol, connection: init.connection, key: init.key };
    }
    catch (e) {
        client.close();
        throw e;
    }
}
