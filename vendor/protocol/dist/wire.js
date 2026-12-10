/**
 * The wire format every door of the engine speaks: JSON-RPC 2.0 messages. Door 1 sends one message per line over
 * a loopback socket; the served door sends one message per WebSocket text frame. The same message style as ACP and
 * MCP, on purpose (plan, 4.3). Nothing here imports Node, so a browser or a webview can use it.
 */
/** JSON-RPC codes, and the engine's own error codes carried in `data.code`. */
export const rpcCodes = {
    parse: -32700,
    invalidRequest: -32600,
    methodNotFound: -32601,
    invalidParams: -32602,
    internal: -32603,
    operation: -32000,
    unauthorised: -32001,
};
/** The host functions an engine may ask a client for, by the name it asks with (`host/<name>`). */
export const hostFunctionNames = ["pickFiles", "pickSavePath", "confirm", "open", "reveal", "openVault"];
/** The WebSocket subprotocol of the served door; the token goes beside it as `scholay-token.<token>`. */
export const servedSubprotocol = "scholay-rpc";
export const tokenSubprotocolPrefix = "scholay-token.";
/** Splits a stream of text into lines, each parsed as one message. A line that is not JSON is reported, never guessed at. */
export class LineDecoder {
    onMessage;
    onBadLine;
    buffer = "";
    constructor(onMessage, onBadLine = () => undefined) {
        this.onMessage = onMessage;
        this.onBadLine = onBadLine;
    }
    push(chunk) {
        this.buffer += chunk;
        let at;
        while ((at = this.buffer.indexOf("\n")) >= 0) {
            const line = this.buffer.slice(0, at).trim();
            this.buffer = this.buffer.slice(at + 1);
            if (!line)
                continue;
            let message;
            try {
                message = JSON.parse(line);
            }
            catch {
                this.onBadLine(line);
                continue;
            }
            this.onMessage(message);
        }
    }
}
