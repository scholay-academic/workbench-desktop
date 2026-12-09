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
