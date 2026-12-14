/**
 * Door 1's transport: the loopback socket of a running engine, one message per line. Node only. The port and
 * the engine token are in the engine's lock (`engine.lock` in the data folder).
 */
import net from "node:net";
import { EngineConnection, type HostHandlers, type Transport } from "./core.ts";
export declare function socketTransport(socket: net.Socket): Transport;
/** A client of door 1: the plugin uses it, and so do the door's contract tests. */
export declare class EngineClient extends EngineConnection {
    static connect(port: number, token: string, host?: HostHandlers, name?: string): Promise<{
        client: EngineClient;
        engine: any;
        protocol: string;
        connection: string;
        key: string;
    }>;
}
/**
 * Whether a door takes a connection on the loopback. A refusal is final; anything else (a timeout, another error)
 * counts as an answer, so a slow engine is never taken for a gone one. The wait is long enough for a Windows that
 * tries a refused loopback connection again before it reports the refusal (a second or two on some versions).
 */
export declare function doorAnswers(port: number, waitMs?: number): Promise<boolean>;
